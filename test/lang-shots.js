'use strict';
// Every page and state in every language, at the default and the smallest window size, with a check for text
// that is cut off, overflows its box, wraps a button onto two lines or runs off screen.
// Run: npx electron test/lang-shots.js <output-dir>   (writes <lang>-<size>/<n>-<state>.png and report.txt)
const fs = require('fs');
const path = require('path');
const { app, BrowserWindow } = require('electron');

const out = path.resolve(process.argv[2] || 'lang-shots');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
Object.assign(process.env, { INVOICE_TEST: '1', INVOICE_USERDATA: path.join(out, 'userdata'), INVOICE_OUT: path.join(out, 'invoices') });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const LANGS = (process.env.LANGS || 'en,es,fr,de').split(',');
const SIZES = [['default', 1120, 780], ['small', 860, 560]];

// Runs in the page. Lists visible text that does not fit.
const CHECK = `(() => {
  const bad = [];
  const vw = document.documentElement.clientWidth;
  const label = (el) => (el.id ? '#' + el.id : el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\\s+/).join('.') : ''));
  const text = (el) => (el.innerText || el.value || '').trim().replace(/\\s+/g, ' ').slice(0, 60);
  const ctx = document.createElement('canvas').getContext('2d');
  for (const el of document.querySelectorAll('.side *, .main *, .modal *')) {
    if (!el.getClientRects().length || ['svg', 'path', 'circle', 'rect', 'i', 'img', 'textarea', 'br', 'option'].includes(el.tagName.toLowerCase())) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden') continue;
    const r = el.getBoundingClientRect();
    if (!r.width) continue;
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (el.tagName === 'SELECT') {
      ctx.font = cs.font;
      const opt = el.options[el.selectedIndex];
      if (opt && ctx.measureText(opt.text).width > el.clientWidth - 14) bad.push(['select cut', label(el), opt.text]);
      continue;
    }
    if (el.tagName === 'INPUT') {
      if (el.value && el.scrollWidth > el.clientWidth + 1 && el.type !== 'date') bad.push(['input cut', label(el), el.value.slice(0, 60)]);
      if (!el.value && el.placeholder) { ctx.font = cs.font; if (ctx.measureText(el.placeholder).width > el.clientWidth - 16) bad.push(['placeholder cut', label(el), el.placeholder]); }
      continue;
    }
    if (own && el.scrollWidth > el.clientWidth + 1 && cs.overflowX !== 'auto' && cs.overflowX !== 'scroll') bad.push(['cut', label(el), text(el)]);
    if (own && (r.right > vw + 1 || r.left < -1)) bad.push(['off screen', label(el), text(el)]);
    // Buttons, labels, headings and status text should sit on one line.
    if (own && el.matches('button, label, th, h1, .tag, .badge, .cap, .info > span, .nav span, .rn, .rp, .seg button, .chead span')) {
      // Text nodes only: a dot or tag beside the text sits on its own baseline and is not a second line.
      const tops = [];
      for (const node of el.childNodes) {
        if (node.nodeType !== 3 || !node.textContent.trim()) continue;
        const range = document.createRange(); range.selectNodeContents(node);
        for (const x of range.getClientRects()) if (x.width > 1) tops.push(x.top);
      }
      tops.sort((p, q) => p - q);
      const fs = parseFloat(cs.fontSize);
      if (tops.some((v, i) => i && v - tops[i - 1] > fs * 0.8)) bad.push(['wraps', label(el), text(el)]);
    }
  }
  // A raw key on screen means a string is missing from the dictionaries.
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const s = node.textContent.trim();
    if (/^[a-z]+_[a-z0-9_]+$/.test(s) && node.parentElement.getClientRects().length) bad.push(['raw key', label(node.parentElement), s]);
  }
  const view = document.getElementById('view');
  if (view && !view.innerText.trim()) bad.push(['blank page', '#view', '']);
  for (const t of document.querySelectorAll('table')) {
    const p = t.parentElement;
    if (t.getClientRects().length && t.getBoundingClientRect().right > p.getBoundingClientRect().right + 1) bad.push(['table wider than its box', label(p), '']);
  }
  const seen = new Set();
  return bad.filter((b) => { const k = b.join('|'); if (seen.has(k)) return false; seen.add(k); return true; });
})()`;

