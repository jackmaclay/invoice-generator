# Launch post drafts

Drafts only, nothing posted. Jack posts. Video for Reddit: `~/Library/Caches/app-promo-video/invoice/finals/invoice-promo-fast.mp4` (AI cut, 60s), uploaded as a native video. Check each subreddit's self-promotion rules on the day.

## r/MacAppScout (r/macapps)

Rule 3 wants: why you built it, the problem, what it does, pricing, how it fits beside existing tools, a demo, no clickbait.

Title: I made a free invoicing app for Mac that keeps everything on your Mac

Body:

I freelance and got fed up paying a monthly subscription to send a handful of invoices, so I built my own and have been using it for my own clients.

It does invoices, quotes, credit notes and receipts as PDFs, part payments, expenses with the receipt attached, repeating invoices (they land as drafts for you to check) and tax year totals with a CSV export. English, Spanish, French and German.

No account, no cloud, no tracking. Your data sits in a folder on your Mac. The only thing it sends is an update check.

How it fits with what's out there: it isn't accounting software. FreeAgent, Xero and QuickBooks do bookkeeping, bank feeds and tax returns, and charge monthly for it. Word or Excel templates are free but you end up tracking what's paid by hand. This sits in between: proper invoices and payment tracking, no subscription, nothing online.

Pricing: free, no in-app purchases. There's an optional tip link if you want to say thanks. Signed and notarised by Apple, source on GitHub (GPL-3.0). Apple Silicon only for now.

The video shows Claude Code making invoices through the app's command line, which also works as an MCP server if you use AI agents. You don't need any of that to use it though.

Download: https://jdmm.dev/invoice/

Happy to hear what's missing or broken.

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
