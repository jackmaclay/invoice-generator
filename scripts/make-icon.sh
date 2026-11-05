#!/bin/bash
# Build build/icon.icns from build/icon.svg.
set -euo pipefail
cd "$(dirname "$0")/.."
npx electron scripts/make-icon.js
sips -z 1024 1024 build/icon-raw.png --out build/icon.png >/dev/null
rm -rf build/icon.iconset && mkdir build/icon.iconset
for size in 16 32 128 256 512; do
  sips -z $size $size build/icon.png --out build/icon.iconset/icon_${size}x${size}.png >/dev/null
  sips -z $((size * 2)) $((size * 2)) build/icon.png --out build/icon.iconset/icon_${size}x${size}@2x.png >/dev/null
done
iconutil -c icns build/icon.iconset -o build/icon.icns
rm -rf build/icon.iconset build/icon-raw.png
echo "Built build/icon.icns"
