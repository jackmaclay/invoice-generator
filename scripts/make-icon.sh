#!/bin/bash
# Build build/icon.icns from build/icon.png (1024x1024, made from build/icon-coin.png).
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf build/icon.iconset && mkdir build/icon.iconset
for size in 16 32 128 256 512; do
  sips -z $size $size build/icon.png --out build/icon.iconset/icon_${size}x${size}.png >/dev/null
  sips -z $((size * 2)) $((size * 2)) build/icon.png --out build/icon.iconset/icon_${size}x${size}@2x.png >/dev/null
done
iconutil -c icns build/icon.iconset -o build/icon.icns
rm -rf build/icon.iconset
echo "Built build/icon.icns"
