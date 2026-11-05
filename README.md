# Invoice generator

Fills a Word invoice template with your details and a list of work lines, then exports a PDF with LibreOffice. Local web form, optional Mac launcher. Python 3 standard library only.

Needs Python 3.9+ and LibreOffice (`soffice` on the path or at `/opt/homebrew/bin/soffice`).

```
python3 invoice_generator.py ui            # form at http://localhost:8765
python3 invoice_generator.py invoice.json  # build from a file; add --no-pdf to skip the PDF
./build_app.sh                             # builds Invoice.app here
```

`Invoice.app` starts the local server if it isn't running and opens the form in the browser. It has no Dock icon; use Quit at the bottom of the page to stop the server. Rebuild it if this folder moves.

## Template

By default the template is `~/Documents/Work/Invoices/template.docx` (override with `INVOICE_TEMPLATE`). It is not in this repo because it holds bank details. It needs these placeholders, each in its own text run:

- Header table: `[Invoice number]`, `[Date]`, `[Client contact, Client company]`, `[Project name]`
- Work table (second row is the line template): `[DD/MM/YYYY]`, `[Description of work]`, `[0.0]`, `[£0.00]` (rate), `[£0.00]` (amount)
- Totals table: `[0.0]` (total hours), `[£0.00]` (total due)
- Payment table with rows labelled `Account name:`, `Account number:`, `Sort code:`
- The name under the title is the second paragraph of the document.

## Input

```json
{"number": "AL-2026-001", "date": "4 November 2026", "bill_to": "Jane Smith, Acme Ltd",
 "bill_to_address": "1 High Street\nTown, AB1 2CD", "project": "Website redesign",
 "lines": [{"date": "04/11/2026", "description": "...", "hours": "2.5", "rate": "20"}]}
```

A line with `amount` and no hours or rate is a flat fee. `bill_to_address` is optional (one line per `\n`). `date` defaults to today. The form warns if any line is dated after the invoice date. `client` (optional) names the output folder; it defaults to the part of `bill_to` after the last comma. The duplicate button on a form line copies it with the date one day later.

## Private details

The Settings tab saves name, address, email, phone, VAT number, bank details and a default hourly rate to `.env` in this folder.

- `.env` is a dotfile, mode 0600 (owner only), written atomically, and in `.gitignore`.
- The page never shows the full account number or sort code; saved values come back masked and are kept unless you type a new one.
- Blank fields leave the template's own text alone. "Fill from template" copies the name and bank details currently in the template.
- Address, email, phone and VAT number print as lines under the name. If there is no VAT number, the VAT note (for example "VAT not applicable") prints instead.
- Bank details replace the payment table values. Every invoice gets a "Payment reference" row (the invoice number). With payment terms set, it also gets a "Payment due" row, counted from the invoice date.

## Notes

- Output: `~/Documents/Work/Invoices/<Client>/<number>_<Name>_<Client>-Invoice.docx` and `.pdf`. Set `INVOICE_OUT` to write elsewhere, `INVOICE_ENV` to use another `.env`, `INVOICE_PORT` for another port.
- Numbers: the form suggests `PREFIX-YYYY-NNN` from files already in the invoices folder.
- The server listens on 127.0.0.1 only, checks the Host header, and serves PDFs only from the output folder.
- LibreOffice wraps narrow columns with its default cell margins, so the generator sets small margins on every table.
