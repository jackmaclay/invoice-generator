# Invoice app TODO

- [ ] v1.3.0 public-ready, branch `claude/public-ready-eda6ff` (not merged, 2026-12-07): choosable invoices folder (default `~/Documents/Invoices`, old `~/Documents/Work/Invoices` kept automatically, copy-across offer, missing-folder notice instead of a fresh folder), update notice from `https://jdmm.dev/invoice/latest.json` with a Settings switch, Restart toast fix (missing hotfix files blocked the watcher; copies keep old mtimes), Settings preview logo fix, README for public users. Tests pass (68). Needs: Jack's hand checks, merge, notarised build, `latest.json` on jdmm.dev.

v1.2.0 (2026-11-17): accounting, derived status line, receipts, translations, form polish, cross-platform, tip row, new icon, Copy email fix, merged to `main` from `accounting-ui` / `feat/receipts`.

Mirrored in Todoist: Personal, "Invoice app: follow-ups".

- Icon: pixel-art pound coin on `feat/receipts` (c7779f3); ships with the next build.
- Re-check fixes on `feat/receipts` (831ddc8, 2026-11-17): Copy email is now a short letter (Dear name, one line, Best, name) in the document language; on a Mac the PDF goes on the clipboard with it (Mail paste not yet tried). Receipts are flagged out of date on any payment change (red ! in sidebar and amount row, note and Update receipt on the receipt page). Send-email branch picks up the wording via `buildEmail`/`buildReminder`.
- Email sending: built on `claude/send-email-024ed4` (commit 734fa53, off `accounting-ui`), not merged. See Send email.

## Send email (built 2026-11-09 on `claude/send-email-024ed4`, commit 734fa53, not merged)

- Built: Send on invoices, quotes, credit notes, overdue reminders; drafts in Mail/Outlook (PDF attached), Gmail/Outlook web, mailto; "Did you send it?"; Settings Email group (Send with, linked account, Unlink); app-password page with guides (iCloud, Gmail, Fastmail, Yahoo, other); Google and Microsoft sign-in code. 48 tests pass, screenshots checked.
- Tried by hand: an Apple Mail draft opened through the AppleScript; live TLS/STARTTLS/IMAP sign-in rejected a fake login as expected. Not tried: a real send from any account, Outlook for Mac, the in-app Send button in `npm run dev`, the Automation prompt in a signed build.
- Jack to do: Google Cloud OAuth client and Azure app registration, privacy page on jdmm.dev, Google verification. Steps in `docs/email-setup.md` on the branch. Then put the IDs in `OAUTH_IDS` in `src/oauth.js`.
- Receipts: add the kind to `gen.KINDS` and `buildEmail` once `feat/receipts` merges; Send then works for them.

Free for every user, no server. Send button on invoices, overdue reminders, quotes, credit notes and receipts (receipts once `feat/receipts` is merged). Wording reuses `buildEmail`/`buildReminder` (plain letter since 831ddc8); no em dashes.

