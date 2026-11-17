# Tip link ("buy me a meal deal")

Suggested amount £5. The "Support this app" row in Settings opens `https://revolut.me/jackmaclay` in the browser. The app never handles payment details, so "Nothing leaves the Mac" stays true.

## Decision (2026-11-09)

Revolut.me personal link, not a Revolut Business payment link.

- revolut.me shows "Jack M". The Business checkout link showed Jack's full legal name and capped at 500 payments, so it is not used or stored anywhere.
- No payment cap.
- Revolut's terms restrict business use of a personal account. If tips grow into regular income, move to a Revolut Business link (or Ko-fi / Buy Me a Coffee) and change `SUPPORT_URL`.
- Fees: not confirmed for revolut.me. Check the fee on the first card tip. (The earlier 1% + £0.20 figure was for the Business link.)
- Tip income is taxable; record it for the tax return.

## Other options

| Option | Notes |
|---|---|
| Revolut Business payment link | Customer-set amount, reusable, 500-payment cap per link, shows the account holder's legal name. 1% + £0.20 per payment. |
| Ko-fi / Buy Me a Coffee | Pick-your-own amount, no business account, name and message wall. Ko-fi 0% on donations, BMaC about 5%, plus Stripe or PayPal fees. |
| GitHub Sponsors | Fits if the repo goes public. |

## Code (done 2026-11-09, uncommitted)

- `src/support.js` holds `SUPPORT_URL`.
- `main.js`: `app:support` handler calls `shell.openExternal(SUPPORT_URL)` inside `guard`. The renderer never supplies a URL.
- `preload.js`: `openSupport`. `renderer.js`: "Support this app" row, App section of Settings.
- Test: `test/app.test.js` checks the URL. Shot: `5d-settings-support` in `test/shot.js`.
- `npm test` passes. Needs `npm run build` (main.js changed), not a hotfix.
- Not committed: the branch holds other uncommitted accounting work in the same files. Not pushed.

## If the link ever changes

Installed copies hold the URL, so a change needs a new build. If that becomes a nuisance, point the app at a redirect on jdmm.dev (`jdmm-site/site/_redirects`, a 302 for `/tip`, then `wrangler deploy`). Not set up; `jdmm-site` is untouched.

## Related, separate feature

Payment links printed on invoices (client pays via a link on the PDF) is a different feature and is listed as not planned.
