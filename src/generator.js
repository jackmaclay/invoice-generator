'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const JSZip = require('jszip');
const { FIELDS } = require('./config');

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const INVOICES = path.join(os.homedir(), 'Documents', 'Work', 'Invoices');
const templatePath = () => process.env.INVOICE_TEMPLATE || path.join(INVOICES, 'template.docx');
const outRoot = () => process.env.INVOICE_OUT || INVOICES;

// Match <w:t> and <w:t attr...> only. <w:t[^>]*> would also match <w:tc> and <w:tcPr>.
const TEXT = /<w:t(?:\s[^>]*)?>(.*?)<\/w:t>/gs;
const TABLE = /<w:tbl>.*?<\/w:tbl>/gs;
const PARA = /<w:p[ >].*?<\/w:p>/gs;
const ROW = /<w:tr[ >].*?<\/w:tr>/gs;
const CELL = /<w:tc>.*?<\/w:tc>/gs;
const CELL_MARGINS = '<w:tblCellMar><w:left w:w="10" w:type="dxa"/><w:right w:w="10" w:type="dxa"/></w:tblCellMar>';

const escapeXml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function replaceFirst(text, old, next) {
  const i = text.indexOf(old);
  return i < 0 ? text : text.slice(0, i) + next + text.slice(i + old.length);
}

