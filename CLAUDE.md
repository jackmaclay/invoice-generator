# CLAUDE.md

Mac invoice app (Electron). See `README.md` for usage, template placeholders and data locations.

- Main process: `main.js` (window, IPC), `preload.js` (bridge). Logic in `src/`: `generator.js` (template filling, PDF, email), `config.js` (profile store), `history.js`, `clients.js`, `status.js`. UI: `index.html`, `app.css`, `renderer.js`.
- The renderer is sandboxed with context isolation. It only reaches Node through `preload.js`; add a handler in `main.js` and a line in `preload.js` for anything new.
- `profile.json` holds the user's name and bank details. Never print, log, commit or paste its contents. No real names, bank details or client data in code, tests, README or commit messages. Tests use the fake template in `test/fixture.js`.
- Test with scratch folders: set `INVOICE_OUT`, `INVOICE_USERDATA`, `INVOICE_DATA` and `INVOICE_TEMPLATE` so real invoices and the real profile aren't touched.
- After UI changes run `npm test` and `npx electron test/shot.js <dir>`, then look at the screenshots. Vibrancy isn't captured, so the glass sidebar can't be checked that way.
- Template XML: match text with `<w:t(?:\s[^>]*)?>`, not `<w:t[^>]*>` (the latter also matches `<w:tc>` and `<w:tcPr>`). Replace strings with `replaceFirst`, never `String.replace` with a string replacement, which treats `$` specially.
- Design: floating glass sidebar, form plus live invoice preview, grouped settings rows, system blue accent, macOS radii. Choices were made from `mockups/options.html`.
- Signing: Jack has an Apple Developer account. Use `npm run build`; see the Signing section of the README.
- `build/icon.svg` is the current icon. `build/icon-line.svg` is the two-tone line drawing Jack wants to switch to later.
