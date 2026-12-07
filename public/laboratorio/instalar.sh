#!/bin/sh
# Instalador do Conector de PC do SIGO para Linux e macOS (docs/LABORATORIO.md 6.48; tools/conector-pc/README.md).
# Não precisa de administrador: tudo fica na pasta da pessoa. Uso (o SIGO mostra a linha pronta em Meus computadores):
#   curl -fsSL https://SITE/laboratorio/instalar.sh | sh -s -- --site https://SITE --codigo ABCD2345 --servidor URL
#   sh instalar.sh --pastas      (só autorizar outra pasta)       sh instalar.sh --remover   (tirar do computador)
#   --pasta CAMINHO e --sim respondem sem perguntar (testes e TI).
# O que faz: usa o Node.js do computador (22+) ou baixa um Node.js portátil oficial, conferido pelo SHA-256; baixa o
# conector do site do SIGO; pareia com o código; pergunta a pasta de trabalho; liga o conector ao entrar na sessão.
set -eu

NODE_VER=24.23.0
SITE=""; CODIGO=""; SERVIDOR=""; MODO=instalar; PASTA=""; SIM=""
while [ $# -gt 0 ]; do
  case "$1" in
    --site) SITE="$2"; shift 2 ;;
    --codigo) CODIGO="$2"; shift 2 ;;
    --servidor) SERVIDOR="$2"; shift 2 ;;
    --pasta) PASTA="$2"; shift 2 ;;
    --pastas) MODO=pastas; shift ;;
    --sim) SIM=1; shift ;;
    --remover) MODO=remover; shift ;;
    *) echo "Opção desconhecida: $1"; exit 1 ;;
  esac
done

SO=$(uname -s)
if [ "$SO" = Darwin ]; then DIR="$HOME/Library/Application Support/SIGO Conector"; else DIR="${XDG_DATA_HOME:-$HOME/.local/share}/sigo-conector"; fi
AGENTE="$HOME/Library/LaunchAgents/br.sigo.conector.plist"
UNIDADE="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user/sigo-conector.service"
AUTOSTART="${XDG_CONFIG_HOME:-$HOME/.config}/autostart/sigo-conector.desktop"
diz() { printf '\n==> %s\n' "$1"; }
falha() { printf '\nNão deu certo: %s\n' "$1" >&2; exit 1; }
# Lê do teclado mesmo quando o script chega pelo "curl | sh".
pergunta() { R=""; if (exec < /dev/tty) 2>/dev/null; then printf '%s' "$1" > /dev/tty; read -r R < /dev/tty || R=""; fi; }

parar() {
  if [ "$SO" = Darwin ]; then launchctl unload "$AGENTE" 2>/dev/null || true
  elif command -v systemctl >/dev/null 2>&1 && systemctl --user stop sigo-conector 2>/dev/null; then :; fi
  if [ -f "$DIR/conector.pid" ]; then kill "$(cat "$DIR/conector.pid")" 2>/dev/null || true; rm -f "$DIR/conector.pid"; fi
  pkill -f "$DIR/conector-pc.mjs" 2>/dev/null || true
}

if [ "$MODO" = remover ]; then
  diz "Tirando o Conector do SIGO deste computador"
  parar
  if [ "$SO" != Darwin ] && command -v systemctl >/dev/null 2>&1; then systemctl --user disable sigo-conector 2>/dev/null || true; fi
  rm -f "$AGENTE" "$UNIDADE" "$AUTOSTART"
  rm -rf "$DIR" "$HOME/.sigo-conector"
  echo "Pronto. Revogue também o computador no SIGO (Laboratório › Automação › Meus computadores)."
  exit 0
fi

NODE="$DIR/node/bin/node"
CONECTOR="$DIR/conector-pc.mjs"

escolher_pasta() {
  if [ -n "$PASTA" ]; then R="$PASTA"; PASTA=""; return; fi
  R=""
  if [ "$SO" = Darwin ]; then
    R=$(osascript -e 'try' -e 'POSIX path of (choose folder with prompt "Escolha a pasta de trabalho que o Conector do SIGO pode usar")' -e 'end try' 2>/dev/null || true)
  elif command -v zenity >/dev/null 2>&1 && [ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ]; then
    R=$(zenity --file-selection --directory --title="Pasta de trabalho do Conector do SIGO" 2>/dev/null || true)
  else
    pergunta "Caminho da pasta de trabalho (Enter para pular): "
  fi
}

