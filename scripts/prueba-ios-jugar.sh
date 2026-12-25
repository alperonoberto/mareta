#!/usr/bin/env bash
# Juega el tutorial en el simulador que ha dejado abierto prueba-ios.sh
set -euo pipefail
command -v xcodegen >/dev/null || brew install xcodegen >/dev/null
SIM=$(xcrun simctl list devices booted -j | python3 -c "import json,sys; print([x['udid'] for r in json.load(sys.stdin)['devices'].values() for x in r][0])")
rm -rf /tmp/mareta-ios; mkdir -p /tmp/mareta-ios capturas
xcrun simctl uninstall "$SIM" io.github.alperonoberto.mareta || true
xcrun simctl install "$SIM" build/Build/Products/Debug-iphonesimulator/App.app
(cd tests/ios && xcodegen generate --quiet)
xcodebuild test -project tests/ios/Prueba.xcodeproj -scheme JuegoUITests -destination "id=$SIM" -derivedDataPath build-prueba -collect-test-diagnostics never > /tmp/prueba.log 2>&1 &
PRUEBA=$!; limite=$((SECONDS + 900)); ok=0
while kill -0 $PRUEBA 2>/dev/null && [ $SECONDS -lt $limite ]; do sleep 5; done
if kill -0 $PRUEBA 2>/dev/null; then
  # Se ha colgado: antes de cortarla, anota si está parada la prueba, el simulador o el juego
  echo "error: la prueba lleva 15 minutos sin terminar"
  top -l 2 -n 12 -o cpu -stats pid,command,cpu,mem | tail -13 || true
  for p in $(pgrep -f 'App.app/App|WebKit.WebContent' | head -4); do echo "--- Proceso $p"; sample "$p" 2 2>/dev/null | grep -A25 'Call graph' | cut -c1-180 || true; done
  xcrun simctl io "$SIM" screenshot /tmp/mareta-ios/fallo-colgada.png & FOTO=$!; sleep 15; kill $FOTO 2>/dev/null || true
  kill -INT $PRUEBA; sleep 10; kill -9 $PRUEBA 2>/dev/null || true; wait $PRUEBA 2>/dev/null || true; ok=1
else wait $PRUEBA || ok=$?; fi
cp /tmp/mareta-ios/*.png capturas/ 2>/dev/null || true
grep -aE "error:|Test Case|\*\* TEST" /tmp/prueba.log | cut -c1-400 || tail -40 /tmp/prueba.log
[ $ok = 0 ] || { echo "--- Últimos pasos"; grep -aE "^ +t = " /tmp/prueba.log | cut -c1-220 | tail -60; } || true
[ -f /tmp/mareta-ios/fallo.txt ] && { echo "--- En pantalla al fallar"; grep -aE "label:|Button|StaticText" /tmp/mareta-ios/fallo.txt | cut -c1-200 | head -90; } || true
exit $ok
