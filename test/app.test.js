'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const gen = require('../src/generator');
const cfg = require('../src/config');
const { createHistory } = require('../src/history');
const { createClients } = require('../src/clients');
const { effectiveStatus } = require('../src/status');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'invoice-test-'));
const profile = () => ({
  ...cfg.blank(), NAME: 'Test Person', ADDRESS: '1 Test Street, Testville', EMAIL: 'test@example.com', VAT_NOTE: 'VAT not applicable',
  PAYMENT_TERMS_DAYS: '14', ACCOUNT_NAME: 'Test Account', ACCOUNT_NUMBER: '99887766', SORT_CODE: '44-55-66',
});
const data = () => ({
  number: 'AL-2026-001', date: '5 November 2026', bill_to: 'Jane Smith, Acme & Co', bill_to_address: '1 High Street\nTown', project: 'Site <v2>',
  lines: [{ date: '03/11/2026', description: 'Build', hours: '8', rate: '20' }, { date: '04/11/2026', description: 'Fee', amount: '99.5' }],
});

test('money and totals use pence, not floats', () => {
  assert.equal(gen.money(123456), '£1,234.56');
  const { rows, total, totalHours } = gen.buildLines([{ date: 'd', description: 'x', hours: '0.1', rate: '3' }, { date: 'd', description: 'y', amount: '99.5' }]);
  assert.equal(total, 30 + 9950);
  assert.equal(totalHours, 0.1);
  assert.deepEqual(rows[1].slice(2), ['', '', '£99.50']);
  assert.throws(() => gen.buildLines([{ date: 'd', description: 'x', hours: '2' }]), /hours and a rate/);
});

test('dates: long form parses and due date counts from the invoice date', () => {
  assert.equal(gen.longDate(gen.parseLongDate('5 November 2026')), '5 November 2026');
  assert.equal(gen.dueISO({ date: '5 November 2026' }, { PAYMENT_TERMS_DAYS: '14' }), '2026-11-19');
  assert.equal(gen.dueISO({ date: '5 November 2026' }, { PAYMENT_TERMS_DAYS: '' }), '');
});

test('status: sent turns overdue after the due date, paid never does', () => {
  assert.equal(effectiveStatus({ status: 'sent', dueISO: '2026-11-01' }, '2026-11-05'), 'overdue');
  assert.equal(effectiveStatus({ status: 'sent', dueISO: '2026-11-10' }, '2026-11-05'), 'sent');
  assert.equal(effectiveStatus({ status: 'paid', dueISO: '2026-11-01' }, '2026-11-05'), 'paid');
  assert.equal(effectiveStatus({}, '2026-11-05'), 'draft');
});

test('invoice numbers continue from files already in the folder', () => {
  const dir = tmp();
  process.env.INVOICE_OUT = dir;
  fs.mkdirSync(path.join(dir, 'Acme'));
  fs.writeFileSync(path.join(dir, 'Acme', 'AL-2026-004_x.docx'), '');
  assert.equal(gen.nextNumber('AL', 2026), 'AL-2026-005');
  assert.equal(gen.nextNumber('ZZ', 2026), 'ZZ-2026-001');
});

test('email: a short letter with greeting, one line and sign-off, no em dashes', () => {
  const e = gen.buildEmail(data(), 25950, profile(), 'Test <Person>');
  assert.equal(e.subject, 'Invoice AL-2026-001 - Site <v2>');
  assert.equal(e.text, 'Dear Jane,\n\nPlease find attached invoice AL-2026-001 for £259.50, due 19 November 2026.\n\nBest,\nTest <Person>');
  assert.equal(e.html, '<p>Dear Jane,</p><p>Please find attached invoice AL-2026-001 for £259.50, due 19 November 2026.</p><p>Best,<br>Test &lt;Person&gt;</p>');
  assert.ok(!e.text.includes('—') && !e.html.includes('—'));
  assert.match(gen.buildEmail({ ...data(), bill_to: '' }, 25950, profile(), 'T').text, /^Hello,\n/);
});

test('email: wording follows the document language, every kind, no em dashes', () => {
  const kinds = [
    [{ ...data() }, 25950], [{ ...data(), kind: 'quote', number: 'Q-1' }, 25950], [{ ...data(), kind: 'credit', number: 'CN-1', credit_for: 'AL-2026-001' }, -5000],
    [{ ...data(), kind: 'receipt', number: 'R-1', receipt_for: 'AL-2026-001', received: [{ date: '2026-11-04', amount: 10000, method: '' }], invoice_total: 25950, credited: 0 }, 25950],
  ];
  const seen = new Set();
  for (const lang of ['en', 'es', 'fr', 'de']) {
    const config = { ...profile(), LANGUAGE: lang };
    const mails = kinds.map(([d, total]) => gen.buildEmail(d, total, config, 'Test Person'));
    for (let level = 1; level <= 3; level += 1) mails.push(gen.buildReminder(data(), 6000, config, 'Test Person', { level, dueISO: '2026-11-19', daysOverdue: 30 }));
    for (const m of mails) {
      assert.ok(!/[—{}]|undefined/.test(m.text + m.subject), `${lang}: ${m.text}`);
      assert.ok(m.text.endsWith('\nTest Person'));
      seen.add(m.text);
    }
  }
  assert.equal(seen.size, 28);
  assert.match(gen.buildEmail(data(), 25950, { ...profile(), LANGUAGE: 'de' }, 'T').text, /^Hallo Jane,\n\nanbei die Rechnung AL-2026-001 .*19\. November 2026/);
});

