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

## CLI for AI and scripts (built 2026-11-06 on branch `cli-mode`, not merged)

Headless mode so an AI agent or script can run the app: `Invoice --cli <command> --json`, with an `invoice` shim on the PATH.

- Step 1: move the logic out of the `ipcMain.handle` bodies in `main.js` into `src/ops.js` (takes the stores, returns plain data). IPC and CLI both call it; behaviour unchanged, tests cover it.
- Step 2: `src/cli.js` in the Electron main process: parse args, skip the window and the single-instance lock, run an op, print JSON, exit with a code. PDFs still render through `src/pdf.js`; bank details still come from the keychain.
- Step 3: the running window reloads when `history.json` or `clients.json` change on disk.
- Step 4: `invoice mcp` (stdio MCP server over the same ops) and a README section for agents.
- Rules: no command prints profile values or bank details; delete, void and clear need `--yes`; `--dry-run` on writes; no sending email.
- Unchecked: the window refreshing live on a real CLI write, the packaged app's keychain prompt on first CLI use, `npm run build` with the new files, the `ln -s` shim against an installed app.
- Commands: `next`, `list`, `show`, `create` (JSON on stdin), `edit`, `status`, `pay`, `void`, `remind`, `clients`, `expenses`, `summary`, `export`, `doctor`.

Not planned: VAT returns (Making Tax Digital), bank feeds, online payment links, payroll, multiple users.
