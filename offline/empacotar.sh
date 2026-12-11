#!/usr/bin/env bash
# Gera os pacotes da versão offline (Windows e macOS) em ./pacotes-offline.
# Requer: build feito por este script, acesso a nodejs.org para baixar o Node portátil.
set -euo pipefail
cd "$(dirname "$0")/.."
NODE_VER="${NODE_VER:-v22.23.5}"
SAIDA="$PWD/pacotes-offline"
TMP="$(mktemp -d)"
rm -rf "$SAIDA" && mkdir -p "$SAIDA"

echo "> Build"
rm -rf .next && BUILD_STANDALONE=1 npx next build >/dev/null

echo "> Aplicação"
APP="$TMP/app"
cp -r .next/standalone "$APP"
mkdir -p "$APP/.next" && cp -r .next/static "$APP/.next/static"
cp -r public "$APP/public"
cp -r drizzle "$APP/drizzle"
rm -rf "$APP/node_modules/@electric-sql/pglite" && mkdir -p "$APP/node_modules/@electric-sql" && cp -r node_modules/@electric-sql/pglite "$APP/node_modules/@electric-sql/pglite"
rm -f "$APP/.env" "$APP"/.env.*
npx esbuild offline/preparar.mts --bundle --platform=node --format=esm --target=node22 \
  --external:@electric-sql/pglite --tsconfig=tsconfig.json --outfile="$APP/preparar.mjs" \
  --banner:js="import { createRequire } from 'module'; const require = createRequire(import.meta.url);" >/dev/null
cp offline/iniciar.mjs "$APP/iniciar.mjs"

montar() { # $1=nome do pacote $2=plataforma node $3=ext
  local NOME="$1" PLAT="$2" EXT="$3" RAIZ="$TMP/$1"
  mkdir -p "$RAIZ"
  cp -r "$APP" "$RAIZ/app"
  cp offline/LEIA-ME.txt "$RAIZ/LEIA-ME.txt"
  local ARQ="node-$NODE_VER-$PLAT.$EXT"
  curl -fsSL "https://nodejs.org/dist/$NODE_VER/$ARQ" -o "$TMP/$ARQ"
  if [ "$EXT" = zip ]; then
    unzip -q "$TMP/$ARQ" -d "$TMP/n-$PLAT" && mkdir -p "$RAIZ/node" && cp "$TMP/n-$PLAT/node-$NODE_VER-$PLAT/node.exe" "$RAIZ/node/node.exe"
    printf '@echo off\r\ntitle 3L Amazon Solar Intelligence (offline)\r\ncd /d "%%~dp0"\r\n"%%~dp0node\\node.exe" "%%~dp0app\\iniciar.mjs"\r\npause\r\n' > "$RAIZ/Iniciar.bat"
  else
    tar -xzf "$TMP/$ARQ" -C "$TMP" && mkdir -p "$RAIZ/node" && cp "$TMP/node-$NODE_VER-$PLAT/bin/node" "$RAIZ/node/node"
    printf '#!/bin/bash\ncd "$(dirname "$0")"\nxattr -dr com.apple.quarantine . 2>/dev/null\n./node/node app/iniciar.mjs\n' > "$RAIZ/Iniciar.command"
    chmod +x "$RAIZ/Iniciar.command" "$RAIZ/node/node"
  fi
  (cd "$TMP" && zip -qry "$SAIDA/$NOME.zip" "$NOME")
  echo "> $SAIDA/$NOME.zip ($(du -h "$SAIDA/$NOME.zip" | cut -f1))"
}
montar "3L-Solar-Offline-Windows" win-x64 zip
montar "3L-Solar-Offline-Mac-AppleSilicon" darwin-arm64 tar.gz
montar "3L-Solar-Offline-Mac-Intel" darwin-x64 tar.gz
rm -rf "$TMP"