test('profile store: sensitive values masked outward, kept when the mask comes back, file is 0600', async () => {
  const dir = tmp();
  const store = cfg.createStore(dir);
  await store.save(profile());
  assert.equal(fs.statSync(store.file).mode & 0o777, 0o600);
  const shown = cfg.masked(store.load());
  assert.equal(shown.ACCOUNT_NUMBER, '••••66');
  assert.equal(shown.NAME, 'Test Person');
  const merged = cfg.mergeSaved(store.load(), { ...shown, EMAIL: 'new@example.com' });
  assert.equal(merged.ACCOUNT_NUMBER, '99887766');
  assert.equal(merged.EMAIL, 'new@example.com');
  assert.match(cfg.validate({ ...merged, DEFAULT_RATE: 'abc' }), /number/);
  assert.match(cfg.validate({ ...merged, PAYMENT_TERMS_DAYS: '1.5' }), /whole number/);
});

test('profile store encrypts sensitive values at rest when the system allows it', async () => {
  const dir = tmp();
  const fake = { isEncryptionAvailable: () => true, encryptString: (s) => Buffer.from([...s].reverse().join('')), decryptString: (b) => [...b.toString()].reverse().join('') };
  const store = cfg.createStore(dir, fake);
  await store.save(profile());
  const onDisk = fs.readFileSync(store.file, 'utf8');
  assert.ok(!onDisk.includes('99887766') && !onDisk.includes('44-55-66'));
  assert.ok(onDisk.includes('Test Person'));
  assert.equal(store.load().ACCOUNT_NUMBER, '99887766');
});

test('history and clients persist, replace on regenerate, and survive a corrupt file', () => {
  const dir = tmp();
  const history = createHistory(dir);
  history.add({ id: 'a', createdAt: '2026-11-01T00:00:00Z', docx: '/x/1.docx', number: 'N1', status: 'draft' });
  history.add({ id: 'b', createdAt: '2026-11-02T00:00:00Z', docx: '/x/2.docx', number: 'N2', status: 'draft' });
  history.add({ id: 'c', createdAt: '2026-11-03T00:00:00Z', docx: '/x/1.docx', number: 'N1', status: 'draft' });
  assert.deepEqual(history.list().map((e) => e.id), ['c', 'b']);
  history.update('b', { status: 'paid' });
  assert.equal(history.get('b').status, 'paid');
  history.remove('c');
  assert.deepEqual(history.list().map((e) => e.id), ['b']);

  const clients = createClients(dir);
  clients.upsert({ billTo: 'Jane Smith, Acme Ltd', address: 'A', prefix: 'AL' });
  clients.upsert({ billTo: 'jane smith, acme ltd', address: 'B', prefix: 'AL' });
  assert.equal(clients.list().length, 1);
  assert.equal(clients.list()[0].address, 'B');

  fs.writeFileSync(path.join(dir, 'history.json'), '{not json');
  assert.deepEqual(createHistory(dir).list(), []);
});

