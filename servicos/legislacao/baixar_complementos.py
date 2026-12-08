# Baixa as normas de complementos.json (texto atualizado de fonte oficial) e grava
# Markdown no formato do acervo, para o indexar.py usar no lugar da versão do acervo
# que veio incompleta (docs/LEGISLACAO.md). Só a biblioteca padrão.
#
#   python3 -I baixar_complementos.py complementos.json PASTA_SAIDA
#
# Falha (código 1) se uma página não trouxer o mínimo de artigos esperado: o índice
# não troca um texto do acervo por um download quebrado.
import json
import os
import re
import sys
import time
import urllib.request
from html import unescape
from html.parser import HTMLParser

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from indexar import artigos_de  # noqa: E402

BLOCOS = {"p", "div", "br", "tr", "li", "h1", "h2", "h3", "h4", "h5", "h6", "table", "blockquote"}
FORA = {"script", "style", "head", "title", "strike", "s", "del"}  # texto riscado é redação revogada


class Texto(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.partes, self.fora = [], 0

    def handle_starttag(self, tag, attrs):
        if tag in FORA:
            self.fora += 1
        elif tag in BLOCOS:
            self.partes.append("\n")

    def handle_endtag(self, tag):
        if tag in FORA:
            self.fora = max(0, self.fora - 1)
        elif tag in BLOCOS:
            self.partes.append("\n")

    def handle_data(self, data):
        if not self.fora:  # quebra de linha do código-fonte não é parágrafo
            self.partes.append(data.replace("\r", " ").replace("\n", " "))


def html_para_linhas(html):
    p = Texto()
    p.feed(html)
    linhas = []
    for bloco in "".join(p.partes).split("\n"):
        t = re.sub(r"[ \t \r]+", " ", unescape(bloco)).strip()
        if t:
            linhas.append(t)
    return linhas


def baixar(url):
    req = urllib.request.Request(url, headers={"User-Agent": "SIGO-legislacao/1.0"})
    with urllib.request.urlopen(req, timeout=60) as r:  # noqa: S310 - só https da lista revisada
        bruto, tipo = r.read(), r.headers.get("Content-Type", "")
    m = re.search(r"charset=([\w-]+)", tipo) or re.search(rb'charset=["\']?([\w-]+)', bruto[:3000])
    cod = (m.group(1).decode() if isinstance(m.group(1), bytes) else m.group(1)) if m else "utf-8"
    try:
        return bruto.decode(cod)
    except (LookupError, UnicodeDecodeError):
        return bruto.decode("cp1252", errors="replace")


def markdown(item, linhas, hoje):
    cab = {
        "caminho": item["caminho"], "titulo": item["titulo"], "tipo": item["tipo"], "numero": item["numero"],
        "data": item["data"], "ementa": item.get("ementa", ""), "revogada": False,
        "versao_texto": item["versao_texto"], "fonte": item["url"], "baixado_em": hoje,
    }
    topo = "\n".join(f"{k}: {json.dumps(v, ensure_ascii=False) if isinstance(v, str) else str(v).lower()}" for k, v in cab.items())
    return f"---\n{topo}\n---\n# {item['titulo']}\n\n" + "\n\n".join(linhas) + "\n"


def principal(arquivo, saida):
    itens = json.load(open(arquivo, encoding="utf-8"))
    os.makedirs(saida, exist_ok=True)
    hoje = time.strftime("%Y-%m-%d")
    for item in itens:
        # Fontes em ordem (a da Câmara não responde a todo lugar, ex.: GitHub Actions); 2 tentativas cada.
        urls = [item["url"], *item.get("alternativas", [])]
        if any(not u.startswith("https://") for u in urls):
            raise SystemExit(f"{item['titulo']}: só https")
        motivos = []
        for url in urls:
            for tentativa in (1, 2):
                try:
                    md = markdown({**item, "url": url}, html_para_linhas(baixar(url)), hoje)
                except OSError as e:  # URLError e timeout são OSError
                    motivos.append(f"{url} ({tentativa}ª): {e}")
                    continue
                n = len({s[0] for s in artigos_de(md.split("\n"), 0) if s[0]})
                if n >= item["min_artigos"]:
                    break
                motivos.append(f"{url}: só {n} artigos (mínimo {item['min_artigos']})")
                md = None
                break
            else:
                md = None
            if md:
                break
        if not md:
            raise SystemExit(f"{item['titulo']}: nenhuma fonte serviu; nada foi trocado\n" + "\n".join(motivos))
        nome = re.sub(r"[^a-z0-9-]+", "-", item["caminho"].lower()).strip("-") + ".md"
        open(os.path.join(saida, nome), "w", encoding="utf-8").write(md)
        print(f"{item['titulo']}: {n} artigos, de {url}")


if __name__ == "__main__":
    principal(sys.argv[1], sys.argv[2])