const grouped = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
function money(pence) {
  const sign = pence < 0 ? '-' : '';
  const abs = Math.abs(pence);
  return `${sign}£${grouped(Math.floor(abs / 100))}.${String(abs % 100).padStart(2, '0')}`;
}
const hoursText = (h) => h.toFixed(1);
const longDate = (d) => `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
const slug = (s) => String(s).replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

function parseLongDate(text) {
  const m = /^(\d{1,2}) ([A-Za-z]+) (\d{4})$/.exec(String(text).trim());
  const month = m ? MONTHS.indexOf(m[2]) : -1;
  return month < 0 ? null : new Date(Number(m[3]), month, Number(m[1]), 12);
}

function fill(xml, placeholder, value) {
  const old = `>${placeholder}<`;
  if (!xml.includes(old)) throw new Error(`template has no ${placeholder}`);
  const text = escapeXml(value).replace(/\n/g, '</w:t><w:br/><w:t xml:space="preserve">');
  return replaceFirst(xml, old, `>${text}<`);
}

const present = (v) => v !== undefined && v !== null && String(v).trim() !== '';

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

const textOf = (fragment) => [...fragment.matchAll(TEXT)].map((m) => m[1]).join('');

function setText(fragment, value) {
  let done = false;
  return fragment.replace(TEXT, (whole) => {
    if (done) return whole;
    done = true;
    return whole.replace(/(<w:t(?:\s[^>]*)?>)(.*?)(<\/w:t>)/s, (_, a, __, c) => a + escapeXml(value) + c);
  });
}

function paymentRows(table) {
  return (table.match(ROW) || []).map((row) => {
    const cells = row.match(CELL);
    return { label: textOf(cells[0]), cell: cells[1], row };
  });
}

async function readDocument(template) {
  const zip = await JSZip.loadAsync(fs.readFileSync(template));
  return { zip, xml: await zip.file('word/document.xml').async('string') };
}

async function templateDetails(template = templatePath()) {
  const { xml } = await readDocument(template);
  const head = xml.slice(0, xml.indexOf('<w:tbl>'));
  const pay = Object.fromEntries(paymentRows(xml.match(TABLE)[3]).map((r) => [r.label, textOf(r.cell)]));
  return {
    NAME: textOf(head.match(PARA)[1]),
    ACCOUNT_NAME: pay['Account name:'] || '',
    ACCOUNT_NUMBER: pay['Account number:'] || '',
    SORT_CODE: pay['Sort code:'] || '',
  };
}

function applyConfig(xml, config, extraRows = []) {
  const tables = xml.match(TABLE);
  const headEnd = xml.indexOf('<w:tbl>');
  const nameParagraph = xml.slice(0, headEnd).match(PARA)[1];
  let newName = config.NAME ? setText(nameParagraph, config.NAME) : nameParagraph;

  const contact = [
    config.ADDRESS,
    [config.EMAIL, config.PHONE].filter(Boolean).join(' · '),
    config.VAT_NUMBER ? `VAT number: ${config.VAT_NUMBER}` : config.VAT_NOTE,
  ].filter(Boolean);
  if (contact.length) {
    const spaced = (p, after) => replaceFirst(p, '<w:spacing w:after="300"/>', `<w:spacing w:after="${after}"/>`);
    newName = spaced(newName, 0) + contact
      .map((c, i) => spaced(setText(nameParagraph, c), i === contact.length - 1 ? 300 : 0)).join('');
  }
  const next = replaceFirst(xml, nameParagraph, newName);

  const pay = tables[3];
  const wanted = { 'Account name:': config.ACCOUNT_NAME, 'Account number:': config.ACCOUNT_NUMBER, 'Sort code:': config.SORT_CODE };
  let newPay = pay;
  for (const { label, cell, row } of paymentRows(pay)) {
    if (wanted[label]) newPay = replaceFirst(newPay, row, replaceFirst(row, cell, setText(cell, wanted[label])));
  }
  if (extraRows.length) {
    const last = paymentRows(newPay).pop().row;
    const [labelCell, valueCell] = last.match(CELL);
    const added = extraRows
      .map(([label, value]) => replaceFirst(replaceFirst(last, labelCell, setText(labelCell, label)), valueCell, setText(valueCell, value)))
      .join('');
    newPay = replaceFirst(newPay, last, last + added);
  }
  return replaceFirst(next, pay, newPay);
}

// LibreOffice's default cell margins wrap the narrow columns; Word's saved copy sets these.
const tightenTables = (xml) => xml.replace(TABLE, (t) => (t.includes('<w:tblCellMar>') ? t : replaceFirst(t, '</w:tblPr>', `${CELL_MARGINS}</w:tblPr>`)));

function paymentExtras(data, config) {
  const extras = [['Payment reference:', data.number]];
  const days = String(config.PAYMENT_TERMS_DAYS || '').trim();
  const issued = parseLongDate(data.date);
  if (days && issued) {
    const due = new Date(issued);
    due.setDate(due.getDate() + Number(days));
    extras.push(['Payment due:', `${longDate(due)} (${days} days)`]);
  }
  return extras;
}

const isoDate = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// Due date as YYYY-MM-DD, or '' when no payment terms are set.
function dueISO(data, config) {
  const days = String(config.PAYMENT_TERMS_DAYS || '').trim();
  const issued = parseLongDate(data.date);
  if (!days || !issued) return '';
  issued.setDate(issued.getDate() + Number(days));
  return isoDate(issued);
}

async function renderDocx(data, config, template = templatePath()) {
  const { rows, total, totalHours } = buildLines(data.lines);
  const address = (data.bill_to_address || '').trim();
  const billTo = data.bill_to + (address ? `\n${address}` : '');
  const { zip, xml: original } = await readDocument(template);
  let xml = original;
  const [tHead, tWork, tTotal] = xml.match(TABLE);

  let head = tHead;
  for (const [placeholder, value] of [
    ['[Invoice number]', data.number], ['[Date]', data.date],
    ['[Client contact, Client company]', billTo], ['[Project name]', data.project],
  ]) head = fill(head, placeholder, value);

  const workRows = tWork.match(ROW);
  const lineRows = rows.map(([d, desc, h, r, amt]) => {
    let row = workRows[1];
    for (const [placeholder, value] of [['[DD/MM/YYYY]', d], ['[Description of work]', desc], ['[0.0]', h], ['[£0.00]', r], ['[£0.00]', amt]]) {
      row = fill(row, placeholder, value);
    }
    return row;
  });
  const work = replaceFirst(tWork, workRows[1], lineRows.join(''));
  const totals = fill(fill(tTotal, '[0.0]', hoursText(totalHours)), '[£0.00]', money(total));

  for (const [old, next] of [[tHead, head], [tWork, work], [tTotal, totals]]) xml = replaceFirst(xml, old, next);
  xml = tightenTables(applyConfig(xml, config, paymentExtras(data, config)));
  zip.file('word/document.xml', xml);
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

function nextNumber(prefix, year = new Date().getFullYear()) {
  const root = outRoot();
  const pattern = new RegExp(`^${prefix.replace(/[^A-Za-z0-9]/g, '')}-${year}-(\\d+)`);
  let max = 0;
  if (fs.existsSync(root)) {
    for (const name of fs.readdirSync(root, { recursive: true })) {
      const m = pattern.exec(path.basename(String(name)));
      if (m) max = Math.max(max, Number(m[1]));
    }
  }
  return `${prefix}-${year}-${String(max + 1).padStart(3, '0')}`;
}

function findSoffice() {
  const candidates = ['/opt/homebrew/bin/soffice', '/usr/local/bin/soffice', '/Applications/LibreOffice.app/Contents/MacOS/soffice'];
  return candidates.find((c) => fs.existsSync(c)) || 'soffice';
}

async function generate(data, config, { outDir, pdf = true, template = templatePath() } = {}) {
  const client = data.client || data.bill_to.split(',').pop().trim();
  const dir = outDir || path.join(outRoot(), slug(client));
  fs.mkdirSync(dir, { recursive: true });
  const owner = config.NAME || (await templateDetails(template)).NAME;
  const base = `${data.number}_${slug(owner) || 'Invoice'}_${slug(client)}-Invoice`;
  const docx = path.join(dir, `${base}.docx`);
  fs.writeFileSync(docx, await renderDocx(data, config, template));
  let pdfPath = null;
  if (pdf) {
    const run = spawnSync(findSoffice(), ['--headless', '--convert-to', 'pdf', '--outdir', dir, docx], { timeout: 120000 });
    if (run.error || run.status !== 0) throw new Error('PDF export needs LibreOffice. The Word file was saved.');
    pdfPath = docx.replace(/\.docx$/, '.pdf');
  }
  return { docx, pdf: pdfPath };
}

const firstName = (billTo) => (billTo.split(',')[0].trim().split(/\s+/)[0]) || 'there';

function buildEmail(data, total, config, sender) {
  const extras = Object.fromEntries(paymentExtras(data, config).map(([l, v]) => [l.replace(/:$/, ''), v]));
  const rows = [['Invoice', data.number], ['Project', data.project], ['Amount due', money(total)]];
  if (extras['Payment due']) rows.push(['Payment due', extras['Payment due'].split(' (')[0]]);
  rows.push(['Payment reference', data.number]);

  const greeting = `Hi ${firstName(data.bill_to)},`;
  const intro = `Please find invoice ${data.number} for ${data.project} attached.`;
  const close = 'Bank details are on the invoice. Please use the invoice number as the payment reference.';
  const cell = 'padding:14px 18px;border-bottom:1px solid #E8E6F0;';
  const table = rows.map(([k, v]) => `<tr><td style="${cell}color:#6F6B80;font-size:13px;">${escapeXml(k)}</td>`
    + `<td style="${cell}text-align:right;font-weight:600;">${escapeXml(v)}</td></tr>`).join('');
  const html = '<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px;">'
    + '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;border-radius:16px;border:1px solid #E8E6F0;border-top:4px solid #7C5CFF;">'
    + `<tr><td style="padding:28px 32px 8px;" valign="middle"><span style="font-size:18px;font-weight:800;letter-spacing:-0.02em;color:#7C5CFF;">${escapeXml(sender)}</span></td>`
    + '<td style="padding:28px 32px 8px;" valign="middle" align="right"><span style="display:inline-block;padding:3px 10px;border-radius:999px;background:#7C5CFF1A;color:#7C5CFF;font-size:12px;font-weight:600;letter-spacing:0.02em;">INVOICE</span></td></tr>'
    + '<tr><td colspan="2" style="padding:16px 32px 32px;font-size:15px;line-height:1.6;">'
    + `<p style="margin-top:0;">${escapeXml(greeting)}</p><p>${escapeXml(intro)}</p>`
    + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:20px 0;border:1px solid #E8E6F0;border-radius:12px;">${table}</table>`
    + `<p>${escapeXml(close)}</p><p style="margin-bottom:0;">Thanks,<br>${escapeXml(sender)}</p></td></tr></table></td></tr></table>`;
  const text = [greeting, '', intro, '', ...rows.map(([k, v]) => `${k}: ${v}`), '', close, '', 'Thanks,', sender].join('\n');
  return { subject: `Invoice ${data.number} - ${data.project}`, html, text };
}

module.exports = {
  FIELDS, money, longDate, slug, buildLines, renderDocx, templateDetails, nextNumber, generate, buildEmail,
  paymentExtras, outRoot, templatePath, firstName, parseLongDate, dueISO, isoDate,
};
