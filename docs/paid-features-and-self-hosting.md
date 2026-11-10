# Paid features and self-hosting (research, 2026-11-10)

QuickBooks features the app lacks that cost money to run, and how a user or organisation could host them themselves. Free gaps are in TODO.md under "QuickBooks gaps".

## Features with a running cost

| Feature | What it needs | Cost to the user | Self-hostable |
|---|---|---|---|
| Multi-user / organisations | A shared server holding the data, logins and roles | A small VPS (about £4-6 a month) or a machine they already own | Yes: the main subject of this doc |
| Bank feeds | An Open Banking aggregator (GoCardless Bank Account Data, TrueLayer, Plaid, Yapily). Each user brings their own API keys | GoCardless's account-data API has had a free tier; TrueLayer and others are sales-priced. Free tier for new signups unconfirmed | Partly: the keys are the user's, the sync runs on their server |
| Card and bank payments on invoices | A payment provider (Stripe, GoCardless direct debit, SumUp). User's own account | Per-transaction fees, e.g. Stripe UK cards about 1.5% + 20p | Yes: webhooks land on their server and mark invoices paid |
| Client portal (view and pay invoices online) | A public web address | Needs the server below plus a domain (about £10 a year) | Yes |
| Making Tax Digital (VAT and Income Tax) | HMRC developer hub app, fraud-prevention headers, HMRC software recognition (separate for VAT and Income Tax) | Free API, but recognition and ongoing compliance are real work for the developer, not the user | No: recognition belongs to the software maker |
| Payroll (RTI) | HMRC RTI submissions and recognition | As above | No |
| Email sending at volume | Users' own Gmail/Microsoft/SMTP (built on `send-email`) | Free | Already covered |

## Self-hosted team server (proposed design)

The desktop app stays local-first. An optional "team server" adds organisations.

- **What it is:** one Docker image: a small Node server plus SQLite (Postgres optional), the same `src/ops.js` logic as the app, an HTTPS API, and a scheduler for recurring invoices and reminders. Only one instance may run the scheduler.
- **Accounts and roles:** organisation, members invited by email, roles Owner / Accountant / Staff / Read-only, per-user audit log.
- **Sync:** the app keeps working offline and syncs history, clients, expenses and PDFs with the server. Conflicts are resolved per record, and the newest edit wins with a history entry.
- **Where users can run it:**
  1. **A machine they own** (Mac mini, NAS, Raspberry Pi) plus Tailscale for access outside the office. Free.
  2. **A VPS** (Hetzner, DigitalOcean, etc.) with Caddy for automatic HTTPS. About £4-6 a month.
  3. **Railway / Fly.io one-click template.** Around £5 a month.
- **Backups:** a nightly SQLite snapshot and PDF folder to S3-compatible storage (Backblaze B2 is pennies) or a local drive.
- **Integrations hang off it:** bank feeds, payment webhooks and the client portal all need the always-on server, so they come after it.

## Self-hosting guide outline (for users)

1. Choose where to run it (own machine, VPS or template), with costs.
2. Install: `docker compose up -d` with the provided compose file, set `ORG_NAME`, `ADMIN_EMAIL` and the domain.
3. HTTPS: Caddy with automatic certificates, or Tailscale for no public address.
4. In the app: Settings > Team > Connect to server, sign in, migrate local data.
5. Invite members and set roles.
6. Optional: add bank feed keys, payment provider keys and webhook URL, client portal domain.
7. Backups and updates (`docker compose pull`), and restoring from a backup.

## Comparable

Invoice Ninja self-host is the closest existing product (Laravel, MySQL, Redis, headless Chrome for PDFs; 1-2 GB RAM minimum). Its Railway template warns that two replicas double-send recurring invoices, so the scheduler must be single-instance.
