#!/usr/bin/env bash
# Baixa do acervo ctresb/leis só as pastas que o SIGO indexa, na versão fixada em
# ACERVO (commit), sem pastas de auditoria nem arquivos-fonte (docs/LEGISLACAO.md).
#   servicos/legislacao/baixar_acervo.sh DESTINO
# Não executa nenhum script do acervo: só lê os Markdown.
set -euo pipefail
AQUI="$(cd "$(dirname "$0")" && pwd)"
DEST="$1"
COMMIT="$(grep -v '^#' "$AQUI/ACERVO" | head -1 | tr -d '[:space:]')"
[ -d "$DEST/.git" ] || git clone --quiet --filter=blob:none --no-checkout https://github.com/ctresb/leis.git "$DEST"
git -C "$DEST" sparse-checkout set --no-cone $(sed 's/#.*//' "$AQUI/PASTAS" | grep -v '^\s*$' | sed 's|^|/|') '!/**/_*'
git -C "$DEST" -c advice.detachedHead=false checkout --quiet "$COMMIT"
echo "Acervo em $COMMIT: $(find "$DEST" -name '*.md' -not -path '*/.git/*' | wc -l) arquivos"
