'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const CATEGORIES = ['Software', 'Equipment', 'Travel', 'Office', 'Phone and internet', 'Professional fees', 'Marketing', 'Bank charges', 'Other'];
const RECEIPT_TYPES = new Set(['.pdf', '.png', '.jpg', '.jpeg', '.heic', '.webp', '.gif']);
const MAX_RECEIPT = 25 * 1024 * 1024;

// Amounts are whole pence. `amount` is what was paid, `vat` the part of it that is VAT.
function validate(x) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(x.date || ''))) return 'Enter a date';
  if (!CATEGORIES.includes(x.category)) return 'Pick a category';
  if (!Number.isInteger(x.amount) || x.amount <= 0) return 'Enter an amount';
  if (!Number.isInteger(x.vat) || x.vat < 0 || x.vat > x.amount) return 'VAT cannot be more than the amount';
  return '';
}

function createExpenses(dir) {
  const file = path.join(dir, 'expenses.json');
  const receipts = path.join(dir, 'receipts');
  const read = () => { try { const v = JSON.parse(fs.readFileSync(file, 'utf8')); return Array.isArray(v) ? v : []; } catch { return []; } };
  const write = (items) => {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(items, null, 2), { mode: 0o600 });
    fs.renameSync(`${file}.tmp`, file);
    fs.chmodSync(file, 0o600);
  };
  function copyReceipt(id, src) {
    const ext = path.extname(src).toLowerCase();
    if (!RECEIPT_TYPES.has(ext)) throw new Error('Receipts can be PDF or image files');
    if (fs.statSync(src).size > MAX_RECEIPT) throw new Error('That file is over 25 MB');
    fs.mkdirSync(receipts, { recursive: true, mode: 0o700 });
    const name = `${id}${ext}`;
    fs.copyFileSync(src, path.join(receipts, name), fs.constants.COPYFILE_EXCL);
    return name;
  }
  return {
    list: () => read().sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)),
    get: (id) => read().find((x) => x.id === id) || null,
    receiptPath: (x) => (x && x.receipt ? path.join(receipts, path.basename(x.receipt)) : null),
    add(x, receiptSrc) {
      const problem = validate(x);
      if (problem) throw new Error(problem);
      const id = crypto.randomUUID();
      const item = {
        id, createdAt: new Date().toISOString(), date: x.date, category: x.category, description: String(x.description || '').slice(0, 200),
        amount: x.amount, vat: x.vat, receipt: receiptSrc ? copyReceipt(id, receiptSrc) : null,
      };
      write([...read(), item]);
      return item;
    },
    remove(id) {
      const item = read().find((x) => x.id === id);
      if (item && item.receipt) fs.rmSync(path.join(receipts, path.basename(item.receipt)), { force: true });
      write(read().filter((x) => x.id !== id));
    },
  };
}

module.exports = { createExpenses, validate, CATEGORIES };
