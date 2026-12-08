# Sobe o servidor de legislação com o acervo sintético dos testes (sem rede), para os e2e de tela.
#   PORT=8099 python3 -I servicos/legislacao/servir_teste.py
import os
import sys
import tempfile

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)
import indexar  # noqa: E402
from teste_legislacao import LEI, ORIGINAL, ESTADUAL  # noqa: E402

tmp = tempfile.mkdtemp()
corpus = os.path.join(tmp, "leis")
for rel, t in (("federal/leis-ordinarias/1992/lei-8429.md", LEI), ("federal/leis-ordinarias/1985/lei-7347.md", ORIGINAL),
               ("estaduais/RS/leis-complementares/1994/lc-10098.md", ESTADUAL)):
    os.makedirs(os.path.dirname(os.path.join(corpus, rel)), exist_ok=True)
    with open(os.path.join(corpus, rel), "w", encoding="utf-8") as f:
        f.write(t)
os.environ["INDICE"] = os.path.join(tmp, "leg.sqlite")
indexar.montar(corpus, ["federal", "estaduais/RS"], os.environ["INDICE"], "teste")

import servidor  # noqa: E402
from http.server import ThreadingHTTPServer  # noqa: E402

ThreadingHTTPServer(("127.0.0.1", int(os.environ.get("PORT", "8099"))), servidor.Atendente).serve_forever()
