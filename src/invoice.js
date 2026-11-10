'use strict';
const gen = require('./generator');
const { translator, localLong } = require('./i18n');
const { ACCENTS, FONTS, STYLES, TEXT_SIZES, PLAIN_STYLES } = require('./config');

// The invoice itself. The window shows this HTML, and the saved PDF is this same HTML printed by Electron,
// so the preview and the file cannot drift apart.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const lines = (s) => String(s || '').split('\n').map((l) => l.trim()).filter(Boolean);
const num = (v) => (String(v ?? '').trim() === '' ? null : Number(v));

// Tolerant of half-typed lines so the live preview never throws.
function rowsFor(list) {
  let hours = 0;
  let total = 0;
  const rows = list.filter((l) => l.description || l.hours || l.amount).map((l) => {
    const h = num(l.hours);
    const r = num(l.rate);
    const flat = num(l.amount);
    let amount = null;
    if (Number.isFinite(h) && Number.isFinite(r)) amount = Math.round(h * r * 100);
    else if (Number.isFinite(flat)) amount = Math.round(flat * 100);
    if (Number.isFinite(h)) hours += h;
    if (amount !== null) total += amount;
    return {
      date: l.date || '', description: l.description || '',
      hours: Number.isFinite(h) ? h.toFixed(1) : '', rate: Number.isFinite(r) ? gen.money(Math.round(r * 100)) : '',
      amount: amount !== null ? gen.money(amount) : '',
    };
  });
  return { rows, hours, total };
}

const fontStack = (style, font) => {
  const name = FONTS.some((f) => f.name && f.name === font) ? font : '';
  if (name === 'Menlo') return '"Menlo", "Courier New", monospace';
  if (['Georgia', 'Times New Roman', 'Palatino'].includes(name)) return `"${name}", Times, serif`;
  if (name) return `"${name}", Helvetica, Arial, sans-serif`;
  return style === 'classic' ? '"Times New Roman", Times, serif' : '"Helvetica Neue", Helvetica, Arial, sans-serif';
};

const BODY_PT = { small: 9.5, medium: 10.5, large: 11.5 };

