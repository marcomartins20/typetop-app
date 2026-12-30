#!/bin/bash
set -eu
cd "$(dirname "$0")"
npm ci --omit=dev --ignore-scripts
node --test test-*.cjs
mkdir -p ../work
curl -fL https://github.com/electron/electron/releases/download/v45.8.2/electron-v45.8.2-darwin-arm64.zip -o ../work/arm64.zip
python3 build-mac.py ../work/arm64.zip ../work/typetop-0.6.1-arm64.zip

test "$(uname -m)" = arm64
cd ../work
stage="$(mktemp -d)"
trap 'rm -rf "$stage"' EXIT
unzip -q typetop-0.6.1-arm64.zip -d "$stage"
mkdir "$stage/disk"
app="$stage/disk/typetop.app"
mv "$stage/typetop-0.6.1-arm64/typetop.app" "$app"
cp "$stage/typetop-0.6.1-arm64/"LICENSE* "$app/Contents/Resources/"
ln -s /Applications "$stage/disk/Applications"
test "$(lipo -archs "$app/Contents/MacOS/Electron")" = arm64
codesign --force --deep --sign - "$app"
codesign --verify --deep --strict --verbose=2 "$app"
dmg="$PWD/typetop-0.6.1-Apple-Silicon.dmg"
hdiutil create -ov -volname typetop -fs HFS+ -srcfolder "$stage/disk" -format UDZO "$dmg"
hdiutil verify "$dmg"
hdiutil attach -readonly -nobrowse -mountpoint "$stage/mount" "$dmg"
test "$(readlink "$stage/mount/Applications")" = /Applications
ditto "$stage/mount/typetop.app" "$stage/typetop.app"
hdiutil detach "$stage/mount"
codesign --verify --deep --strict "$stage/typetop.app"
if [ "$GITHUB_ACTIONS" = true ]; then
  for attempt in 1 2; do
    "$stage/typetop.app/Contents/MacOS/Electron" --remote-debugging-address=127.0.0.1 --remote-debugging-port=9222 &
    pid=$!
    node ../app/check-mac.mjs
    kill "$pid"
    wait "$pid" || true
    sleep 2
  done
fi
shasum -a 256 "$dmg"
