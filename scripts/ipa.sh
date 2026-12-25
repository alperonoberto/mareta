#!/usr/bin/env bash
# Compila la app para iPhone y iPad reales y la deja en mareta.ipa, SIN firmar: la firma quien la instala, con su Apple ID.
set -euo pipefail
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Release -sdk iphoneos -destination 'generic/platform=iOS' -derivedDataPath build-ipa CODE_SIGNING_ALLOWED=NO -quiet build
APP=build-ipa/Build/Products/Release-iphoneos/App.app
rm -rf Payload mareta.ipa; mkdir Payload; cp -R "$APP" Payload/; zip -qry mareta.ipa Payload; rm -rf Payload
echo "Arquitectura: $(lipo -archs "$APP/App")"; for k in CFBundleIdentifier CFBundleShortVersionString CFBundleVersion MinimumOSVersion; do echo "$k: $(plutil -extract $k raw "$APP/Info.plist")"; done
ls "$APP" "$APP/Frameworks" 2>/dev/null || true
test -f "$APP/public/index.html"; [ "$(lipo -archs "$APP/App")" = arm64 ]
# cada biblioteca que pide la app tiene que ir dentro
for f in $(otool -L "$APP/App" | grep -o '@rpath/[^ ]*\.framework/[^ ]*' | sed 's|@rpath/||'); do test -f "$APP/Frameworks/$f" || { echo "Falta $f"; exit 1; }; done
ls -lh mareta.ipa
