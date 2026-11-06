'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const gen = require('./generator');

// Repeating invoices. A schedule creates a draft on each due date; the draft waits for review and a PDF.
const addDaysISO = (iso, n) => { const d = new Date(`${iso}T12:00:00`); d.setDate(d.getDate() + n); return gen.isoDate(d); };
function addMonthISO(iso, anchor) {
  const [y, m] = iso.split('-').map(Number);
  const ny = m === 12 ? y + 1 : y;
  const nm = m === 12 ? 1 : m + 1;
  const last = new Date(ny, nm, 0).getDate();
  return `${ny}-${String(nm).padStart(2, '0')}-${String(Math.min(anchor || 28, last)).padStart(2, '0')}`;
}
const advance = (s) => ({ ...s, next: s.every === 'weekly' ? addDaysISO(s.next, 7) : addMonthISO(s.next, s.anchor) });
const dmy = (iso) => { const [y, m, d] = iso.split('-'); return `${d}/${m}/${y}`; };

function buildDraft(s, dateISO, number, config) {
  gen.setCurrency(config.CURRENCY);
  const data = {
    kind: 'invoice', number, date: gen.longDate(new Date(`${dateISO}T12:00:00`)), bill_to: s.billTo, bill_to_address: s.address || '', project: s.project,
    lines: s.lines.map((l) => ({ ...l, date: dmy(dateISO) })),
  };
  if (s.terms) data.terms = s.terms;
  const { total } = gen.buildLines(data.lines);
  return {
    id: crypto.randomUUID(), createdAt: new Date().toISOString(), kind: 'invoice', number, billTo: s.billTo, project: s.project, date: data.date,
    total: gen.money(total), totalPence: total, dueISO: gen.dueISO(data, config), status: 'draft', docx: null, pdf: null, data, recurringId: s.id,
  };
}

function createRecurring(dir) {
  const file = path.join(dir, 'recurring.json');
  const read = () => { try { const x = JSON.parse(fs.readFileSync(file, 'utf8')); return Array.isArray(x) ? x : []; } catch { return []; } };
  const write = (items) => {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(items, null, 2), { mode: 0o600 });
    fs.renameSync(`${file}.tmp`, file);
    fs.chmodSync(file, 0o600);
  };
  return {
    list: () => read(),
    get: (id) => read().find((s) => s.id === id) || null,
    add(s) {
      const item = { id: crypto.randomUUID(), active: true, every: 'monthly', ...s };
      item.anchor = Number(item.next.slice(8, 10));
      write([...read(), item]);
      return item;
    },
    update(id, patch) { write(read().map((s) => (s.id === id ? { ...s, ...patch } : s))); },
    remove(id) { write(read().filter((s) => s.id !== id)); },
  };
}

module.exports = { createRecurring, advance, buildDraft, addMonthISO, addDaysISO };
