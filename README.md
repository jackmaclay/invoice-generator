# Invoice

Mac app (Electron). Fills a Word invoice template, exports a PDF with LibreOffice, remembers clients and past invoices, and copies the matching client email.

Needs Node 20+ and LibreOffice (`soffice` in `/opt/homebrew/bin`, `/usr/local/bin` or `/Applications/LibreOffice.app`).

```
npm install
npm start          run the app
npm test           unit tests
npm run build      sign and package into dist/ (dmg and zip); add --dir for just the .app
npm run icon       rebuild build/icon.icns from build/icon.svg
npx electron test/shot.js <dir>   drive the app against a fake template and save screenshots
```

## Using it

- New invoice: bill-to, address, project, number, date and work lines on the left, the invoice as it will print on the right. The bill-to field suggests saved clients and fills their address and number prefix.
- Lines have a duplicate button that copies the line with the date one day later.
- Generate writes `<Invoices>/<Client>/<number>_<Name>_<Client>-Invoice.docx` and `.pdf`, then opens the invoice in the sidebar.
- Sidebar: past invoices grouped by client. A dot next to the price shows status: orange sent, green paid, red overdue (sent and past the due date), none for draft. Set the status on the invoice page.
- Copy email puts a formatted email (subject, HTML and plain text) on the clipboard. Nothing is sent.
- Settings: name, address, email, phone, VAT number or note, bank details, payment terms, hourly rate, appearance (system, light, dark), history on or off.

## Template

By default `~/Documents/Work/Invoices/template.docx` (override with `INVOICE_TEMPLATE`). It is not in this repo because it holds bank details. Placeholders, each in its own text run:

- Header table: `[Invoice number]`, `[Date]`, `[Client contact, Client company]`, `[Project name]`
- Work table, second row is the line template: `[DD/MM/YYYY]`, `[Description of work]`, `[0.0]`, `[£0.00]` (rate), `[£0.00]` (amount)
- Totals table: `[0.0]` (total hours), `[£0.00]` (total due)
- Payment table with rows labelled `Account name:`, `Account number:`, `Sort code:`
- The name under the title is the second paragraph of the document.

Saved settings replace the name and bank rows, add address, email, phone and VAT lines under the name, and add `Payment reference` and `Payment due` rows to the payment table. A line with an amount and no hours or rate is a flat fee.

## Where data lives

- Profile (`profile.json` in the app's Application Support folder, mode 0600): account number and sort code are encrypted with the system keychain through Electron `safeStorage`. The window only ever receives them masked.
- History and clients: `<Invoices>/_app-data/history.json` and `clients.json`, mode 0600. No bank details. Set `INVOICE_DATA` to move them.
- Other overrides, used for testing: `INVOICE_OUT` (invoices folder), `INVOICE_USERDATA` (profile folder), `INVOICE_TEST=1` (opaque window instead of glass).

## Signing

`npm run build` uses `scripts/build-mac.sh`, which reads the signing certificate from the login keychain. It prefers Developer ID Application and falls back to Apple Development, which only runs on the Mac that built it. Notarising needs a Developer ID certificate plus `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD` and `APPLE_TEAM_ID`. No names or IDs are stored in the repo.
