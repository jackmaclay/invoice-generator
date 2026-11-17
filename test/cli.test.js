'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { PassThrough } = require('stream');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'invoice-cli-'));
process.env.INVOICE_OUT = path.join(root, 'out');
const cfg = require('../src/config');
const { createHistory } = require('../src/history');
const { createClients } = require('../src/clients');
const { createRecurring } = require('../src/recurring');
const { createExpenses } = require('../src/expenses');
const { createOps } = require('../src/ops');
const { runCommand, parseArgs } = require('../src/cli');
const { serve } = require('../src/mcp');

const values = {
  ...cfg.blank(), NAME: 'Test Person', ADDRESS: '1 Test Street', EMAIL: 'test@example.com', PAYMENT_TERMS_DAYS: '14', DEFAULT_RATE: '20',
  ACCOUNT_NAME: 'Test Account', ACCOUNT_NUMBER: '99887766', SORT_CODE: '44-55-66', CURRENCY: 'GBP',
};
function setup() {
  const dir = fs.mkdtempSync(path.join(root, 'data-'));
  process.env.INVOICE_OUT = path.join(dir, 'out'); // numbers are picked from the PDFs on disk, so each test needs its own
  const store = { load: () => ({ ...values }), exists: () => true };
  const ops = createOps({
    store, history: createHistory(dir), clients: createClients(dir), recurring: createRecurring(dir), expenses: createExpenses(dir),
    renderPdf: async () => Buffer.from('%PDF-fake'), paths: { dataDir: dir },
  });
  const run = async (argv, stdin = '') => {
    const r = await runCommand(argv, { ops, version: 't', stdin: async () => stdin, isTTY: false });
    return { ...r, json: r.out ? JSON.parse(r.out) : null, error: r.err ? JSON.parse(r.err).error : null };
  };
  return { ops, run, dir };
}
const doc = { bill_to: 'Jane Smith, Acme Ltd', project: 'Site build', lines: [{ date: '2026-11-03', description: 'Build', hours: 8 }, { description: 'Fee', amount: 99.5 }] };

test('parseArgs: flags, booleans, equals form and positionals', () => {
  const { flags, words } = parseArgs(['pay', 'AL-1', '--amount=50', '--dry-run', '--method', 'Cash']);
  assert.deepEqual(words, ['pay', 'AL-1']);
  assert.deepEqual(flags, { amount: '50', dry_run: true, method: 'Cash' });
});

test('create fills in number, date, rate and saves a pdf; dry run saves nothing', async () => {
  const { run, ops } = setup();
  const dry = await run(['create', '--dry-run'], JSON.stringify(doc));
  assert.equal(dry.code, 0);
  assert.equal(dry.json.total, '£259.50');
  assert.equal(dry.json.number, 'AL-2026-001');
  assert.equal(ops.list().items.length, 0);
  const made = await run(['create'], JSON.stringify(doc));
  assert.equal(made.code, 0);
  assert.equal(made.json.item.number, 'AL-2026-001');
  assert.ok(fs.existsSync(made.json.pdf));
  const next = await run(['create'], JSON.stringify(doc));
  assert.equal(next.json.item.number, 'AL-2026-002');
  assert.match(next.json.email.text, /Please find attached invoice/);
});

test('pay, status, show and list agree on the balance', async () => {
  const { run } = setup();
  await run(['create'], JSON.stringify(doc));
  const part = await run(['pay', 'AL-2026-001', '--amount', '100']);
  assert.equal(part.json.item.balance, '£159.50');
  assert.equal((await run(['pay', 'AL-2026-001', '--amount', '999'])).code, 1);
  await run(['status', 'AL-2026-001', 'paid']);
  const shown = await run(['show', 'AL-2026-001']);
  assert.equal(shown.json.item.status, 'paid');
  assert.equal(shown.json.item.balancePence, 0);
  const paid = await run(['list', '--status', 'paid']);
  assert.equal(paid.json.count, 1);
  assert.equal((await run(['list', '--status', 'draft'])).json.count, 0);
});

test('edit changes a saved document and keeps its id', async () => {
  const { run } = setup();
  const made = await run(['create'], JSON.stringify(doc));
  const edited = await run(['edit', 'AL-2026-001'], JSON.stringify({ project: 'Site build v2' }));
  assert.equal(edited.code, 0);
  assert.equal(edited.json.item.id, made.json.item.id);
  assert.equal(edited.json.item.project, 'Site build v2');
});