const CSS = (style, accent, font, size) => `
@page { size: A4; margin: 16mm 18mm; }
* { box-sizing: border-box; }
html { background: #fff; }
body { margin: 0; color: #111; font: ${BODY_PT[size]}pt/${style === 'compact' ? 1.3 : 1.4} ${fontStack(style, font)}; }
.page { width: 210mm; min-height: 297mm; padding: 16mm 18mm; }
@media print { .page { width: auto; min-height: 0; padding: 0; } }
h1 { font-size: 22pt; margin: 0 0 2mm; letter-spacing: .01em; ${PLAIN_STYLES.includes(style) ? '' : `color: #${accent};`} }
h2 { font-size: 11.5pt; margin: ${style === 'compact' ? '5mm 0 1.5mm' : '8mm 0 2mm'}; }
.head { display: flex; justify-content: space-between; align-items: flex-start; gap: 8mm; }
.logo { max-width: 55mm; max-height: 20mm; object-fit: contain; }
.nm { color: #555; font-size: 10pt; margin-bottom: ${style === 'compact' ? '4mm' : '7mm'}; }
table { width: 100%; border-collapse: collapse; }
.meta td { padding: 1px 0; vertical-align: top; } .meta td:first-child { font-weight: 700; width: 38%; }
.work th, .work td { padding: 2.2mm 2mm; text-align: left; vertical-align: top; }
.work td.n, .work th.n { text-align: right; white-space: nowrap; }
.work tr { break-inside: avoid; }
${style === 'classic' ? `.work th, .work td { border: .6pt solid #111; padding: 1.2mm 2mm; } .work th { background: #eee; text-align: center; }`
    : style === 'modern' ? `.work th { background: #${accent}; color: #fff; font-weight: 600; } .work td { border-bottom: .6pt solid #d9d9d9; }`
      : style === 'bold' ? `.head { background: #${accent}; border-radius: 2mm; padding: 5mm 6mm 3.5mm; margin-bottom: 6mm; } .head h1 { color: #fff; margin: 0; font-size: 26pt; } .head .logo { background: #fff; padding: 1.5mm; border-radius: 1mm; max-height: 14mm; }
.work th { background: #${accent}; color: #fff; font-weight: 700; } .work td { border-bottom: .6pt solid #d9d9d9; } .work tbody tr:nth-child(even) td { background: #f5f5f5; }`
        : style === 'compact' ? `.work th, .work td { padding: 1mm 1.5mm; } .work th { border-bottom: .8pt solid #111; font-weight: 700; } .work td { border-bottom: .4pt solid #ccc; } h1 { font-size: 17pt; } .tt { margin-top: 2mm; } .thanks { margin-top: 5mm; }`
          : `.work th { color: #${accent}; font-weight: 700; border-bottom: .8pt solid #${accent}; } .work td { border-bottom: .6pt solid #e3e3e3; }`}
.tt { width: 55%; margin: 4mm 0 0 auto; } .tt td { padding: 1px 0; text-align: right; } .tt td:first-child { padding-right: 6mm; }
.tt .due td { font-weight: 700; font-size: 11.5pt; ${PLAIN_STYLES.includes(style) ? '' : `color: #${accent};`} }
.pay td { padding: 1px 0; vertical-align: top; } .pay td:first-child { font-weight: 700; width: 38%; }
.thanks { margin-top: 9mm; }
.paidnote { margin: 4mm 0 0; font-weight: 700; }
.faint { color: #aaa; }
`;

const METHOD_KEYS = { 'Bank transfer': 'm_bank', Cash: 'm_cash', Card: 'm_card', Cheque: 'm_cheque', Other: 'm_other' };

// A receipt's totals: what the invoice came to, any credit, the amount paid, then each payment by date.
function receiptPart(data, t, ld, hours) {
  const r = gen.receiptSums(data);
  const row = (l, v, cls = '') => `<tr${cls ? ` class="${cls}"` : ''}><td>${esc(l)}</td><td>${esc(v)}</td></tr>`;
  const sums = [
    row(t('d_total_hours'), hours.toFixed(1)), row(t('d_invoice_total'), gen.money(r.total)),
    r.credited ? row(t('d_credited'), `-${gen.money(r.credited)}`) : '',
    row(t('d_receipt_total'), gen.money(r.paid), 'due'),
    r.refunded ? row(t('d_refunded'), `-${gen.money(r.refunded)}`) : '',
    r.overpaid ? row(t('d_overpaid'), gen.money(r.overpaid)) : '',
    r.balance ? row(t('d_still_due'), gen.money(r.balance)) : '',
  ].join('');
  const when = (iso) => (iso ? ld(gen.longDate(new Date(`${iso}T12:00:00`))) : '');
  const paid = r.received.map((p) => row([when(p.date), METHOD_KEYS[p.method] ? t(METHOD_KEYS[p.method]) : ''].filter(Boolean).join(' · '), gen.money(p.amount))).join('');
  return `<table class="tt">${sums}</table>
<h2>${t('d_payments')}</h2>
<table class="pay">${paid}</table>
<p class="paidnote">${esc(r.balance ? t('d_part_paid', { amount: gen.money(r.balance) }) : t('d_paid_full'))}</p>`;
}

function invoiceHTML(data, config = {}) {
  gen.setCurrency(config.CURRENCY);
  const kind = gen.KINDS.includes(data.kind) ? data.kind : 'invoice';
  const t = translator(config.LANGUAGE);
  const ld = (text) => localLong(text, config.LANGUAGE);
  const L = { title: t(`d_${kind}`), number: t(`d_${kind}_number`), date: t(`d_${kind}_date`), total: t(`d_${kind}_total`), blank: t(`d_${kind}_blank`) };
  const hidden = gen.hiddenOf(data, config);
  const style = STYLES.includes(config.STYLE) ? config.STYLE : 'classic';
  const size = TEXT_SIZES.includes(config.TEXT_SIZE) ? config.TEXT_SIZE : 'medium';
  const accent = (ACCENTS.find((a) => a.hex === config.ACCENT) || ACCENTS[0]).hex;
  const { rows, hours, total } = rowsFor(data.lines || []);

  const contact = [
    config.ADDRESS,
    [config.EMAIL, config.PHONE].filter(Boolean).join(' · '),
    config.VAT_NUMBER ? `${t('d_vat')} ${config.VAT_NUMBER}` : config.VAT_NOTE,
  ].flatMap(lines);
  const billTo = [data.bill_to, ...(hidden.includes('address') ? [] : lines(data.bill_to_address))].filter(Boolean);
  const extras = gen.paymentExtras({ number: data.number || '', date: data.date || '', terms: data.terms }, config);
  // paymentExtras speaks English; the label and the "(14 days)" tail are translated here.
  const dueText = (v) => { const m = /^(.*) \((\d+) days?\)$/.exec(v); return m ? `${ld(m[1])} (${m[2] === '1' ? t('d_day') : t('d_days', { n: m[2] })})` : v; };
  const reference = (data.number ? extras : extras.filter(([l]) => l !== 'Payment reference:'))
    .map(([l, v]) => (l === 'Payment due:' ? [t('d_pay_due'), dueText(v)] : [t('d_pay_ref'), v]));
  const pay = [[t('d_acct_name'), config.ACCOUNT_NAME], [t('d_acct_num'), config.ACCOUNT_NUMBER], [t('d_sort'), config.SORT_CODE], ...reference]
    .filter(([, v]) => v);
  const first = String(config.NAME || '').split(' ')[0];
  const body = rows.length ? rows.map((r) => `<tr><td>${esc(r.date)}</td><td>${esc(r.description)}</td><td class="n">${esc(r.hours)}</td><td class="n">${esc(r.rate)}</td><td class="n">${esc(r.amount)}</td></tr>`).join('')
    : `<tr><td class="faint">DD/MM/YYYY</td><td class="faint">${esc(t('d_ph_desc'))}</td><td class="faint n">0.0</td><td class="faint n">${esc(gen.money(0))}</td><td class="faint n">${esc(gen.money(0))}</td></tr>`;

  return `<!doctype html><html lang="${esc(config.LANGUAGE || 'en')}"><head><meta charset="utf-8"><title>${esc(data.number || L.title)}</title><style>${CSS(style, accent, config.FONT, size)}</style></head><body><div class="page">
<div class="head"><h1>${L.title}</h1>${config.LOGO_DATA ? `<img class="logo" alt="" src="${esc(config.LOGO_DATA)}">` : ''}</div>
<div class="nm"><div>${esc(config.NAME) || '&nbsp;'}</div>${contact.map((c) => `<div>${esc(c)}</div>`).join('')}</div>
<table class="meta">
<tr><td>${L.number}</td><td>${data.number ? esc(data.number) : `<span class="faint">${L.blank}</span>`}</td></tr>
<tr><td>${L.date}</td><td>${esc(ld(data.date))}</td></tr>${kind === 'quote' && gen.validUntil(data) ? `
<tr><td>${t('d_valid')}</td><td>${esc(ld(gen.validUntil(data)))}</td></tr>` : ''}${kind === 'credit' && data.credit_for ? `
<tr><td>${t('d_credit_for')}</td><td>${esc(data.credit_for)}</td></tr>` : ''}${kind === 'receipt' && data.receipt_for ? `
<tr><td>${t('d_receipt_for')}</td><td>${esc(data.receipt_for)}</td></tr>` : ''}
<tr><td>${t('d_bill_to')}</td><td>${billTo.length ? billTo.map(esc).join('<br>') : `<span class="faint">${esc(t('d_ph_client'))}</span>`}</td></tr>
${hidden.includes('project') ? '' : `<tr><td>${t('d_project')}</td><td>${data.project ? esc(data.project) : `<span class="faint">${esc(t('d_ph_project'))}</span>`}</td></tr>`}
</table>
<h2>${t('d_work')}</h2>
<table class="work"><thead><tr><th>${t('d_col_date')}</th><th>${t('d_col_desc')}</th><th class="n">${t('d_col_hours')}</th><th class="n">${t('d_col_rate')}</th><th class="n">${t('d_col_amount')}</th></tr></thead><tbody>${body}</tbody></table>
${kind === 'receipt' ? receiptPart(data, t, ld, hours) : `<table class="tt"><tr><td>${t('d_total_hours')}</td><td>${hours.toFixed(1)}</td></tr><tr class="due"><td>${L.total}</td><td>${esc(gen.money(total))}</td></tr></table>`}
${kind === 'invoice' ? `<h2>${t('d_pay')}</h2>
<table class="pay">${pay.map(([l, v]) => `<tr><td>${esc(l)}</td><td>${esc(v)}</td></tr>`).join('')}</table>` : ''}
<div class="thanks">${esc(String(config.CLOSING_NOTE || '').trim() || t('d_thanks'))}<br>${esc(first)}</div>
</div></body></html>`;
}

module.exports = { invoiceHTML };
