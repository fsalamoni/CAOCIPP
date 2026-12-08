# Índice de legislação do SIGO (docs/LEGISLACAO.md). Lê os Markdown do acervo
# ctresb/leis (cabeçalho YAML + texto da norma) numa versão fixa e monta um
# SQLite com busca por artigo (FTS5, sem acento). Só a biblioteca padrão.
# Ideias do juridico-open (MIT): um resultado por artigo, linhas, proveniência.
#
#   python3 -I indexar.py --corpus DIR [--complementos DIR] --saida legislacao.sqlite --commit SHA PASTA...
#
# Complementos (baixar_complementos.py) substituem a norma do acervo com o mesmo
# tipo e número quando o acervo não tem o texto completo (ex.: Lei 14.133/2021).
import argparse
import hashlib
import json
import os
import re
import sqlite3
import sys
import time

ESQUEMA = 1
# Pastas que o acervo usa para auditoria, rascunho e arquivo bruto: nunca entram.
IGNORAR = re.compile(r"(^|/)(_[^/]*|candidatos|snapshots|backup|anexos|fonte)(/|$)")
# "compilada" e "texto da fonte oficial" trazem as alterações; o resto é a redação original.
COMPILADA = re.compile(r"compilad|vigente|atualizad|fonte oficial|consolidad", re.I)

# Cabeçalho de artigo no começo da linha: "Art. 1º", "**Art. 10.**", "Art. 1º-A", "Artigo 5".
# Linha que começa com aspas é texto de outra lei citado numa alteração: não é artigo desta.
# O sufixo ("1º-A") vem colado ao número: "Art. 1º - A União…" é o artigo 1º.
CABECALHO = re.compile(r"^[\s*_]*(?:Art|ART|Artigo|ARTIGO)\s*\.?[\s*_]*(\d{1,2}\.\d{3}|\d{1,5}|[ÚU]nico|[úu]nico|ÚNICO)(?:\s*(?:º|°|o(?![a-zà-ú])|ª))?(?:-([A-Z])(?![a-zà-ú]))?")
NUMERO_PONTO = re.compile(r"\b\d{1,3}(?:\.\d{3})+\b")


def numero_artigo(n, sufixo=None):
    """'1.082' -> '1082'; com sufixo: '10-A'; 'Único' -> 'unico'."""
    n = "unico" if n.lower() in ("único", "unico") else str(int(n.replace(".", "")))
    return f"{n}-{sufixo.upper()}" if sufixo else n


def ler(caminho):
    with open(caminho, encoding="utf-8") as f:
        return f.read()


def so_digitos(v):
    return re.sub(r"\D", "", str(v or "")).lstrip("0")


def ler_cabecalho(texto):
    """Cabeçalho YAML simples do acervo (chave: valor numa linha). Devolve (dados, linha onde o corpo começa)."""
    linhas = texto.split("\n")
    if not linhas or linhas[0].strip() != "---":
        return {}, 0
    dados = {}
    for i in range(1, min(len(linhas), 200)):
        ln = linhas[i]
        if ln.strip() == "---":
            return dados, i + 1
        m = re.match(r"^([a-z_]+):\s*(.*)$", ln)
        if not m:
            continue
        v = m.group(2).split(" #")[0].strip() if not m.group(2).startswith('"') else m.group(2).strip()
        if v.startswith('"'):
            try:
                v = json.loads(v)
            except ValueError:
                v = v.strip('"')
        elif v in ("true", "false"):
            v = v == "true"
        dados[m.group(1)] = v
    return {}, 0


