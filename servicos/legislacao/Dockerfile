# Legislação do SIGO: busca por artigo, leitura e conferência de citações num
# índice SQLite montado no CI (indexar.py) a partir de uma versão fixa do acervo
# ctresb/leis (docs/LEGISLACAO.md). Só a biblioteca padrão do Python.
FROM mirror.gcr.io/library/python:3.12-slim
# --chmod também vale para a pasta criada: 644 a deixaria sem acesso para nobody.
COPY --chmod=755 dados/legislacao.sqlite /dados/legislacao.sqlite
COPY servidor.py /app/servidor.py
USER nobody
ENV PORT=8080 HOME=/tmp INDICE=/dados/legislacao.sqlite
CMD ["python3", "-I", "/app/servidor.py"]