test('destructive commands need --yes and bad usage exits 2', async () => {
  const { run } = setup();
  await run(['create'], JSON.stringify(doc));
  const no = await run(['remove', 'AL-2026-001']);
  assert.equal(no.code, 2);
  assert.match(no.error, /--yes/);
  assert.equal((await run(['void', 'AL-2026-001'])).code, 2);
  assert.equal((await run(['void', 'AL-2026-001', '--yes'])).json.item.voided, true);
  assert.equal((await run(['void', 'AL-2026-001', '--undo'])).json.item.voided, false);
  assert.equal((await run(['remove', 'AL-2026-001', '--yes'])).code, 0);
  assert.equal((await run(['nope'])).code, 2);
  assert.equal((await run(['create'], '{not json')).code, 2);
  assert.equal((await run(['show', 'AL-9999-001'])).code, 1);
});

test('clients, expenses, summary and export', async () => {
  const { run } = setup();
  await run(['clients', 'add', 'Jane Smith, Acme Ltd', '--address', '1 High St']);
  await run(['clients', 'save', 'Jane Smith, Acme Ltd', '--rate', '30']);
  const made = await run(['create'], JSON.stringify({ ...doc, lines: [{ description: 'Build', hours: 2 }] }));
  assert.equal(made.json.item.total, '£60.00'); // client rate wins over the profile rate
  const ex = await run(['expenses', 'add', '--category', 'Software', '--amount', '12', '--vat', '2', '--description', 'Tool', '--date', '2026-11-02']);
  assert.equal(ex.json.item.amount, 1200);
  assert.equal((await run(['expenses', 'add', '--category', 'Nope', '--amount', '1'])).code, 1);
  assert.equal((await run(['expenses'])).json.items.length, 1);
  assert.ok((await run(['summary', '--period', 'all'])).json.summary);
  const out = await run(['export', 'expenses', '--period', 'all']);
  assert.equal(out.json.rows, 1);
  assert.ok(fs.existsSync(out.json.file));
});

test('doctor reports what is set but never the values', async () => {
  const { run } = setup();
  const r = await run(['doctor']);
  assert.equal(r.json.profile.bankDetails, true);
  assert.ok(!r.out.includes('99887766') && !r.out.includes('44-55-66'));
});

test('mcp: initialise, list tools, call one, report errors', async () => {
  const { ops } = setup();
  const input = new PassThrough();
  const output = new PassThrough();
  const lines = [];
  output.on('data', (c) => lines.push(...String(c).split('\n').filter(Boolean).map((l) => JSON.parse(l))));
  const done = serve({ ops, version: 't', stdin: async () => '', isTTY: false }, { input, output });
  const send = (m) => input.write(`${JSON.stringify(m)}\n`);
  send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } });
  send({ jsonrpc: '2.0', method: 'notifications/initialized' });
  send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  send({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'invoice_create', arguments: doc } });
  send({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'invoice_remove', arguments: { id: 'AL-2026-001' } } });
  input.end();
  await done;
  const by = (id) => lines.find((l) => l.id === id);
  assert.equal(by(1).result.serverInfo.name, 'invoice');
  assert.ok(by(2).result.tools.some((t) => t.name === 'invoice_create'));
  assert.equal(JSON.parse(by(3).result.content[0].text).item.number, 'AL-2026-001');
  assert.equal(by(4).result.isError, true);
});

test('pay: overpaying needs allow-over, and credit-note drafts the extra', async () => {
  const { run } = setup();
  await run(['create'], JSON.stringify(doc)); // 259.50
  assert.equal((await run(['pay', 'AL-2026-001', '--amount', '300'])).code, 1);
  const paid = await run(['pay', 'AL-2026-001', '--amount', '300', '--credit-note']);
  assert.equal(paid.code, 0);
  assert.equal(paid.json.item.status, 'paid');
  const credits = (await run(['list', '--kind', 'credit'])).json.items;
  assert.equal(credits.length, 1);
  assert.equal(credits[0].number, 'CNAL-2026-001');
  assert.equal(credits[0].pdf, null); // a draft, no PDF until reviewed
});

