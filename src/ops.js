'use strict';
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const gen = require('./generator');
const acc = require('./accounts');
const { effectiveStatus } = require('./status');
const { summarise, events, taxYearOf } = require('./summary');
const { toCSV } = require('./csv');
const { advance, buildDraft, addDaysISO } = require('./recurring');
const { CATEGORIES } = require('./expenses');
const { translator } = require('./i18n');
const logo = require('./logo');
const { OPTIONAL_FIELDS } = require('./config');

// Everything the app does with invoices, clients, payments and expenses, as plain functions that return data
// and throw on bad input. The window (IPC in main.js) and the command line (src/cli.js) both call these, so
// they cannot drift apart. Nothing here touches Electron: `renderPdf` is passed in.
const METHODS = ['Bank transfer', 'Cash', 'Card', 'Cheque', 'Other'];
const todayISO = () => gen.isoDate(new Date());
// What a receipt records of its invoice's payments. A receipt is out of date when this no longer matches.
const receivedOf = (inv) => acc.paymentsOf(inv).map(({ date, amount, method }) => ({ date: date || '', amount, method: METHODS.includes(method) ? method : '' }));
const sameReceived = (a, b) => JSON.stringify((a || []).map(({ date, amount, method }) => [date || '', amount, method || ''])) === JSON.stringify((b || []).map(({ date, amount, method }) => [date || '', amount, method || '']));
const isISO = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));
const daysBetween = (a, b) => Math.round((new Date(`${b}T12:00:00`) - new Date(`${a}T12:00:00`)) / 86400000);
const periodOf = (p) => (p === 'current' || !p ? taxYearOf(todayISO()) : String(p));
const company = (billTo) => String(billTo || '').split(',').pop().trim() || 'Unknown';
const prefixFor = (kind, base) => ({ quote: 'Q', credit: 'CN', receipt: 'R' }[kind] || '') + base;
const RECEIPT_FIELDS = ['receipt_for', 'received', 'invoice_total', 'credited', 'refunded'];
const isoToLong = (iso) => gen.longDate(new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)), 12));
const isoToSlash = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const toPence = (v) => Math.round(Number(String(v ?? '').trim() || 0) * 100);