autorizar_pastas() {
  diz "Pasta de trabalho"
  echo "O conector só lê e mexe nas pastas que você autorizar aqui (para as pastas da rede do acervo, autorize a mesma pasta"
  echo "que o administrador cadastrou no SIGO)."
  # Pastas da rede que o SIGO deu a este computador: pergunta uma a uma.
  "$NODE" "$CONECTOR" pastas pedidas 2>/dev/null > "$DIR/pedidas.txt" || true
  while IFS= read -r P; do
    [ -z "$P" ] && continue
    if [ -n "$SIM" ]; then R=s; else pergunta "O SIGO pediu para este computador ler a pasta $P. Autorizar? (s/N) "; fi
    case "$R" in s|S|sim|Sim) "$NODE" "$CONECTOR" pastas adicionar "$P" || echo "Não deu para autorizar $P." ;; esac
  done < "$DIR/pedidas.txt"
  rm -f "$DIR/pedidas.txt"
  while :; do
    escolher_pasta
    [ -z "$R" ] && break
    "$NODE" "$CONECTOR" pastas adicionar "$R" || echo "Essa pasta não foi aceita; escolha outra."
    pergunta "Autorizar mais uma pasta? (s/N) "
    case "$R" in s|S|sim|Sim) ;; *) break ;; esac
  done
}

if [ "$MODO" = pastas ]; then
  [ -x "$NODE" ] || NODE=$(command -v node || true)
  [ -f "$CONECTOR" ] || falha "o conector não está instalado neste computador."
  autorizar_pastas
  exit 0
fi

[ -n "$SITE" ] && [ -n "$CODIGO" ] && [ -n "$SERVIDOR" ] || falha "faltam --site, --codigo e --servidor (copie a linha pronta em Meus computadores)."
mkdir -p "$DIR"

# 1) Node.js: o do computador (22+) ou o portátil oficial, conferido.
diz "Preparando o Node.js"
SISTEMA_NODE=$(command -v node || true)
if [ ! -x "$NODE" ] && [ -n "$SISTEMA_NODE" ] && "$SISTEMA_NODE" -e 'process.exit(+process.versions.node.split(".")[0] >= 22 ? 0 : 1)' 2>/dev/null; then
  mkdir -p "$DIR/node/bin"; ln -sf "$SISTEMA_NODE" "$NODE"; echo "Usando o Node.js já instalado ($SISTEMA_NODE)."
fi
if [ ! -x "$NODE" ]; then
  case "$SO-$(uname -m)" in
    Darwin-arm64) ARQ=darwin-arm64; SHA=fceeebf57c1f4f18aa6aa92114e60e3a55fa8a31210fffac52a2886b24a957c6 ;;
    Darwin-x86_64) ARQ=darwin-x64; SHA=fea7684ed898b204119a840a8283e7062eb61c5a185c1965996d2ebfc36ef666 ;;
    Linux-aarch64|Linux-arm64) ARQ=linux-arm64; SHA=bf65da170e4379961830989f2ae8e56cc537797ff836568da955ea66a267a7fd ;;
    Linux-x86_64) ARQ=linux-x64; SHA=87245483164e626bcc267117435d5642609c53df37a26cc51d9545cc9956b49a ;;
    *) falha "sistema sem Node.js portátil ($SO $(uname -m)); instale o Node.js 22+ e rode de novo." ;;
  esac
  PACOTE="$DIR/node.tar.gz"
  echo "Baixando o Node.js $NODE_VER portátil (cerca de 50 MB, uma vez só)..."
  curl -fSL --retry 3 -o "$PACOTE" "https://nodejs.org/dist/v$NODE_VER/node-v$NODE_VER-$ARQ.tar.gz" || falha "não deu para baixar o Node.js de nodejs.org (a rede pode bloquear; peça à TI ou instale o Node.js 22+)."
  if command -v sha256sum >/dev/null 2>&1; then CONTA=$(sha256sum "$PACOTE" | cut -d' ' -f1); else CONTA=$(shasum -a 256 "$PACOTE" | cut -d' ' -f1); fi
  [ "$CONTA" = "$SHA" ] || { rm -f "$PACOTE"; falha "o Node.js baixado não confere (SHA-256); nada foi instalado."; }
  rm -rf "$DIR/node"; mkdir -p "$DIR/node"
  tar -xzf "$PACOTE" -C "$DIR/node" --strip-components 1
  rm -f "$PACOTE"