test('log rolls over at the size cap and keeps a fixed number of files', () => {
  const fs = require('fs');
  const os = require('os');
  const path = require('path');
  const { createLogger } = require('../src/log');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inv-log-'));
  const log = createLogger(dir, { maxBytes: 300, keep: 3 });
  for (let i = 0; i < 60; i++) log.info(`line ${i} ${'x'.repeat(30)}`);
  const files = fs.readdirSync(dir).sort();
  assert.deepEqual(files, ['app.log', 'app.log.1', 'app.log.2']);
  assert.ok(fs.statSync(path.join(dir, 'app.log')).size < 600);
  assert.equal(fs.statSync(path.join(dir, 'app.log')).mode & 0o777, 0o600);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('currency setting changes the symbol and is validated', () => {
  const gen = require('../src/generator');
  const cfg = require('../src/config');
  gen.setCurrency('USD');
  assert.equal(gen.money(123456), '$1,234.56');
  gen.setCurrency('EUR');
  assert.equal(gen.money(5000), '€50.00');
  gen.setCurrency('nope');
  assert.equal(gen.money(5000), '£50.00');
  assert.match(cfg.validate({ CURRENCY: 'XYZ' }), /currency/i);
  assert.equal(cfg.validate({ CURRENCY: 'GBP' }), null);
});

test('yen shows no decimals', () => {
  gen.setCurrency('JPY');
  assert.equal(gen.money(1234500), '¥12,345');
  gen.setCurrency('GBP');
});


test('invoice html: contact, bank details, due date, escaping, half-typed lines', () => {
  const { invoiceHTML } = require('../src/invoice');
  const html = invoiceHTML({ ...data(), project: 'A <b> & Co', lines: [{ date: '05/11/2026', description: 'Work', hours: '2', rate: '20' }, { date: '06/11/2026', description: 'half', hours: '3' }] },
    { ...profile(), PAYMENT_TERMS_DAYS: '14', ADDRESS: '1 High Street', VAT_NOTE: 'VAT not applicable' });
  assert.match(html, /A &lt;b&gt; &amp; Co/);
  assert.ok(html.includes('1 High Street') && html.includes('VAT not applicable'));
  assert.ok(html.includes('Payment due:') && html.includes('Payment reference:'));
  assert.ok(html.includes('£40.00'));
  assert.doesNotThrow(() => invoiceHTML({}, {}));
});

test('invoice styles change the look and classic stays plain', () => {
  const { invoiceHTML } = require('../src/invoice');
  const classic = invoiceHTML(data(), { ...profile(), STYLE: 'classic', ACCENT: '7C5CFF' });
  const modern = invoiceHTML(data(), { ...profile(), STYLE: 'modern', ACCENT: '7C5CFF' });
  const minimal = invoiceHTML(data(), { ...profile(), STYLE: 'minimal', ACCENT: '059669' });
  assert.ok(!classic.includes('7C5CFF'));
  assert.ok(modern.includes('background: #7C5CFF'));
  assert.ok(minimal.includes('#059669') && !minimal.includes('background: #059669'));
});

test('generate saves only the PDF the renderer produces, named from number, owner and client', async () => {
  const dir = tmp();
  const seen = [];
  const { docx, pdf } = await gen.generate(data(), profile(), { outDir: dir, render: async (html) => { seen.push(html); return Buffer.from('%PDF-fake'); } });
  assert.equal(docx, null);
  assert.match(path.basename(pdf), /^AL-2026-001_Test-Person_Acme-Co-Invoice\.pdf$/);
  assert.equal(fs.readFileSync(pdf, 'utf8'), '%PDF-fake');
  assert.deepEqual(fs.readdirSync(dir), [path.basename(pdf)]);
  assert.ok(seen[0].includes('INVOICE'));
});

test('status: overdue counts from the day after the due date', () => {
  assert.equal(effectiveStatus({ status: 'sent', dueISO: '2026-11-05' }, '2026-11-05'), 'sent');
  assert.equal(effectiveStatus({ status: 'sent', dueISO: '2026-11-05' }, '2026-11-06'), 'overdue');
});

test('profile store works with the async safeStorage API and reloads from disk', async () => {
  const dir = tmp();
  const rev = (s) => [...s].reverse().join('');
  const fake = {
    isAsyncEncryptionAvailable: async () => true,
    encryptStringAsync: async (s) => Buffer.from(rev(s)),
    decryptStringAsync: async (b) => ({ shouldReEncrypt: false, result: rev(b.toString()) }),
  };
  await cfg.createStore(dir, fake).save(profile());
  assert.ok(!fs.readFileSync(path.join(dir, 'profile.json'), 'utf8').includes('99887766'));
  const again = cfg.createStore(dir, fake);
  assert.equal(again.load().ACCOUNT_NUMBER, '');
  await again.init();
  assert.equal(again.load().ACCOUNT_NUMBER, '99887766');
});

test('font setting changes the invoice font, ignores unknown values, and validates', () => {
  const { invoiceHTML } = require('../src/invoice');
  assert.ok(invoiceHTML(data(), { ...profile(), STYLE: 'classic' }).includes('"Times New Roman"'));
  assert.ok(invoiceHTML(data(), { ...profile(), STYLE: 'classic', FONT: 'Avenir Next' }).includes('"Avenir Next"'));
  assert.ok(invoiceHTML(data(), { ...profile(), STYLE: 'modern', FONT: 'Georgia' }).includes('"Georgia", Times, serif'));
  assert.ok(!invoiceHTML(data(), { ...profile(), FONT: 'Comic Sans' }).includes('Comic Sans'));
  assert.match(cfg.validate({ FONT: 'Comic Sans' }), /font/i);
  assert.equal(cfg.validate({ FONT: 'Arial' }), null);
});

test('update watcher fires once, only after changed files stay still', async () => {
  const { watchForUpdate } = require('../src/updates');
  const file = path.join(tmp(), 'app.asar');
  fs.writeFileSync(file, 'v1');
  let fired = 0;
  const stop = watchForUpdate([file], () => { fired += 1; }, { intervalMs: 20, stableTicks: 2 });
  await new Promise((r) => setTimeout(r, 80));
  assert.equal(fired, 0);
  fs.writeFileSync(file, 'v2');
  fs.utimesSync(file, new Date(), new Date(Date.now() + 5000));
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(fired, 1);
  stop();
});

test('logo shows in the invoice header only when set, and only known file names validate', () => {
  const { invoiceHTML } = require('../src/invoice');
  const dot = 'data:image/png;base64,AAAA';
  assert.ok(invoiceHTML(data(), { ...profile(), LOGO_DATA: dot }).includes(`class="logo" alt="" src="${dot}"`));
  assert.ok(!invoiceHTML(data(), profile()).includes('class="logo"'));
  assert.equal(cfg.validate({ LOGO: 'logo.svg' }), null);
  assert.match(cfg.validate({ LOGO: '../secret.png' }), /logo/i);
});

test('hidden form fields: project row and email wording drop out, unknown fields are refused', () => {
  const { invoiceHTML } = require('../src/invoice');
  const noProject = { ...data(), project: '' };
  assert.ok(invoiceHTML(noProject, { ...profile(), FORM_HIDE: 'project' }).indexOf('Project:') === -1);
  assert.ok(invoiceHTML(noProject, profile()).includes('Project:'));
  const e = gen.buildEmail(noProject, 25950, profile(), 'Test Person');
  assert.equal(e.subject, 'Invoice AL-2026-001');
  assert.match(e.text, /Please find attached invoice AL-2026-001 for/);
  assert.ok(!e.text.includes('Site'));
  assert.equal(cfg.validate({ FORM_HIDE: 'address,project' }), null);
  assert.match(cfg.validate({ FORM_HIDE: 'number' }), /form field/i);
});

test('bold and compact styles, text size and the closing line change the invoice', () => {
  const { invoiceHTML } = require('../src/invoice');
  const base = { ...profile(), ACCENT: '7C5CFF' };
  const bold = invoiceHTML(data(), { ...base, STYLE: 'bold' });
  const compact = invoiceHTML(data(), { ...base, STYLE: 'compact' });
  assert.ok(bold.includes('.head { background: #7C5CFF') && bold.includes('nth-child(even)'));
  assert.ok(!compact.includes('7C5CFF') && compact.includes('font-size: 17pt'));
  assert.ok(invoiceHTML(data(), { ...base, TEXT_SIZE: 'small' }).includes('9.5pt/'));
  assert.ok(invoiceHTML(data(), { ...base, TEXT_SIZE: 'large' }).includes('11.5pt/'));
  assert.ok(invoiceHTML(data(), base).includes('10.5pt/'));
  assert.ok(invoiceHTML(data(), base).includes('Thanks,<br>Test'));
  assert.ok(invoiceHTML(data(), { ...base, CLOSING_NOTE: 'Many <thanks>,' }).includes('Many &lt;thanks&gt;,<br>Test'));
  assert.equal(cfg.validate({ STYLE: 'bold', TEXT_SIZE: 'large' }), null);
  assert.match(cfg.validate({ TEXT_SIZE: 'huge' }), /text size/i);
  assert.match(cfg.validate({ CLOSING_NOTE: 'x'.repeat(81) }), /80/);
});

test('languages: every language covers every English key, with the same placeholders', () => {
  const i18n = require('../src/i18n');
  const en = i18n.DICTS.en;
  for (const { code } of i18n.LANGUAGES) {
    const dict = i18n.DICTS[code];
    for (const key of Object.keys(en)) {
      assert.ok(typeof dict[key] === 'string' && dict[key] !== '', `${code} is missing ${key}`);
      assert.deepEqual((dict[key].match(/\{\w+\}/g) || []).sort(), (en[key].match(/\{\w+\}/g) || []).sort(), `${code} ${key} placeholders`);
    }
    assert.deepEqual(Object.keys(dict).filter((k) => !(k in en)), [], `${code} has keys English lacks`);
  }
  assert.equal(i18n.translator('xx')('save'), 'Save');
  // Expense categories and accent colours are stored in English and labelled by key.
  const { CATEGORIES } = require('../src/expenses');
  CATEGORIES.forEach((c, i) => assert.equal(en[`cat_${i}`], c));
  assert.equal(en.cat_9, undefined);
  for (const a of cfg.ACCENTS) assert.equal(en[`acc_${a.name}`], a.name);
  assert.equal(i18n.translator('de')('hours_n', { n: 3 }), '3 Stunden');
});

test('languages: dates are shown in the chosen language but stored in English, and the invoice follows the setting', () => {
  const i18n = require('../src/i18n');
  const { invoiceHTML } = require('../src/invoice');
  assert.equal(i18n.localLong('6 November 2026', 'es'), '6 de noviembre de 2026');
  assert.equal(i18n.localLong('6 November 2026', 'de'), '6. November 2026');
  assert.equal(i18n.localLong('1 March 2026', 'fr'), '1 mars 2026');
  assert.equal(i18n.localLong('not a date', 'fr'), 'not a date');
  const fr = invoiceHTML(data(), { ...profile(), LANGUAGE: 'fr' });
  assert.ok(fr.includes('FACTURE') && fr.includes('Date de facture :') && fr.includes('5 novembre 2026') && fr.includes('Échéance de paiement :'));
  assert.ok(fr.includes('19 novembre 2026 (14 jours)') && fr.includes('lang="fr"'));
  assert.ok(invoiceHTML({ ...data(), kind: 'quote' }, { ...profile(), LANGUAGE: 'es' }).includes('PRESUPUESTO'));
  assert.ok(invoiceHTML(data(), profile()).includes('INVOICE'));
  assert.equal(cfg.validate({ LANGUAGE: 'de' }), null);
  assert.match(cfg.validate({ LANGUAGE: 'xx' }), /language/i);
});

// ---------- accounting features ----------
const acc = require('../src/accounts');
const { toCSV } = require('../src/csv');
const { summarise, taxYearOf, events } = require('../src/summary');
const rec = require('../src/recurring');
const { createExpenses, validate: validateExpense } = require('../src/expenses');
const { invoiceHTML } = require('../src/invoice');

const entry = (over = {}) => ({
  id: 'i1', createdAt: '2026-11-05T10:00:00Z', kind: 'invoice', number: 'AL-2026-001', billTo: 'Jane Smith, Acme Ltd', project: 'Site', date: '5 November 2026',
  totalPence: 10000, dueISO: '2026-11-19', status: 'sent', data: { ...data(), lines: [{ date: '03/11/2026', description: 'Build', hours: '5', rate: '20' }] }, ...over,
});

test('payments: balance follows part payments, settle moves status', () => {
  const e = entry({ payments: [{ id: 'p1', date: '2026-11-10', amount: 4000, method: 'Cash' }] });
  assert.equal(acc.paidPence(e), 4000);
  assert.equal(acc.balancePence(e), 6000);
  assert.equal(effectiveStatus(e, '2026-11-12'), 'part');
  assert.equal(effectiveStatus(e, '2026-11-25'), 'overdue');
  assert.deepEqual(acc.settle(e, 0, '2026-11-12'), {});
  const full = { ...e, payments: [...e.payments, { id: 'p2', date: '2026-11-15', amount: 6000, method: 'Card' }] };
  assert.deepEqual(acc.settle(full, 0, '2026-11-16'), { status: 'paid', sentAt: '2026-11-16', paidAt: '2026-11-15' });
  const undone = { ...full, status: 'paid', payments: [full.payments[0]] };
  assert.equal(acc.settle(undone, 0, '2026-11-16').status, 'sent');
});

test('payments: an old entry marked paid before payments existed counts as paid in full', () => {
  const e = entry({ status: 'paid', paidAt: '2026-11-12' });
  assert.equal(acc.balancePence(e), 0);
  assert.equal(acc.paymentsOf(e)[0].amount, 10000);
});

test('credit notes reduce the balance of the invoice they name, and void documents owe nothing', () => {
  const credit = entry({ id: 'c1', kind: 'credit', number: 'CNAL-2026-001', totalPence: -2500, data: { ...data(), kind: 'credit', credit_for: 'AL-2026-001' } });
  const credits = acc.creditsByNumber([entry(), credit]);
  assert.equal(credits.get('AL-2026-001'), 2500);
  assert.equal(acc.balancePence(entry(), 2500), 7500);
  assert.equal(effectiveStatus(entry({ voided: true })), 'void');
  assert.equal(acc.balancePence(entry({ voided: true })), 0);
  assert.equal(effectiveStatus(credit), 'credit');
  assert.equal(effectiveStatus(entry({ kind: 'quote', status: 'sent', dueISO: '2020-01-01' }), '2026-11-05'), 'sent');
  assert.equal(effectiveStatus(entry({ kind: 'quote', convertedTo: 'X' })), 'converted');
  assert.equal(effectiveStatus(entry({ totalPence: 2500 }), '2026-11-05', 2500), 'credited');
});

test('csv: quotes, newlines and formula-looking text are made safe, numbers keep 2 decimals', () => {
  const out = toCSV(['a', 'b'], [['=SUM(A1)', 'x, "y"'], ['plain', -12.5], ['+1', 'two\nlines']]);
  assert.equal(out, "a,b\r\n'=SUM(A1),\"x, \"\"y\"\"\"\r\nplain,-12.50\r\n'+1,\"two\nlines\"\r\n");
});

test('tax year runs 6 April to 5 April', () => {
  assert.equal(taxYearOf('2026-04-05'), '2025/26');
  assert.equal(taxYearOf('2026-04-06'), '2026/27');
  assert.equal(taxYearOf('2027-01-01'), '2026/27');
  assert.equal(taxYearOf('2026-12-31'), '2026/27');
});

test('summary: invoiced, received, expenses, owed and credit notes by period', () => {
  const paid = entry({ id: 'a', number: 'AL-2026-001', status: 'paid', payments: [{ id: 'p', date: '2026-11-12', amount: 10000, method: 'Bank transfer' }] });
  const owing = entry({ id: 'b', number: 'AL-2026-002', date: '1 March 2026', data: { ...entry().data, date: '1 March 2026' }, totalPence: 5000, dueISO: '2026-03-15', payments: [] });
  const draft = entry({ id: 'd', number: 'AL-2026-003', status: 'draft', totalPence: 99900 });
  const voided = entry({ id: 'v', number: 'AL-2026-004', voided: true, totalPence: 77700 });
  const quote = entry({ id: 'q', number: 'QAL-2026-001', kind: 'quote', totalPence: 88800 });
  const credit = entry({ id: 'c', kind: 'credit', number: 'CNAL-2026-001', totalPence: -1000, data: { ...entry().data, kind: 'credit', credit_for: 'AL-2026-002', date: '2 November 2026' } });
  const list = [paid, owing, draft, voided, quote, credit];
  const exp = [{ date: '2026-11-02', amount: 2000 }, { date: '2026-02-01', amount: 500 }];
  const now = summarise(list, exp, { today: '2026-11-20', period: '2026/27' });
  assert.equal(now.invoiced, 10000 - 1000);
  assert.equal(now.received, 10000);
  assert.equal(now.expenses, 2000);
  assert.equal(now.profit, 8000);
  assert.equal(now.outstanding, 5000 - 1000);
  assert.equal(now.overdue, 5000 - 1000);
  assert.deepEqual(now.months.map((m) => m.key), ['2026-11']);
  const all = summarise(list, exp, { today: '2026-11-20', period: 'all' });
  assert.equal(all.invoiced, 10000 + 5000 - 1000);
  assert.equal(all.expenses, 2500);
  assert.ok(all.years.includes('2025/26') && all.years.includes('2026/27'));
  assert.equal(events(list).filter((e) => e.type === 'Payment').length, 1);
});

test('recurring: months keep their day where they can, weekly adds 7, drafts get their own date', () => {
  assert.equal(rec.advance({ every: 'monthly', next: '2026-01-31', anchor: 31 }).next, '2026-02-28');
  assert.equal(rec.advance({ every: 'monthly', next: '2026-02-28', anchor: 31 }).next, '2026-03-31');
  assert.equal(rec.advance({ every: 'monthly', next: '2026-12-15', anchor: 15 }).next, '2027-01-15');
  assert.equal(rec.advance({ every: 'weekly', next: '2026-12-28' }).next, '2027-01-04');
  const draft = rec.buildDraft({ id: 's1', billTo: 'Jane Smith, Acme Ltd', address: '', project: 'Retainer', lines: [{ description: 'Hosting', hours: '2', rate: '10' }] },
    '2026-12-01', 'AL-2026-009', profile());
  assert.equal(draft.status, 'draft');
  assert.equal(draft.pdf, null);
  assert.equal(draft.total, '£20.00');
  assert.equal(draft.data.date, '1 December 2026');
  assert.equal(draft.dueISO, '2026-12-15');
  assert.equal(draft.data.lines[0].date, '01/12/2026');
});

test('history keeps several drafts that have no file yet', () => {
  const h = createHistory(tmp());
  h.add({ ...entry({ id: 'x1', number: 'AL-1' }), pdf: null });
  h.add({ ...entry({ id: 'x2', number: 'AL-2' }), pdf: null });
  assert.equal(h.list().length, 2);
});

test('numbers skip drafts that exist only in history', () => {
  process.env.INVOICE_OUT = tmp();
  assert.equal(gen.nextNumber('AL', 2026, ['AL-2026-001', 'AL-2026-002', 'QAL-2026-009']), 'AL-2026-003');
  assert.equal(gen.nextNumber('QAL', 2026, ['QAL-2026-009']), 'QAL-2026-010');
});

test('client terms override the profile terms for the due date', () => {
  assert.equal(gen.dueISO({ date: '5 November 2026', terms: '30' }, { PAYMENT_TERMS_DAYS: '14' }), '2026-12-05');
  assert.equal(gen.dueISO({ date: '5 November 2026', terms: '' }, { PAYMENT_TERMS_DAYS: '14' }), '2026-11-19');
});

test('clients: saving a document keeps contact details, the Clients page edits them', () => {
  const c = createClients(tmp());
  c.upsert({ billTo: 'Jane Smith, Acme Ltd', address: '1 High St', prefix: 'AL' });
  c.save('Jane Smith, Acme Ltd', { email: 'jane@example.com', rate: '45', terms: '30', notes: 'Pays late' });
  c.upsert({ billTo: 'jane smith, acme ltd', address: '', prefix: '' });
  const [x] = c.list();
  assert.deepEqual([x.email, x.rate, x.terms, x.notes, x.prefix, x.address], ['jane@example.com', '45', '30', 'Pays late', 'AL', '1 High St']);
  assert.throws(() => c.save('Jane Smith, Acme Ltd', { rate: 'lots' }), /number/);
  assert.throws(() => c.save('Nobody', { email: 'x' }), /not found/);
});

test('expenses: validated, receipt copied into the data folder, removed with the expense', () => {
  const dir = tmp();
  const store = createExpenses(dir);
  assert.match(validateExpense({ date: '2026-11-01', category: 'Nope', amount: 100, vat: 0 }), /category/);
  assert.match(validateExpense({ date: '2026-11-01', category: 'Software', amount: 100, vat: 200 }), /VAT/);
  const src = path.join(tmp(), 'shot.pdf');
  fs.writeFileSync(src, '%PDF-1.4');
  const x = store.add({ date: '2026-11-01', category: 'Software', description: 'Editor', amount: 1200, vat: 200 }, src);
  assert.ok(fs.existsSync(store.receiptPath(x)));
  assert.ok(store.receiptPath(x).startsWith(path.join(dir, 'receipts')));
  assert.throws(() => store.add({ date: '2026-11-01', category: 'Software', amount: 100, vat: 0 }, path.join(tmp(), 'x.exe')), /PDF or image/);
  store.remove(x.id);
  assert.equal(store.list().length, 0);
  assert.ok(!fs.existsSync(store.receiptPath(x)));
});

test('documents: quote and credit note layouts, invoice layout unchanged', () => {
  const cfg1 = profile();
  const inv = invoiceHTML(data(), cfg1);
  assert.match(inv, /<h1>INVOICE<\/h1>/);
  assert.match(inv, /Payment details/);
  const q = invoiceHTML({ ...data(), kind: 'quote', number: 'QAL-2026-001' }, cfg1);
  assert.match(q, /<h1>QUOTE<\/h1>/);
  assert.match(q, /Valid until:<\/td><td>5 December 2026/);
  assert.ok(!q.includes('Payment details'));
  const c = invoiceHTML({ ...data(), kind: 'credit', number: 'CNAL-2026-001', credit_for: 'AL-2026-001', lines: [{ date: '03/11/2026', description: 'Build', hours: '8', rate: '-20' }] }, cfg1);
  assert.match(c, /<h1>CREDIT NOTE<\/h1>/);
  assert.match(c, /Credit for invoice:<\/td><td>AL-2026-001/);
  assert.match(c, /-£160\.00/);
  assert.ok(!c.includes('Payment details'));
});

test('emails: quote, credit note and the three reminders', () => {
  const q = gen.buildEmail({ ...data(), kind: 'quote', number: 'QAL-2026-001' }, 25950, profile(), 'Test Person');
  assert.equal(q.subject, 'Quote QAL-2026-001 - Site <v2>');
  assert.match(q.text, /Please find attached quote QAL-2026-001 for £259\.50, valid until 5 December 2026\./);
  const c = gen.buildEmail({ ...data(), kind: 'credit', number: 'CN-1', credit_for: 'AL-2026-001' }, -5000, profile(), 'Test Person');
  assert.match(c.text, /Please find attached credit note CN-1 for £50\.00 against invoice AL-2026-001\./);
  const opts = (level) => ({ level, dueISO: '2026-11-19', daysOverdue: 30 });
  const r1 = gen.buildReminder(data(), 6000, profile(), 'Test Person', opts(1));
  const r3 = gen.buildReminder(data(), 6000, profile(), 'Test Person', opts(3));
  assert.equal(r1.subject, 'Reminder: invoice AL-2026-001');
  assert.equal(r3.subject, 'Final reminder: invoice AL-2026-001');
  assert.match(r1.text, /A reminder that invoice AL-2026-001 for £60\.00 is now overdue\./);
  assert.match(r3.text, /30 days overdue/);
  for (const e of [q, c, r1, r3]) assert.ok(!e.text.includes('—') && !e.html.includes('—'));
});

test('a reminder with no project still reads, default or custom', () => {
  const opts = { level: 1, dueISO: '2026-11-19', daysOverdue: 3 };
  const noProject = { ...data(), project: '' };
  const r = gen.buildReminder(noProject, 6000, profile(), 'Test Person', opts);
  assert.match(r.text, /invoice AL-2026-001 for £60\.00 is now overdue/);
  const custom = { ...profile(), REMINDER_1: 'Invoice {number} for {project} is late ($& {project}).' };
  const c = gen.buildReminder(noProject, 6000, custom, 'Test Person', opts);
  assert.match(c.text, /Invoice AL-2026-001 is late \(\$& \)\./);
  assert.ok(!c.text.includes('undefined'));
});

test('an overpayment can come back as a credit note draft with no PDF', () => {
  const e = entry({ totalPence: 10000, data: { ...entry().data, bill_to_address: '1 High Street' } });
  const draft = acc.creditDraft(e, 2550, 'CNAL-2026-001', '2026-11-20');
  assert.equal(draft.kind, 'credit');
  assert.equal(draft.pdf, null);
  assert.equal(draft.totalPence, -2550);
  assert.equal(draft.total, '-£25.50');
  assert.equal(draft.data.credit_for, 'AL-2026-001');
  assert.equal(draft.data.date, '20 November 2026');
  assert.equal(draft.refund, true);
  // A refund note hands money back: it is not credit against the bill.
  assert.equal(acc.creditsByNumber([e, draft]).get('AL-2026-001'), undefined);
  assert.equal(acc.refundsByNumber([e, draft]).get('AL-2026-001'), 2550);
  const paid = { ...e, status: 'sent', payments: [{ id: 'p', date: '2026-11-20', amount: 12550, method: 'Cash' }] };
  assert.equal(acc.balancePence(paid), 0);
  assert.equal(acc.settle(paid, 0, '2026-11-20').status, 'paid');
});

test('receipt sums: credit comes off the bill, refunds are listed apart from it', () => {
  const sums = (paid, credited, refunded = 0) => gen.receiptSums({ invoice_total: 40000, credited, refunded, received: [{ date: '2026-11-01', amount: paid, method: 'Cash' }] });
  assert.deepEqual(sums(36000, 4000), { ...sums(36000, 4000), credited: 4000, balance: 0, overpaid: 0 });
  assert.deepEqual(sums(40000, 4000, 4000), { ...sums(40000, 4000, 4000), refunded: 4000, balance: 0, overpaid: 0 });
  assert.deepEqual(sums(41000, 4000, 4000), { ...sums(41000, 4000, 4000), balance: 0, overpaid: 1000 });
  assert.deepEqual(sums(10000, 0), { ...sums(10000, 0), balance: 30000, overpaid: 0 });
});

test('overpaid: the surplus counts once, with or without its refund note', () => {
  const e = entry({ totalPence: 48000, payments: [{ id: 'p', date: '2026-11-09', amount: 50000, method: 'Cash' }] });
  assert.equal(acc.surplusPence(e, 0, 0), 2000);
  assert.equal(acc.surplusPence(e, 0, 2000), 0);
  assert.equal(acc.balancePence(e, 0), 0);
  const draft = acc.creditDraft(e, 2000, 'CNAL-2026-002', '2026-11-09');
  const refunds = acc.refundsByNumber([e, draft]).get(e.number) || 0;
  assert.equal(acc.surplusPence(e, acc.creditsByNumber([e, draft]).get(e.number) || 0, refunds), 0);
  assert.equal(effectiveStatus({ ...e, ...acc.settle(e, 0, '2026-11-09') }, '2026-11-09', 0), 'paid');
  assert.equal(acc.surplusPence({ ...e, voided: true }, 0, 0), 0);
});

test('credited: a credit note that covers the whole invoice reads Credited, not Paid', () => {
  const e = entry({ totalPence: 10000, payments: [] });
  assert.equal(effectiveStatus(e, '2026-11-09', 10000), 'credited');
  assert.equal(effectiveStatus({ ...e, payments: [{ id: 'p', date: '2026-11-09', amount: 4000, method: 'Cash' }] }, '2026-11-09', 6000), 'paid');
  assert.equal(effectiveStatus(e, '2026-11-09', 4000), 'sent');
});

test('support link opens the revolut.me page', () => {
  const { SUPPORT_URL } = require('../src/support');
  assert.equal(SUPPORT_URL, 'https://revolut.me/jackmaclay');
});

test('languages: every key the window asks for exists in English', () => {
  const { DICTS } = require('../src/i18n');
  const src = ['renderer.js', 'index.html'].map((f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8')).join('\n');
  // Any key-shaped string counts, so keys kept in tables like STATUS_TAG are covered too. A string that only
  // starts a key ('rem_' + n, `${key}_one`) is built at run time and is fine.
  const keys = new Set([...src.matchAll(/'([a-z]+_[a-z0-9_]*)'/g), ...src.matchAll(/data-t="([a-z0-9_]+)"/g)].map((m) => m[1]));
  const known = Object.keys(DICTS.en);
  assert.deepEqual([...keys].filter((k) => !(k in DICTS.en) && !known.some((x) => x.startsWith(k))), []);
});

test('copy email: the letter and the PDF as two pasteboard items on a Mac, text only otherwise', async () => {
  const { copyEmail } = require('../src/clipboard');
  let written = null;
  let ran = null;
  class Item { constructor(parts) { this.parts = parts; } }
  const clipboard = { write: async (items) => { written = items.map((x) => x.parts); } };
  const execFile = (cmd, args, opts, cb) => { ran = [cmd, args]; cb(null, 'ok\n'); };
  const mail = { html: '<p>Hi</p>', text: 'Hi', pdf: '/x/AL-1.pdf' };
  assert.deepEqual(await copyEmail(mail, { clipboard, ClipboardItem: Item, platform: 'darwin', execFile, exists: () => true }), { attached: true });
  assert.equal(ran[0], 'osascript');
  assert.deepEqual(ran[1].slice(-3), ['Hi', '<p>Hi</p>', '/x/AL-1.pdf']);
  assert.equal(written, null);
  // osascript failing, another platform, or no PDF: the text alone, as one item.
  const failing = (cmd, args, opts, cb) => cb(new Error('no'));
  for (const opts of [{ platform: 'darwin', execFile: failing, exists: () => true }, { platform: 'win32', execFile, exists: () => true }, { platform: 'darwin', execFile, exists: () => false }]) {
    written = null;
    assert.deepEqual(await copyEmail(mail, { clipboard, ClipboardItem: Item, ...opts }), { attached: false });
    assert.deepEqual(written, [{ 'text/html': '<p>Hi</p>', 'text/plain': 'Hi' }]);
  }
});
