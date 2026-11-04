# CLAUDE.md

Local invoice generator: Word template in, filled `.docx` and PDF out. See `README.md` for usage.

- Files: `invoice_generator.py` (template filling, config, CLI), `invoice_ui.py` (web form, stdlib `http.server`), `build_app.sh` (Mac launcher).
- Standard library only. Don't add dependencies without a reason.
- `.env` holds the user's name, contact and bank details. It is gitignored. Never print, log, commit or paste its contents, and never put real names, bank details or client data in code, tests, README or commit messages.
- Test with scratch folders: set `INVOICE_OUT`, `INVOICE_ENV` and `INVOICE_PORT` so real invoices and the real `.env` aren't touched.
- Text in the template XML: match `<w:t>` with `<w:t(?:\s[^>]*)?>`, not `<w:t[^>]*>` (the latter also matches `<w:tc>` and `<w:tcPr>`).
