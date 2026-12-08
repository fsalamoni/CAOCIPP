# Legislação do SIGO (Cloud Run, privado): busca por artigo, leitura e conferência
# de citações num índice SQLite montado pelo indexar.py (docs/LEGISLACAO.md).
# Só leitura e só a biblioteca padrão. Nada sai daqui para a internet.
#   POST /buscar   {"consulta", "limite"?, "uf"?, "esfera"?, "excluir_revogadas"?}  -> {"resultados": [...]}
#   POST /ler      {"caminho", "artigo"?}                                             -> {"documento", "artigos"}
#   POST /conferir {"citacoes": [{"tipo"?, "numero", "ano"?, "artigo"?, "uf"?}]}     -> {"citacoes": [...]}
#   GET  /info -> versão do acervo e contagens;  GET /saude -> "ok"
import json
import os
import re
import sqlite3
import threading
import unicodedata
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

INDICE = os.environ.get("INDICE", "/dados/legislacao.sqlite")
LIMITE_CORPO = 64_000
MAX_RESULTADOS = 20
MAX_CITACOES = 60
MAX_TEXTO = 60_000  # leitura da norma inteira: o começo, com a lista de artigos

_local = threading.local()


def banco():
    if getattr(_local, "db", None) is None:
        db = sqlite3.connect(f"file:{INDICE}?mode=ro&immutable=1", uri=True, check_same_thread=False)
        db.row_factory = sqlite3.Row
        _local.db = db
    return _local.db


def sem_acento(s):
    return "".join(c for c in unicodedata.normalize("NFD", str(s or "")) if unicodedata.category(c) != "Mn").lower()


# "Lei 14.133/2021", "Lei Complementar nº 101", "LC 101", "Decreto-Lei 4.657", "Súmula Vinculante 13", "Constituição".
TIPOS = [
    (r"lei\s+complementar|\blc\b|\blcp\b", ["lei complementar"]),
    (r"decreto[\s-]*lei|\bdl\b|\bdel\b", ["decreto-lei"]),
    (r"lei\s+delegada", ["lei delegada"]),
    (r"sumula\s+vinculante|\bsv\b", ["súmula vinculante"]),
    (r"sumula", ["súmula"]),
    (r"\blei\b", ["lei ordinária", "lei"]),
]
REF = re.compile(r"(lei\s+complementar|lei\s+delegada|decreto[\s-]*lei|sumula\s+vinculante|sumula|\blc\b|\blcp\b|\bdl\b|\bdel\b|\bsv\b|\blei\b)"
                 r"\s*(?:estadual\s*|federal\s*)?(?:n[o.º°]*\s*)?(\d{1,3}(?:\.\d{3})+|\d{1,6})(?:\s*(?:/|,?\s*de)\s*(\d{4}|\d{2})\b)?")
ART = re.compile(r"\bart(?:igo)?s?\.?\s*(\d{1,2}\.\d{3}|\d{1,5}|unico)\s*(?:o\b|º|°)?(?:-([a-z])\b)?")
CF = re.compile(r"\bconstituicao(?! estadual| do estado)(?: federal| da republica)?\b|\bcf\b|\bcrfb\b")


def tipos_de(trecho):
    for padrao, tipos in TIPOS:
        if re.search(padrao, trecho):
            return tipos
    return []


def referencia(consulta):
    """Norma e artigo citados na consulta, se houver."""
    c = sem_acento(consulta)
    m = REF.search(c)
    a = ART.search(c)
    artigo = None
    if a:
        artigo = "unico" if a.group(1) == "unico" else str(int(a.group(1).replace(".", "")))
        if a.group(2):
            artigo += "-" + a.group(2).upper()
    if m:
        ano = m.group(3)
        if ano and len(ano) == 2:
            ano = ("19" if int(ano) > 30 else "20") + ano
        return {"tipos": tipos_de(m.group(1)), "numero": m.group(2).replace(".", "").lstrip("0"), "ano": ano, "artigo": artigo,
                "resto": (c[:m.start()] + " " + c[m.end():])}
    if CF.search(c):
        return {"tipos": ["constituição"], "numero": "", "ano": None, "artigo": artigo, "resto": CF.sub(" ", c)}
    return {"tipos": None, "numero": None, "ano": None, "artigo": artigo, "resto": c}


