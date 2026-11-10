'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { FIELDS } = require('./config');

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const INVOICES = path.join(os.homedir(), 'Documents', 'Work', 'Invoices');
const outRoot = () => process.env.INVOICE_OUT || INVOICES;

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
const projectRow = (data) => (present(data.project) ? [['Project', data.project]] : []);

const firstName = (billTo) => (billTo.split(',')[0].trim().split(/\s+/)[0]) || 'there';

// Valid-until date for a quote, as a long date.
function validUntil(data) {
  const issued = parseLongDate(data.date);
  if (!issued) return '';
  issued.setDate(issued.getDate() + QUOTE_VALID_DAYS);
  return longDate(issued);
}

function emailCard({ badge, greeting, intro, rows, close, sender }) {
  const cell = 'padding:14px 18px;border-bottom:1px solid #E8E6F0;';
  const table = rows.map(([k, v]) => `<tr><td style="${cell}color:#6F6B80;font-size:13px;">${escapeXml(k)}</td>`
    + `<td style="${cell}text-align:right;font-weight:600;">${escapeXml(v)}</td></tr>`).join('');
  const html = '<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px;">'
    + '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;border-radius:16px;border:1px solid #E8E6F0;border-top:4px solid #7C5CFF;">'
    + `<tr><td style="padding:28px 32px 8px;" valign="middle"><span style="font-size:18px;font-weight:800;letter-spacing:-0.02em;color:#7C5CFF;">${escapeXml(sender)}</span></td>`
    + `<td style="padding:28px 32px 8px;" valign="middle" align="right"><span style="display:inline-block;padding:3px 10px;border-radius:999px;background:#7C5CFF1A;color:#7C5CFF;font-size:12px;font-weight:600;letter-spacing:0.02em;">${escapeXml(badge)}</span></td></tr>`
    + '<tr><td colspan="2" style="padding:16px 32px 32px;font-size:15px;line-height:1.6;">'
    + `<p style="margin-top:0;">${escapeXml(greeting)}</p><p>${escapeXml(intro)}</p>`
    + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:20px 0;border:1px solid #E8E6F0;border-radius:12px;">${table}</table>`
    + `<p>${escapeXml(close)}</p><p style="margin-bottom:0;">Thanks,<br>${escapeXml(sender)}</p></td></tr></table></td></tr></table>`;
  const text = [greeting, '', intro, '', ...rows.map(([k, v]) => `${k}: ${v}`), '', close, '', 'Thanks,', sender].join('\n');
  return { html, text };
}

function buildEmail(data, total, config, sender) {
  setCurrency(config.CURRENCY);
  const kind = KINDS.includes(data.kind) ? data.kind : 'invoice';
  const greeting = `Hi ${firstName(data.bill_to)},`;
  let card;
  if (kind === 'quote') {
    card = {
      badge: 'QUOTE', intro: `Please find quote ${data.number}${forProject(data)} attached.`,
      rows: [['Quote', data.number], ...projectRow(data), ['Total', money(total)], ['Valid until', validUntil(data)]],
      close: 'Let me know if you would like to go ahead and I will turn it into an invoice.',
    };
  } else if (kind === 'credit') {
    const rows = [['Credit note', data.number]];
    if (present(data.credit_for)) rows.push(['For invoice', data.credit_for]);
    rows.push(...projectRow(data), ['Credit', money(Math.abs(total))]);
    card = {
      badge: 'CREDIT NOTE', intro: `Please find credit note ${data.number}${forProject(data)} attached.`, rows,
      close: 'This reduces the amount you owe me.',
    };
  } else if (kind === 'receipt') {
    const r = receiptSums(data);
    const last = r.received.map((p) => p.date).filter(Boolean).sort().pop();
    const rows = [['Receipt', data.number]];
    if (present(data.receipt_for)) rows.push(['For invoice', data.receipt_for]);
    rows.push(...projectRow(data), ['Amount paid', money(r.paid)]);
    if (last) rows.push(['Last payment', longDate(new Date(`${last}T12:00:00`))]);
    if (r.balance) rows.push(['Still to pay', money(r.balance)]);
    if (r.overpaid) rows.push(['Overpaid', money(r.overpaid)]);
    card = {
      badge: 'RECEIPT', intro: `Thank you for your payment. Please find receipt ${data.number}${forProject(data)} attached.`, rows,
      close: r.balance ? `The remaining ${money(r.balance)} is still due on invoice ${data.receipt_for}.` : 'Nothing more is owed on this invoice.',
    };
  } else {
    const extras = Object.fromEntries(paymentExtras(data, config).map(([l, v]) => [l.replace(/:$/, ''), v]));
    const rows = [['Invoice', data.number], ...projectRow(data), ['Amount due', money(total)]];
    if (extras['Payment due']) rows.push(['Payment due', extras['Payment due'].split(' (')[0]]);
    rows.push(['Payment reference', data.number]);
    card = {
      badge: 'INVOICE', intro: `Please find invoice ${data.number}${forProject(data)} attached.`, rows,
      close: 'Bank details are on the invoice. Please use the invoice number as the payment reference.',
    };
  }
  const { html, text } = emailCard({ ...card, greeting, sender });
  return { subject: `${kindWord(kind)} ${data.number}${present(data.project) ? ` - ${data.project}` : ''}`, html, text };
}

