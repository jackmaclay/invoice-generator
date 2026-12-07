'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { FIELDS } = require('./config');
const { translator, localLong } = require('./i18n');

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
// The window and CLI set the root from src/folder.js at start. The fallback is for plain-Node callers (tests).
let root = path.join(os.homedir(), 'Documents', 'Invoices');
const outRoot = () => process.env.INVOICE_OUT || root;
const setOutRoot = (dir) => { root = dir; };

const escapeXml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const grouped = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
let symbol = '£';
let decimals = 2;
function setCurrency(code) {
  const found = require('./config').CURRENCIES.find((x) => x.code === code);
  symbol = found ? found.symbol : '£';
  decimals = found && found.decimals === 0 ? 0 : 2;
}
function money(pence) {
  const sign = pence < 0 ? '-' : '';
  const abs = Math.abs(pence);
  if (decimals === 0) return `${sign}${symbol}${grouped(Math.round(abs / 100))}`;
  return `${sign}${symbol}${grouped(Math.floor(abs / 100))}.${String(abs % 100).padStart(2, '0')}`;
}
const hoursText = (h) => h.toFixed(1);
const longDate = (d) => `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
const slug = (s) => String(s).replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

function parseLongDate(text) {
  const m = /^(\d{1,2}) ([A-Za-z]+) (\d{4})$/.exec(String(text).trim());
  const month = m ? MONTHS.indexOf(m[2]) : -1;
  return month < 0 ? null : new Date(Number(m[3]), month, Number(m[1]), 12);
}

const present = (v) => v !== undefined && v !== null && String(v).trim() !== '';
// A client can carry its own payment terms; the profile's terms are the fallback.
const termsOf = (data, config) => (present(data.terms) ? String(data.terms) : String(config.PAYMENT_TERMS_DAYS || '')).trim();
const QUOTE_VALID_DAYS = 30;
// Fields left off a document. Its own choice (data.hide, from the form's tick boxes) wins; documents made
// before that existed follow the Settings default.
const hiddenOf = (data, config = {}) => String(data && data.hide !== undefined && data.hide !== null ? data.hide : (config.FORM_HIDE || '')).split(',').map((k) => k.trim()).filter(Boolean);
const KINDS = ['invoice', 'quote', 'credit', 'receipt'];
const kindWord = (kind) => ({ quote: 'Quote', credit: 'Credit note', receipt: 'Receipt' }[kind] || 'Invoice');

// A receipt carries a copy of its invoice's payments (data.received, whole pence) and what the invoice came to.
function receiptSums(data) {
  const received = Array.isArray(data.received) ? data.received : [];
  const paid = received.reduce((a, p) => a + (Number(p.amount) || 0), 0);
  const total = Number(data.invoice_total) || 0;
  // Credit notes take money off the bill; refund notes hand an overpayment back and are listed apart.
  const credited = Number(data.credited) || 0;
  const refunded = Number(data.refunded) || 0;
  const owed = Math.max(0, total - credited);
  return { received, paid, total, credited, refunded, balance: Math.max(0, owed - paid), overpaid: Math.max(0, paid - owed - refunded) };
}

function buildLines(lines) {
  const rows = [];
  let total = 0;
  let totalHours = 0;
  for (const line of lines) {
    const hours = present(line.hours) ? Number(line.hours) : null;
    const rate = present(line.rate) ? Number(line.rate) : null;
    let amount;
    if (hours !== null && rate !== null) amount = Math.round(hours * rate * 100);
    else if (present(line.amount)) amount = Math.round(Number(line.amount) * 100);
    else throw new Error('Each line needs hours and a rate, or an amount');
    if (![hours, rate, amount].every((v) => v === null || Number.isFinite(v))) throw new Error('Hours and rate must be numbers');
    total += amount;
    totalHours += hours || 0;
    rows.push([line.date, line.description,
      hours !== null ? hoursText(hours) : '', rate !== null ? money(Math.round(rate * 100)) : '', money(amount)]);
  }
  return { rows, total, totalHours };
}

function paymentExtras(data, config) {
  const extras = [['Payment reference:', data.number]];
  const days = termsOf(data, config);
  const issued = parseLongDate(data.date);
  if (days && issued) {
    const due = new Date(issued);
    due.setDate(due.getDate() + Number(days));
    extras.push(['Payment due:', `${longDate(due)} (${days} ${Number(days) === 1 ? 'day' : 'days'})`]);
  }
  return extras;
}

const isoDate = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// Due date as YYYY-MM-DD, or '' when no payment terms are set.
function dueISO(data, config) {
  const days = termsOf(data, config);
  const issued = parseLongDate(data.date);
  if (!days || !issued) return '';
  issued.setDate(issued.getDate() + Number(days));
  return isoDate(issued);
}

// `taken` is numbers that exist without a file yet (drafts), so they are not handed out twice.
function nextNumber(prefix, year = new Date().getFullYear(), taken = []) {
  const root = outRoot();
  const pattern = new RegExp(`^${prefix.replace(/[^A-Za-z0-9]/g, '')}-${year}-(\\d+)`);
  let max = 0;
  if (fs.existsSync(root)) {
    for (const name of fs.readdirSync(root, { recursive: true })) {
      const m = pattern.exec(path.basename(String(name)));
      if (m) max = Math.max(max, Number(m[1]));
    }
  }
  for (const n of taken) {
    const m = pattern.exec(String(n));
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `${prefix}-${year}-${String(max + 1).padStart(3, '0')}`;
}

// Builds the invoice HTML and has `render` (the app's Electron PDF printer) turn it into the saved PDF.
async function generate(data, config, { outDir, render } = {}) {
  setCurrency(config.CURRENCY);
  const client = data.client || data.bill_to.split(',').pop().trim();
  const dir = outDir || path.join(outRoot(), slug(client));
  fs.mkdirSync(dir, { recursive: true });
  const owner = config.NAME || 'Invoice';
  const pdf = path.join(dir, `${data.number}_${slug(owner) || 'Invoice'}_${slug(client)}-${slug(kindWord(data.kind))}.pdf`);
  fs.writeFileSync(pdf, await render(require('./invoice').invoiceHTML(data, config)));
  return { docx: null, pdf };
}

// The project is optional (it can be switched off in Settings), so emails leave it out when empty.
const forProject = (data) => (present(data.project) ? ` for ${data.project}` : '');

const firstName = (billTo) => (billTo.split(',')[0].trim().split(/\s+/)[0]) || 'there';

// Valid-until date for a quote, as a long date.
function validUntil(data) {
  const issued = parseLongDate(data.date);
  if (!issued) return '';
  issued.setDate(issued.getDate() + QUOTE_VALID_DAYS);
  return longDate(issued);
}

// Every email is a short letter: greeting, one line, sign-off. The PDF carries the detail. Wording follows the
// document language (`config.LANGUAGE`). The send-email branch reuses buildEmail and buildReminder as they are.
function emailCard({ greeting, line, close, sender }) {
  const html = [greeting, line].map((p) => `<p>${escapeXml(p)}</p>`).join('') + `<p>${escapeXml(close)}<br>${escapeXml(sender)}</p>`;
  const text = [greeting, '', line, '', close, sender].join('\n');
  return { html, text };
}

function letterParts(data, config) {
  const t = translator(config && config.LANGUAGE);
  const name = String(data.bill_to || '').trim() ? firstName(data.bill_to) : '';
  const date = (iso) => (iso ? localLong(longDate(new Date(`${iso}T12:00:00`)), config && config.LANGUAGE) : '');
  return { t, greeting: name && name !== 'there' ? t('em_dear', { name }) : t('em_hello'), close: t('em_best'), date };
}

function buildEmail(data, total, config, sender) {
  setCurrency(config.CURRENCY);
  const kind = KINDS.includes(data.kind) ? data.kind : 'invoice';
  const { t, greeting, close, date } = letterParts(data, config);
  const number = data.number;
  let line;
  if (kind === 'quote') {
    line = t('em_quote', { number, total: money(total), date: localLong(validUntil(data), config.LANGUAGE) });
  } else if (kind === 'credit') {
    const credit = money(Math.abs(total));
    line = present(data.credit_for) ? t('em_credit', { number, credit, invoice: data.credit_for }) : t('em_credit_plain', { number, credit });
  } else if (kind === 'receipt') {
    const r = receiptSums(data);
    line = r.balance ? t('em_receipt_part', { amount: money(r.paid), balance: money(r.balance), invoice: data.receipt_for || '' }) : t('em_receipt', { amount: money(r.paid) });
  } else {
    const due = date(dueISO(data, config));
    line = due ? t('em_invoice', { number, total: money(total), date: due }) : t('em_invoice_plain', { number, total: money(total) });
  }
  const { html, text } = emailCard({ greeting, line, close, sender });
  return { subject: `${t(`k_${kind}`)} ${number}${present(data.project) ? ` - ${data.project}` : ''}`, html, text };
}

// Overdue chasing. Level 1 is friendly, 2 asks for a date, 3 is the final reminder.
const REMINDER_DAYS = [1, 8, 22];
function buildReminder(data, balance, config, sender, { level = 1, dueISO: due = '', daysOverdue = 0 } = {}) {
  setCurrency(config.CURRENCY);
  const lvl = Math.min(3, Math.max(1, level));
  const { t, greeting, close } = letterParts(data, config);
  const dueText = due ? longDate(new Date(`${due}T12:00:00`)) : '';
  const days = daysOverdue ? t(daysOverdue === 1 ? 'days_one' : 'days_n', { n: daysOverdue }) : t('days_n', { n: '' }).trim();
  const custom = String((config && config[`REMINDER_${lvl}`]) || '').trim();
  // With no project, " for {project}" goes as a whole so the sentence still reads.
  const fill = (s) => s.replace(/\{number\}/g, data.number).replace(/ for \{project\}/g, () => forProject(data)).replace(/\{project\}/g, () => data.project || '').replace(/\{due\}/g, dueText).replace(/\{days\}/g, String(daysOverdue || 'several'));
  const line = custom ? fill(custom) : t(`em_remind_${lvl}`, { number: data.number, balance: money(balance), days });
  const { html, text } = emailCard({ greeting, line, close, sender });
  return { subject: t(`em_subj_${lvl}`, { number: data.number }), html, text };
}

module.exports = {
  FIELDS, setCurrency, money, longDate, slug, buildLines, nextNumber, generate, buildEmail,
  paymentExtras, outRoot, setOutRoot, firstName, parseLongDate, dueISO, isoDate, buildReminder, REMINDER_DAYS, validUntil, termsOf,
  KINDS, kindWord, QUOTE_VALID_DAYS, receiptSums, hiddenOf,
};
