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
cp -R Sources/DotDesktop/Focus "$app/Contents/Resources/"
cp -R Sources/DotDesktop/Spaces "$app/Contents/Resources/"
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
check=$(mktemp -d "$PWD/dist/verify.XXXXXX")
ditto -x -k "dist/$name.app.zip" "$check"
unpacked="$check/$name.app"
codesign --verify --strict "$unpacked"
test "$(lipo -archs "$unpacked/Contents/MacOS/DotDesktop")" = arm64
for resource in DotFocusMode.js DotFocusMode.css; do
    cmp "Sources/DotDesktop/Focus/$resource" "$unpacked/Contents/Resources/Focus/$resource"
done
for resource in index.html app.js core.js review.js diff.js style.css; do
    cmp "Sources/DotDesktop/Spaces/$resource" "$unpacked/Contents/Resources/Spaces/$resource"
done
