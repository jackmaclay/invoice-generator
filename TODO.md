# Invoice app TODO

Mirrored in Todoist: Personal, "Invoice app: follow-ups".

- Icon: switch to the two-tone line-drawing coin in `build/icon-line.svg`, then `npm run icon`. Jack wants it later, not now.
- Email: only Copy email exists. Talk through Gmail compose and Mail options and pick.
- Sidebar: floating panel now (options page 3B). Jack may switch to the icon rail (3C).
- Data folder: history and clients are in `<Invoices>/_app-data`. Move to the app's own folder later via `dataDir()` in `main.js`.
- Release v1.0.0: the Developer ID Application certificate is installed (team N3TQLP6JGY) and a notarised, stapled app was built once. Still to do: make a new app-specific password (Apple limited verification codes, try again later), revoke the old one, then in `/Users/jackm/Coding/Apps/Computer/invoice-release` run `npm run build` with `APPLE_ID`, `APPLE_TEAM_ID` and `APPLE_APP_SPECIFIC_PASSWORD` exported. This rebuild adds a signed dmg and the bundle ID `dev.jdmm.invoice`. Check the app and the dmg with `spctl`, then tag `v1.0.0` and push `main` with the tag. Commits `a227348`, `18e3200` and `059ed29` on `main` are not pushed yet.
- Unchecked: the glass sidebar in the running app (screenshots don't capture vibrancy), Copy email pasted into Gmail, and the PDF opening from a past-invoice page.

## Accounting features (scope, not started)

Jack asked whether this is QuickBooks. It is not: it is an invoice maker with history. These are the next steps if it grows, in order. Local only, no accounts, no network.

1. Payments and recurring: partial payments with date and method, balance due, a "part paid" status; recurring invoices (weekly or monthly) that create a draft for review; quotes that convert to an invoice.
2. Income summary: totals by month, client and UK tax year (6 April to 5 April), outstanding versus paid versus overdue, CSV export.
3. Clients: stored contact email, default rate, payment terms and notes per client.
4. Overdue chasing: an overdue list and reminder emails at set intervals, using the existing Copy email builder.
5. Expenses: date, category, amount, VAT and a receipt copied into the app's data folder; profit is income minus expenses; CSV export.
6. Credit notes and void.

## Future features (gaps vs Manta, github.com/hql287/Manta, checked 2026-11-06)

- Logo: upload an SVG or image logo that shows on the invoice and PDF.
- Receipts: a fourth document type, a receipt for a paid invoice.
- Reorder lines: drag and drop work lines.
- Custom statuses: user-defined invoice statuses next to draft, sent, paid, overdue, part paid and void.
- Form fields: turn optional form fields on or off and save as the default.
- Templates: more customisable layouts than the three styles plus accent colour.
- Translations: interface in other languages.
- Windows and Linux builds (Mac only now).

Not planned: VAT returns (Making Tax Digital), bank feeds, online payment links, payroll, multiple users.