- Base, no account: open a ready draft in the default mail app (Settings dropdown to pick another). Apple Mail and Outlook get the PDF attached automatically; a browser client (Gmail web) gets To, subject and body filled and the PDF shown in Finder. On return to the app, ask "Did you send it?" (Yes marks sent).
- Linked account, sends from inside the app and marks sent: Sign in with Google (Gmail API, `gmail.send`), Sign in with Microsoft (Graph `Mail.Send`), and SMTP with an app password (iCloud, Fastmail, others) with a short in-app guide. Tokens and passwords in the Keychain. Mail lands in the user's own Sent folder.
- Needs Jack: a Google Cloud OAuth client and Azure app registration (free), a privacy policy page on jdmm.dev, and Google's verification review before public release (unverified apps show a warning and cap at 100 users).
- Ruled out: per-user Resend keys (needs a domain, no Sent copy) and a hosted relay (costs money, deliverability).
- Sidebar: floating panel now (options page 3B). Jack may switch to the icon rail (3C).
- Data folder: history and clients are in `<Invoices>/_app-data`. Move to the app's own folder later via `dataDir()` in `main.js`.
- [x] Release v1.2.0 (2026-11-28): app and dmg are signed with Developer ID, notarised and stapled (`spctl` Notarized Developer ID on both, bundle `dev.jdmm.invoice`), tagged `v1.2.0` at `a11fd9a` and pushed. Files: `dist/Invoice-1.2.0-arm64.dmg` (116.4 MB) and `dist/Invoice-1.2.0-arm64-mac.zip` (111.7 MB) in `invoice-release`, Apple Silicon only. The old app-specific password is revoked.
- Rename: move the `invoice-generator` folder to `invoice-dev` so it isn't confused with `invoice-release`. `mv invoice-generator invoice-dev`, then `git worktree repair .claude/worktrees/*` inside it. Afterwards fix references to the old path in the vault note and `~/.claude/CLAUDE.md`. The GitHub repo name stays.
- Public: source on GitHub under GPL-3.0 since 2026-12-07 (only `main` and tags pushed; unreviewed branches stay local). v1.3.0 merged (folder picker, update check, logo preview, Restart toast fix). Releases go in this repo as `Invoice-arm64.dmg`; jdmm.dev/invoice links `/releases/latest/download/Invoice-arm64.dmg`. v1.3.0 notarised (app and dmg), tagged and released on GitHub 2026-12-07 with `Invoice-arm64.dmg` (122 MB). jdmm.dev/invoice and `latest.json` deployed 2026-12-07. The temporary `invoice-releases` repo was deleted 2026-12-08. Each release: bump `site/invoice/latest.json` and the version/size line in jdmm-site, upload the notarised dmg as `Invoice-arm64.dmg`.
- Marketing: ideas in `docs/marketing.md`. Two promo videos accepted 2026-12-08, in `~/Library/Caches/app-promo-video/invoice/finals/` (re-make with `promo/RECIPE.md`). Nothing posted. Next, in order (Jack posts; each is outward-facing):
  1. [x] Long cut live on jdmm.dev/invoice under the download buttons (2026-12-13), as `assets/invoice/promo.mp4` (6.4 MB) with a poster. Apple logo on the download button centred the same day.
  jdmm.dev/invoice/privacy and /terms live 2026-12-13 (r/macapps rule 6, Tier 2 needs both). r/macapps post: `[OS]` title, Free flair, Problem/Comparison/Pricing/Trust labels, one app post per 30 days.
  Posted 2026-12-13: r/MacAppScout (Free flair, long cut video, short body) and r/macapps ([OS] title, Free flair, long cut, Tier 2 trust; awaiting manual approval; next r/macapps app post allowed from 2027-01-12). Next: r/SideProject with the AI cut, then Show HN.
  Post drafts for r/macapps, r/SideProject, Show HN and Product Hunt: `docs/launch-posts.md` (2026-12-13).
  2. AI cut (`invoice-promo-fast.mp4`, 60.0s, Claude Code using the CLI): r/macapps and r/SideProject posts, then Show HN with the site link; Product Hunt a week later with both videos.
  3. Short-video channels (TikTok/Reels/Shorts) need a 9:16 version: re-render with `--vertical` (no recapture).
  4. Commit `promo/` to this repo when Jack says.
