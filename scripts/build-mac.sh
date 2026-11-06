#!/bin/bash
# Build and sign the Mac app with a certificate from the login keychain. No names or IDs are stored in the repo.
# Prefers Developer ID Application (can be notarised and shared); falls back to Apple Development (this Mac only).
#   ./scripts/build-mac.sh          dmg and zip in dist/
#   ./scripts/build-mac.sh --dir    just dist/mac-*/Invoice.app
# To notarise a Developer ID build, also set APPLE_ID, APPLE_APP_SPECIFIC_PASSWORD and APPLE_TEAM_ID.
set -euo pipefail
cd "$(dirname "$0")/.."

identities="$(security find-identity -v -p codesigning)"
line="$(printf '%s\n' "$identities" | grep -m1 'Developer ID Application' || true)"
kind="Developer ID Application"
if [ -z "$line" ]; then
  line="$(printf '%s\n' "$identities" | grep -m1 'Apple Development' || true)"
  kind="Apple Development"
fi
if [ -z "$line" ]; then
  echo "No signing certificate in the keychain. Create one in Xcode under Settings, Accounts, Manage Certificates." >&2
  exit 1
fi
CSC_NAME="$(printf '%s\n' "$line" | sed -E 's/.*"(.*)".*/\1/')"
# electron-builder rejects the "Developer ID Application: " prefix and picks the certificate itself.
CSC_NAME="${CSC_NAME#Developer ID Application: }"
export CSC_NAME
echo "Signing with a $kind certificate"
if [ "$kind" != "Developer ID Application" ]; then
  echo "Note: this build runs on this Mac only. Sharing it needs a Developer ID Application certificate and notarisation."
fi
npx electron-builder --mac "$@"

# A full build supersedes any hotfixed UI files.
rm -rf "$HOME/Library/Application Support/Invoice/ui"
