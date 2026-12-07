# IA local do SIGO (Cloud Run, privado): dois modelos pequenos que rodam no
# próprio projeto, sem mandar texto a provedor de IA (docs/SERVICOS_DOCUMENTOS.md).
#   POST /nomes   {"texto": "..."}                  -> {"entidades": [{"tipo","texto","inicio","fim"}]}
#       Reconhecimento de entidades em pt-BR (inples-tech/anonimato-ner-ptbr,
#       Apache-2.0): PESSOA, ORG, LOCAL, ENDERECO. Usado na pseudonimização.
#   POST /vetores {"textos": [...], "tipo": "query"|"passage"} -> {"vetores": [[384 números]]}
#       intfloat/multilingual-e5-small (MIT): média dos tokens, normalizada.
#   GET  /saude -> "ok"
import json
import os
import re
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer

MODELOS = os.environ.get("MODELOS", "/modelos")
LIMITE_TEXTO = 200_000
LIMITE_TEXTOS = 64
JANELA = 510  # tokens por pedaço (mais [CLS] e [SEP])
# Memória: 32 trechos de 512 tokens numa só passada chegam a 1,9 GiB, e 4 pedidos
# juntos estouravam os 2 GiB do Cloud Run (instância morta, HTTP 503). Por isso:
# lotes internos de 8, sem a reserva de memória do onnxruntime e um modelo rodando
# por vez (com 2 CPUs, rodar em paralelo não ganha tempo).
LOTE = 8
_TRAVA = threading.Lock()
_opcoes = ort.SessionOptions()
_opcoes.intra_op_num_threads = int(os.environ.get("THREADS", "2"))
_opcoes.enable_cpu_mem_arena = False


def _carregar(pasta):
    tok = Tokenizer.from_file(os.path.join(MODELOS, pasta, "tokenizer.json"))
    sessao = ort.InferenceSession(os.path.join(MODELOS, pasta, "model.onnx"), _opcoes, providers=["CPUExecutionProvider"])
    return tok, sessao, {i.name for i in sessao.get_inputs()}


NER_TOK, NER, NER_ENTRADAS = _carregar("ner")
with open(os.path.join(MODELOS, "ner", "config.json"), encoding="utf-8") as f:
    ROTULOS = {int(k): v for k, v in json.load(f)["id2label"].items()}
E5_TOK, E5, E5_ENTRADAS = _carregar("e5")
E5_TOK.enable_truncation(512)
E5_TOK.enable_padding()


def _entradas(nomes, ids, mascara):
    d = {"input_ids": ids, "attention_mask": mascara}
    if "token_type_ids" in nomes:
        d["token_type_ids"] = np.zeros_like(ids)
    return d


def entidades(texto):
    """Entidades com a posição no texto original (BIO juntado por palavra)."""
    enc = NER_TOK.encode(texto, add_special_tokens=False)
    cls, sep = NER_TOK.token_to_id("[CLS]"), NER_TOK.token_to_id("[SEP]")
    achadas = []
    for ini in range(0, len(enc.ids), JANELA):
        ids = [cls] + enc.ids[ini:ini + JANELA] + [sep]
        offs = enc.offsets[ini:ini + JANELA]
        arr = np.array([ids], dtype=np.int64)
        with _TRAVA:
            logits = NER.run(None, _entradas(NER_ENTRADAS, arr, np.ones_like(arr)))[0][0][1:-1]
        atual = None
        for (a, b), rot in zip(offs, (ROTULOS[int(i)] for i in logits.argmax(-1))):
            tipo = rot[2:] if rot != "O" else None
            continua = atual and tipo == atual["tipo"] and (rot.startswith("I-") or a == atual["fim"])
            if continua:
                atual["fim"] = b
            else:
                if atual:
                    achadas.append(atual)
                atual = {"tipo": tipo, "inicio": a, "fim": b} if tipo else None
        if atual:
            achadas.append(atual)
    # "Rua X, 1234": o modelo separa rua e número; junta os pedaços do mesmo endereço.
    juntas = []
    for e in achadas:
        ant = juntas[-1] if juntas else None
        if ant and e["tipo"] == ant["tipo"] == "ENDERECO" and re.fullmatch(r"[\s,]*(n[º°o.]*\s*)?", texto[ant["fim"]:e["inicio"]], re.I):
            ant["fim"] = e["fim"]
        else:
            juntas.append(e)
    for e in juntas:
        e["texto"] = texto[e["inicio"]:e["fim"]]
    return [e for e in juntas if e["texto"].strip()]


def vetores(textos, tipo):
    out = []
    for i in range(0, len(textos), LOTE):
        enc = E5_TOK.encode_batch([f"{tipo}: {t}" for t in textos[i:i + LOTE]])
        ids = np.array([e.ids for e in enc], dtype=np.int64)
        mascara = np.array([e.attention_mask for e in enc], dtype=np.int64)
        with _TRAVA:
            saida = E5.run(None, _entradas(E5_ENTRADAS, ids, mascara))[0]
        m = mascara[..., None].astype(np.float32)
        media = (saida * m).sum(1) / np.clip(m.sum(1), 1e-9, None)
        out += (media / np.linalg.norm(media, axis=1, keepdims=True)).astype(np.float64).round(6).tolist()
    return out


class Servico(BaseHTTPRequestHandler):
    def _json(self, codigo, obj):
        corpo = json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(codigo)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(corpo)))
        self.end_headers()
        self.wfile.write(corpo)

    def do_GET(self):
        self._json(200, "ok") if self.path == "/saude" else self._json(404, {"erro": "nao encontrado"})

    def do_POST(self):
        try:
            tamanho = int(self.headers.get("Content-Length") or 0)
            if tamanho <= 0 or tamanho > 4 * LIMITE_TEXTO:
                return self._json(413, {"erro": "pedido vazio ou grande demais"})
            dados = json.loads(self.rfile.read(tamanho))
            if self.path == "/nomes":
                texto = str(dados.get("texto", ""))[:LIMITE_TEXTO]
                return self._json(200, {"entidades": entidades(texto)})
            if self.path == "/vetores":
                textos = [str(t)[:8000] for t in (dados.get("textos") or [])][:LIMITE_TEXTOS]
                tipo = "query" if dados.get("tipo") == "query" else "passage"
                return self._json(200, {"vetores": vetores(textos, tipo) if textos else []})
            self._json(404, {"erro": "nao encontrado"})
        except (ValueError, TypeError):
            self._json(400, {"erro": "pedido invalido"})

    def log_message(self, *args):  # sem conteúdo no log
        pass


if __name__ == "__main__":
    ThreadingHTTPServer(("", int(os.environ.get("PORT", "8080"))), Servico).serve_forever()
