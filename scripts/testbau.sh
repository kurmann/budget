#!/bin/zsh
set -euo pipefail
cd "${0:A:h:h}"
export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer
scripts/signing-identity.sh check
npm run build
mkdir -p build/Web
cp -R dist/. build/Web/
xcodegen generate --quiet
stamp=$(date +%m%d.%H%M)
xcodebuild -project Finanzwerkstatt.xcodeproj -scheme Finanzwerkstatt -configuration Debug -destination 'platform=macOS' -derivedDataPath build/native CURRENT_PROJECT_VERSION="$stamp" build > build/native-build.log 2>&1
app="$PWD/build/native/Build/Products/Debug/Finanzwerkstatt.app"
# Static Web assets stay embedded; no local web server or Node runtime is required.
swift build --product finanzwerkstatt > build/cli-build.log 2>&1
scripts/mcp-resources.sh "$app/Contents/Resources"
mkdir -p "$app/Contents/Helpers"
cp .build/debug/finanzwerkstatt "$app/Contents/Helpers/finanzwerkstatt"
codesign --force --sign 'Kurmann Local Code Signing' "$app/Contents/Helpers/finanzwerkstatt"
codesign --force --sign 'Kurmann Local Code Signing' "$app"
codesign --verify --deep --strict "$app"
scripts/signing-identity.sh check "$app"
print "$app"
if [[ "${1:-}" != --keep ]]; then
  mkdir -p .local/probe
  open -n "$app" --args --work "$PWD/.local/probe"
fi
