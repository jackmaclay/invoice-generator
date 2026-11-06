# CLAUDE.md

Mac invoice app (Electron). See `README.md` for usage and data locations.

- Main process: `main.js` (window, IPC), `preload.js` (bridge). Logic in `src/`: `generator.js` (numbering, money, email), `invoice.js` (invoice HTML), `pdf.js` (HTML to PDF), `config.js` (profile store), `history.js`, `clients.js`, `status.js`. UI: `index.html`, `app.css`, `renderer.js`.
- The renderer is sandboxed with context isolation. It only reaches Node through `preload.js`; add a handler in `main.js` and a line in `preload.js` for anything new.
- `profile.json` holds the user's name and bank details. Never print, log, commit or paste its contents. No real names, bank details or client data in code, tests, README or commit messages. Tests use made-up values.
- Test with scratch folders: set `INVOICE_OUT`, `INVOICE_USERDATA`, and `INVOICE_DATA` so real invoices and the real profile aren't touched.
- After UI changes run `npm test` and `npx electron test/shot.js <dir>`, then look at the screenshots. Vibrancy isn't captured, so the glass sidebar can't be checked that way.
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
- Languages: all UI and invoice text goes through `t()` (renderer, strings sent by `config:get`) or `translator()` (`src/i18n.js`). A new string needs a key in all four languages; `npm test` checks. Emails and reminders in `generator.js` are English only.
- Platforms: Mac is the main target. `IS_MAC` in `main.js` gates the glass window, hidden title bar and Quick Look; the renderer reads `api.platform` into `data-os` on `<html>` and `app.css` styles `[data-os=other]`. Check with `INVOICE_PLATFORM=win32 npx electron test/shot.js <dir>`. `npm run build:win` and `build:linux` make unsigned builds.
