'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const folders = require('../src/folder');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'inv-folder-'));
const plain = (fn) => () => { const saved = process.env.INVOICE_OUT; delete process.env.INVOICE_OUT; try { fn(); } finally { if (saved !== undefined) process.env.INVOICE_OUT = saved; } };

test('folder: a new install gets the default folder and remembers it', plain(() => {
  const root = tmp();
  const user = path.join(root, 'user');
  const got = folders.resolve(user, { legacy: path.join(root, 'old'), fallback: path.join(root, 'Invoices') });
  assert.strictEqual(got.dir, path.join(root, 'Invoices'));
  assert.ok(fs.existsSync(got.dir));
  assert.strictEqual(folders.saved(user), got.dir);
}));

test('folder: an install with data in the old folder keeps using it', plain(() => {
  const root = tmp();
  fs.mkdirSync(path.join(root, 'old', '_app-data'), { recursive: true });
  const got = folders.resolve(path.join(root, 'user'), { legacy: path.join(root, 'old'), fallback: path.join(root, 'Invoices') });
  assert.strictEqual(got.dir, path.join(root, 'old'));
  assert.ok(!fs.existsSync(path.join(root, 'Invoices')));
}));

test('folder: a remembered folder that has gone is not recreated', plain(() => {
  const root = tmp();
  const user = path.join(root, 'user');
  folders.remember(user, path.join(root, 'gone'));
  const got = folders.resolve(user, { legacy: path.join(root, 'old'), fallback: path.join(root, 'Invoices') });
  assert.strictEqual(got.dir, path.join(root, 'gone'));
  assert.ok(!fs.existsSync(got.dir));
}));

test('folder: INVOICE_OUT overrides the saved choice', () => {
  const root = tmp();
  const saved = process.env.INVOICE_OUT;
  process.env.INVOICE_OUT = path.join(root, 'env');
  try {
    assert.deepStrictEqual(folders.resolve(path.join(root, 'user')), { dir: path.join(root, 'env'), fixed: true });
  } finally { if (saved === undefined) delete process.env.INVOICE_OUT; else process.env.INVOICE_OUT = saved; }
});

test('folder: copying keeps the old folder, never overwrites, and repoints history', () => {
  const root = tmp();
  const from = path.join(root, 'a');
  const to = path.join(root, 'b');
  fs.mkdirSync(path.join(from, '_app-data'), { recursive: true });
  fs.mkdirSync(path.join(from, 'Acme'), { recursive: true });
  fs.writeFileSync(path.join(from, 'Acme', 'X-001.pdf'), 'old');
  fs.writeFileSync(path.join(from, '_app-data', 'history.json'), JSON.stringify([{ id: '1', pdf: path.join(from, 'Acme', 'X-001.pdf'), docx: null }]));
  fs.mkdirSync(path.join(to, 'Acme'), { recursive: true });
  fs.writeFileSync(path.join(to, 'Acme', 'X-001.pdf'), 'kept');
  folders.copyAcross(from, to);
  assert.strictEqual(fs.readFileSync(path.join(to, 'Acme', 'X-001.pdf'), 'utf8'), 'kept');
  assert.ok(fs.existsSync(path.join(from, 'Acme', 'X-001.pdf')));
  const hist = JSON.parse(fs.readFileSync(path.join(to, '_app-data', 'history.json'), 'utf8'));
  assert.strictEqual(hist[0].pdf, path.join(to, 'Acme', 'X-001.pdf'));
  assert.ok(folders.checkTarget(from, path.join(from, 'sub')));
  assert.ok(folders.checkTarget(from, from));
  assert.strictEqual(folders.checkTarget(from, to), null);
});