function createOps({ store, history, clients, recurring, expenses, log = { info() {}, warn() {}, error() {} }, renderPdf, paths = {} }) {
  const creditedFor = (number) => acc.creditsByNumber(history.list()).get(number) || 0;

  // History entries plus the money facts the window shows: balance, days overdue, whether a reminder is due.
  function decorate(items, all = items) {
    const config = store.load();
    gen.setCurrency(config.CURRENCY);
    const today = todayISO();
    const credits = acc.creditsByNumber(all);
    const refunds = acc.refundsByNumber(all);
    const invoiceByNumber = new Map(all.filter((x) => acc.kindOf(x) === 'invoice').map((x) => [x.number, x]));
    const receiptByNumber = new Map(all.filter((x) => acc.kindOf(x) === 'receipt').map((x) => [x.number, x]));
    const staleReceipt = (r, inv) => !!(r && inv && !r.voided && inv.receipt === r.number && !sameReceived(r.data && r.data.received, receivedOf(inv)));
    return items.map((e) => {
      const kind = acc.kindOf(e);
      const receiptStale = kind === 'receipt' ? staleReceipt(e, invoiceByNumber.get(e.data && e.data.receipt_for))
        : kind === 'invoice' && e.receipt ? staleReceipt(receiptByNumber.get(e.receipt), e) : false;
      const credited = credits.get(e.number) || 0;
      const effective = effectiveStatus(e, today, credited);
      const balance = acc.balancePence(e, credited);
      const overpaid = acc.surplusPence(e, credited, refunds.get(e.number) || 0);
      const sent = (e.reminders || []).length;
      const remindOn = effective === 'overdue' && sent < gen.REMINDER_DAYS.length ? addDaysISO(e.dueISO, gen.REMINDER_DAYS[sent]) : '';
      return {
        ...e, kind, effective, receiptStale, totalPence: acc.totalPence(e), paid: acc.paidPence(e), credited, balance, overpaid, overpaidText: gen.money(overpaid),
        balanceText: gen.money(balance), paidText: gen.money(acc.paidPence(e)), creditedText: gen.money(credited),
        payments: acc.paymentsOf(e).map((p) => ({ ...p, text: gen.money(p.amount) })),
        overdueDays: effective === 'overdue' ? daysBetween(e.dueISO, today) : 0,
        remindersSent: sent, remindOn, reminderDue: !!remindOn && remindOn <= today,
      };
    });
  }

  // Creates a draft for each schedule that has come due. Drafts wait for review; nothing is sent or saved as a PDF.
  function runRecurring() {
    const config = store.load();
    gen.setCurrency(config.CURRENCY);
    const today = todayISO();
    for (const s of recurring.list()) {
      if (!s.active) continue;
      let cur = s;
      let made = 0;
      while (cur.next <= today && made < 12) {
        const taken = history.list().map((e) => e.number);
        const number = gen.nextNumber(s.prefix || 'INV', Number(cur.next.slice(0, 4)), taken);
        history.add(buildDraft(cur, cur.next, number, config));
        cur = advance(cur);
        made += 1;
      }
      if (made) { recurring.update(s.id, { next: cur.next }); log.info(`recurring: ${made} draft(s) made`); }
    }
  }

  // An entry by id, by document number (AL-2026-001) or by the start of its id.
  function find(ref) {
    const all = history.list();
    const key = String(ref || '').trim();
    if (!key) throw new Error('Name an invoice by id or number');
    const exact = all.filter((e) => e.id === key || e.number.toLowerCase() === key.toLowerCase());
    if (exact.length === 1) return exact[0];
    if (exact.length > 1) throw new Error(`${key} matches more than one document; use the id`);
    const part = key.length >= 6 ? all.filter((e) => e.id.startsWith(key)) : [];
    if (part.length === 1) return part[0];
    throw new Error(part.length ? `${key} matches more than one document` : 'Invoice not found');
  }

  const known = (billTo) => clients.list().find((c) => c.key === String(billTo).trim().toLowerCase()) || null;

  function suggestPrefix(kind, billTo) {
    const c = known(billTo);
    const name = company(billTo);
    const words = name.split(/\s+/);
    const base = c && c.prefix ? c.prefix : (words.length > 1 ? words.map((w) => w[0]).join('') : name.slice(0, 3)).toUpperCase();
    return prefixFor(kind, base);
  }

  const nextNumber = (prefix) => gen.nextNumber(String(prefix || 'INV').toUpperCase(), undefined, history.list().map((e) => e.number));

  // Checks a document before it is saved. Returns what generate needs.
  function check(data, editId) {
    if (Array.isArray(data.hide)) data.hide = data.hide.join(',');
    if (data.hide !== undefined && data.hide !== null && !gen.hiddenOf(data).every((k) => OPTIONAL_FIELDS.includes(k))) throw new Error('hide takes address and/or project');
    const hidden = gen.hiddenOf(data, store.load());
    // A hidden field is saved empty, so the PDF, the email and the history all agree.
    if (hidden.includes('address')) data.bill_to_address = '';
    if (hidden.includes('project')) data.project = '';
    for (const key of ['number', 'bill_to', 'project'].filter((k) => !hidden.includes(k))) {
      if (!String(data[key] || '').trim()) throw new Error(`${key.replace('_', ' ')} is required`);
    }
    if (!data.lines || !data.lines.length) throw new Error('Add at least one line of work');
    const config = store.load();
    gen.setCurrency(config.CURRENCY);
    const kind = gen.KINDS.includes(data.kind) ? data.kind : 'invoice';
    data.kind = kind;
    if (!String(data.credit_for || '').trim() || kind !== 'credit') delete data.credit_for;
    if (kind !== 'receipt') for (const k of RECEIPT_FIELDS) delete data[k];
    else if (!String(data.receipt_for || '').trim() || !Array.isArray(data.received)) throw new Error('A receipt is made from a paid invoice (Make receipt, or the receipt command)');
    if (!String(data.terms ?? '').trim()) delete data.terms;
    const old = editId ? history.get(editId) : null;
    if (history.list().some((e) => e.number === data.number && e.id !== (old && old.id))) throw new Error(`${data.number} is already used`);
    const { total } = gen.buildLines(data.lines);
    if (kind === 'credit' && total >= 0) throw new Error('A credit note needs a total to take off');
    return { config, kind, old, total };
  }

  async function generate(posted) {
    const data = { ...posted };
    const { editId, fromQuote } = data;
    delete data.editId;
    delete data.fromQuote;
    const { config, kind, old, total } = check(data, editId);
    const { docx, pdf } = await gen.generate(data, logo.withLogo(config, paths.userData), { render: renderPdf });
    if (old) {
      // Editing: drop the old entry, and its files if the name changed.
      for (const f of [old.docx, old.pdf]) {
        if (f && f !== docx && f !== pdf && inOutputFolder(f)) { try { fs.unlinkSync(f); } catch { /* already gone */ } }
      }
      history.remove(old.id);
    }
    const sender = config.NAME || 'Invoice';
    // A receipt's figure is what was paid, not what the work came to.
    const shown = kind === 'receipt' ? gen.receiptSums(data).paid : total;
    const entry = {
      ...(old || {}),
      id: old ? old.id : crypto.randomUUID(),
      createdAt: old ? old.createdAt : new Date().toISOString(),
      kind,
      number: data.number,
      billTo: data.bill_to,
      project: data.project,
      date: data.date,
      total: gen.money(shown),
      totalPence: shown,
      dueISO: kind === 'invoice' ? gen.dueISO(data, config) : '',
      status: old ? old.status : 'draft',
      docx,
      pdf,
      data,
    };
    if (old && kind === 'invoice' && (entry.payments || []).length) Object.assign(entry, acc.settle(entry, creditedFor(entry.number), todayISO()));
    clients.upsert({ billTo: data.bill_to, address: data.bill_to_address || '', prefix: kind === 'invoice' ? data.number.split('-')[0] : '' });
    if (config.KEEP_HISTORY !== 'off' || old) history.add(entry);
    if (fromQuote && history.get(fromQuote)) history.update(fromQuote, { convertedTo: data.number, status: 'sent' });
    return { entry: decorate([entry], history.list())[0], email: gen.buildEmail(data, total, config, sender) };
  }

  const inOutputFolder = (p) => path.resolve(String(p)).startsWith(path.resolve(gen.outRoot()) + path.sep);

  // For scripts and agents: fills in what the form would (date, number, address, rate, terms) so the caller
  // only has to give a client, a project and the work. Dates may be YYYY-MM-DD.
  function prepare(input) {
    const config = store.load();
    const data = { ...input };
    data.kind = gen.KINDS.includes(data.kind) ? data.kind : 'invoice';
    if (!String(data.bill_to || '').trim()) throw new Error('bill_to is required');
    const c = known(data.bill_to);
    data.date = isISO(data.date) ? isoToLong(data.date) : (String(data.date || '').trim() || gen.longDate(new Date()));
    if (!String(data.bill_to_address || '').trim() && c && c.address) data.bill_to_address = c.address;
    if (!String(data.terms ?? '').trim() && c && c.terms) data.terms = c.terms;
    if (!String(data.number || '').trim()) data.number = nextNumber(suggestPrefix(data.kind, data.bill_to));
    const rate = (c && c.rate) || config.DEFAULT_RATE;
    data.lines = (Array.isArray(data.lines) ? data.lines : []).map((l) => {
      const line = { ...l };
      line.date = isISO(line.date) ? isoToSlash(line.date) : (String(line.date || '').trim() || isoToSlash(todayISO()));
      const hasHours = line.hours !== undefined && line.hours !== null && String(line.hours).trim() !== '';
      const hasRate = line.rate !== undefined && line.rate !== null && String(line.rate).trim() !== '';
      if (hasHours && !hasRate && rate) line.rate = rate;
      return line;
    });
    return data;
  }

  async function create(input, { dryRun = false } = {}) {
    const data = prepare(input);
    if (dryRun) {
      const { total, kind } = check(data, input.editId);
      return { dryRun: true, kind, number: data.number, total: gen.money(total), totalPence: total, data };
    }
    return generate(data);
  }

  // Changes a saved document: the patch is laid over its data and the PDF is made again.
  async function edit(ref, patch, { dryRun = false } = {}) {
    const entry = find(ref);
    const data = { ...entry.data, ...patch };
    if (patch.date && isISO(patch.date)) data.date = isoToLong(patch.date);
    if (Array.isArray(patch.lines)) {
      data.lines = patch.lines.map((l) => ({ ...l, date: isISO(l.date) ? isoToSlash(l.date) : (l.date || isoToSlash(todayISO())) }));
    }
    data.editId = entry.id;
    if (dryRun) {
      const { total, kind } = check(data, entry.id);
      return { dryRun: true, kind, number: data.number, total: gen.money(total), totalPence: total, data };
    }
    return generate(data);
  }

  function setStatus(ref, status) {
    const entry = find(ref);
    const kind = acc.kindOf(entry);
    const today = todayISO();
    if (kind === 'quote') {
      if (['draft', 'sent'].includes(status)) history.update(entry.id, { status, sentAt: status === 'sent' ? entry.sentAt || today : null });
      else throw new Error('A quote is draft or sent');
      return;
    }
    if (kind !== 'invoice') throw new Error('Only invoices and quotes have a status');
    if (!['draft', 'sent', 'paid'].includes(status)) throw new Error('Status is draft, sent or paid');
    const credited = creditedFor(entry.number);
    if (status === 'paid') {
      const payments = [...(entry.payments || [])];
      const balance = acc.balancePence({ ...entry, payments }, credited);
      if (balance > 0) payments.push({ id: crypto.randomUUID(), date: today, amount: balance, method: 'Marked paid' });
      history.update(entry.id, { payments, ...acc.settle({ ...entry, payments }, credited, today), status: 'paid', paidAt: entry.paidAt || today });
    } else if (status === 'sent') {
      // Back from paid: payments that came from "Marked paid" go, real ones stay.
      const payments = (entry.payments || []).filter((p) => p.method !== 'Marked paid');
      history.update(entry.id, { payments, status: 'sent', sentAt: entry.sentAt || today, paidAt: null });
    } else {
      history.update(entry.id, { payments: [], status: 'draft', sentAt: null, paidAt: null });
    }
  }

  // opts.allowOver accepts more than the balance; opts.creditNote also drafts a credit note for the extra.
  function addPayment(ref, p, opts = {}) {
    const entry = find(ref);
    if (acc.kindOf(entry) !== 'invoice' || entry.voided) throw new Error('Invoice not found');
    const amount = Math.round(Number(p.amount) * 100);
    if (!Number.isFinite(amount) || amount <= 0) throw new Error('Enter an amount');
    const credited = creditedFor(entry.number);
    const over = amount - acc.balancePence(entry, credited);
    if (over > 0 && !opts.allowOver) throw new Error('That is more than the balance due');
    const date = isISO(p.date) ? p.date : todayISO();
    const payments = [...(entry.payments || []), { id: crypto.randomUUID(), date, amount, method: METHODS.includes(p.method) ? p.method : 'Other' }];
    history.update(entry.id, { payments, ...acc.settle({ ...entry, payments }, credited, todayISO()) });
    if (over > 0 && opts.creditNote) {
      // The extra comes back as a credit note draft, for review and a PDF like a repeating draft.
      gen.setCurrency(store.load().CURRENCY);
      const number = gen.nextNumber(`CN${String(entry.number).split('-')[0]}`, Number(date.slice(0, 4)), history.list().map((e) => e.number));
      // The line is printed on the credit note, so it is written in the invoice language.
      const line = translator(store.load().LANGUAGE)('overpay_line', { number: entry.number });
      history.add(acc.creditDraft(entry, over, number, date, line));
    }
  }

  // A receipt for the money received on an invoice so far. If the invoice already has one, it is made again
  // with the same number, so it can follow later payments.
  async function makeReceipt(ref) {
    const inv = find(ref);
    if (acc.kindOf(inv) !== 'invoice' || inv.voided) throw new Error('Receipts are made from invoices');
    const received = receivedOf(inv);
    if (!received.length) throw new Error('No payments are recorded on this invoice yet');
    const all = history.list();
    const old = inv.receipt ? all.find((e) => e.number === inv.receipt && acc.kindOf(e) === 'receipt') : null;
    const today = todayISO();
    const number = old ? old.number : gen.nextNumber(prefixFor('receipt', String(inv.number).split('-')[0]), Number(today.slice(0, 4)), all.map((e) => e.number));
    const d = inv.data;
    const data = {
      kind: 'receipt', receipt_for: inv.number, number, date: isoToLong(today), bill_to: d.bill_to, bill_to_address: d.bill_to_address || '', project: d.project,
      ...(d.hide !== undefined ? { hide: d.hide } : {}), lines: d.lines.map((l) => ({ ...l })), received, invoice_total: acc.totalPence(inv), credited: creditedFor(inv.number),
      refunded: acc.refundsByNumber(all).get(inv.number) || 0,
    };
    if (old) data.editId = old.id;
    const r = await generate(data);
    history.update(inv.id, { receipt: number });
    return r;
  }

  function removePayment(ref, paymentId) {
    const entry = find(ref);
    if (!(entry.payments || []).some((p) => p.id === paymentId)) throw new Error('Payment not found');
    const payments = (entry.payments || []).filter((p) => p.id !== paymentId);
    history.update(entry.id, { payments, ...acc.settle({ ...entry, payments }, creditedFor(entry.number), todayISO()) });
  }

  function setVoid(ref, on) {
    const entry = find(ref);
    history.update(entry.id, { voided: !!on, voidedAt: on ? todayISO() : null });
  }

  function markReminder(ref) {
    const entry = find(ref);
    history.update(entry.id, { reminders: [...(entry.reminders || []), { date: todayISO(), level: Math.min(3, (entry.reminders || []).length + 1) }] });
  }

  function reminderEmail(ref) {
    const target = find(ref);
    const [entry] = decorate(history.list().filter((e) => e.id === target.id), history.list());
    const config = store.load();
    return gen.buildReminder(entry.data, entry.balance, config, config.NAME || 'Invoice',
      { level: entry.remindersSent + 1, dueISO: entry.dueISO, daysOverdue: entry.overdueDays });
  }

  function documentEmail(ref) {
    const entry = find(ref);
    const config = store.load();
    gen.setCurrency(config.CURRENCY);
    const { total } = gen.buildLines(entry.data.lines);
    return gen.buildEmail(entry.data, total, config, config.NAME || 'Invoice');
  }

  function list() {
    runRecurring();
    return { items: decorate(history.list()), clients: clients.list() };
  }

  function show(ref) {
    runRecurring();
    const target = find(ref);
    return decorate(history.list().filter((e) => e.id === target.id), history.list())[0];
  }

  // Deleting a document also deletes its PDF from the invoices folder.
  function removeEntry(ref) {
    const e = find(ref);
    if (acc.kindOf(e) === 'receipt') for (const i of history.list()) if (i.receipt === e.number) history.update(i.id, { receipt: null });
    for (const f of [e.pdf, e.docx]) { if (f && inOutputFolder(f)) { try { fs.unlinkSync(f); } catch { /* already gone */ } } }
    history.remove(e.id);
  }

  function addClient(billTo, address) {
    if (!String(billTo || '').trim()) throw new Error('Enter a client name');
    clients.upsert({ billTo, address: address || '' });
  }

  function recurringList() {
    const config = store.load();
    gen.setCurrency(config.CURRENCY);
    return recurring.list().map((s) => ({ ...s, totalText: gen.money(gen.buildLines(s.lines).total) }));
  }

  function addRecurring(ref, every, start) {
    const entry = find(ref);
    if (acc.kindOf(entry) !== 'invoice') throw new Error('Invoice not found');
    if (!['weekly', 'monthly'].includes(every)) throw new Error('Pick weekly or monthly');
    if (!isISO(start)) throw new Error('Pick a start date');
    const d = entry.data;
    recurring.add({
      billTo: d.bill_to, address: d.bill_to_address || '', project: d.project, prefix: String(d.number).split('-')[0], terms: d.terms || '',
      lines: d.lines.map(({ description, hours, rate, amount }) => ({ description, hours, rate, amount })), every, next: start,
    });
    runRecurring();
  }

  function summary(period) {
    const config = store.load();
    gen.setCurrency(config.CURRENCY);
    return summarise(history.list(), expenses.list(), { today: todayISO(), period: periodOf(period) });
  }

  function exportCsv(what, period) {
    if (!['income', 'expenses'].includes(what)) throw new Error('Export income or expenses');
    const p = periodOf(period === 'all' ? 'all' : period);
    const inPeriod = (iso) => period === 'all' || taxYearOf(iso) === p;
    let headers;
    let rows;
    if (what === 'expenses') {
      headers = ['Date', 'Category', 'Description', 'Amount', 'VAT', 'Net', 'Receipt'];
      rows = expenses.list().filter((x) => inPeriod(x.date)).sort((a, b) => a.date.localeCompare(b.date))
        .map((x) => [x.date, x.category, x.description, x.amount / 100, x.vat / 100, (x.amount - x.vat) / 100, x.receipt || '']);
    } else {
      headers = ['Date', 'Type', 'Number', 'Client', 'Amount', 'Method'];
      rows = events(history.list()).filter((e) => inPeriod(e.date)).map((e) => [e.date, e.type, e.number, e.client, e.pence / 100, e.method]);
    }
    const dir = path.join(gen.outRoot(), '_exports');
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const file = path.join(dir, `${what === 'expenses' ? 'expenses' : 'income'}-${period === 'all' ? 'all-time' : gen.slug(p)}.csv`);
    fs.writeFileSync(file, toCSV(headers, rows), { mode: 0o600 });
    log.info(`export ${what} ${rows.length} rows`);
    return { file, rows: rows.length };
  }

  const expenseList = () => expenses.list().map((x) => ({ ...x, hasReceipt: !!x.receipt }));
  function addExpense(x, receiptSrc = null) {
    return expenses.add({ date: x.date, category: x.category, description: x.description, amount: toPence(x.amount), vat: toPence(x.vat) }, receiptSrc);
  }

  // What is set up, never the values: for checking the CLI can see the profile and data.
  function doctor() {
    const v = store.load();
    const all = history.list();
    return {
      profile: { found: !!(store.exists && store.exists()), name: !!v.NAME, address: !!v.ADDRESS, bankDetails: !!(v.ACCOUNT_NUMBER && v.SORT_CODE), currency: v.CURRENCY || 'GBP' },
      dataFolder: paths.dataDir || '', invoicesFolder: gen.outRoot(),
      counts: { documents: all.length, clients: clients.list().length, expenses: expenses.list().length, repeating: recurring.list().length },
    };
  }

  return {
    decorate, runRecurring, find, nextNumber, suggestPrefix, generate, create, edit, setStatus, addPayment, removePayment, setVoid, makeReceipt,
    markReminder, reminderEmail, documentEmail, list, show, removeEntry, clearHistory: () => history.clear(),
    clients: { list: () => clients.list(), add: addClient, save: (b, patch) => clients.save(b, patch), remove: (b) => clients.remove(b) },
    addRecurring,
    recurring: { list: recurringList, add: addRecurring, setActive: (id, on) => recurring.update(id, { active: !!on }), remove: (id) => recurring.remove(id) },
    expenses: { list: expenseList, add: addExpense, remove: (id) => expenses.remove(id), get: (id) => expenses.get(id), receiptPath: (x) => expenses.receiptPath(x) },
    summary, exportCsv, doctor, inOutputFolder, METHODS, CATEGORIES,
  };
}

module.exports = { createOps, METHODS };