def artigos_de(linhas, inicio):
    """Segmentos [(numero|None, ocorrencia, linha_ini, linha_fim, texto)] a partir da linha `inicio` (0-based)."""
    cortes = []
    for i in range(inicio, len(linhas)):
        ln = linhas[i]
        if re.match(r'^[\s*_]*["“”]', ln):
            continue
        m = CABECALHO.match(ln)
        if m:
            cortes.append((i, numero_artigo(m.group(1), m.group(2))))
    segs = []
    primeiro = cortes[0][0] if cortes else len(linhas)
    pre = "\n".join(linhas[inicio:primeiro]).strip()
    if pre:
        segs.append((None, 1, inicio + 1, primeiro, pre))
    vistos = {}
    for k, (i, num) in enumerate(cortes):
        fim = cortes[k + 1][0] if k + 1 < len(cortes) else len(linhas)
        vistos[num] = vistos.get(num, 0) + 1
        segs.append((num, vistos[num], i + 1, fim, "\n".join(linhas[i:fim]).strip()))
    return segs


def esfera_de(caminho):
    p = caminho.split("/")
    if p[0] == "estaduais" and len(p) > 1:
        return "estadual", p[1].upper()
    if p[0] == "jurisprudencia":
        return "jurisprudencia", None
    return "federal", None


def termos_extras(*partes):
    """'10.406' também como '10406', para a busca por número com ou sem ponto."""
    return " ".join(x.replace(".", "") for t in partes for x in NUMERO_PONTO.findall(t or ""))


def criar(db):
    db.executescript("""
        CREATE TABLE meta (chave TEXT PRIMARY KEY, valor TEXT NOT NULL);
        CREATE TABLE docs (
            id INTEGER PRIMARY KEY, caminho TEXT UNIQUE NOT NULL, titulo TEXT, tipo TEXT, numero TEXT, ano TEXT,
            data TEXT, uf TEXT, esfera TEXT, ementa TEXT, situacao TEXT, revogada INTEGER, versao TEXT,
            compilada INTEGER NOT NULL, fonte TEXT, origem TEXT NOT NULL, sha256 TEXT NOT NULL, artigos INTEGER NOT NULL);
        CREATE INDEX docs_numero ON docs(numero, tipo);
        CREATE TABLE artigos (
            id INTEGER PRIMARY KEY, doc_id INTEGER NOT NULL, numero TEXT, ocorrencia INTEGER NOT NULL,
            linha_ini INTEGER NOT NULL, linha_fim INTEGER NOT NULL, texto TEXT NOT NULL);
        CREATE INDEX artigos_doc ON artigos(doc_id, numero);
        CREATE VIRTUAL TABLE artigos_fts USING fts5(texto, cabecalho, content='', tokenize='unicode61 remove_diacritics 2');
    """)


def inserir(db, caminho, texto, origem):
    cab, corpo = ler_cabecalho(texto)
    if caminho != "constituicao.md" and not (cab.get("titulo") and cab.get("tipo")):
        return 0
    if caminho == "constituicao.md":
        cab = {"titulo": "Constituição da República Federativa do Brasil de 1988", "tipo": "Constituição", "numero": "",
               "data": "1988-10-05", "versao_texto": "compilada (texto vigente)",
               "fonte": "https://www.planalto.gov.br/ccivil_03/constituicao/constituicao.htm"}
    linhas = texto.split("\n")
    segs = artigos_de(linhas, corpo)
    esfera, uf = esfera_de(caminho)
    data = str(cab.get("data") or "")
    ano = str(cab.get("ano") or data[:4] or "")
    versao = str(cab.get("versao_texto") or "")
    revogada = cab.get("revogada")
    cur = db.execute(
        "INSERT INTO docs (caminho,titulo,tipo,numero,ano,data,uf,esfera,ementa,situacao,revogada,versao,compilada,fonte,origem,sha256,artigos)"
        " VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        (caminho, cab.get("titulo"), cab.get("tipo"), so_digitos(cab.get("numero")), ano, data, uf or cab.get("uf"), esfera,
         cab.get("ementa"), cab.get("situacao"), None if revogada is None else int(bool(revogada)), versao,
         int(bool(COMPILADA.search(versao)) and "pode conter" not in versao.lower()), cab.get("fonte"), origem, hashlib.sha256(texto.encode()).hexdigest(),
         sum(1 for s in segs if s[0])))
    doc_id = cur.lastrowid
    cabecalho = f"{cab.get('titulo') or ''} {cab.get('ementa') or ''} {termos_extras(cab.get('titulo'))}"
    for num, oc, ini, fim, t in segs:
        aid = db.execute("INSERT INTO artigos (doc_id,numero,ocorrencia,linha_ini,linha_fim,texto) VALUES (?,?,?,?,?,?)",
                         (doc_id, num, oc, ini, fim, t)).lastrowid
        db.execute("INSERT INTO artigos_fts (rowid,texto,cabecalho) VALUES (?,?,?)", (aid, f"{t} {termos_extras(t)}", cabecalho))
    return 1


