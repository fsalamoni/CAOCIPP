# Revisão de ortografia e gramática do SIGO: LanguageTool (LGPL) no próprio
# projeto, sem mandar texto a terceiros (docs/SERVICOS_DOCUMENTOS.md).
FROM eclipse-temurin:21-jre
ARG LT_VERSAO=6.6
RUN apt-get update && apt-get install -y --no-install-recommends unzip curl \
 && curl -fsSL -o /tmp/lt.zip "https://languagetool.org/download/LanguageTool-${LT_VERSAO}.zip" \
 && unzip -q /tmp/lt.zip -d /opt && mv /opt/LanguageTool-${LT_VERSAO} /opt/lt && rm /tmp/lt.zip \
 && apt-get purge -y unzip curl && apt-get autoremove -y && rm -rf /var/lib/apt/lists/*
USER nobody
ENV PORT=8080
# --public: escuta fora do localhost (o Cloud Run exige); quem chega já passou pelo IAM do serviço.
CMD ["sh", "-c", "exec java -Xms256m -Xmx1200m -cp /opt/lt/languagetool-server.jar org.languagetool.server.HTTPServer --port $PORT --public"]
