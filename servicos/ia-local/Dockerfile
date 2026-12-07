# IA local do SIGO: nomes (NER pt-BR) e vetores (e5-small), em ONNX, sem GPU
# e sem mandar texto a provedor de IA (docs/SERVICOS_DOCUMENTOS.md).
FROM mirror.gcr.io/library/python:3.12-slim
RUN pip install --no-cache-dir onnxruntime==1.20.1 tokenizers==0.21.0 numpy==2.2.1
# Modelos fixados por versão (commit do Hugging Face). ADD de URL grava 600 de
# root; sem --chmod o usuário nobody não lê os modelos e o serviço não sobe.
ARG NER=https://huggingface.co/inples-tech/anonimato-ner-ptbr/resolve/e55b0a26470a8525387ad9172e1dab24c390e80b
ARG E5=https://huggingface.co/intfloat/multilingual-e5-small/resolve/614241f622f53c4eeff9890bdc4f31cfecc418b3/onnx
ADD --chmod=755 ${NER}/model.onnx ${NER}/tokenizer.json ${NER}/config.json ${NER}/LICENSE /modelos/ner/
ADD --chmod=755 ${E5}/model.onnx ${E5}/tokenizer.json /modelos/e5/
COPY servidor.py /app/servidor.py
USER nobody
ENV PORT=8080 HOME=/tmp
CMD ["python3", "/app/servidor.py"]
