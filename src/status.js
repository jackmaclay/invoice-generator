'use strict';
const { kindOf, paidPence, balancePence } = require('./accounts');

// draft: no dot. sent: orange. part: blue (some paid). overdue (sent, past due): red. paid: green.
// void, credit, credited, receipt, converted: grey. Quotes never go overdue.
const localToday = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
function effectiveStatus(entry, today = localToday(), credited = 0) {
  if (entry.voided) return 'void';
  const kind = kindOf(entry);
  if (kind === 'credit') return 'credit';
  if (kind === 'receipt') return 'receipt';
  if (kind === 'quote') return entry.convertedTo ? 'converted' : entry.status === 'sent' ? 'sent' : 'draft';
  if (entry.status === 'paid') return 'paid';
  if (entry.status === 'sent') {
    if (credited > 0 && balancePence(entry, credited) === 0) return paidPence(entry) > 0 ? 'paid' : 'credited';
    if (entry.dueISO && entry.dueISO < today) return 'overdue';
    return paidPence(entry) > 0 ? 'part' : 'sent';
  }
  return 'draft';
}

module.exports = { effectiveStatus };
