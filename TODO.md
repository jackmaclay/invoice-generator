# Invoice app TODO

Mirrored in Todoist: Personal, "Invoice app: follow-ups".

- Icon: switch to the two-tone line-drawing coin in `build/icon-line.svg`, then `npm run icon`. Jack wants it later, not now.
- Email: only Copy email exists. Talk through Gmail compose and Mail options and pick.
- Sidebar: floating panel now (options page 3B). Jack may switch to the icon rail (3C).
- Data folder: history and clients are in `<Invoices>/_app-data`. Move to the app's own folder later via `dataDir()` in `main.js`.
- Distribution: only an Apple Development certificate is installed, so builds run on this Mac only. Hardened runtime is on and the build script signs and notarises when a Developer ID Application certificate and the `APPLE_*` variables exist; steps are in the README Signing section. Waiting on Jack to create the certificate in Xcode.
- Unchecked: the glass sidebar in the running app (screenshots don't capture vibrancy), Copy email pasted into Gmail, and the PDF opening from a past-invoice page.

## Accounting features (scope, not started)

Jack asked whether this is QuickBooks. It is not: it is an invoice maker with history. These are the next steps if it grows, in order. Local only, no accounts, no network.

1. Payments and recurring: partial payments with date and method, balance due, a "part paid" status; recurring invoices (weekly or monthly) that create a draft for review; quotes that convert to an invoice.
2. Income summary: totals by month, client and UK tax year (6 April to 5 April), outstanding versus paid versus overdue, CSV export.
3. Clients: stored contact email, default rate, payment terms and notes per client.
4. Overdue chasing: an overdue list and reminder emails at set intervals, using the existing Copy email builder.
5. Expenses: date, category, amount, VAT and a receipt copied into the app's data folder; profit is income minus expenses; CSV export.
6. Credit notes and void.

Not planned: VAT returns (Making Tax Digital), bank feeds, online payment links, payroll, multiple users.
