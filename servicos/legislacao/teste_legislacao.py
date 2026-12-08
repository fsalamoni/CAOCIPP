# Testes do índice e do servidor de legislação com um acervo sintético (sem rede).
#   python3 -I teste_legislacao.py
import json
import os
import sys
import tempfile
import unittest

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)
import indexar  # noqa: E402

LEI = """---
titulo: "Lei nº 8.429 de 02/06/1992"
tipo: "Lei Ordinária"
numero: "8429"
data: 1992-06-02
ementa: "Dispõe sobre as sanções aplicáveis em virtude da prática de atos de improbidade administrativa."
revogada: false
versao_texto: "compilada (texto vigente)"
fonte: "https://normas.leg.br/?urn=urn:lex:br:federal:lei:1992-06-02;8429"
---
# Lei nº 8.429 de 02/06/1992

O PRESIDENTE DA REPÚBLICA faço saber.

**Art. 1º** O sistema de responsabilização por atos de improbidade administrativa tutelará a probidade.

**Art. 10.** Constitui ato de improbidade administrativa que causa lesão ao erário qualquer ação ou omissão dolosa.

I - facilitar a incorporação ao patrimônio particular;

**Art. 10-A.** *(Revogado)*

Art. 11 - A ação ou omissão dolosa que viole os deveres de honestidade.

"Art. 99. Texto citado de outra lei, não é artigo desta."

Art. 1.082. Artigo de número com ponto.
"""

ORIGINAL = """---
titulo: "Lei nº 7.347 de 24/07/1985"
tipo: "Lei Ordinária"
numero: "7347"
data: 1985-07-24
ementa: "Disciplina a ação civil pública."
revogada: false
versao_texto: "original"
fonte: "https://normas.leg.br/x"
---
# Lei nº 7.347

Art. 1º Regem-se pelas disposições desta Lei as ações de responsabilidade por danos morais e patrimoniais.
"""

ESTADUAL = """---
titulo: "Lei Complementar nº 10.098 de 03/02/1994"
uf: "RS"
tipo: "Lei Complementar"
numero: "10098"
data: 1994-02-03
ementa: "Estatuto dos servidores públicos civis do Estado do Rio Grande do Sul."
versao_texto: "PDF da Assembleia Legislativa (pode conter texto compilado)"
fonte: "https://www.al.rs.gov.br/x"
---
# LC 10.098

Art. 1º Esta lei dispõe sobre o regime jurídico dos servidores.
"""


