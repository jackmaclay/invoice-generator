'use strict';
const gen = require('./generator');

// Money maths for one history entry. Everything is whole pence.
const kindOf = (e) => e.kind || (e.data && e.data.kind) || 'invoice';

function totalPence(e) {
  if (Number.isFinite(e.totalPence)) return e.totalPence;
  try { return gen.buildLines((e.data && e.data.lines) || []).total; } catch { return 0; }
}

// Entries marked paid before payments existed have no payment rows: they count as paid in full.
function paymentsOf(e) {
  if (Array.isArray(e.payments) && e.payments.length) return e.payments;
  if (e.status === 'paid' && kindOf(e) === 'invoice') {
    return [{ id: 'legacy', date: e.paidAt || (e.data && isoFromLong(e.data.date)) || '', amount: totalPence(e), method: '' }];
  }
  return [];
}
const isoFromLong = (text) => { const d = gen.parseLongDate(text); return d ? gen.isoDate(d) : ''; };

const paidPence = (e) => paymentsOf(e).reduce((a, p) => a + p.amount, 0);

// `credited` is the value of credit notes issued against this invoice.
function balancePence(e, credited = 0) {
  if (e.voided || kindOf(e) !== 'invoice') return 0;
  return Math.max(0, totalPence(e) - paidPence(e) - credited);
}

// Credit notes by the invoice number they cancel, as positive pence.
function creditsByNumber(entries) {
  const map = new Map();
  for (const e of entries) {
    if (kindOf(e) !== 'credit' || e.voided || !e.data || !e.data.credit_for) continue;
    map.set(e.data.credit_for, (map.get(e.data.credit_for) || 0) - totalPence(e));
  }
  return map;
}

// What to store after a payment is added or removed: status and dates follow the balance.
function settle(entry, credited, today) {
  const payments = entry.payments || [];
  const balance = balancePence(entry, credited);
  const total = totalPence(entry);
  const last = payments.map((p) => p.date).sort().pop() || today;
  if (total > 0 && balance === 0 && payments.length) return { status: 'paid', sentAt: entry.sentAt || today, paidAt: last };
  if (entry.status === 'paid' && payments.length) return { status: 'sent', sentAt: entry.sentAt || today, paidAt: null };
  if (entry.status === 'draft' && payments.length) return { status: 'sent', sentAt: today, paidAt: null };
  if (!payments.length && entry.status === 'paid') return { status: 'sent', paidAt: null };
  return {};
}

module.exports = { kindOf, totalPence, paymentsOf, paidPence, balancePence, creditsByNumber, settle, isoFromLong };
