'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const JSZip = require('jszip');
const { buildTemplate } = require('./fixture');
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
const documentXml = async (docx) => (await JSZip.loadAsync(fs.readFileSync(docx))).file('word/document.xml').async('string');
const textOf = (xml) => [...xml.matchAll(/<w:t(?:\s[^>]*)?>(.*?)<\/w:t>/gs)].map((m) => m[1]);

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

test('template details read the name and bank details', async () => {
  const dir = tmp();
  const details = await gen.templateDetails(await buildTemplate(path.join(dir, 't.docx')));
  assert.deepEqual(details, { NAME: 'Test Person', ACCOUNT_NAME: 'Test Account', ACCOUNT_NUMBER: '12345678', SORT_CODE: '11-22-33' });
});

test('docx: fills every placeholder, escapes XML, adds contact lines, bank details, reference and due date', async () => {
  const dir = tmp();
  const template = await buildTemplate(path.join(dir, 't.docx'));
  process.env.INVOICE_OUT = dir;
  const { docx } = await gen.generate(data(), profile(), { outDir: dir, pdf: false, template });
  const xml = await documentXml(docx);
  const text = textOf(xml);
  for (const placeholder of ['[Invoice number]', '[Date]', '[Project name]', '[0.0]', '[£0.00]', '[DD/MM/YYYY]']) assert.ok(!xml.includes(placeholder), placeholder);
  for (const expected of ['AL-2026-001', 'Jane Smith, Acme &amp; Co', 'Site &lt;v2&gt;', '£99.50', '£259.50', '8.0', '1 Test Street, Testville',
    'test@example.com', 'VAT not applicable', '99887766', '44-55-66', 'Payment reference:', 'Payment due:', '19 November 2026 (14 days)']) {
    assert.ok(text.includes(expected), `missing ${expected}`);
  }
  assert.ok(!text.includes('12345678'), 'template bank number should be replaced');
  assert.ok(xml.includes('<w:tblCellMar>'), 'cell margins set');
  assert.match(path.basename(docx), /^AL-2026-001_Test-Person_Acme-Co-Invoice\.docx$/);
});

test('invoice numbers continue from files already in the folder', () => {
  const dir = tmp();
  process.env.INVOICE_OUT = dir;
  fs.mkdirSync(path.join(dir, 'Acme'));
  fs.writeFileSync(path.join(dir, 'Acme', 'AL-2026-004_x.docx'), '');
  assert.equal(gen.nextNumber('AL', 2026), 'AL-2026-005');
  assert.equal(gen.nextNumber('ZZ', 2026), 'ZZ-2026-001');
});

test('email: greeting, summary rows and no em dashes', () => {
  const e = gen.buildEmail(data(), 25950, profile(), 'Test Person');
  assert.equal(e.subject, 'Invoice AL-2026-001 - Site <v2>');
  assert.match(e.text, /^Hi Jane,/);
  assert.match(e.text, /Amount due: £259\.50/);
  assert.match(e.text, /Payment due: 19 November 2026/);
  assert.ok(!e.text.includes('—') && !e.html.includes('—'));
  assert.ok(e.html.includes('Site &lt;v2&gt;'));
});

test('profile store: sensitive values masked outward, kept when the mask comes back, file is 0600', () => {
  const dir = tmp();
  const store = cfg.createStore(dir);
  store.save(profile());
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

test('profile store encrypts sensitive values at rest when the system allows it', () => {
  const dir = tmp();
  const fake = { isEncryptionAvailable: () => true, encryptString: (s) => Buffer.from([...s].reverse().join('')), decryptString: (b) => [...b.toString()].reverse().join('') };
  const store = cfg.createStore(dir, fake);
  store.save(profile());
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
