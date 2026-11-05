'use strict';
const fs = require('fs');
const path = require('path');

// Blank values leave the template's own text alone. Sensitive values are masked
// whenever they are sent to the window and encrypted at rest when the OS allows it.
const FIELDS = [
  { key: 'NAME', label: 'Name', sensitive: false },
  { key: 'ADDRESS', label: 'Address', sensitive: false },
  { key: 'EMAIL', label: 'Email', sensitive: false },
  { key: 'PHONE', label: 'Phone', sensitive: false },
  { key: 'VAT_NUMBER', label: 'VAT number', sensitive: false },
  { key: 'VAT_NOTE', label: 'VAT note', sensitive: false },
  { key: 'PAYMENT_TERMS_DAYS', label: 'Payment terms (days)', sensitive: false },
  { key: 'ACCOUNT_NAME', label: 'Account name', sensitive: false },
  { key: 'ACCOUNT_NUMBER', label: 'Account number', sensitive: true },
  { key: 'SORT_CODE', label: 'Sort code', sensitive: true },
  { key: 'DEFAULT_RATE', label: 'Hourly rate (£)', sensitive: false },
  { key: 'KEEP_HISTORY', label: 'Keep invoice history', sensitive: false, toggle: true },
  { key: 'APPEARANCE', label: 'Appearance', sensitive: false, options: ['system', 'light', 'dark'] },
];
const SENSITIVE = new Set(FIELDS.filter((f) => f.sensitive).map((f) => f.key));
const MASK = '••••';
const ENC = 'enc:';

const blank = () => Object.fromEntries(FIELDS.map((f) => [f.key, '']));

function createStore(dir, safe = null) {
  const file = path.join(dir, 'profile.json');
  const canEncrypt = () => !!safe && safe.isEncryptionAvailable();

  function load() {
    const values = blank();
    let raw;
    try {
      raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      return values;
    }
    for (const { key } of FIELDS) {
      let v = typeof raw[key] === 'string' ? raw[key] : '';
      if (v.startsWith(ENC)) {
        try {
          v = safe.decryptString(Buffer.from(v.slice(ENC.length), 'base64'));
        } catch {
          v = '';
        }
      }
      values[key] = v;
    }
    return values;
  }

  function save(values) {
    const out = {};
    for (const { key } of FIELDS) {
      const v = String(values[key] ?? '');
      out[key] = SENSITIVE.has(key) && v && canEncrypt()
        ? ENC + safe.encryptString(v).toString('base64')
        : v;
    }
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(out, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, file);
    fs.chmodSync(file, 0o600);
  }

  const exists = () => fs.existsSync(file);
  return { load, save, exists, file };
}

const masked = (values) => Object.fromEntries(
  FIELDS.map(({ key, sensitive }) => [key, sensitive && values[key] ? MASK + values[key].slice(-2) : values[key]]));

// Posted values win, except a masked sensitive value keeps what is stored.
function mergeSaved(current, posted) {
  const merged = {};
  for (const { key, sensitive } of FIELDS) {
    const v = String(posted[key] ?? '').trim();
    merged[key] = sensitive && v.startsWith(MASK) ? current[key] : v;
  }
  return merged;
}

function validate(values) {
  if (values.DEFAULT_RATE && !/^\d+(\.\d+)?$/.test(values.DEFAULT_RATE)) return 'Default rate must be a number';
  if (values.PAYMENT_TERMS_DAYS && !/^\d+$/.test(values.PAYMENT_TERMS_DAYS)) return 'Payment terms must be a whole number of days';
  if (values.APPEARANCE && !['system', 'light', 'dark'].includes(values.APPEARANCE)) return 'Appearance must be system, light or dark';
  return null;
}

module.exports = { FIELDS, MASK, blank, createStore, masked, mergeSaved, validate };
