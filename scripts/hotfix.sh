#!/bin/bash
# Ship UI changes (index.html, app.css, renderer.js) to the installed app without a rebuild. Quit and reopen the app after.
# Changes to main.js, preload.js, src/ or the icon still need `npm run build`.
set -euo pipefail
cd "$(dirname "$0")/.."
dest="$HOME/Library/Application Support/Invoice/ui"
mkdir -p "$dest"
cp index.html app.css renderer.js "$dest/"
echo "Hotfix written to $dest. Quit and reopen Invoice."
