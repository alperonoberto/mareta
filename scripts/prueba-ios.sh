#!/usr/bin/env bash
# Instala la app en un simulador de iPhone, la abre y guarda una captura.
set -euo pipefail
ID=io.github.alperonoberto.mareta
mkdir -p capturas
SIM=$(xcrun simctl list devices available -j | python3 -c "import json,sys; d=json.load(sys.stdin)['devices']; print([x['udid'] for r in sorted(d) if 'iOS' in r for x in d[r] if x['name'].startswith('iPhone')][-1])")
xcrun simctl boot "$SIM"; xcrun simctl bootstatus "$SIM" -b
xcrun simctl install "$SIM" build/Build/Products/Debug-iphonesimulator/App.app
xcrun simctl launch --console-pty "$SIM" "$ID" > capturas/registro.txt 2>&1 & sleep 60; grep -a 'Sombras' capturas/registro.txt || true
xcrun simctl io "$SIM" screenshot capturas/1-portada.png
xcrun simctl spawn "$SIM" launchctl list | grep "$ID" || { echo 'La app se ha cerrado'; exit 1; }
