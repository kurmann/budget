#!/bin/zsh
# Build a signed, distributable app. Publication is a separate release step.
set -euo pipefail
cd "${0:A:h:h}"
export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer
: "${BUDGET_SUPABASE_URL:?Cloud-Konfiguration fehlt}"
: "${BUDGET_SUPABASE_PUBLIC_KEY:?Öffentlicher Schlüssel fehlt}"
: "${BUDGET_PROJECT_ID:?Projektkennung fehlt}"
scripts/signing-identity.sh ensure
npm run build
mkdir -p build/Web
rsync -a --delete dist/ build/Web/
xcodegen generate --quiet
xcodebuild -project Finanzwerkstatt.xcodeproj -scheme Finanzwerkstatt -configuration Release -destination 'platform=macOS' -derivedDataPath build/native build >build/release.log 2>&1
swift build -c release --product finanzwerkstatt >build/release-cli.log 2>&1
app="$PWD/build/native/Build/Products/Release/Finanzwerkstatt.app"
mkdir -p "$app/Contents/Helpers"
cp .build/release/finanzwerkstatt "$app/Contents/Helpers/finanzwerkstatt"
codesign --force --sign 'Kurmann Local Code Signing' "$app/Contents/Helpers/finanzwerkstatt"
codesign --force --sign 'Kurmann Local Code Signing' "$app"
codesign --verify --deep --strict "$app"
scripts/signing-identity.sh check "$app"
function verifyMetadata() {
  [[ "$(plutil -extract "$1" raw "$app/Contents/Info.plist")" == "$2" ]] || { print -u2 "Fehler bei $1"; exit 1; }
}
verifyMetadata CFBundleIdentifier swiss.kurmann.Finanzwerkstatt
verifyMetadata CFBundleShortVersionString "$(node -p 'require("./package.json").version')"
verifyMetadata CFBundleVersion "$(awk -F"'" '/CURRENT_PROJECT_VERSION:/ {print $2; exit}' project.yml)"
verifyMetadata KurmannBuildKind release
"$app/Contents/Helpers/finanzwerkstatt" --help
print "$app"