def documento(r):
    return {
        "caminho": r["caminho"], "titulo": r["titulo"], "tipo": r["tipo"], "numero": r["numero"], "ano": r["ano"],
        "uf": r["uf"], "esfera": r["esfera"], "ementa": r["ementa"], "situacao": r["situacao"],
        "revogada": None if r["revogada"] is None else bool(r["revogada"]), "versao": r["versao"],
        "compilada": bool(r["compilada"]), "fonte": r["fonte"], "origem": r["origem"], "artigos": r["artigos"],
    }


def normas(ref, uf=None):
    """Documentos que casam com a referência; federal antes do estadual, salvo UF pedida."""
    if ref["tipos"] == ["constituição"]:
        return list(banco().execute("SELECT * FROM docs WHERE tipo='Constituição' AND esfera='federal'"))
    sql, args = "SELECT * FROM docs WHERE numero=?", [ref["numero"]]
    if ref["ano"]:
        sql += " AND ano=?"
        args.append(ref["ano"])
    linhas = [r for r in banco().execute(sql, args) if not ref["tipos"] or sem_acento(r["tipo"]) in [sem_acento(t) for t in ref["tipos"]]]
    if uf:
        linhas = [r for r in linhas if (r["uf"] or "").upper() == uf.upper()] or linhas
    linhas.sort(key=lambda r: (r["esfera"] != ("estadual" if uf else "federal"), r["esfera"] == "jurisprudencia"))
    return linhas


def artigo_de(doc_id, numero):
    return list(banco().execute("SELECT * FROM artigos WHERE doc_id=? AND numero=? ORDER BY ocorrencia", (doc_id, numero)))


def resultado(doc, art, trecho=None):
    return {**documento(doc), "artigo": art["numero"], "ocorrencia": art["ocorrencia"], "linha_ini": art["linha_ini"],
            "linha_fim": art["linha_fim"], "trecho": trecho if trecho is not None else art["texto"][:700]}


VAZIAS = set("de da do das dos em no na nos nas um uma para por com sem que se ao aos as os ou e o a".split())


def consulta_fts(texto, juncao=" "):
    """Palavras entre aspas (nenhum operador do FTS vem da pessoa); juncao ' OR ' amplia quando todas juntas não acham."""
    palavras = [w for w in re.findall(r"[a-z0-9]+", sem_acento(texto)) if len(w) > 1 and w not in VAZIAS][:12]
    return juncao.join(f'"{w}"' for w in palavras)


