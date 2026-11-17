'use strict';
const gen = require('./generator');
const { kindOf, totalPence, paymentsOf, balancePence, creditsByNumber, isoFromLong } = require('./accounts');
const { effectiveStatus } = require('./status');

// UK tax year: 6 April to 5 April, labelled by the year it starts in ("2026/27").
function taxYearStart(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return m > 4 || (m === 4 && d >= 6) ? y : y - 1;
}
const taxYearLabel = (start) => `${start}/${String(start + 1).slice(2)}`;
const taxYearOf = (iso) => taxYearLabel(taxYearStart(iso));

const company = (billTo) => String(billTo || '').split(',').pop().trim() || 'Unknown';
const entryDate = (e) => isoFromLong(e.data && e.data.date) || String(e.createdAt || '').slice(0, 10);

// Money events behind every number: invoices issued, credit notes, payments received.
function events(entries) {
  const out = [];
  for (const e of entries) {
    if (e.voided) continue;
    const kind = kindOf(e);
    // Quotes are not money yet, and a receipt only restates payments already counted on its invoice.
    if (kind === 'quote' || kind === 'receipt') continue;
    const client = company(e.billTo);
    if (kind === 'credit') {
      out.push({ date: entryDate(e), type: 'Credit note', number: e.number, client, pence: totalPence(e), method: '' });
      continue;
    }
    if (e.status !== 'draft') out.push({ date: entryDate(e), type: 'Invoice', number: e.number, client, pence: totalPence(e), method: '' });
    for (const p of paymentsOf(e)) out.push({ date: p.date || entryDate(e), type: 'Payment', number: e.number, client, pence: p.amount, method: p.method || '' });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

function summarise(entries, expenses, { today, period = 'all' } = {}) {
  const inPeriod = (iso) => period === 'all' || (iso && taxYearOf(iso) === period);
  const credits = creditsByNumber(entries);
  const evs = events(entries).filter((e) => inPeriod(e.date));
  const months = new Map();
  const clients = new Map();
  const month = (iso) => { const k = iso.slice(0, 7); if (!months.has(k)) months.set(k, { key: k, invoiced: 0, received: 0, expenses: 0 }); return months.get(k); };
  const clientRow = (name) => { if (!clients.has(name)) clients.set(name, { client: name, invoiced: 0, received: 0, outstanding: 0 }); return clients.get(name); };

  let invoiced = 0;
  let received = 0;
  for (const e of evs) {
    if (e.type === 'Payment') { received += e.pence; month(e.date).received += e.pence; clientRow(e.client).received += e.pence; } else { invoiced += e.pence; month(e.date).invoiced += e.pence; clientRow(e.client).invoiced += e.pence; }
  }
  let spent = 0;
  for (const x of expenses) {
    if (!inPeriod(x.date)) continue;
    spent += x.amount;
    month(x.date).expenses += x.amount;
  }

  // Outstanding is what is owed right now, whatever the period.
  let outstanding = 0;
  let overdue = 0;
  for (const e of entries) {
    if (kindOf(e) !== 'invoice' || e.voided || e.status === 'draft') continue;
    const bal = balancePence(e, credits.get(e.number) || 0);
    if (!bal) continue;
    outstanding += bal;
    clientRow(company(e.billTo)).outstanding += bal;
    if (effectiveStatus(e, today, credits.get(e.number) || 0) === 'overdue') overdue += bal;
  }

  const years = new Set([taxYearOf(today)]);
  for (const e of events(entries)) if (e.date) years.add(taxYearOf(e.date));
  for (const x of expenses) years.add(taxYearOf(x.date));

  return {
    period, invoiced, received, expenses: spent, profit: received - spent, outstanding, overdue,
    months: [...months.values()].sort((a, b) => b.key.localeCompare(a.key)),
    clients: [...clients.values()].filter((c) => c.invoiced || c.received || c.outstanding).sort((a, b) => b.invoiced - a.invoiced),
    years: [...years].sort().reverse(),
  };
}

module.exports = { taxYearStart, taxYearLabel, taxYearOf, summarise, events, company, entryDate };