def arquivos(raiz, pastas):
    for pasta in pastas:
        base = os.path.join(raiz, pasta)
        if os.path.isfile(base):
            yield pasta
            continue
        for d, subs, fs in os.walk(base):
            subs.sort()
            rel = os.path.relpath(d, raiz).replace(os.sep, "/")
            subs[:] = [s for s in subs if not IGNORAR.search(f"{rel}/{s}")]
            for f in sorted(fs):
                if f.endswith(".md") and not f.startswith("_") and f not in ("README.md", "LICENSE.md"):
                    yield f"{rel}/{f}"


def chave_norma(cab, caminho):
    esfera, uf = esfera_de(caminho)
    return (esfera, uf or "", str(cab.get("tipo") or "").lower(), so_digitos(cab.get("numero")))


def montar(corpus, pastas, saida, commit, complementos=None):
    tmp = saida + ".tmp"
    if os.path.exists(tmp):
        os.remove(tmp)
    db = sqlite3.connect(tmp)
    db.execute("PRAGMA journal_mode=OFF")
    db.execute("PRAGMA synchronous=OFF")
    criar(db)
    # Complementos primeiro: a norma do acervo com a mesma chave fica de fora.
    trocadas = set()
    n = 0
    if complementos and os.path.isdir(complementos):
        for f in sorted(os.listdir(complementos)):
            if not f.endswith(".md"):
                continue
            texto = ler(os.path.join(complementos, f))
            cab, _ = ler_cabecalho(texto)
            caminho = str(cab.get("caminho") or "")
            if not caminho or inserir(db, caminho, texto, "complemento") == 0:
                raise SystemExit(f"complemento inválido: {f}")
            trocadas.add(chave_norma(cab, caminho))
            n += 1
    ignoradas = 0
    for rel in arquivos(corpus, pastas):
        try:
            texto = ler(os.path.join(corpus, rel))
        except (UnicodeDecodeError, OSError) as e:
            print(f"pulado {rel}: {e}", file=sys.stderr)
            ignoradas += 1
            continue
        cab, _ = ler_cabecalho(texto)
        if chave_norma(cab, rel) in trocadas or db.execute("SELECT 1 FROM docs WHERE caminho=?", (rel,)).fetchone():
            continue
        if inserir(db, rel, texto, "acervo"):
            n += 1
        else:
            ignoradas += 1
        if n % 5000 == 0:
            db.commit()
            print(f"{n} normas…", file=sys.stderr)
    db.execute("INSERT INTO artigos_fts(artigos_fts) VALUES('optimize')")
    total_art = db.execute("SELECT COUNT(*) FROM artigos WHERE numero IS NOT NULL").fetchone()[0]
    for k, v in (("esquema", ESQUEMA), ("commit", commit), ("gerado_em", time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())),
                 ("normas", n), ("artigos", total_art), ("ignoradas", ignoradas), ("pastas", json.dumps(pastas))):
        db.execute("INSERT INTO meta VALUES (?,?)", (k, str(v)))
    db.commit()
    db.execute("VACUUM")
    db.close()
    os.replace(tmp, saida)
    return {"normas": n, "artigos": total_art, "ignoradas": ignoradas}


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--corpus", required=True)
    ap.add_argument("--complementos")
    ap.add_argument("--saida", required=True)
    ap.add_argument("--commit", required=True)
    ap.add_argument("pastas", nargs="+")
    a = ap.parse_args()
    print(json.dumps(montar(a.corpus, a.pastas, a.saida, a.commit, a.complementos), ensure_ascii=False))
