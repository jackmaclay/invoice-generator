# Invoice

Mac app (Electron). Builds the invoice in the app, saves it as a PDF, remembers clients and past invoices, and copies the matching client email. Nothing else needs installing.

Needs Node 20+ to build.

```
npm install
npm start          run the app
npm test           unit tests
npm run build      sign and package into dist/ (dmg and zip); add --dir for just the .app
npm run dev         run from source with made-up data in .dev/ (UI edits reload, other edits restart); never touches real data or the keychain
npm run hotfix      copy index.html, app.css and renderer.js into the installed app; quit and reopen to apply (main.js, preload.js and src/ changes, including the invoice layout, need a build)
npm run icon       rebuild build/icon.icns from build/icon.svg
npx electron test/shot.js <dir>   drive the app against scratch folders and save screenshots
```

## Using it

- New invoice: bill-to, address, project, number, date and work lines on the left, the invoice on the right. The preview on the right is the invoice itself and updates as you type.
- The unfinished invoice autosaves locally (the app's own storage, not the repo) and comes back after a relaunch. It clears when you generate.
- Edit on a past invoice reopens it in the form; saving regenerates its files and keeps its status.
- Lines have a duplicate button that copies the line with the date one day later.
- Save writes `<Invoices>/<Client>/<number>_<Name>_<Client>-Invoice.pdf`, then opens the invoice in the sidebar.
- Sidebar: past invoices grouped by client. A dot next to the price shows status: orange sent, green paid, red overdue (sent and past the due date), none for draft. Set the status on the invoice page.
- Copy email puts a formatted email (subject, HTML and plain text) on the clipboard. Nothing is sent.
- Settings save themselves as you type or click. They hold name, address, email, phone, VAT number or note, bank details, payment terms, hourly rate, appearance (system, light, dark), invoice style (classic, modern, minimal) and accent colour, currency (pound, dollar, euro, yen and more), history on or off, open the log folder, version.

## Command line and AI

`Invoice --cli <command>` runs the app headless (no window) for scripts and AI agents. Output is JSON; errors go to stderr as `{"ok":false,"error":...}` with exit code 1 (failed) or 2 (bad usage). It reads the same profile, history and data as the window, and PDFs come from the same printer.

```
ln -s "$PWD/scripts/invoice" /usr/local/bin/invoice    one-off; finds Invoice.app in /Applications, ~/Applications or dist/ (or set INVOICE_APP)
invoice help                                           every command
invoice create < doc.json                              or --file doc.json, or --json '{...}'; --dry-run checks without saving
invoice list --status overdue --text
invoice pay AL-2026-001 --amount 100
npm run dev:cli -- list                                against the made-up data in .dev/
```

- A document needs only `bill_to`, `project` and `lines`. Number, date, address, rate and terms come from the client and profile. Dates are `YYYY-MM-DD`.
- Commands: `doctor`, `next`, `list`, `show`, `create`, `edit`, `status`, `pay`, `pay-remove`, `void`, `remind`, `email`, `remove`, `clients [list|add|save|remove]`, `expenses [list|add|remove]`, `recurring [list|add|pause|resume|remove]`, `summary`, `export`.
- `remove`, `void`, and the `remove` subcommands need `--yes`. Nothing sends email: `email` and `remind` print the text.
- Documents are named by id, number or the start of an id. `doctor` reports what is set up, never the values; no command prints profile values.
- `invoice mcp` is an MCP server over stdio with the same commands as `invoice_*` tools: `claude mcp add invoice -- /usr/local/bin/invoice mcp`.
- The open window refreshes when the command line changes the data (not while a form or settings field is being edited).
- The logic is in `src/ops.js`, shared by the window and the CLI; the command table is `src/cli.js`, the MCP server `src/mcp.js`. The first run may ask the keychain for access to the profile.

## The invoice

`src/invoice.js` builds one HTML document from the form and Settings. The window shows that HTML as the live preview, and the saved PDF is the same HTML printed by Electron (`src/pdf.js`, A4), so the two cannot differ. A saved invoice's page shows its PDF. Half-typed lines never break the preview. A line with an amount and no hours or rate is a flat fee. A long invoice runs onto more pages in the PDF; the preview shows it as one tall page.


## Where data lives

- Profile (`profile.json` in the app's Application Support folder, mode 0600): account number and sort code are encrypted with the system keychain through Electron `safeStorage`. The window only ever receives them masked.
- History and clients: `<Invoices>/_app-data/history.json` and `clients.json`, mode 0600. No bank details. Set `INVOICE_DATA` to move them.
- Other overrides, used for testing: `INVOICE_OUT` (invoices folder), `INVOICE_USERDATA` (profile folder), `INVOICE_TEST=1` (opaque window instead of glass).


## Styles

Classic: serif, bordered table. Modern: sans, the work-table header filled with the accent colour. Minimal: sans, accent-coloured header text over a thin rule. Style, accent colour and currency are in Settings, and the preview follows them.

## Updates

The packaged app watches its own files. When a newer build lands in the same place (`npm run build`) or UI files are hotfixed (`npm run hotfix`), and they have stopped changing for a few seconds, an "Update available" toast appears with a Restart button. Restart relaunches into the new copy; drafts and settings are saved first. Not shown under `npm run dev` or in tests. The copy running when the watcher was first added has to be restarted by hand once.

## Logging

`<userData>/logs/app.log` (mode 0600, override with `INVOICE_LOG`). It rolls at 512 KB and keeps `app.log.1` and `app.log.2`, so it never grows without limit. Logged: start and quit, settings saves, generates, slow or failed IPC calls, uncaught errors, renderer warnings and crashes. Invoice contents and profile values are never logged. Settings has an Open folder button. Only one window runs at a time; a second launch focuses the first.

## Signing

`npm run build` runs `scripts/build-mac.sh`, which reads the signing certificate from the login keychain: Developer ID Application if present, otherwise Apple Development (this Mac only). The hardened runtime is on, which notarisation requires. No names or IDs are stored in the repo.

To make a build anyone can open:

1. Xcode, Settings, Accounts, your team, Manage Certificates, +, Developer ID Application. Check with `security find-identity -v -p codesigning`.
2. Get the Apple ID email, the Team ID (developer.apple.com/account, Membership details) and an app-specific password (account.apple.com, Sign-In and Security).
3. In a terminal: `export APPLE_ID=...`, `export APPLE_TEAM_ID=...`, `export APPLE_APP_SPECIFIC_PASSWORD=...`, then `npm run build`. It signs, notarises, staples and writes the dmg and zip to `dist/`.
4. Check with `spctl -a -vv dist/mac-arm64/Invoice.app`; it should say Notarized Developer ID. The dmg is signed too; check it with `spctl -a -t open --context context:primary-signature -vv dist/Invoice-<version>-arm64.dmg`.

The bundle ID is `dev.jdmm.invoice`. Builds are Apple Silicon only.
