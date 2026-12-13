# Launch post drafts

Drafts only, nothing posted. Jack posts. Video for Reddit: `~/Library/Caches/app-promo-video/invoice/finals/invoice-promo-fast.mp4` (AI cut, 60s), uploaded as a native video. Check each subreddit's self-promotion rules on the day.

## r/MacAppScout (r/macapps)

Rule 3 wants: why you built it, the problem, what it does, pricing, how it fits beside existing tools, a demo, no clickbait.

Title: I made a free invoicing app for Mac that keeps everything on your Mac

Body:

I freelance and didn't want to pay a monthly subscription just to send a few invoices, so I built my own.

Invoices, quotes, credit notes and receipts, part payments, expenses and tax year totals. Everything stays on your Mac, no account.

It's not accounting software like Xero or QuickBooks, just a step up from a Word template that tracks what's been paid.

Free, open source, signed by Apple. Apple Silicon only for now.

https://jdmm.dev/invoice/

Feedback welcome.

## r/SideProject

Title: Built a local-only invoice app for Mac because I didn't want another subscription

Body:

Freelancer here. I was paying for invoicing software just to send a few invoices a month, so I made my own Mac app and now use it for all my client work.

- Invoices, quotes, credit notes and receipts, saved as PDFs
- Part payments, overdue tracking and reminder emails
- Expenses with receipts, repeating invoices, tax year totals
- A command line and MCP server, so an AI agent can make invoices (that's what the video shows)
- Everything stays on your Mac, no account

Free and open source (GPL-3.0), signed and notarised by Apple.

https://jdmm.dev/invoice/

Built with Electron. The invoice preview and the PDF come from the same HTML, so what you see is what you send. Would love feedback, especially from other freelancers.

## Show HN

Title: Show HN: Invoice – a free, local-only invoicing app for Mac

URL: https://jdmm.dev/invoice/

First comment:

I'm a freelancer in the UK and built this for my own invoicing after getting tired of paying a subscription for a few invoices a month.

It's an Electron app. Data is plain JSON and PDFs in a folder you choose, and bank details go in the macOS keychain. There's no account or server; the only network call is an update check against jdmm.dev.

Beyond invoices it does quotes that convert to invoices, credit notes, receipts, part payments, expenses, repeating invoices as drafts, and a UK tax year overview with CSV export.

The same operations are exposed through a CLI and an MCP server from one tool table, so a script or an AI agent can make and send invoices without driving the UI.

Source is GPL-3.0: https://github.com/jackmaclay/invoice-generator

Apple Silicon only for now. Interested in what people think, and whether an Intel or Windows build would be worth it.

## Product Hunt (a week after Show HN)

Tagline: Free invoices, quotes and receipts that stay on your Mac

Description: Invoice is a free Mac app for freelancers. Make invoices, quotes, credit notes and receipts, track part payments and expenses, and see your tax year totals. No account, no cloud. It also has a CLI and MCP server so AI agents can invoice for you.

Maker comment: same as the Show HN first comment, shortened. Media: both promo videos, plus the four screenshots from jdmm.dev/invoice.