class Base(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.mkdtemp()
        corpus = os.path.join(cls.tmp, "leis")
        for rel, t in (("federal/leis-ordinarias/1992/lei-8429.md", LEI), ("federal/leis-ordinarias/1985/lei-7347.md", ORIGINAL),
                       ("estaduais/RS/leis-complementares/1994/lc-10098.md", ESTADUAL),
                       ("federal/_candidatos_x/lei-8429.md", LEI), ("constituicao.md", "# Constituição\n\nArt. 37. A administração pública obedecerá aos princípios de legalidade.\n")):
            os.makedirs(os.path.dirname(os.path.join(corpus, rel)), exist_ok=True)
            open(os.path.join(corpus, rel), "w", encoding="utf-8").write(t)
        compl = os.path.join(cls.tmp, "compl")
        os.makedirs(compl)
        open(os.path.join(compl, "x.md"), "w", encoding="utf-8").write(ORIGINAL.replace('versao_texto: "original"', 'versao_texto: "compilada (Câmara)"\ncaminho: "federal/leis-ordinarias/1985/lei-7347.md"').replace("Art. 1º Regem", "Art. 1º Regem (complemento)").replace("patrimoniais.", "patrimoniais.\n\nArt. 5º Têm legitimidade para propor a ação o Ministério Público."))
        cls.indice = os.path.join(cls.tmp, "leg.sqlite")
        cls.contagem = indexar.montar(corpus, ["constituicao.md", "federal", "estaduais/RS"], cls.indice, "abc123", compl)
        os.environ["INDICE"] = cls.indice
        import servidor
        cls.S = servidor


class Indice(Base):
    def test_contagem_e_pastas_ignoradas(self):
        self.assertEqual(self.contagem["normas"], 4)  # _candidatos fica de fora; complemento troca a 7347

    def test_artigos_numeros(self):
        db = self.S.banco()
        nums = [r[0] for r in db.execute("SELECT a.numero FROM artigos a JOIN docs d ON d.id=a.doc_id WHERE d.numero='8429' AND a.numero IS NOT NULL ORDER BY a.id")]
        self.assertEqual(nums, ["1", "10", "10-A", "11", "1082"])

    def test_complemento_substitui(self):
        d = self.S.banco().execute("SELECT * FROM docs WHERE numero='7347'").fetchall()
        self.assertEqual(len(d), 1)
        self.assertEqual(d[0]["origem"], "complemento")
        self.assertEqual(d[0]["compilada"], 1)


class Servidor(Base):
    def test_referencia(self):
        r = self.S.referencia("art. 10-A da Lei nº 8.429/92")
        self.assertEqual((r["numero"], r["ano"], r["artigo"]), ("8429", "1992", "10-A"))
        self.assertEqual(self.S.referencia("LC 101, art. 1º")["tipos"], ["lei complementar"])

    def test_busca_por_referencia(self):
        r = self.S.buscar({"consulta": "Lei 8.429/1992, art. 10"})["resultados"]
        self.assertEqual((r[0]["numero"], r[0]["artigo"]), ("8429", "10"))
        self.assertIn("lesão ao erário", r[0]["trecho"])

    def test_busca_livre_sem_acento(self):
        r = self.S.buscar({"consulta": "lesao ao erario dolosa"})["resultados"]
        self.assertEqual(r[0]["artigo"], "10")

    def test_numero_com_e_sem_ponto(self):
        self.assertTrue(self.S.buscar({"consulta": "estatuto servidores 10098"})["resultados"])
        self.assertTrue(self.S.buscar({"consulta": "Lei Complementar 10.098 servidores", "uf": "RS"})["resultados"])

    def test_norma_citada_inexistente_nao_traz_outras(self):
        self.assertEqual(self.S.buscar({"consulta": "Lei 99.999/2099"})["resultados"], [])
        self.assertEqual(self.S.buscar({"consulta": "Lei 8.429/1992, art. 500"})["resultados"], [])

    def test_constituicao(self):
        r = self.S.buscar({"consulta": "art. 37 da Constituição Federal"})["resultados"]
        self.assertEqual((r[0]["tipo"], r[0]["artigo"]), ("Constituição", "37"))

    def test_ler(self):
        r = self.S.ler({"caminho": "federal/leis-ordinarias/1992/lei-8429.md", "artigo": "11"})
        self.assertTrue(r["encontrado"])
        self.assertIn("honestidade", r["artigos"][0]["trecho"])
        inteira = self.S.ler({"caminho": "federal/leis-ordinarias/1992/lei-8429.md"})
        self.assertIn("10-A", inteira["numeros"])
        with self.assertRaises(LookupError):
            self.S.ler({"caminho": "nao/existe.md"})

    def test_conferir(self):
        c = self.S.conferir({"citacoes": [
            {"tipo": "Lei", "numero": "8.429", "artigo": "10"},
            {"tipo": "Lei", "numero": "8429", "ano": "1992", "artigo": "9999"},
            {"tipo": "Lei", "numero": "99999", "artigo": "1"},
            {"tipo": "Lei Complementar", "numero": "10098", "uf": "RS", "artigo": "50"},
            {"tipo": "Constituição", "artigo": "37"},
        ]})["citacoes"]
        self.assertEqual([x["situacao"] for x in c], ["confirmado", "artigo_nao_encontrado", "norma_nao_encontrada", "nao_confirmado", "confirmado"])

    def test_http(self):
        import threading
        import urllib.request
        from http.server import ThreadingHTTPServer
        srv = ThreadingHTTPServer(("127.0.0.1", 0), self.S.Atendente)
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{srv.server_address[1]}"
        req = urllib.request.Request(base + "/buscar", data=json.dumps({"consulta": "Lei 8429 art 1"}).encode(), method="POST")
        self.assertEqual(json.loads(urllib.request.urlopen(req).read())["resultados"][0]["artigo"], "1")
        self.assertEqual(json.loads(urllib.request.urlopen(base + "/info").read())["commit"], "abc123")
        try:
            urllib.request.urlopen(urllib.request.Request(base + "/buscar", data=b"[]", method="POST"))
            self.fail("lista deveria dar 400")
        except urllib.error.HTTPError as e:
            self.assertEqual(e.code, 400)
        srv.shutdown()


if __name__ == "__main__":
    unittest.main()
