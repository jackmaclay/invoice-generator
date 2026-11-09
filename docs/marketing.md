# Marketing ideas

Status: ideas only, nothing posted. Blocked on a notarised build (see TODO, Distribution): an unsigned download shows a Gatekeeper warning that kills trust.

## Who it is for

UK freelancers and sole traders who invoice a handful of clients and do not want a subscription: designers, developers, tradespeople, consultants. They currently use Word templates, Excel, or FreeAgent/Xero/QuickBooks at £10-30 a month.

## What sets it apart

- Local only. Data stays on the Mac; no account, no cloud, no login.
- One-off or free, no subscription.
- Looks like a Mac app (glass sidebar, live preview, dark mode).
- UK-aware: tax year overview (6 April to 5 April), sort code and account number kept in the keychain, credit notes, quotes, reminder emails.
- Invoice preview and PDF come from the same HTML, so what you see is what you send.

## Assets to make first

1. Notarised dmg on a GitHub Release (needs the Developer ID certificate).
2. Five screenshots from `npx electron test/shot.js`: new invoice with live preview, Overview, Overdue, dark mode, the three invoice styles side by side.
3. A 20-30 second screen recording: fill a form, preview updates, Save, PDF opens.
4. One-page site on jdmm.dev: headline, recording, download button, tip link, FAQ (is my data uploaded: no).
5. Public GitHub repo with a README aimed at users (current README is developer-facing). Needs a licence decision: package.json says private and MIT.

## Channels

- Reddit: r/freelanceuk, r/UKPersonalFinance (only if a post fits their rules), r/macapps, r/SideProject, r/selfhosted-adjacent "local first" posts. Lead with the problem, not the app.
- Show HN: "Show HN: A local-first invoice app for UK freelancers (Electron)". Post on a weekday morning US time.
- Product Hunt: needs the site, the recording and a maker comment.
- Indie Hackers build log: the accounting-ui story (quotes, credit notes, recurring) is a good post.
- Mac directories: AlternativeTo (list as alternative to FreeAgent, Invoice Ninja, Wave), MacUpdate, Setapp is unlikely at this size.
- Short video (TikTok/Reels/Shorts): "I stopped paying £19/month for invoicing" with the screen recording. The `brag-ios` skill is iOS only, so this is a manual screen capture.
- SEO pages on the site: "free invoice generator Mac", "UK invoice template with sort code", "credit note vs invoice", "how to chase an overdue invoice" (the reminder wording is already written in the app).
- Word of mouth: Jack's freelance clients and contacts. The invoice PDF itself could carry no branding, so a footer credit would have to be an opt-in setting.

## Messaging lines to test

- "Invoices that stay on your Mac."
- "No subscription, no account, no cloud."
- "Quotes, invoices, credit notes and reminders, without the accounting suite."
- "Your tax year at a glance."

## Order of work

1. Developer ID certificate, notarised build, GitHub Release.
2. Screenshots and recording.
3. Site page with download and tip link (see `docs/tip-link-plan.md`).
4. Soft launch to a few freelancers for feedback.
5. Reddit and Show HN, then Product Hunt a week later.

## Open

- Free or paid? A tip link fits free. A one-off price (e.g. £9-15) needs a payment provider and licence keys, which is a different build.
- Apple Silicon only today; an Intel build would widen the audience.
- Windows is out of scope (Mac-specific keychain and Quick Look).
