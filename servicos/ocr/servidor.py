# Serviço de OCR do SIGO (Cloud Run, privado): recebe um PDF e devolve o mesmo
# PDF com a camada de texto que o OCRmyPDF (Tesseract, português) reconheceu.
# Páginas que já têm texto ficam como estão (--skip-text). Só a biblioteca
# padrão do Python: nada de framework para dois caminhos.
#   GET  /saude -> 200 "ok"
#   POST /ocr   -> corpo = PDF (até 60 MB); 200 com o PDF, 422 se não abrir
import os
import subprocess
import tempfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

LIMITE = 60 * 1024 * 1024
TEMPO = int(os.environ.get("OCR_TEMPO", "280"))


class Servico(BaseHTTPRequestHandler):
    def _responder(self, codigo, corpo, tipo="text/plain; charset=utf-8"):
        self.send_response(codigo)
        self.send_header("Content-Type", tipo)
        self.send_header("Content-Length", str(len(corpo)))
        self.end_headers()
        self.wfile.write(corpo)

    def do_GET(self):
        if self.path == "/saude":
            return self._responder(200, b"ok")
        self._responder(404, b"nao encontrado")

    def do_POST(self):
        if self.path != "/ocr":
            return self._responder(404, b"nao encontrado")
        tamanho = int(self.headers.get("Content-Length") or 0)
        if tamanho <= 0 or tamanho > LIMITE:
            return self._responder(413, b"PDF vazio ou maior que 60 MB")
        with tempfile.TemporaryDirectory() as d:
            entrada, saida = os.path.join(d, "e.pdf"), os.path.join(d, "s.pdf")
            with open(entrada, "wb") as f:
                f.write(self.rfile.read(tamanho))
            try:
                r = subprocess.run(
                    ["ocrmypdf", "--skip-text", "-l", "por", "--output-type", "pdf",
                     "--optimize", "1", "--jobs", "2", "--quiet", entrada, saida],
                    capture_output=True, timeout=TEMPO,
                )
            except subprocess.TimeoutExpired:
                return self._responder(504, b"OCR demorou demais")
            if r.returncode != 0 or not os.path.exists(saida):
                # 2 = PDF que não abre; 8 = protegido por senha; demais = falha do motor.
                codigo = 422 if r.returncode in (2, 8) else 500
                return self._responder(codigo, r.stderr[-2000:] or b"falhou")
            with open(saida, "rb") as f:
                self._responder(200, f.read(), "application/pdf")

    def log_message(self, *args):  # sem o conteúdo de cada pedido no log
        pass


if __name__ == "__main__":
    ThreadingHTTPServer(("", int(os.environ.get("PORT", "8080"))), Servico).serve_forever()