def trecho_com(texto, consulta, tam=600):
    t = sem_acento(texto)
    for w in sorted(re.findall(r"[a-z0-9]{3,}", sem_acento(consulta)), key=len, reverse=True):
        i = t.find(w)
        if i >= 0:
            ini = max(0, i - tam // 3)
            return ("…" if ini else "") + texto[ini:ini + tam].strip() + ("…" if ini + tam < len(texto) else "")
    return texto[:tam]


def buscar(p):
    consulta = str(p.get("consulta") or "").strip()[:500]
    if len(consulta) < 2:
        raise ValueError("Escreva o que procura.")
    limite = max(1, min(int(p.get("limite") or 8), MAX_RESULTADOS))
    uf = str(p.get("uf") or "").strip()[:2] or None
    sem_revogadas = bool(p.get("excluir_revogadas"))
    ref = referencia(consulta)
    out = []
    if ref["numero"] is not None or ref["tipos"] == ["constituição"]:
        for doc in normas(ref, uf)[:3]:
            if sem_revogadas and doc["revogada"]:
                continue
            if ref["artigo"]:
                out += [resultado(doc, a) for a in artigo_de(doc["id"], ref["artigo"])]
            else:
                q = consulta_fts(ref["resto"])
                if q:
                    linhas = banco().execute(
                        "SELECT a.* FROM artigos_fts f JOIN artigos a ON a.id=f.rowid WHERE artigos_fts MATCH ? AND a.doc_id=?"
                        " ORDER BY bm25(artigos_fts, 1.0, 0.3) LIMIT ?", (q, doc["id"], limite))
                    out += [resultado(doc, a, trecho_com(a["texto"], ref["resto"])) for a in linhas]
                if not q or not out:
                    out += [resultado(doc, a) for a in banco().execute(
                        "SELECT * FROM artigos WHERE doc_id=? ORDER BY id LIMIT 2", (doc["id"],))]
        # Norma citada pelo número: sem ela (ou sem o artigo) no acervo, a resposta é vazia. A busca livre
        # traria outras leis com a palavra "lei" ou outro "art. N", e isso pareceria a norma pedida.
        return {"resultados": out[:limite], "referencia": {k: ref[k] for k in ("tipos", "numero", "ano", "artigo")}}
    q = consulta_fts(consulta)
    if not q:
        return {"resultados": []}
    filtros, args = [], [q]
    if uf:
        filtros.append("(d.uf=? OR d.esfera!='estadual')")
        args.append(uf.upper())
    if sem_revogadas:
        filtros.append("COALESCE(d.revogada,0)=0")
    if p.get("esfera") in ("federal", "estadual", "jurisprudencia"):
        filtros.append("d.esfera=?")
        args.append(p["esfera"])
    if ref["artigo"]:
        filtros.append("a.numero=?")
        args.append(ref["artigo"])
    sql = ("SELECT a.*, d.id AS d_id FROM artigos_fts f JOIN artigos a ON a.id=f.rowid JOIN docs d ON d.id=a.doc_id"
           " WHERE artigos_fts MATCH ?" + "".join(f" AND {x}" for x in filtros) +
           " ORDER BY bm25(artigos_fts, 1.0, 0.3) + (CASE WHEN d.compilada=1 THEN -1.0 ELSE 0 END) LIMIT ?")
    args.append(limite)
    linhas = list(banco().execute(sql, args))
    amplo = consulta_fts(consulta, " OR ")
    if not linhas and amplo != q:
        linhas = list(banco().execute(sql, [amplo, *args[1:]]))
    for a in linhas:
        doc = banco().execute("SELECT * FROM docs WHERE id=?", (a["d_id"],)).fetchone()
        out.append(resultado(doc, a, trecho_com(a["texto"], consulta)))
    return {"resultados": out}


def ler(p):
    caminho = str(p.get("caminho") or "")[:300]
    doc = banco().execute("SELECT * FROM docs WHERE caminho=?", (caminho,)).fetchone()
    if not doc:
        raise LookupError("Norma não encontrada no acervo.")
    artigo = str(p.get("artigo") or "").strip()
    if artigo:
        ref = referencia(f"art. {artigo}")
        arts = artigo_de(doc["id"], ref["artigo"] or artigo)
        # Na leitura vai o artigo inteiro (a busca manda só o começo, 700 caracteres).
        return {"documento": documento(doc), "artigos": [resultado(doc, a, a["texto"][:MAX_TEXTO])
                for a in arts], "encontrado": bool(arts)}
    todos = list(banco().execute("SELECT * FROM artigos WHERE doc_id=? ORDER BY id", (doc["id"],)))
    texto, usados = "", []
    for a in todos:
        if len(texto) + len(a["texto"]) > MAX_TEXTO:
            break
        texto += a["texto"] + "\n\n"
        usados.append(a["numero"])
    return {"documento": documento(doc), "texto": texto.strip(), "cortado": len(usados) < len(todos),
            "numeros": [a["numero"] for a in todos if a["numero"]][:3000]}


def conferir(p):
    """Para cada citação: confirmado, artigo não encontrado (só em texto compilado), não confirmado ou norma não encontrada."""
    citacoes = p.get("citacoes") or []
    if not isinstance(citacoes, list):
        raise ValueError("citacoes deve ser uma lista")
    saida = []
    for c in citacoes[:MAX_CITACOES]:
        tipo = sem_acento(c.get("tipo") or "lei")
        ref = {"tipos": tipos_de(tipo) or None, "numero": re.sub(r"\D", "", str(c.get("numero") or "")).lstrip("0"),
               "ano": re.sub(r"\D", "", str(c.get("ano") or ""))[:4] or None, "artigo": None}
        if "constitui" in tipo:
            ref = {"tipos": ["constituição"], "numero": "", "ano": None, "artigo": None}
        if c.get("artigo"):
            ref["artigo"] = referencia(f"art. {c['artigo']}")["artigo"]
        docs = normas(ref, c.get("uf")) if (ref["numero"] or ref["tipos"] == ["constituição"]) else []
        if not docs:
            saida.append({**c, "situacao": "norma_nao_encontrada"})
            continue
        doc = docs[0]
        base = {**c, "documento": documento(doc)}
        if not ref["artigo"]:
            saida.append({**base, "situacao": "confirmado"})
        elif artigo_de(doc["id"], ref["artigo"]):
            saida.append({**base, "situacao": "confirmado"})
        elif doc["compilada"] and doc["artigos"] > 0:
            saida.append({**base, "situacao": "artigo_nao_encontrado"})
        else:
            # Texto original ou incompleto: artigo acrescentado depois pode existir e não estar aqui.
            saida.append({**base, "situacao": "nao_confirmado"})
    return {"citacoes": saida}


def info():
    meta = {r["chave"]: r["valor"] for r in banco().execute("SELECT * FROM meta")}
    return {"commit": meta.get("commit"), "gerado_em": meta.get("gerado_em"), "normas": int(meta.get("normas", 0)),
            "artigos": int(meta.get("artigos", 0)), "esquema": int(meta.get("esquema", 0))}


ROTAS = {"/buscar": buscar, "/ler": ler, "/conferir": conferir}


class Atendente(BaseHTTPRequestHandler):
    def _responder(self, codigo, obj):
        corpo = (obj if isinstance(obj, str) else json.dumps(obj, ensure_ascii=False)).encode()
        self.send_response(codigo)
        self.send_header("Content-Type", "text/plain" if isinstance(obj, str) else "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(corpo)))
        self.end_headers()
        self.wfile.write(corpo)

    def do_GET(self):
        if self.path == "/saude":
            return self._responder(200, "ok")
        if self.path == "/info":
            return self._responder(200, info())
        self._responder(404, {"erro": "não encontrado"})

    def do_POST(self):
        f = ROTAS.get(self.path)
        if not f:
            return self._responder(404, {"erro": "não encontrado"})
        n = int(self.headers.get("Content-Length") or 0)
        if n <= 0 or n > LIMITE_CORPO:
            return self._responder(413, {"erro": "pedido vazio ou grande demais"})
        try:
            p = json.loads(self.rfile.read(n))
            if not isinstance(p, dict):
                raise ValueError("o corpo deve ser um objeto JSON")
            self._responder(200, f(p))
        except LookupError as e:
            self._responder(404, {"erro": str(e)})
        except (ValueError, TypeError) as e:
            self._responder(400, {"erro": str(e)})
        except sqlite3.Error as e:
            self._responder(500, {"erro": f"índice: {e}"})

    def log_message(self, *a):
        pass


if __name__ == "__main__":
    banco().execute("SELECT 1 FROM meta").fetchone()  # falha cedo se o índice não estiver na imagem
    ThreadingHTTPServer(("", int(os.environ.get("PORT", "8080"))), Atendente).serve_forever()