test('remove deletes the PDF too, and clients can be renamed', async () => {
  const { run } = setup();
  const made = await run(['create'], JSON.stringify(doc));
  assert.ok(fs.existsSync(made.json.pdf));
  await run(['remove', 'AL-2026-001', '--yes']);
  assert.ok(!fs.existsSync(made.json.pdf));
  await run(['clients', 'add', 'Old Name, Acme Ltd']);
  const r = await run(['clients', 'save', 'Old Name, Acme Ltd', '--rename', 'New Name, Acme Ltd']);
  assert.equal(r.code, 0);
  assert.ok(r.json.items.some((c) => c.billTo === 'New Name, Acme Ltd'));
});

test('recurring: add, pause, resume and remove a schedule', async () => {
  const { run } = setup();
  await run(['create'], JSON.stringify(doc));
  const added = await run(['recurring', 'add', 'AL-2026-001', '--every', 'monthly', '--start', '2026-11-01']);
  assert.equal(added.code, 0);
  assert.equal(added.json.items.length, 1);
  const id = added.json.items[0].id;
  assert.equal((await run(['recurring', 'pause', id])).json.items[0].active, false);
  assert.equal((await run(['recurring', 'resume', id])).json.items[0].active, true);
  assert.equal((await run(['recurring', 'remove', id])).code, 2); // needs --yes
  assert.equal((await run(['recurring', 'remove', id, '--yes'])).json.items.length, 0);
});

