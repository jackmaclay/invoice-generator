'use strict';
// Launches the real app against scratch folders, drives it, and saves screenshots.
// Run: npx electron test/shot.js <output-dir> [names]
// names: comma-separated parts of shot names (e.g. receipt-stale, 19b). The flow still runs, since states build on
// each other, but only matching shots are captured and the run stops after the last one.
const fs = require('fs');
const path = require('path');
const { app, BrowserWindow, nativeTheme } = require('electron');

const out = path.resolve(process.argv[2] || 'shots');
const ALIASES = { 'receipt-stale': '19b-receipt-out-of-date' };
const only = (process.argv[3] || '').split(',').filter(Boolean).map((n) => ALIASES[n] || n);
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
Object.assign(process.env, {
  INVOICE_TEST: '1', INVOICE_USERDATA: path.join(out, 'userdata'), INVOICE_OUT: path.join(out, 'invoices'),
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

process.on('unhandledRejection', (e) => { fs.writeFileSync(path.join(out, 'error.txt'), String(e && e.stack || e)); app.exit(1); });
app.whenReady().then(async () => {
  require('../main.js');
  await sleep(1500);
  const win = BrowserWindow.getAllWindows()[0];
  win.showInactive();
  const rlog = [];
  win.webContents.on('console-message', (e) => rlog.push(`[console ${e.level}] ${e.message} (${path.basename(e.sourceId || '')}:${e.lineNumber})`));
  win.webContents.on('did-fail-load', (_e, code, desc) => rlog.push(`[did-fail-load] ${code} ${desc}`));
  win.webContents.on('preload-error', (_e, file, error) => rlog.push(`[preload-error] ${file}: ${error}`));
  win.webContents.on('render-process-gone', (_e, details) => rlog.push(`[render-process-gone] ${details.reason}`));
  win.webContents.reload();
  // The profile loads in the background; wait until the window has it.
  for (let i = 0; i < 60; i++) { await sleep(500); if (await win.webContents.executeJavaScript('!!(window.S && S.fields)').catch(() => false)) break; }
  let done = false;
  const run = (code) => (done ? new Promise(() => {}) : win.webContents.executeJavaScript(code));
  // The hidden window can hand back the previous frame, so the first capture is thrown away.
  const log = [];
  const left = new Set(only);
  const shot = async (name) => {
    if (only.length && !only.some((n) => name.includes(n))) return;
    await capture(name);
    only.filter((n) => name.includes(n)).forEach((n) => left.delete(n));
    if (only.length && !left.size) { done = true; await sleep(300); fs.writeFileSync(path.join(out, 'log.txt'), log.concat(rlog).join('\n')); app.exit(0); await new Promise(() => {}); }
  };
  const capture = async (name) => { await sleep(500); await win.webContents.capturePage(); await sleep(400); await win.webContents.capturePage(); await sleep(400); fs.writeFileSync(path.join(out, `${name}.png`), (await win.webContents.capturePage()).toPNG()); };

  fs.writeFileSync(path.join(out, 'early-log.txt'), rlog.join('\n'));
  await shot('1-new-empty');
  await run(`(async () => {
    const set = (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
    set('f-name', 'Jane Smith'); set('f-co', 'Acme Ltd'); set('f-addr', '1 High Street\\nTown, AB1 2CD'); set('f-project', 'Website redesign');
    await new Promise(r => setTimeout(r, 400));
    const row = document.querySelector('.line');
    row.querySelector('[data-k=description]').value = 'Development work'; row.querySelector('[data-k=hours]').value = '8'; row.querySelector('[data-k=rate]').value = '20';
    row.dispatchEvent(new Event('input', { bubbles: true }));
    row.querySelectorAll('button')[0].click();
    return document.getElementById('f-number').value;
  })()`).then((n) => log.push(`suggested number: ${n}`));
  await shot('2-new-filled');

  // Logo, hidden project field and keyboard reordering of lines.
  fs.writeFileSync(path.join(out, 'userdata', 'logo.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="40"><rect width="120" height="40" rx="8" fill="#2563EB"/><text x="60" y="26" font-size="16" text-anchor="middle" fill="#fff" font-family="Helvetica">ACME</text></svg>');
  await run(`api.saveConfig({ ...S.values, LOGO: 'logo.svg' }).then((r) => reload().then(() => JSON.stringify(r)))`).then((r) => log.push('logo save: ' + r)).catch((e) => log.push('logo save failed: ' + e.message));
  await run(`document.getElementById('add').click()`);
  log.push('reorder: ' + await run(`(() => {
    const rows = () => [...document.querySelectorAll('#lines .line')];
    rows()[1].querySelector('[data-k=description]').value = 'Second'; rows()[1].querySelector('[data-k=hours]').value = '1'; rows()[1].querySelector('[data-k=rate]').value = '20'; rows()[1].dispatchEvent(new Event('input', { bubbles: true }));
    rows()[1].querySelector('.grip').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', altKey: true, bubbles: true }));
    return rows().map((r) => r.querySelector('[data-k=description]').value).join(' > ');
  })()`));
  await shot('2b-new-logo-reordered');

  await run(`document.getElementById('go').click()`);
  await sleep(9000);
  log.push('after generate view title: ' + await run(`document.getElementById('title').textContent`));
  await shot('3-detail');

  await shot('3b-detail-draft');
  await run(`document.getElementById('mark').click()`);
  await sleep(800);
  await shot('4-detail-sent');
  await run(`document.getElementById('paidfull').click()`);
  await sleep(800);
  await shot('4b-detail-paid');
  await run(`document.getElementById('undo').click()`);
  await sleep(800);
  await shot('4c-detail-undone');

  await run(`document.getElementById('nav-settings').click()`);
  await shot('5-settings');
  await run(`document.getElementById('show-project').click()`);
  await sleep(900);
  await shot('5a-settings-project-hidden');
  await run(`document.getElementById('view').scrollTop = 99999`);
  await shot('5a2-settings-app');
  await run(`document.getElementById('show-project').click()`);
  for (const style of ['modern', 'minimal', 'bold', 'compact']) {
    await run(`(() => { const el = document.getElementById('style'); el.value = '${style}'; el.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await sleep(900);
    await shot(`5s-style-${style}`);
  }
  await run(`(() => { const el = document.getElementById('size'); el.value = 'large'; el.dispatchEvent(new Event('change', { bubbles: true })); const c = document.querySelector('[data-key=CLOSING_NOTE]'); c.value = 'Many thanks,'; c.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await sleep(900);
  log.push('large applied: ' + await run(`(() => { const h = document.querySelector('iframe').srcdoc; return [h.includes('11.5pt'), h.includes('Many thanks,'), document.getElementById('size').value].join(' '); })()`));
  await shot('5t-compact-large-closing');
  await run(`(() => { const el = document.getElementById('style'); el.value = 'classic'; el.dispatchEvent(new Event('change', { bubbles: true })); const z = document.getElementById('size'); z.value = 'medium'; z.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await sleep(900);

  nativeTheme.themeSource = 'light';
  await sleep(600);
  await shot('5b-settings-light');
  await run(`document.getElementById('support').scrollIntoView({ block: 'center' })`);
  await sleep(300);
  await shot('5d-settings-support');
  await run(`document.getElementById('nav-new').click()`);
  await shot('5c-new-light');
  nativeTheme.themeSource = 'dark';
  await sleep(600);
  await run(`document.getElementById('nav-new').click()`);
  await shot('6-new-dark');
  await run(`document.querySelector('#history .row').click()`);
  await shot('7-detail-dark');


  // ---- accounting features: seed through the same IPC the window uses, then look at each page ----
  const call = (code) => run(`(async () => JSON.stringify(await ${code}))()`).then(JSON.parse);
  const line = (d, hours, rate) => ({ date: d, description: 'Development work', hours, rate });
  const base = { bill_to: 'Sam Jones, Birch Studio', bill_to_address: '2 Mill Lane\nTown, CD3 4EF', project: 'Brand site', lines: [line('01/10/2026', '10', '40')] };
  const old = await call(`api.generate(${JSON.stringify({ ...base, kind: 'invoice', number: 'BS-2026-001', date: '1 October 2026', terms: '14' })})`);
  await call(`api.updateEntry(${JSON.stringify(old.entry.id)}, { status: 'sent' })`);
  await call(`api.addPayment(${JSON.stringify(old.entry.id)}, { amount: '150', date: '2026-10-20', method: 'Bank transfer' })`);
  const quote = await call(`api.generate(${JSON.stringify({ ...base, kind: 'quote', number: 'QBS-2026-001', date: '3 November 2026', project: 'Mobile app', lines: [line('03/11/2026', '20', '45')] })})`);
  const credit = await call(`api.generate(${JSON.stringify({ ...base, kind: 'credit', number: 'CNBS-2026-001', credit_for: 'BS-2026-001', date: '4 November 2026', lines: [line('04/11/2026', '1', '-40')] })})`);
  await call(`api.saveClient('Sam Jones, Birch Studio', { email: 'sam@example.com', rate: '40', terms: '30' })`);
  await call(`api.addExpense({ date: '2026-11-02', category: 'Software', description: 'Design tool', amount: '12.00', vat: '2.00' })`);
  await call(`api.addExpense({ date: '2026-10-15', category: 'Travel', description: 'Train to client', amount: '48.60', vat: '0' })`);
  await call(`api.addRecurring(${JSON.stringify(old.entry.id)}, 'monthly', '2026-11-01')`);
  log.push('seed: ' + JSON.stringify([old.ok, quote.ok, credit.ok]) + ' ' + [old.error, quote.error, credit.error].filter(Boolean).join('; '));
  await run(`reload().then(() => go('detail', ${JSON.stringify(old.entry.id)}))`);
  await sleep(800);
  await shot('8-detail-part-paid');
  await run(`reload().then(() => go('detail', ${JSON.stringify(quote.entry.id)}))`);
  await shot('9-detail-quote');
  for (const v of ['overview', 'overdue', 'expenses', 'clients', 'recurring']) {
    await run(`document.getElementById('nav-${v}').click()`);
    await sleep(700);
    await shot(`10-${v}`);
  }
  await run(`document.getElementById('nav-new').click()`);
  await run(`reload().then(() => go('detail', ${JSON.stringify(old.entry.id)})).then(() => document.getElementById('credit').click())`);
  log.push('credit form: ' + await run(`document.getElementById('title').textContent + ' | ' + document.getElementById('f-number').value + ' | ' + document.getElementById('f-credit').value + ' | ' + document.getElementById('tot').textContent`));
  await shot('11-new-credit-note');
  log.push('sidebar badges: ' + await run(`document.getElementById('b-overdue').textContent + '/' + document.getElementById('b-recurring').textContent`));
  const sum = await call('api.summary("all")');
  log.push('summary: ' + JSON.stringify({ ...sum.summary, months: undefined, clients: undefined }));

  // ---- confirm sheets, overpayment and the new Repeating table ----
  await run(`reload().then(() => go('detail', ${JSON.stringify(old.entry.id)}))`);
  await sleep(600);
  await run(`(() => { const a = document.getElementById('p-amt'); a.value = '999'; document.getElementById('p-go').click(); })()`);
  await sleep(300);
  await shot('12-overpay-sheet');
  await run(`document.getElementById('m-cancel').click()`);
  await run(`(() => { const a = document.getElementById('p-amt'); a.value = 'abc'; document.getElementById('p-go').click(); })()`);
  await shot('12b-payment-error');
  log.push('payment error text: ' + await run(`document.getElementById('p-err').textContent`));
  await run(`document.getElementById('void').click()`);
  await sleep(300);
  await shot('13-void-sheet');
  await run(`document.getElementById('m-cancel').click()`);
  const over = await call(`api.addPayment(${JSON.stringify(old.entry.id)}, { amount: '250', date: '2026-11-05', method: 'Cash' }, { allowOver: true, creditNote: true })`);
  await run('reload()');
  log.push('overpay ok: ' + over.ok + ' credit drafts: ' + await run(`S.history.filter((e) => e.kind === 'credit' && !e.pdf).map((e) => e.number + ' ' + e.total).join(', ')`)
    + ' status: ' + await run(`S.history.find((e) => e.id === ${JSON.stringify(old.entry.id)}).effective`));
  await run(`go('detail', ${JSON.stringify(old.entry.id)})`);
  await sleep(600);
  await shot('16-overpaid-refunded');
  await call(`api.addPayment(${JSON.stringify(old.entry.id)}, { amount: '10', date: '2026-11-05', method: 'Cash' }, { allowOver: true })`);
  await run('reload()');
  await run(`go('detail', ${JSON.stringify(old.entry.id)})`);
  await sleep(600);
  await shot('17-overpaid');
  log.push('tips: ' + await run(`[...document.querySelectorAll('.row .rp')].map((e) => e.title).join(' | ')`));
  log.push('badge tips: ' + await run(`[...document.querySelectorAll('.badge')].filter((b) => !b.hidden).map((b) => b.title).join(' | ')`));
  log.push('drag: ' + await run(`['body', '.side', '.side-top', '.main', '.top', '.scroll', '#modal'].map((q) => q + '=' + (getComputedStyle(document.querySelector(q)).webkitAppRegion || '?')).join(' ')`));
  log.push('overpaid: ' + await run(`S.history.find((e) => e.id === ${JSON.stringify(old.entry.id)}).overpaidText`));
  // ---- receipt for the now-paid invoice ----
  await run(`reload().then(() => go('detail', ${JSON.stringify(old.entry.id)}))`);
  await sleep(600);
  await shot('18-paid-make-receipt');
  log.push('receipt button: ' + await run(`document.getElementById('receipt').textContent`));
  await run(`document.getElementById('receipt').click()`);
  await sleep(1500);
  await shot('19-receipt');
  log.push('receipt: ' + await run(`(() => { const e = S.history.find((x) => x.kind === 'receipt'); return e.number + ' ' + e.total + ' ' + e.effective; })()`));
  await run(`reload().then(() => go('detail', ${JSON.stringify(old.entry.id)}))`);
  await sleep(400);
  log.push('receipt button after: ' + await run(`document.getElementById('receipt').textContent`));
  // Same total, new date: the receipt goes out of date and says so on its page, in the sidebar and on the invoice.
  const oid = JSON.stringify(old.entry.id);
  const lastPay = await run(`S.history.find((e) => e.id === ${oid}).payments.slice(-1)[0].id`);
  await call(`api.removePayment(${oid}, ${JSON.stringify(lastPay)})`);
  await call(`api.addPayment(${oid}, { amount: '10', date: '2026-11-17', method: 'Cash' }, { allowOver: true })`);
  await run(`reload().then(() => go('detail', S.history.find((x) => x.kind === 'receipt').id))`);
  await sleep(600);
  await shot('19b-receipt-out-of-date');
  log.push('stale: ' + await run(`[document.querySelector('.note.err.center') && document.querySelector('.note.err.center').textContent, document.getElementById('receipt').textContent, [...document.querySelectorAll('.dot.stale')].map((d) => d.title).join(' | ')].join(' / ')`));
  await run(`document.getElementById('receipt').click()`);
  await sleep(1500);
  log.push('stale after update: ' + await run(`document.querySelectorAll('.dot.stale').length + ' ' + !!document.querySelector('.note.err.center')`));
  await run(`document.getElementById('nav-recurring').click()`);
  await sleep(500);
  await run(`document.querySelector('tr.pick[data-id]').click()`);
  await shot('14-repeating-table');
  await run(`document.getElementById('new-rep').click()`);
  await shot('15-repeating-new');
  // Other languages: the interface and the invoice follow the Language setting.
  for (const lang of ['de', 'es']) {
    await run(`document.getElementById('nav-settings').click()`);
    await sleep(400);
    await run(`(() => { const el = document.getElementById('language'); el.value = '${lang}'; el.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await sleep(1200);
    await shot(`8-${lang}-settings`);
    await run(`document.getElementById('nav-new').click()`);
    await shot(`8-${lang}-new`);
    await run(`document.querySelector('#history .row').click()`);
    await shot(`8-${lang}-detail`);
    for (const page of ['overview', 'overdue', 'expenses', 'clients', 'recurring']) {
      await run(`document.getElementById('nav-${page}').click()`);
      await sleep(500);
      await shot(`8-${lang}-${page}`);
    }
    await run(`document.getElementById('nav-settings').click()`);
    await sleep(400);
    await run(`document.querySelector('[data-rem="1"]').click()`);
    await shot(`8-${lang}-reminder`);
  }
  await run(`document.getElementById('nav-settings').click()`);
  await sleep(400);
  await run(`(() => { const el = document.getElementById('language'); el.value = 'en'; el.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await sleep(800);

  const files = fs.readdirSync(path.join(out, 'invoices'), { recursive: true }).map(String);
  log.push('files: ' + files.join(', '));
  fs.writeFileSync(path.join(out, 'log.txt'), log.concat(rlog).join('\n'));
  app.quit();
});
