'use strict';

// draft: no dot. sent: orange. overdue (sent, past due): red. paid: green.
const localToday = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
function effectiveStatus(entry, today = localToday()) {
  if (entry.status === 'paid') return 'paid';
  if (entry.status === 'sent') return entry.dueISO && entry.dueISO < today ? 'overdue' : 'sent';
  return 'draft';
}

module.exports = { effectiveStatus };
