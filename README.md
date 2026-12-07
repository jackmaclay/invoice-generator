# Invoice

A Mac app for freelancers. Fill in the client and the work, and it saves the invoice as a PDF, remembers clients and past invoices, tracks payments, quotes, credit notes, receipts and expenses, and copies a short email to send with it. Free; it runs on your Mac with no account.

- Download: https://jdmm.dev/invoice. Apple Silicon Macs only (M1 and later), macOS signed and notarised.
- Your data: invoices go in `~/Documents/Invoices` (change it in Settings > Invoices folder). Your profile and bank details stay in the app's own folder, with the bank details encrypted by the macOS keychain.
- Privacy: nothing leaves your Mac except one check a day for a newer version (a plain request for `https://jdmm.dev/invoice/latest.json`, with no identifiers). Turn it off in Settings > Check for updates.
- Like it? Settings > Support this app opens a tip page.

## Building from source

Needs Node 20+ to build.

```
npm install
npm start          run the app
npm test           unit tests
npm run build      sign and package into dist/ (dmg and zip); add --dir for just the .app
npm run dev         run from source with made-up data in .dev/ (UI edits reload, other edits restart); never touches real data or the keychain
npm run hotfix      copy index.html, app.css and renderer.js into the installed app; quit and reopen to apply (main.js, preload.js and src/ changes, including the invoice layout, need a build)
npm run build:win   Windows installer and zip into dist/ (unsigned; built from a Mac, not run on Windows)
npm run build:linux AppImage and tar.gz into dist/ (not run on Linux)
npm run icon       rebuild build/icon.icns from build/icon.svg
npx electron test/shot.js <dir>   drive the app against scratch folders and save screenshots
```

## Using it