// Overdue chasing. Level 1 is friendly, 2 asks for a date, 3 is the final reminder.
const REMINDER_DAYS = [1, 8, 22];
function buildReminder(data, balance, config, sender, { level = 1, dueISO: due = '', daysOverdue = 0 } = {}) {
  setCurrency(config.CURRENCY);
  const lvl = Math.min(3, Math.max(1, level));
  const dueText = due ? longDate(new Date(`${due}T12:00:00`)) : '';
  const was = dueText ? ` was due on ${dueText}` : ' is now overdue';
  const lead = [
    `Just a quick reminder that invoice ${data.number}${forProject(data)}${was}. If you have already paid, please ignore this and thank you.`,
    `I am following up on invoice ${data.number}${forProject(data)}, which${was} and is still unpaid. Could you let me know when I can expect payment?`,
    `This is a final reminder about invoice ${data.number}${forProject(data)}. It${dueText ? ` was due on ${dueText} and` : ''} is now ${daysOverdue || 'several'} days overdue. Please arrange payment this week, or tell me if there is a problem.`,
  ][lvl - 1];
  const custom = String((config && config[`REMINDER_${lvl}`]) || '').trim();
  // With no project, " for {project}" goes as a whole so the sentence still reads.
  const fill = (t) => t.replace(/\{number\}/g, data.number).replace(/ for \{project\}/g, () => forProject(data)).replace(/\{project\}/g, () => data.project || '').replace(/\{due\}/g, dueText).replace(/\{days\}/g, String(daysOverdue || 'several'));
  const rows = [['Invoice', data.number], ...projectRow(data), ['Amount outstanding', money(balance)]];
  if (dueText) rows.push(['Was due', dueText]);
  rows.push(['Payment reference', data.number]);
  const subject = [`Reminder: invoice ${data.number}`, `Overdue: invoice ${data.number}`, `Final reminder: invoice ${data.number}`][lvl - 1];
  const { html, text } = emailCard({
    badge: lvl === 3 ? 'FINAL REMINDER' : 'REMINDER', greeting: `Hi ${firstName(data.bill_to)},`, intro: custom ? fill(custom) : lead, rows,
    close: 'Bank details are on the invoice. Please use the invoice number as the payment reference.', sender,
  });
  return { subject, html, text };
}

module.exports = {
  FIELDS, setCurrency, money, longDate, slug, buildLines, nextNumber, generate, buildEmail,
  paymentExtras, outRoot, firstName, parseLongDate, dueISO, isoDate, buildReminder, REMINDER_DAYS, validUntil, termsOf,
  KINDS, kindWord, QUOTE_VALID_DAYS, receiptSums, hiddenOf,
};