process.on('unhandledRejection', (e) => { fs.writeFileSync(path.join(out, 'error.txt'), String(e && e.stack || e)); app.exit(1); });
app.whenReady().then(async () => {
  require('../main.js');
  await sleep(1500);
  const win = BrowserWindow.getAllWindows()[0];
  win.showInactive();
  win.webContents.reload();
  for (let i = 0; i < 60; i++) { await sleep(500); if (await win.webContents.executeJavaScript('!!(window.S && S.fields)').catch(() => false)) break; }
  const run = (code) => win.webContents.executeJavaScript(code);
  const call = (code) => run(`(async () => JSON.stringify(await ${code}))()`).then(JSON.parse);
  const report = [];
  let dir = '';
  let n = 0;
  const shot = async (name) => {
    // The hidden window can hand back an earlier frame, so two captures are thrown away first.
    await sleep(600); await win.webContents.capturePage(); await sleep(400); await win.webContents.capturePage(); await sleep(400);
    n += 1;
    const file = path.join(dir, `${String(n).padStart(2, '0')}-${name}.png`);
    fs.writeFileSync(file, (await win.webContents.capturePage()).toPNG());
    const bad = await run(CHECK);
    report.push(`${path.relative(out, file)}: ${bad.length ? 'FAIL' : 'ok'}`);
    for (const b of bad) report.push(`    ${b[0]}  ${b[1]}  "${b[2]}"`);
  };

  // ---- seed one of everything, in English, through the window's own API ----
  await call(`api.saveConfig({ ...S.values, NAME: 'Test Person', ADDRESS: '1 Test Street, Town, AB1 2CD', EMAIL: 'test@example.com', ACCOUNT_NAME: 'Test Person', ACCOUNT_NUMBER: '12345678', SORT_CODE: '11-22-33', PAYMENT_TERMS_DAYS: '14', DEFAULT_RATE: '40' })`);
  const line = (d, hours, rate, description = 'Development work') => ({ date: d, description, hours, rate });
  const doc = (number, extra = {}) => ({ kind: 'invoice', number, bill_to: 'Sam Jones, Birch Studio', bill_to_address: '2 Mill Lane\nTown, CD3 4EF', project: 'Brand site', date: '1 November 2026', terms: '60', lines: [line('01/11/2026', '10', '40'), line('02/11/2026', '2', '40', 'Design review and changes')], ...extra });
  const make = async (number, extra) => (await call(`api.generate(${JSON.stringify(doc(number, extra))})`)).entry.id;
  const sent = (id) => call(`api.updateEntry(${JSON.stringify(id)}, { status: 'sent' })`);
  const pay = (id, amount, opts = {}) => call(`api.addPayment(${JSON.stringify(id)}, { amount: '${amount}', date: '2026-11-05', method: 'Bank transfer' }, ${JSON.stringify(opts)})`);
  const ids = {};
  ids.draft = await make('BS-2026-001');
  ids.sent = await make('BS-2026-002'); await sent(ids.sent);
  ids.part = await make('BS-2026-003'); await sent(ids.part); await pay(ids.part, '200');
  ids.overdue = await make('BS-2026-004', { date: '1 October 2026', terms: '14' }); await sent(ids.overdue);
  ids.paid = await make('BS-2026-005'); await sent(ids.paid); await pay(ids.paid, '480');
  ids.overpaid = await make('BS-2026-006'); await sent(ids.overpaid); await pay(ids.overpaid, '500', { allowOver: true });
  ids.credited = await make('BS-2026-007'); await sent(ids.credited);
  ids.credit = (await call(`api.generate(${JSON.stringify({ ...doc('CNBS-2026-001'), kind: 'credit', credit_for: 'BS-2026-007', lines: [line('03/11/2026', '12', '-40')] })})`)).entry.id;
  ids.void = await make('BS-2026-008'); await call(`api.voidEntry(${JSON.stringify(ids.void)}, true)`);
  ids.quote = (await call(`api.generate(${JSON.stringify({ ...doc('QBS-2026-001'), kind: 'quote' })})`)).entry.id;
  ids.receipt = (await call(`api.makeReceipt(${JSON.stringify(ids.paid)})`)).entry.id;
  // A receipt that no longer matches its invoice: made after one payment, then another comes in.
  ids.stale = (await call(`api.makeReceipt(${JSON.stringify(ids.part)})`)).entry.id;
  await pay(ids.part, '30');
  await call(`api.saveClient('Sam Jones, Birch Studio', { email: 'sam@example.com', rate: '40', terms: '30' })`);
  await call(`api.addExpense({ date: '2026-11-02', category: 'Software', description: 'Design tool subscription', amount: '12.00', vat: '2.00' })`);
  await call(`api.addExpense({ date: '2026-10-15', category: 'Travel', description: 'Train to client', amount: '48.60', vat: '0' })`);
  await call(`api.addRecurring(${JSON.stringify(ids.paid)}, 'monthly', '2026-12-01')`);
  await run('reload()');

  const detail = async (name, id) => { await run(`go('detail', ${JSON.stringify(id)})`); await shot(`detail-${name}`); };
  const nav = async (v, name = v) => { await run(`document.getElementById('nav-${v}').click()`); await sleep(300); await shot(name); };
  const click = (sel) => run(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (b) b.click(); return !!b; })()`);

  for (const lang of LANGS) {
    await run(`(async () => { await api.saveConfig({ ...S.values, LANGUAGE: '${lang}' }); await reload(); renderSide(); })()`);
    for (const [size, w, h] of SIZES) {
      win.setSize(w, h);
      await sleep(400);
      dir = path.join(out, `${lang}-${size}`);
      fs.mkdirSync(dir, { recursive: true });
      n = 0;
      await run(`go('new')`); await shot('new-empty');
      await click('[data-show=project] .tick'); await shot('new-project-off'); await click('[data-show=project] .tick');
      for (const s of ['draft', 'sent', 'part', 'overdue', 'paid', 'overpaid', 'credited', 'void', 'quote', 'credit', 'receipt', 'stale']) await detail(s, ids[s]);
      await run(`document.querySelector('#history .row .rp').dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))`); await sleep(500); await shot('tooltip');
      await run(`document.body.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))`);
      await run(`go('detail', ${JSON.stringify(ids.part)})`); await click('#edit'); await shot('edit-form');
      await run(`go('detail', ${JSON.stringify(ids.sent)})`); await click('#credit'); await shot('credit-form');
      await run(`go('detail', ${JSON.stringify(ids.part)})`); await sleep(300);
      // Each sheet is closed and the next state waits for it to go, so no sheet leaks into a later shot.
      const closeSheet = async () => { await click('#m-cancel'); await sleep(400); };
      await run(`(() => { document.getElementById('p-amt').value = '999'; document.getElementById('p-go').click(); })()`); await shot('sheet-overpay'); await closeSheet();
      await click('#void'); await shot('sheet-void'); await closeSheet();
      await click('#del'); await shot('sheet-delete'); await closeSheet();
      await run(`go('detail', ${JSON.stringify(ids.part)})`); await sleep(300); await click('#repeat'); await shot('detail-repeat-open');
      for (const v of ['overview', 'overdue', 'expenses', 'clients']) await nav(v);
      await click('[data-head]'); await shot('clients-open');
      await nav('recurring');
      await click('tr.pick[data-id]'); await shot('recurring-edit');
      await nav('settings', 'settings-top');
      await run(`document.getElementById('show-address').scrollIntoView({ block: 'center' })`); await shot('settings-middle');
      await run(`document.getElementById('clear').scrollIntoView({ block: 'end' })`); await shot('settings-bottom');
      await click('[data-rem="1"]'); await shot('reminder-editor');
    }
  }
  win.setSize(1120, 780);
  await run(`api.saveConfig({ ...S.values, LANGUAGE: 'en' })`);
  const fails = report.filter((l) => l.endsWith('FAIL')).length;
  fs.writeFileSync(path.join(out, 'report.txt'), `${fails} of ${report.filter((l) => /: (ok|FAIL)$/.test(l)).length} screenshots flagged\n\n${report.join('\n')}\n`);
  app.quit();
});