test('create embeds the logo, follows the language and style, and accepts a hidden project', async () => {
  const dir = fs.mkdtempSync(path.join(root, 'feat-'));
  process.env.INVOICE_OUT = path.join(dir, 'out');
  fs.writeFileSync(path.join(dir, 'logo.png'), Buffer.from([137, 80, 78, 71]));
  const seen = [];
  const config = { ...values, LOGO: 'logo.png', FORM_HIDE: 'project', LANGUAGE: 'de', STYLE: 'bold', CLOSING_NOTE: 'Danke schön,' };
  const ops = createOps({
    store: { load: () => ({ ...config }), exists: () => true }, history: createHistory(dir), clients: createClients(dir),
    recurring: createRecurring(dir), expenses: createExpenses(dir), renderPdf: async (html) => { seen.push(html); return Buffer.from('%PDF-fake'); },
    paths: { dataDir: dir, userData: dir },
  });
  const r = await runCommand(['create'], { ops, version: 't', stdin: async () => JSON.stringify({ ...doc, project: undefined }), isTTY: false });
  assert.equal(r.code, 0, r.err);
  assert.match(seen[0], /class="logo" alt="" src="data:image\/png;base64,/);
  assert.match(seen[0], /RECHNUNG/);
  assert.match(seen[0], /Danke schön,/);
  assert.ok(!seen[0].includes('Projekt:'));
});

test('receipt: made from the payments on an invoice, updated in place, never counted as income', async () => {
  const { run, ops } = setup();
  const { invoiceHTML } = require('../src/invoice');
  const inv = (await run(['create'], JSON.stringify(doc))).json.item;
  const none = await run(['receipt', inv.id]);
  assert.equal(none.code, 1);
  assert.match(none.error, /No payments/);
  await run(['pay', inv.id, '--amount', '100', '--date', '2026-11-04', '--method', 'Cash']);
  const before = ops.summary('all');
  const first = await run(['receipt', inv.id]);
  assert.equal(first.code, 0);
  assert.equal(first.json.item.kind, 'receipt');
  assert.equal(first.json.item.number, 'RAL-2026-001');
  assert.equal(first.json.item.total, '£100.00');
  assert.match(first.json.email.text, /a receipt for your payment of £100\.00\. £159\.50 is still due on invoice AL-2026-001\. Thank you\./);
  assert.deepEqual(ops.summary('all'), before);
  assert.equal(ops.show(inv.id).receipt, 'RAL-2026-001');

  await run(['pay', inv.id, '--amount', '159.50']);
  const again = await run(['receipt', inv.id]);
  assert.equal(again.json.item.number, 'RAL-2026-001');
  assert.equal(again.json.item.total, '£259.50');
  assert.match(again.json.email.text, /a receipt for your payment of £259\.50\. Thank you\./);
  assert.doesNotMatch(again.json.email.text, /—/);
  assert.equal(ops.list().items.filter((e) => e.kind === 'receipt').length, 1);
  assert.equal(ops.show('RAL-2026-001').effective, 'receipt');

  const data = ops.show('RAL-2026-001').data;
  const html = invoiceHTML(data, values);
  assert.match(html, /RECEIPT/);
  assert.match(html, /Payments received/);
  assert.match(html, /Paid in full/);
  assert.match(html, /Receipt for invoice:.*AL-2026-001/s);
  assert.doesNotMatch(html, /99887766/);
  assert.match(invoiceHTML(data, { ...values, LANGUAGE: 'de' }), /QUITTUNG[\s\S]*Bar/);

  const forged = await run(['create'], JSON.stringify({ ...doc, kind: 'receipt' }));
  assert.equal(forged.code, 1);
  assert.match(forged.error, /made from a paid invoice/);
  await run(['remove', 'RAL-2026-001', '--yes']);
  assert.equal(ops.show(inv.id).receipt, null);
  await run(['void', inv.id, '--yes']);
  assert.match((await run(['receipt', inv.id])).error, /made from invoices/);
});

test('receipt goes out of date on any change to the invoice payments, and updating it clears that', async () => {
  const { run, ops, dir } = setup();
  const history = createHistory(dir);
  const inv = (await run(['create'], JSON.stringify(doc))).json.item;
  await run(['pay', inv.id, '--amount', '100', '--date', '2026-11-04', '--method', 'Cash']);
  await run(['pay', inv.id, '--amount', '50', '--date', '2026-11-04', '--method', 'Cash']);
  await run(['receipt', inv.id]);
  const stale = () => [ops.show(inv.id), ops.show('RAL-2026-001')].map((e) => ops.decorate([e], ops.list().items)[0].receiptStale);
  assert.deepEqual(stale(), [false, false]);
  const edit = (fn) => { const e = history.get(inv.id); history.update(inv.id, { payments: fn(e.payments.map((p) => ({ ...p }))) }); };
  // Same total, different date: the case the old total-only check missed.
  for (const change of [
    (ps) => { ps[1].date = '2026-11-17'; return ps; },
    (ps) => { ps[1].method = 'Card'; return ps; },
    (ps) => { ps[0].amount = 5000; ps[1].amount = 10000; return ps; },
    (ps) => ps.slice(0, 1),
  ]) {
    const saved = history.get(inv.id).payments;
    edit(change);
    assert.deepEqual(stale(), [true, true]);
    history.update(inv.id, { payments: saved });
    assert.deepEqual(stale(), [false, false]);
  }
  await run(['pay', inv.id, '--amount', '10', '--date', '2026-11-18']);
  assert.deepEqual(stale(), [true, true]);
  await run(['receipt', inv.id]);
  assert.deepEqual(stale(), [false, false]);
});

test('hide: a document can leave address or project off by itself, and the Settings default still applies to the rest', async () => {
  const { run, ops } = setup();
  const { invoiceHTML } = require('../src/invoice');
  const made = await run(['create'], JSON.stringify({ ...doc, bill_to_address: '9 Side Road', hide: 'project,address' }));
  assert.equal(made.code, 0);
  const d = ops.show(made.json.item.id).data;
  assert.equal(d.hide, 'project,address');
  assert.equal(d.project, '');
  assert.equal(d.bill_to_address, '');
  assert.doesNotMatch(made.json.email.text, /Site build/);
  const html = invoiceHTML({ ...d, project: 'Site build', bill_to_address: '9 Side Road' }, values);
  assert.doesNotMatch(html, /Site build|9 Side Road/);
  // No hide of its own: the Settings switch decides, and an address is left off when it is switched off.
  assert.doesNotMatch(invoiceHTML({ ...doc, bill_to_address: '9 Side Road' }, { ...values, FORM_HIDE: 'address' }), /9 Side Road/);
  assert.match(invoiceHTML({ ...doc, bill_to_address: '9 Side Road', hide: '' }, { ...values, FORM_HIDE: 'address' }), /9 Side Road/);
  assert.match((await run(['create'], JSON.stringify({ ...doc, hide: 'phone' }))).error, /hide takes address/);
});
