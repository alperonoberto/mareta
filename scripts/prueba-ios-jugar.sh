#!/usr/bin/env bash
# Juega el tutorial en el simulador que ha dejado abierto prueba-ios.sh
set -euo pipefail
command -v xcodegen >/dev/null || brew install xcodegen >/dev/null
SIM=$(xcrun simctl list devices booted -j | python3 -c "import json,sys; print([x['udid'] for r in json.load(sys.stdin)['devices'].values() for x in r][0])")
rm -rf /tmp/mareta-ios; mkdir -p /tmp/mareta-ios capturas
xcrun simctl uninstall "$SIM" io.github.alperonoberto.mareta || true
xcrun simctl install "$SIM" build/Build/Products/Debug-iphonesimulator/App.app
(cd tests/ios && xcodegen generate --quiet)
ok=0; xcodebuild test -project tests/ios/Prueba.xcodeproj -scheme JuegoUITests -destination "id=$SIM" -derivedDataPath build-prueba > /tmp/prueba.log 2>&1 || ok=$?
cp /tmp/mareta-ios/*.png capturas/ 2>/dev/null || true
grep -aE "error:|Test Case|\*\* TEST" /tmp/prueba.log | cut -c1-400 || tail -40 /tmp/prueba.log
[ -f /tmp/mareta-ios/fallo.txt ] && { echo "--- En pantalla al fallar"; grep -aE "label:|Button|StaticText" /tmp/mareta-ios/fallo.txt | cut -c1-200 | head -90; } || true
exit $ok
