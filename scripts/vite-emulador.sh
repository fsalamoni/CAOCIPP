#!/bin/sh
# Sobe o site apontando para os emuladores (projeto demo-sigo), para os e2e de tela.
#   sh scripts/vite-emulador.sh &
export VITE_USE_EMULATORS=true
export VITE_FIREBASE_API_KEY=demo
export VITE_FIREBASE_AUTH_DOMAIN=demo-sigo.firebaseapp.com
export VITE_FIREBASE_PROJECT_ID=demo-sigo
export VITE_FIREBASE_STORAGE_BUCKET=demo-sigo.appspot.com
export VITE_FIREBASE_MESSAGING_SENDER_ID=1
export VITE_FIREBASE_APP_ID=1:1:web:1
exec npx vite --port 5173 --host 127.0.0.1
