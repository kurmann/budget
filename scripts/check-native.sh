#!/bin/zsh -f
set -euo pipefail
cd "${0:A:h:h}"
app="${1:-build/native/Build/Products/Release/Finanzwerkstatt.app}"
codesign --verify --deep --strict "$app"
node tools/check-native-mcp.mjs "$app/Contents/Helpers/finanzwerkstatt"
mkdir -p build/photo-check/{Helpers,Resources}
cp "$app"/Contents/Resources/Finance.{js,html} build/photo-check/Resources/
swiftc Sources/FinanzwerkstattCLI/{Engine,Photo}.swift tools/check-native-photo.swift -o build/photo-check/Helpers/photo
node tools/make-native-fixture.mjs | build/photo-check/Helpers/photo
