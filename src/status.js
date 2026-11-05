'use strict';

// draft: no dot. sent: orange. overdue (sent, past due): red. paid: green.
function effectiveStatus(entry, today = new Date().toISOString().slice(0, 10)) {
  if (entry.status === 'paid') return 'paid';
  if (entry.status === 'sent') return entry.dueISO && entry.dueISO < today ? 'overdue' : 'sent';
  return 'draft';
}

module.exports = { effectiveStatus };
