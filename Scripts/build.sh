#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
name=${DOT_NAME:-Dot Desktop}
if [[ "$name" == *[/:]* || "$name" == .* || "$name" == *$'\n'* ]]; then
    echo "Invalid application name" >&2
    exit 1
fi
swift build -c release --arch arm64 --jobs 2
bin=$(swift build -c release --arch arm64 --show-bin-path)
mkdir -p dist
stage=$(mktemp -d "$PWD/dist/build.XXXXXX")
app="$stage/$name.app"
mkdir -p "$app/Contents/"{MacOS,Resources}
cp "$bin/DotDesktop" "$app/Contents/MacOS/"
cp Resources/Info.plist "$app/Contents/"
for key in CFBundleName CFBundleDisplayName; do
    plutil -replace "$key" -string "$name" "$app/Contents/Info.plist"
done
mkdir "$stage/Dot.iconset"
swift Scripts/Icon.swift "$stage/Dot.iconset"
iconutil -c icns "$stage/Dot.iconset" -o "$app/Contents/Resources/Dot.icns"
plutil -lint "$app/Contents/Info.plist"
test "$(lipo -archs "$app/Contents/MacOS/DotDesktop")" = arm64
codesign --force --sign - "$app"
codesign --verify --strict "$app"
ditto -c -k --keepParent "$app" "dist/$name.app.zip"
echo "$app"
