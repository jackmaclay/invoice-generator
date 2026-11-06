'use strict';

// Numbers are written as 2 decimals. Text that a spreadsheet could read as a formula gets a leading quote.
function cell(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value.toFixed(2) : '';
  let s = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
const toCSV = (headers, rows) => `${[headers, ...rows].map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;

module.exports = { toCSV, cell };
