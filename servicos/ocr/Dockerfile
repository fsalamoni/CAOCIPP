# OCR do SIGO: OCRmyPDF + Tesseract em português (docs/SERVICOS_DOCUMENTOS.md).
FROM debian:bookworm-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends ocrmypdf tesseract-ocr-por python3 \
 && rm -rf /var/lib/apt/lists/*
COPY servidor.py /app/servidor.py
USER nobody
ENV PORT=8080 HOME=/tmp
CMD ["python3", "/app/servidor.py"]
