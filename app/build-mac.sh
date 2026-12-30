#!/bin/bash
set -eu
cd "$(dirname "$0")"
npm ci --omit=dev --ignore-scripts
node --test test-*.cjs
mkdir -p ../work
curl -fL https://github.com/electron/electron/releases/download/v45.8.2/electron-v45.8.2-darwin-arm64.zip -o ../work/arm64.zip
python3 build-mac.py ../work/arm64.zip ../work/typetop-0.6.1-arm64.zip