- Tip link: Settings row opens `https://revolut.me/jackmaclay` (personal account: move to a Business link or Ko-fi if tips grow; confirm the fee on the first card tip). Built and tested, uncommitted; needs `npm run build`. Plan in `docs/tip-link-plan.md`.
- Unchecked: the glass sidebar in the running app (screenshots don't capture vibrancy), Copy email pasted into Gmail, and the PDF opening from a past-invoice page.

## Accounting release checklist (before bumping the version and deploying `accounting-ui`)

Done by Jack on 2026-11-06 in the dev app: part-paid invoice, quote conversion, credit note, Type dropdown. Still to do, in the dev app (`npm run dev` in `.claude/worktrees/accounting-ui`, demo data in `.dev/`):

- [ ] Record payment is a full-width green row. A bad amount (try `abc`) shows red text under the table and the button shakes. A negative amount says to use Issue credit note.
- [ ] Paying more than the balance opens the "more than is owed" sheet. Cancel does nothing, Record anyway records it, and with the tickbox it also makes a credit note draft for the extra.
- [ ] Void opens a centred sheet (Cancel, Void), Restore works. Voided invoices are struck through in the sidebar. Delete removes the invoice and its PDF. Escape cancels; Enter on a red sheet picks Cancel.
- [ ] Settings: each follow-up reminder opens a full page; variable buttons insert at the cursor; Save, Use default and Back work; Copy reminder on Overdue uses your text.
- [ ] Clients: rows collapse tidily; Edit opens Name, Company and the other fields; renaming works. The New invoice page has separate Name and Company boxes and still fills a known client.
- [ ] Preview: outlined, fits the page height with no empty space, the 200% zoom scrolls only the preview, the full-screen button fills the main area, and the X or Escape closes it.
- [ ] New: Repeating is one line per schedule; click a line for the lines, Pause or Resume, Stop repeating. New repeating invoice with a template picks from existing invoices and the date follows the frequency. Review and save a draft makes a PDF.
- [ ] Overview: switch between tax years and All time; export both CSVs and open them in Numbers (nothing reads as a formula).
- [ ] Overdue: the overdue invoice is listed, Copy reminder pastes cleanly into a Mail draft and reads right, Mark reminder sent bumps the count.
- [ ] Expenses: add one with a receipt through Choose file…, open the receipt, delete the expense (the receipt copy goes too).
- [ ] Clients: edit rate and terms; a new document for that client picks them up.
- [ ] Light mode, dark mode, and the window at its smallest size.
- [ ] Back up `<Invoices>/_app-data`, then `npm run build` and open your real history in the built app. Check Overview totals against what you expect.
- [x] Commit `accounting-ui`, merge `main` into it, bump to 1.1.0. Merged (d253462). 2026-11-07: 1.1.0 built, app notarised and stapled, `main` pushed, tagged `v1.1.0`. The dmg was notarised and stapled separately.

## Payments and status flow (rethink)

The Draft, Sent, Paid switch and the Payments list are two ways to say the same thing and feel janky together. Jack: "I don't hate it but there must be a better way." Ideas to weigh: drop the Paid button and make payments the only way to get to paid; make Sent a button that stamps the date rather than a switch; show one status line derived from sent date, payments and due date; "Mark paid" as a one-click shortcut that records a payment for the balance.

Options mocked up in `mockups/status-flow.html` (2026-11-09): A payments decide paid, B one derived status line plus one action (recommended), C keep the switch and link it. Custom statuses depend on the pick: with B they become labels beside the derived state. Jack chose B on 2026-11-09. Built on branch `status-flow` (off `accounting-ui`, not merged, not pushed): status row, Mark sent, Paid in full, Undo last payment; Unmark sent only while no payment exists; custom statuses stay a later feature as labels beside the derived status. 33 tests pass; screenshots checked. Overpaid and credited cases fixed on `status-flow` (2026-11-09, commit after 65aa66e, not pushed): refund notes made for an overpayment are marked `refund` and no longer count as credit, so a surplus is counted once; the status row reads `Paid · overpaid £X` or, when a credit note covers the whole invoice with no payments, `Credited`. 35 tests pass. Two UI fixes added on `status-flow` (2026-11-09): the window drags by its background and the gaps between panels (`-webkit-app-region` on `body`, no-drag on `.side`, `.main`, `.modal`, `.toast`; headers stay drag), and hover tooltips on the status dots (sidebar and Total row, wording from the state, e.g. `Overdue · 25 days, £190.00 still due`), the Overdue and Repeating badges, the preview Fit/Fill button, the × buttons, the line duplicate/remove buttons, the Settings button and the toast ×. English only: the renderer has no translation keys yet (translations live on `feat/translations`). Drag is checked by computed style only, not by hand. To do: Jack checks it in the dev app, then merge into `main` and release 1.1.1 or 1.2.0.

## Accounting features (built on `accounting-ui`, not merged)

Payments and part payments, quotes to invoice, recurring drafts, income summary by month/client/tax year with CSV, per-client details, overdue list with reminder emails, expenses with receipts and profit, credit notes and void. See README, Accounting.

- Unchecked: the new pages in the running app against real data, the Choose file dialog for receipts (not driven by tests), Copy reminder pasted into Gmail.
- Open: expenses use the gross amount (right for a business not registered for VAT); a VAT-registered business would want net. Quotes are valid for a fixed 30 days (no setting yet). Credit notes only apply to the invoice they name.

## CLI for AI and scripts (built 2026-11-06 on branch `cli-mode`, on top of `main` with accounting; not merged to `main`)

Headless mode so an AI agent or script can run the app: `Invoice --cli <command> --json`, with an `invoice` shim on the PATH.

- Step 1: move the logic out of the `ipcMain.handle` bodies in `main.js` into `src/ops.js` (takes the stores, returns plain data). IPC and CLI both call it; behaviour unchanged, tests cover it.
- Step 2: `src/cli.js` in the Electron main process: parse args, skip the window and the single-instance lock, run an op, print JSON, exit with a code. PDFs still render through `src/pdf.js`; bank details still come from the keychain.
- Step 3: the running window reloads when `history.json` or `clients.json` change on disk.
- Step 4: `invoice mcp` (stdio MCP server over the same ops) and a README section for agents.
- Rules: no command prints profile values or bank details; delete, void and clear need `--yes`; `--dry-run` on writes; no sending email.
- Unchecked: the window refreshing live on a real CLI write, the packaged app's keychain prompt on first CLI use, `npm run build` with the new files, the `ln -s` shim against an installed app.
- Commands: `next`, `list`, `show`, `create` (JSON on stdin), `edit`, `status`, `pay`, `void`, `remind`, `clients`, `expenses`, `summary`, `export`, `doctor`.

## Future features (gaps vs Manta, github.com/hql287/Manta, checked 2026-11-06)

Built on branches in `.claude/worktrees/future-features`, not merged. Re-merged on `main` after v1.1.0 (with the CLI) on 2026-11-07 and reviewed; they stack, so merging `feat/cross-platform` brings in all of them:

- `feat/form-polish`: logo upload, drag to reorder lines, hide client address or project from the form (and from the invoice and the Repeating list). The CLI honours the logo and the hidden project (`src/logo.js`, `src/ops.js`).
- `feat/templates`: bold and compact styles, text size, closing line.
- `feat/translations` (form-polish + templates): Spanish, French, German for the whole interface and the invoice. Emails and reminders stay English.
- `feat/cross-platform` (translations + this): Windows and Linux window, `npm run build:win` and `build:linux` (built, never run on those systems). Alt replaces Option in shortcuts off the Mac. The CLI shell script is Mac and Linux only.
- Unchecked: the logo dialog, dragging lines and the language switch in the running app (screenshots only).
- `wip/early-accounting-draft`: an old uncommitted accounting draft from the main checkout, kept as a backup; superseded, can be deleted.

Still to build (now unblocked, accounting is in `main`):

- Custom statuses (on hold until the Payments and status flow rethink): user-defined invoice statuses next to draft, sent, paid, overdue, part paid and void.

Not planned: VAT returns (Making Tax Digital), bank feeds, online payment links, payroll, multiple users.

## QuickBooks gaps (checked 2026-11-10)

QuickBooks Online plus Intuit's Claude connector (launched 2026-04-23, US only, needs a paid subscription). This app already has the same idea built in: `src/mcp.js` serves 28 tools over stdio.

All ten built on branch `claude/qb-gaps-26e9e3` (off `feat/receipts`, 2026-11-10), one commit per feature (2-4 and 7-8 share commits), with tests and screenshots. Waiting for Jack's click-through and merge. Each feature has CLI/MCP tools. Receipt scanning works free through a JXA script calling Vision; no Swift helper needed. Follow-ups: add the 2027/28 tax row each April in `src/tax.js`.

Scope as planned:
1. Claude connector setup: "Connect to Claude" in Settings that installs the MCP server in Claude Desktop (a `.mcpb` bundle or a written config entry), plus a short guide. Add tools for whatever below lands.
2. Products and services: saved line items with description, unit and rate; pick from a list on the form.
3. Discounts and deposits: a percentage or fixed discount line, and a deposit request that shows "deposit due" and counts towards the balance.
4. Customer statements: a PDF per client listing open and paid invoices, credits and the balance.
5. Reports: profit and loss for any date range, aged receivables (0-30, 31-60, 61-90, 90+), income by client, all with CSV export.
6. Mileage: log trips, priced at HMRC 45p a mile for the first 10,000 then 25p, counted as expenses.
7. Time tracking: a start/stop timer per client and project, turned into invoice lines.
8. Self Assessment estimate: income tax and Class 4 NI from the tax year's profit. Rates go in one table, and it's labelled as an estimate.
9. Bank statement import: a CSV from any bank, matched against open invoices and expenses so you can confirm payments.
10. Receipt scanning: read the date, total and merchant from a receipt photo with macOS Vision (on-device, free) to pre-fill an expense.

Later or not zero cost: see `docs/paid-features-and-self-hosting.md` (bank feeds, card payments, client portal, MTD, payroll, multi-user via an optional self-hosted team server).
