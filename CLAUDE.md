# CLAUDE.md

Mac invoice app (Electron). See `README.md` for usage and data locations.

- Main process: `main.js` (window, IPC), `preload.js` (bridge). Logic in `src/`: `generator.js` (numbering, money, email), `invoice.js` (invoice HTML), `pdf.js` (HTML to PDF), `config.js` (profile store), `history.js`, `clients.js`, `status.js`. UI: `index.html`, `app.css`, `renderer.js`.
- The renderer is sandboxed with context isolation. It only reaches Node through `preload.js`; add a handler in `main.js` and a line in `preload.js` for anything new.
- `profile.json` holds the user's name and bank details. Never print, log, commit or paste its contents. No real names, bank details or client data in code, tests, README or commit messages. Tests use made-up values.
- Test with scratch folders: set `INVOICE_OUT`, `INVOICE_USERDATA`, and `INVOICE_DATA` so real invoices and the real profile aren't touched.
- After UI changes run `npm test` and `npx electron test/shot.js <dir>`, then look at the screenshots. After wording or layout changes also run `npx electron test/lang-shots.js <dir>`: every page and state in en/es/fr/de at the default and smallest size, with `report.txt` listing cut-off, wrapped or raw-key text. Vibrancy isn't captured, so the glass sidebar can't be checked that way.
- `src/invoice.js` is the invoice layout (HTML). The preview iframe and the PDF both come from it.
- Design: floating glass sidebar, form plus live invoice preview, grouped settings rows, system blue accent, macOS radii. Choices were made from `mockups/options.html`.
- Signing: Jack has an Apple Developer account. Use `npm run build`; see the Signing section of the README.
- `build/icon.svg` is the current icon. `build/icon-line.svg` is the two-tone line drawing Jack wants to switch to later.
- Logging: `src/log.js` (size-capped, rolls over). Log events and error messages only, never invoice or profile values. IPC handlers go through `guard(name, fn)`, which logs failures.
- Currency: `CURRENCY` setting; `gen.setCurrency()` must run before anything calls `money()`. The renderer reads symbols from `config:get`.
- UI-only changes ship with `npm run hotfix` (see README). main.js, preload.js and src/ changes need `npm run build`.
- Preview: `preview:html` returns `invoiceHTML(data, config)` for the iframe; `preview:pdf` shows a saved PDF through Quick Look. Save prints the same HTML with `src/pdf.js`. No LibreOffice or Word.
- `npm run dev` runs the app from source on scratch data in `.dev/` (`INVOICE_DEV=1`: no keychain, UI reloads on save). Prefer it over rebuilding while iterating.
- `src/updates.js` watches the installed app's files and `main.js` sends `update:ready`, which shows the Restart toast. After a rebuild or hotfix, tell Jack to press Restart on the toast instead of quitting by hand.
- CLI: `Invoice --cli <command>` (see README, Command line and AI). Logic is in `src/ops.js`, shared by the IPC handlers in `main.js` and by `src/cli.js` (one tool table, also served by `src/mcp.js`). Add new behaviour to `ops.js` and a tool entry, not inside an IPC handler. CLI output must never include profile values or bank details. Tests in `test/cli.test.js` run in plain Node with a fake PDF renderer.
- Accounting (branch `accounting-ui`): `src/accounts.js` (kind, totals, payments, balance, credits, settle), `status.js` (effective status), `summary.js` (tax year, income events, totals), `csv.js`, `recurring.js`, `expenses.js`. History entries carry `kind` (invoice, quote, credit, receipt), `receipt` (on an invoice, its receipt number), `totalPence`, `payments`, `voided`, `reminders`, `convertedTo`, `recurringId`. Credit notes name their invoice in `data.credit_for`. Receipts carry `data.receipt_for`, `received` (payment copies), `invoice_total` and `credited`; only `ops.makeReceipt` makes them. The renderer-only pages are in `renderer.js` (`PAGES`) so `npm run hotfix` still covers them.
- Money stays in whole pence. Reminder and quote/credit emails go through `emailCard` in `generator.js`; no em dashes in any email text.
- Receipts: the renderer never passes a file path. `expense:pick-receipt` opens the dialog in main, `expense:add` copies the chosen file.
- `test/shot.js` throws away its first capture of each shot because the hidden window can return the previous frame.
- Styling: no inline `style=` in `renderer.js` or `index.html`; put it in `app.css` as a class (`.end`, `.dim`, `.one > :first-child` cover the common cases). The one exception is a colour that comes from data, like the accent swatches. Text choices with more than two options use a `<select>` like Invoice style and Currency in Settings, because a pill switch runs off the row; switches are for icons or two short words.
- Languages: all UI and invoice text goes through `t()` (renderer, strings sent by `config:get`) or `translator()` (`src/i18n.js`). A new string needs a key in all four languages; `npm test` checks. Emails and reminders in `generator.js` are English only.
- Platforms: Mac is the main target. `IS_MAC` in `main.js` gates the glass window, hidden title bar and Quick Look; the renderer reads `api.platform` into `data-os` on `<html>` and `app.css` styles `[data-os=other]`. Check with `INVOICE_PLATFORM=win32 npx electron test/shot.js <dir>`. `npm run build:win` and `build:linux` make unsigned builds.
- Logo: `src/logo.js` reads and copies the logo for both the window (`main.js`) and the CLI (`src/ops.js`, via `paths.userData`). Anything that renders a PDF must pass the config through `logo.withLogo` or the logo is missing.
