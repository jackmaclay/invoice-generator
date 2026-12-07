'use strict';
const fs = require('fs');
const path = require('path');

// Sensitive values are masked
// whenever they are sent to the window and encrypted at rest when the OS allows it.
const CURRENCIES = [
  { code: 'GBP', symbol: '£', name: 'Pound sterling' }, { code: 'USD', symbol: '$', name: 'US dollar' },
  { code: 'EUR', symbol: '€', name: 'Euro' }, { code: 'JPY', symbol: '¥', name: 'Japanese yen', decimals: 0 }, { code: 'AUD', symbol: 'A$', name: 'Australian dollar' },
  { code: 'CAD', symbol: 'C$', name: 'Canadian dollar' }, { code: 'NZD', symbol: 'NZ$', name: 'New Zealand dollar' },
  { code: 'CHF', symbol: 'CHF ', name: 'Swiss franc' }, { code: 'SEK', symbol: 'kr ', name: 'Swedish krona' },
  { code: 'NOK', symbol: 'kr ', name: 'Norwegian krone' }, { code: 'DKK', symbol: 'kr ', name: 'Danish krone' },
  { code: 'SGD', symbol: 'S$', name: 'Singapore dollar' }, { code: 'INR', symbol: '₹', name: 'Indian rupee' },
  { code: 'AED', symbol: 'AED ', name: 'UAE dirham' },
];

const STYLES = ['classic', 'modern', 'minimal', 'bold', 'compact'];
const TEXT_SIZES = ['small', 'medium', 'large'];
// Styles that ignore the accent colour.
const PLAIN_STYLES = ['classic', 'compact'];
const ACCENTS = [
  { hex: '2563EB', name: 'Blue' }, { hex: '7C5CFF', name: 'Violet' }, { hex: '059669', name: 'Green' },
  { hex: 'B45309', name: 'Amber' }, { hex: 'DC2626', name: 'Red' }, { hex: '1F2937', name: 'Charcoal' },
];

// Fonts the invoice can use. All ship with macOS, so the PDF always has them. '' follows the style.
const FONTS = [
  { name: '', label: 'Match style' }, { name: 'Helvetica Neue', label: 'Helvetica Neue' }, { name: 'Arial', label: 'Arial' },
  { name: 'Avenir Next', label: 'Avenir Next' }, { name: 'Georgia', label: 'Georgia' }, { name: 'Times New Roman', label: 'Times New Roman' },
  { name: 'Palatino', label: 'Palatino' }, { name: 'Menlo', label: 'Menlo (mono)' },
];

// Form fields that can be switched off in Settings. The key is what FORM_HIDE stores.
const { LANGUAGES } = require('./i18n');
const OPTIONAL_FIELDS = ['address', 'project'];
const LOGO_FILE = /^logo\.(png|jpe?g|svg)$/;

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
  { key: 'DEFAULT_RATE', label: 'Hourly rate', sensitive: false },
  { key: 'CURRENCY', label: 'Currency', sensitive: false, options: CURRENCIES.map((x) => x.code) },
  { key: 'STYLE', label: 'Invoice style', sensitive: false, options: STYLES },
  { key: 'ACCENT', label: 'Accent colour', sensitive: false, options: ACCENTS.map((a) => a.hex) },
  { key: 'TEXT_SIZE', label: 'Text size', sensitive: false, options: TEXT_SIZES },
  { key: 'CLOSING_NOTE', label: 'Closing line', sensitive: false },
  { key: 'FONT', label: 'Font', sensitive: false, options: FONTS.map((f) => f.name) },
  { key: 'LOGO', label: 'Logo', sensitive: false },
  { key: 'FORM_HIDE', label: 'Hidden form fields', sensitive: false },
  { key: 'LANGUAGE', label: 'Language', sensitive: false, options: LANGUAGES.map((l) => l.code) },
  { key: 'REMINDER_1', label: 'First reminder', sensitive: false },
  { key: 'REMINDER_2', label: 'Second reminder', sensitive: false },
  { key: 'REMINDER_3', label: 'Final reminder', sensitive: false },
  { key: 'KEEP_HISTORY', label: 'Keep invoice history', sensitive: false, toggle: true },
  { key: 'UPDATE_CHECK', label: 'Check for updates', sensitive: false, toggle: true },
  { key: 'APPEARANCE', label: 'Appearance', sensitive: false, options: ['system', 'light', 'dark'] },
];
const SENSITIVE = new Set(FIELDS.filter((f) => f.sensitive).map((f) => f.key));
const MASK = '••••';
const ENC = 'enc:';