- New invoice: bill-to, address, project, number, date and work lines on the left, the invoice on the right. The preview on the right is the invoice itself and updates as you type.
- The unfinished invoice autosaves locally (the app's own storage, not the repo) and comes back after a relaunch. It clears when you generate.
- Edit on a past invoice reopens it in the form; saving regenerates its files and keeps its status.
- Lines have a duplicate button that copies the line with the date one day later. Drag the grip on the left of a line to reorder, or focus it and press Option with an arrow key.
- Save writes `<Invoices>/<Client>/<number>_<Name>_<Client>-Invoice.pdf`, then opens the invoice in the sidebar.
- Sidebar: past invoices grouped by client. A dot next to the price shows status: orange sent, green paid, red overdue (sent and past the due date), none for draft. Set the status on the invoice page.
- Copy email puts a short letter (Dear name, one line, Best, your name) on the clipboard, and shows the PDF selected in Finder to drag into the email. Nothing is sent.
- Sidebar pages: Overview, Overdue, Expenses, Clients, Repeating (see Accounting). The badges count overdue invoices and repeating drafts waiting for review.
- Settings save themselves as you type or click. They hold name, address, email, phone, VAT number or note, bank details, payment terms, hourly rate, appearance (system, light, dark), invoice style (classic, modern, minimal, bold, compact), accent colour, text size (small, medium, large), a closing line (up to 80 characters, replaces "Thanks,"), currency (pound, dollar, euro, yen and more), language (English, Spanish, French, German), a logo (PNG, JPG or SVG under 2 MB, shown top right on the invoice), switches to hide the client address or project from the form, history on or off, open the log folder, version.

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
- `remove` (which also deletes the PDF), `void`, and the `remove` subcommands need `--yes`. `pay` refuses more than the balance unless `--allow-over`, and `--credit-note` also drafts a credit note for the extra. Nothing sends email: `email` and `remind` print the text.
- Documents are named by id, number or the start of an id. `doctor` reports what is set up, never the values; no command prints profile values.
- `invoice mcp` is an MCP server over stdio with the same commands as `invoice_*` tools: `claude mcp add invoice -- /usr/local/bin/invoice mcp`.
- The open window refreshes when the command line changes the data (not while a form or settings field is being edited).
- The logic is in `src/ops.js`, shared by the window and the CLI; the command table is `src/cli.js`, the MCP server `src/mcp.js`. The first run may ask the keychain for access to the profile.

The command line uses the same Settings as the window: the logo, language, style, text size and closing line shape the PDF it saves, and `project` may be left out of `create` when the Project field is switched off in Settings. `scripts/invoice` is a shell script, so the CLI is Mac and Linux only.

## Accounting

All local. Nothing leaves the Mac, and bank details stay out of logs and exports.

- Document type: the form makes invoices, quotes and credit notes. Numbers are `AL-2026-001`, `QAL-2026-001`, `CNAL-2026-001`. A number already used is refused. Drafts count when the next number is picked.
- Payments: record an amount, date and method on an invoice. Part payments give a balance due and a blue "part paid" dot. Paying the balance marks it paid; removing a payment reopens it. The Paid button on the status switch records the remaining balance as a "Marked paid" payment.
- Quotes: valid for 30 days. Convert to invoice opens the form with the lines filled in and marks the quote converted when the invoice is saved. Quotes never count towards totals.
- Credit notes: typed with positive numbers, stored as negatives, linked to an invoice number. They reduce that invoice's balance. Issue credit note on an invoice fills the form.
- Receipts: Make receipt on an invoice with payments saves a receipt PDF (`RAL-2026-001`) listing the work, the amount paid, each payment and any balance left. After another payment the button reads Update receipt and remakes the same number. Receipts are not income in Overview or the CSV, since their payments are already counted. CLI: `receipt <id>`.
- Void: keeps the record and leaves it out of every total. Restore undoes it. A sheet asks first, with a tickbox to remove the invoice from history too (the PDF stays on disk). Removing things (history, expense, client, schedule) asks the same way.
- Overpayment: paying more than the balance asks first, with a tickbox to create a credit note draft for the extra. The credit note is a draft with no PDF until you review and save it.
- Repeating: Repeat on an invoice, or New repeating invoice on the Repeating page with an existing invoice as the template, sets weekly or monthly. The page is one line per schedule; click a line for details. On each due date (checked when the app loads the invoice list) a draft is made with the next number, up to 12 if the app was closed for a while. Drafts have no PDF until you open them, review, and save. Month-end days are kept (31 January goes to 28 February, then 31 March).
- Overview: invoiced, received, expenses, profit, outstanding and overdue, by month and by client, for one UK tax year (6 April to 5 April) or all time. Invoiced is sent invoices by invoice date less credit notes; received is payments by date paid; profit is received minus expenses. CSV export of income (invoices, credit notes, payments) and expenses goes to `<Invoices>/_exports/` and opens in Finder.
- Clients: stored contact email, default rate, payment terms, number prefix, address and notes. Rate and terms apply to new documents for that client.
- Overdue: lists overdue invoices with balance, days late and reminders sent. Reminders are suggested 1, 8 and 22 days after the due date (friendly, second, final). Copy reminder puts the email on the clipboard; Mark reminder sent logs it. Nothing is sent.
- Expenses: date, category, description, amount paid, VAT included, optional receipt (PDF or image up to 25 MB, copied to `<data folder>/receipts/`).
- Not included: VAT returns, bank feeds, payment links, payroll, multiple users.

## The invoice

`src/invoice.js` builds one HTML document from the form and Settings. The window shows that HTML as the live preview, and the saved PDF is the same HTML printed by Electron (`src/pdf.js`, A4), so the two cannot differ. A saved invoice's page shows its PDF. Half-typed lines never break the preview. A line with an amount and no hours or rate is a flat fee. A long invoice runs onto more pages in the PDF; the preview shows it as one tall page.


## Windows and Linux

The app is written for the Mac first. On Windows and Linux it opens a native window frame with a solid sidebar and a menu bar hidden until Alt is pressed. Differences:

- A saved invoice's page shows the invoice layout from the current settings, not its PDF: the Quick Look preview used on the Mac is Mac only.
- "Show in Finder" reads "Show in folder".
- The font list is the Mac set; where a font is missing the PDF falls back to Helvetica, Arial or Times.
- Bank details are encrypted with the system store (Windows DPAPI, or the Linux secret service). Without a secret service on Linux they are stored in `profile.json` with mode 0600, unencrypted.
- Builds are not signed or notarised. Windows SmartScreen will warn on first run. `npm run hotfix`, `npm run icon` and the signing steps are Mac only.
- `INVOICE_PLATFORM=win32 npx electron test/shot.js <dir>` draws the non-Mac layout on a Mac for a visual check. The builds themselves have only been produced, not run, on Windows and Linux.

## Languages

The Language setting changes the interface and the wording on the invoice, quote and credit note (labels, headings, dates such as `6 de noviembre de 2026`). Every page is translated. Emails, reminders and the Copy email text follow the same language; a reminder's text can be rewritten in Settings. Expense categories and payment methods are stored in English and only shown translated. Dates are stored in English and only displayed translated, so changing language never touches saved invoices. Strings live in `src/i18n.js`; English is the source and any missing key falls back to it. A test fails if a language lacks a key.

## Where data lives

- Profile (`profile.json` in the app's Application Support folder, mode 0600): account number and sort code are encrypted with the system keychain through Electron `safeStorage`. The window only ever receives them masked.
- Invoices folder: `~/Documents/Invoices` on a new install, or `~/Documents/Work/Invoices` on installs that already kept data there. Settings > Invoices folder picks another and offers to copy everything across (nothing is overwritten or deleted; history is repointed). The choice is in `folder.json` in the app's Application Support folder.
- If the folder goes missing while the app is open (iCloud signed out, a drive unplugged), the app does not make a new one: saves are refused, a notice says so, and it reloads when the folder is back.
- History and clients: `<Invoices>/_app-data/history.json` and `clients.json`, mode 0600. No bank details. Set `INVOICE_DATA` to move them.
- Other overrides, used for testing: `INVOICE_OUT` (invoices folder, overrides Settings), `INVOICE_LATEST_URL` (update check address), `INVOICE_USERDATA` (profile folder), `INVOICE_TEST=1` (opaque window instead of glass).


## Styles

Classic: serif, bordered table. Modern: sans, the work-table header filled with the accent colour. Minimal: sans, accent-coloured header text over a thin rule. Bold: a filled accent band behind the title, accent table header and shaded alternate rows. Compact: tight sans layout in black and grey for long invoices; it ignores the accent colour. Style, accent colour, text size, closing line and currency are in Settings, and the preview follows them.

## Updates

Downloaded copies fetch `https://jdmm.dev/invoice/latest.json` (`{ "version", "url", "notes" }`) on launch and once a day. If its version is newer, a toast offers Download, which opens the jdmm.dev page. No cookies, identifiers or query string are sent; offline or bad replies are ignored. Settings > Check for updates turns it off. Logic: `src/latest.js`.

The packaged app also watches its own files (`src/updates.js`; a replaced bundle counts even when the copy keeps the old modified times). When a newer build lands in the same place (`npm run build`) or UI files are hotfixed (`npm run hotfix`), and they have stopped changing for a few seconds, an "Update available" toast appears with a Restart button. Restart relaunches into the new copy; drafts and settings are saved first. Not shown under `npm run dev` or in tests. The copy running when the watcher was first added has to be restarted by hand once.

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

## Licence

GPL-3.0. See `LICENSE`. Copyright (C) 2026 Jack Maclay.
