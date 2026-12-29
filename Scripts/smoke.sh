#!/bin/bash
# Only run on a clean macOS runner. No sign-in or page inspection.
set -euo pipefail
cd "$(dirname "$0")/.."
stage=$(mktemp -d "$PWD/dist/check.XXXXXX")
ditto -x -k "dist/Dot Desktop.app.zip" "$stage"
app="$stage/Dot Desktop.app"
codesign --verify --strict "$app"
test -s "$app/Contents/Resources/Dot.icns"
if pgrep -x DotDesktop >/dev/null; then exit 1; fi
open -n "$app"
sleep 6
pid=$(pgrep -x DotDesktop)
test -n "$pid"
kill -TERM "$pid"
echo "Packaged DotDesktop process survived launch"