const blank = () => Object.fromEntries(FIELDS.map((f) => [f.key, '']));

// The profile is read and decrypted once at startup (`init`), then served from memory so the rest of the app
// stays synchronous. Encryption uses safeStorage's async API (the sync one is deprecated); a plain
// sync object, as used in tests, also works.
function createStore(dir, safe = null) {
  const file = path.join(dir, 'profile.json');
  const hasAsync = !!safe && typeof safe.encryptStringAsync === 'function';
  let cache = blank();

  const canEncrypt = async () => {
    if (!safe) return false;
    return hasAsync ? safe.isAsyncEncryptionAvailable() : safe.isEncryptionAvailable();
  };
  const decrypt = async (b64) => {
    const buf = Buffer.from(b64, 'base64');
    return hasAsync ? (await safe.decryptStringAsync(buf)).result : safe.decryptString(buf);
  };
  const encrypt = async (text) => (hasAsync ? safe.encryptStringAsync(text) : safe.encryptString(text));

  async function init() {
    const values = blank();
    let raw;
    try {
      raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      cache = values;
      return;
    }
    for (const { key } of FIELDS) {
      let v = typeof raw[key] === 'string' ? raw[key] : '';
      if (v.startsWith(ENC)) {
        try {
          v = await decrypt(v.slice(ENC.length));
        } catch {
          v = '';
        }
      }
      values[key] = v;
    }
    cache = values;
  }

  const load = () => ({ ...cache });

  async function save(values) {
    const next = blank();
    const out = {};
    const encryptable = await canEncrypt();
    for (const { key } of FIELDS) {
      const v = String(values[key] ?? '');
      next[key] = v;
      out[key] = SENSITIVE.has(key) && v && encryptable ? ENC + (await encrypt(v)).toString('base64') : v;
    }
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(out, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, file);
    fs.chmodSync(file, 0o600);
    cache = next;
  }

  const exists = () => fs.existsSync(file);
  return { init, load, save, exists, file };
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
  if (values.CURRENCY && !CURRENCIES.some((x) => x.code === values.CURRENCY)) return 'Unknown currency';
  if (values.STYLE && !STYLES.includes(values.STYLE)) return 'Unknown invoice style';
  if (values.ACCENT && !ACCENTS.some((a) => a.hex === values.ACCENT)) return 'Unknown accent colour';
  if (values.TEXT_SIZE && !TEXT_SIZES.includes(values.TEXT_SIZE)) return 'Unknown text size';
  if (values.CLOSING_NOTE && values.CLOSING_NOTE.length > 80) return 'The closing line must be 80 characters or fewer';
  if (values.FONT && !FONTS.some((f) => f.name === values.FONT)) return 'Unknown font';
  if (values.LANGUAGE && !LANGUAGES.some((l) => l.code === values.LANGUAGE)) return 'Unknown language';
  if (values.LOGO && !LOGO_FILE.test(values.LOGO)) return 'Unknown logo file';
  if (values.FORM_HIDE && !String(values.FORM_HIDE).split(',').every((k) => OPTIONAL_FIELDS.includes(k))) return 'Unknown form field';
  return null;
}

module.exports = { OPTIONAL_FIELDS, LOGO_FILE, FONTS, STYLES, TEXT_SIZES, PLAIN_STYLES, ACCENTS, CURRENCIES, FIELDS, MASK, blank, createStore, masked, mergeSaved, validate };
