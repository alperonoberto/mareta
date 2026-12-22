#!/usr/bin/env bash
# Instala la app en un simulador de iPhone, la abre dos veces y guarda capturas.
set -euo pipefail
ID=io.github.alperonoberto.mareta
mkdir -p capturas
SIM=$(xcrun simctl list devices available -j | python3 -c "import json,sys; d=json.load(sys.stdin)['devices']; print([x['udid'] for r in sorted(d) if 'iOS' in r for x in d[r] if x['name'].startswith('iPhone')][-1])")
xcrun simctl boot "$SIM"; xcrun simctl bootstatus "$SIM" -b
xcrun simctl install "$SIM" build/Build/Products/Debug-iphonesimulator/App.app
for n in 1 2 3; do
  xcrun simctl launch --console-pty --terminate-running-process "$SIM" "$ID" > "capturas/registro-$n.txt" 2>&1 &
  sleep 45
  xcrun simctl io "$SIM" screenshot "capturas/$n-portada.png"
  echo "--- apertura $n"; grep -aE '⚡️|WebGL|Sombras|Arranque' "capturas/registro-$n.txt" | cut -c1-400 | tail -25 || true
done
xcrun simctl spawn "$SIM" launchctl list | grep "$ID" || { echo 'La app se ha cerrado'; exit 1; }
if grep -aqE 'Sin WebGL 2|Arranque:' capturas/registro-*.txt; then echo 'El juego no ha arrancado bien'; exit 1; fi
