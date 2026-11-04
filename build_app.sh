#!/bin/bash
# Build Invoice.app next to this script. It starts the local server if needed and opens the form.
# Rebuild after moving this folder. Drag Invoice.app to /Applications or the Dock if you like.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
app="$here/Invoice.app"
rm -rf "$app"
mkdir -p "$app/Contents/MacOS"

cat > "$app/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>Invoice</string>
  <key>CFBundleIdentifier</key><string>local.invoice-generator</string>
  <key>CFBundleExecutable</key><string>Invoice</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleVersion</key><string>1</string>
  <key>LSUIElement</key><true/>
</dict></plist>
PLIST

cat > "$app/Contents/MacOS/Invoice" <<LAUNCH
#!/bin/bash
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:\$PATH"
cd "$here"
if ! curl -s -m 1 -o /dev/null http://localhost:8765/; then
  nohup python3 invoice_generator.py ui >/tmp/invoice-generator.log 2>&1 &
  for _ in 1 2 3 4 5 6 7 8 9 10; do sleep 0.5; curl -s -m 1 -o /dev/null http://localhost:8765/ && break; done
fi
open http://localhost:8765/
LAUNCH
chmod +x "$app/Contents/MacOS/Invoice"
codesign -s - --force "$app" >/dev/null 2>&1 || true
echo "Built $app"
