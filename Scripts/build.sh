#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
swift build -c release --arch arm64
bin=$(swift build -c release --arch arm64 --show-bin-path)
mkdir -p dist
stage=$(mktemp -d "$PWD/dist/build.XXXXXX")
app="$stage/Dot Desktop.app"
mkdir -p "$app/Contents/"{MacOS,Resources}
cp "$bin/DotDesktop" "$app/Contents/MacOS/"
cp Resources/Info.plist "$app/Contents/"
plutil -lint "$app/Contents/Info.plist"
test "$(lipo -archs "$app/Contents/MacOS/DotDesktop")" = arm64
codesign --force --sign - "$app"
codesign --verify --strict "$app"
ditto -c -k --keepParent "$app" "dist/Dot Desktop.app.zip"
echo "$app"