fi

# 2) O conector, do site do SIGO.
diz "Baixando o conector do SIGO"
curl -fsSL --retry 3 -o "$CONECTOR.novo" "$SITE/laboratorio/conector-pc.mjs" || falha "não deu para baixar o conector de $SITE."
mv "$CONECTOR.novo" "$CONECTOR"
curl -fsSL --retry 3 -o "$DIR/instalar.sh" "$SITE/laboratorio/instalar.sh" || true
printf '%s\n' "$SITE" > "$DIR/site"

# 3) Pareamento.
diz "Pareando com o SIGO"
parar
"$NODE" "$CONECTOR" parear "$CODIGO" --servidor "$SERVIDOR" || falha "o pareamento não deu certo. Se o código venceu, gere outro em Meus computadores e rode a mesma linha de novo."

# 4) Pastas.
autorizar_pastas

# 5) Ligar agora e ao entrar na sessão. O iniciar.sh atualiza o conector e, se cair, volta em 30 s (para se o computador for revogado).
cat > "$DIR/iniciar.sh" <<'FIM'
#!/bin/sh
DIR=$(cd "$(dirname "$0")" && pwd)
echo $$ > "$DIR/conector.pid"
while :; do
  if [ -f "$DIR/site" ] && curl -fsSL --max-time 60 -o "$DIR/conector-pc.mjs.novo" "$(cat "$DIR/site")/laboratorio/conector-pc.mjs" 2>/dev/null && [ -s "$DIR/conector-pc.mjs.novo" ]; then
    mv "$DIR/conector-pc.mjs.novo" "$DIR/conector-pc.mjs"
  fi
  "$DIR/node/bin/node" "$DIR/conector-pc.mjs" >> "$DIR/conector.log" 2>&1
  [ $? -eq 2 ] && exit 0
  sleep 30
done
FIM
chmod +x "$DIR/iniciar.sh"

diz "Ligando o conector"
if [ "$SO" = Darwin ]; then
  mkdir -p "$(dirname "$AGENTE")"
  cat > "$AGENTE" <<FIM
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>br.sigo.conector</string>
  <key>ProgramArguments</key><array><string>/bin/sh</string><string>$DIR/iniciar.sh</string></array>
  <key>RunAtLoad</key><true/>
</dict></plist>
FIM
  launchctl load "$AGENTE"
elif command -v systemctl >/dev/null 2>&1 && systemctl --user show-environment >/dev/null 2>&1; then
  mkdir -p "$(dirname "$UNIDADE")"
  cat > "$UNIDADE" <<FIM
[Unit]
Description=Conector de PC do SIGO
After=network-online.target
[Service]
ExecStart=/bin/sh "$DIR/iniciar.sh"
[Install]
WantedBy=default.target
FIM
  systemctl --user daemon-reload
  systemctl --user enable --now sigo-conector
else
  mkdir -p "$(dirname "$AUTOSTART")"
  printf '[Desktop Entry]\nType=Application\nName=Conector do SIGO\nExec=/bin/sh "%s/iniciar.sh"\nX-GNOME-Autostart-enabled=true\nNoDisplay=true\n' "$DIR" > "$AUTOSTART"
  nohup /bin/sh "$DIR/iniciar.sh" > /dev/null 2>&1 &
fi

diz "Pronto"
echo "O Conector do SIGO está ligado e volta sozinho quando você entrar no computador. Ele aparece em"
echo "Laboratório › Automação › Meus computadores em alguns segundos."
echo "Autorizar outra pasta: sh \"$DIR/instalar.sh\" --pastas      Tirar do computador: sh \"$DIR/instalar.sh\" --remover"
