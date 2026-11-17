'use strict';
const fs = require('fs');

// The command line and the MCP server (src/mcp.js) share this one table of tools, so they offer the same things.
// Every tool takes named arguments and returns plain data; nothing here prints. Output is JSON.
const str = (description) => ({ type: 'string', description });
const ID = str('Document id, number (AL-2026-001) or the start of an id');
const YES = { type: 'boolean', description: 'Confirm this change' };
const DRY = { type: 'boolean', description: 'Check and show the result without saving anything' };
const PERIOD = str('Tax year such as 2026/27, "current" (default) or "all"');
const LINES = {
  type: 'array',
  description: 'Work lines. Each has description and either hours (rate defaults to the client or profile rate) or amount. date is YYYY-MM-DD (default today).',
  items: { type: 'object', properties: { date: str('YYYY-MM-DD'), description: str('What was done'), hours: { type: ['string', 'number'] }, rate: { type: ['string', 'number'] }, amount: { type: ['string', 'number'] } }, required: ['description'] },
};

const slim = (e) => ({
  id: e.id, number: e.number, kind: e.kind, client: e.billTo, project: e.project, date: e.date, total: e.total, status: e.effective,
  balance: e.balanceText, due: e.dueISO || null, overdueDays: e.overdueDays, voided: !!e.voided, pdf: e.pdf || null, recurringId: e.recurringId || null,
});
const entryOut = (e) => ({ ...slim(e), balancePence: e.balance, totalPence: e.totalPence, paid: e.paidText, credited: e.creditedText, overpaid: e.overpaidText, payments: e.payments, reminders: e.reminders || [], data: e.data });

const TOOLS = [
  { name: 'doctor', description: 'Check the app can see the profile and data. Reports what is set, never the values.', props: {}, run: (a, { ops }) => ops.doctor() },
  {
    name: 'next', description: 'The next free document number. Give a client to use its prefix, or a prefix.',
    props: { client: str('Bill-to name'), kind: str('invoice, quote or credit'), prefix: str('Number prefix, e.g. AL') },
    run: (a, { ops }) => ({ number: ops.nextNumber(a.client ? ops.suggestPrefix(a.kind || 'invoice', a.client) : (a.prefix || 'INV')) }),
  },
  {
    name: 'list', description: 'List invoices, quotes, credit notes and receipts, newest first.',
    props: { status: str('draft, sent, part-paid, paid or overdue'), kind: str('invoice, quote, credit or receipt'), client: str('Part of the client name') },
    run: (a, { ops }) => {
      let items = ops.list().items;
      if (a.status) items = items.filter((e) => e.effective === a.status);
      if (a.kind) items = items.filter((e) => e.kind === a.kind);
      if (a.client) items = items.filter((e) => String(e.billTo).toLowerCase().includes(String(a.client).toLowerCase()));
      return { count: items.length, items: items.map(slim) };
    },
  },
  { name: 'show', description: 'One document in full: lines, payments, reminders, balance.', props: { id: ID }, required: ['id'], positional: ['id'], run: (a, { ops }) => ({ item: entryOut(ops.show(a.id)) }) },
  {
    name: 'create',
    description: 'Make an invoice, quote or credit note and save its PDF. Only bill_to, project and lines are needed (project is optional when the Project field is switched off in Settings); number, date, address, rate and terms are filled in from the client and profile. Credit note lines use positive numbers and credit_for names the invoice.',
    props: {
      bill_to: str('Client, e.g. "Jane Smith, Acme Ltd" (name, then company)'), project: str('Project or description'), lines: LINES,
      kind: str('invoice (default), quote or credit'), number: str('Leave out to use the next free number'), date: str('YYYY-MM-DD, default today'),
      bill_to_address: str('Defaults to the saved client address'), terms: str('Payment terms in days'), credit_for: str('Invoice number a credit note applies to'),
      hide: str('Leave fields off this document only: address and/or project, comma-separated. Default: the Settings choice'), dry_run: DRY,
    },
    required: ['bill_to', 'lines'], body: 'spread', // ops.check asks for a project unless Settings hides that field
    run: async (a, { ops }) => {
      const { dry_run: dry, ...doc } = a;
      const r = await ops.create(doc, { dryRun: !!dry });
      return r.dryRun ? r : { item: slim(r.entry), pdf: r.entry.pdf, email: { subject: r.email.subject, text: r.email.text } };
    },
  },
  {
    name: 'edit', description: 'Change a saved document and make its PDF again. Give only the fields that change; lines replaces all lines.',
    props: { id: ID, changes: { type: 'object', description: 'Fields to change: project, bill_to, lines, date, terms, number, ...' }, dry_run: DRY },
    required: ['id', 'changes'], positional: ['id'], body: 'changes',
    run: async (a, { ops }) => {
      const r = await ops.edit(a.id, a.changes || {}, { dryRun: !!a.dry_run });
      return r.dryRun ? r : { item: slim(r.entry), pdf: r.entry.pdf };
    },
  },
  {
    name: 'status', description: 'Set an invoice to draft, sent or paid (paid records the balance as a "Marked paid" payment). A quote is draft or sent.',
    props: { id: ID, status: str('draft, sent or paid') }, required: ['id', 'status'], positional: ['id', 'status'],
    run: (a, { ops }) => { ops.setStatus(a.id, a.status); return { item: slim(ops.show(a.id)) }; },
  },
  {
    name: 'pay', description: 'Record a payment on an invoice. Part payments leave a balance.',
    props: {
      id: ID, amount: { type: ['string', 'number'], description: 'Amount received' }, date: str('YYYY-MM-DD, default today'), method: str('Bank transfer, Cash, Card, Cheque or Other'),
      allow_over: { type: 'boolean', description: 'Accept more than the balance due' }, credit_note: { type: 'boolean', description: 'With allow_over: draft a credit note for the extra' },
    },
    required: ['id', 'amount'], positional: ['id'],
    run: (a, { ops }) => { ops.addPayment(a.id, a, { allowOver: !!(a.allow_over || a.credit_note), creditNote: !!a.credit_note }); return { item: slim(ops.show(a.id)) }; },
  },
  {
    name: 'receipt', description: 'Make a receipt PDF for the payments on an invoice. Run it again after another payment to update the same receipt.',
    props: { id: ID }, required: ['id'], positional: ['id'],
    run: async (a, { ops }) => { const r = await ops.makeReceipt(a.id); return { item: slim(r.entry), pdf: r.entry.pdf, email: { subject: r.email.subject, text: r.email.text } }; },
  },
  {
    name: 'pay_remove', description: 'Remove a recorded payment (ids are in show).', props: { id: ID, payment_id: str('Payment id') }, required: ['id', 'payment_id'], positional: ['id', 'payment_id'],
    run: (a, { ops }) => { ops.removePayment(a.id, a.payment_id); return { item: slim(ops.show(a.id)) }; },
  },
  {
    name: 'void', description: 'Void an invoice (kept, but left out of every total), or restore it with undo.',
    props: { id: ID, undo: { type: 'boolean', description: 'Restore a voided document' }, yes: YES }, required: ['id'], positional: ['id'],
    confirm: (a) => !a.undo,
    run: (a, { ops }) => { ops.setVoid(a.id, !a.undo); return { item: slim(ops.show(a.id)) }; },
  },
  {
    name: 'remind', description: 'The reminder email for an overdue invoice (subject, text and html). Nothing is sent. mark logs that a reminder was sent.',
    props: { id: ID, mark: { type: 'boolean', description: 'Log a reminder as sent' } }, required: ['id'], positional: ['id'],
    run: (a, { ops }) => { const email = ops.reminderEmail(a.id); if (a.mark) ops.markReminder(a.id); return { email, marked: !!a.mark }; },
  },
  { name: 'email', description: 'The cover email for a document (subject, text and html). Nothing is sent.', props: { id: ID }, required: ['id'], positional: ['id'], run: (a, { ops }) => ({ email: ops.documentEmail(a.id) }) },
  {
    name: 'remove', description: 'Delete a document from history and its PDF from the invoices folder.', props: { id: ID, yes: YES }, required: ['id'], positional: ['id'], confirm: () => true,
    run: (a, { ops }) => { const e = ops.find(a.id); ops.removeEntry(a.id); return { removed: e.number }; },
  },
  { name: 'clients_list', description: 'Saved clients with address, email, rate, terms and number prefix.', props: {}, run: (a, { ops }) => ({ items: ops.clients.list() }) },
  {
    name: 'clients_add', description: 'Save a client.', props: { name: str('Bill-to name'), address: str('Address') }, required: ['name'], positional: ['name'],
    run: (a, { ops }) => { ops.clients.add(a.name, a.address); return { items: ops.clients.list() }; },
  },
  {
    name: 'clients_save', description: 'Change a saved client. Rate and terms are numbers; they apply to new documents.',
    props: { name: str('Bill-to name'), rename: str('New bill-to name'), address: str('Address'), email: str('Email'), notes: str('Notes'), prefix: str('Number prefix'), rate: { type: ['string', 'number'] }, terms: { type: ['string', 'number'] } },
    required: ['name'], positional: ['name'],
    run: (a, { ops }) => {
      const patch = {};
      for (const f of ['address', 'email', 'notes', 'prefix', 'rate', 'terms']) if (a[f] !== undefined) patch[f] = String(a[f]);
      if (a.rename !== undefined) patch.billTo = String(a.rename);
      ops.clients.save(a.name, patch);
      return { items: ops.clients.list() };
    },
  },
  {
    name: 'clients_remove', description: 'Forget a saved client (their documents stay).', props: { name: str('Bill-to name'), yes: YES }, required: ['name'], positional: ['name'], confirm: () => true,
    run: (a, { ops }) => { ops.clients.remove(a.name); return { items: ops.clients.list() }; },
  },
  { name: 'expenses_list', description: 'Expenses, newest first, and the allowed categories.', props: {}, run: (a, { ops }) => ({ items: ops.expenses.list(), categories: ops.CATEGORIES }) },
  {
    name: 'expenses_add', description: 'Record an expense. amount is what was paid; vat is the part of it that is VAT. A receipt is a PDF or image path (up to 25 MB).',
    props: { date: str('YYYY-MM-DD, default today'), category: str('One of the categories in expenses_list'), description: str('What it was'), amount: { type: ['string', 'number'] }, vat: { type: ['string', 'number'] }, receipt: str('Path to a receipt file') },
    required: ['category', 'amount'],
    run: (a, { ops, today }) => ({ item: ops.expenses.add({ ...a, date: a.date || today() }, a.receipt || null) }),
  },
  {
    name: 'expenses_remove', description: 'Delete an expense and its receipt.', props: { id: str('Expense id'), yes: YES }, required: ['id'], positional: ['id'], confirm: () => true,
    run: (a, { ops }) => { if (!ops.expenses.get(a.id)) throw new Error('Expense not found'); ops.expenses.remove(a.id); return { removed: a.id }; },
  },
  { name: 'recurring_list', description: 'Repeating invoice schedules.', props: {}, run: (a, { ops }) => ({ items: ops.recurring.list() }) },
  {
    name: 'recurring_add', description: 'Repeat an invoice weekly or monthly. A draft is made on each due date and waits for review.',
    props: { id: ID, every: str('weekly or monthly'), start: str('First date, YYYY-MM-DD') }, required: ['id', 'every', 'start'], positional: ['id'],
    run: (a, { ops }) => { ops.addRecurring(a.id, a.every, a.start); return { items: ops.recurring.list() }; },
  },
  { name: 'recurring_pause', description: 'Pause a schedule.', props: { id: str('Schedule id') }, required: ['id'], positional: ['id'], run: (a, { ops }) => { ops.recurring.setActive(a.id, false); return { items: ops.recurring.list() }; } },
  { name: 'recurring_resume', description: 'Resume a schedule.', props: { id: str('Schedule id') }, required: ['id'], positional: ['id'], run: (a, { ops }) => { ops.recurring.setActive(a.id, true); return { items: ops.recurring.list() }; } },
  {
    name: 'recurring_remove', description: 'Delete a schedule (drafts already made stay).', props: { id: str('Schedule id'), yes: YES }, required: ['id'], positional: ['id'], confirm: () => true,
    run: (a, { ops }) => { ops.recurring.remove(a.id); return { items: ops.recurring.list() }; },
  },
  { name: 'summary', description: 'Invoiced, received, expenses, profit, outstanding and overdue, by month and client, for a UK tax year.', props: { period: PERIOD }, run: (a, { ops }) => ({ summary: ops.summary(a.period) }) },
  {
    name: 'export', description: 'Write a CSV of income or expenses to the invoices folder under _exports.', props: { what: str('income or expenses'), period: PERIOD }, required: ['what'], positional: ['what'],
    run: (a, { ops }) => ops.exportCsv(a.what, a.period),
  },
];
const BY_NAME = new Map(TOOLS.map((t) => [t.name, t]));
const BOOLEAN = new Set(['yes', 'dry_run', 'undo', 'mark', 'text', 'help', 'allow_over', 'credit_note']);

class UsageError extends Error {}

// Runs one tool with named arguments. Shared by the command line and MCP.
async function callTool(name, args, ctx) {
  const tool = BY_NAME.get(name);
  if (!tool) throw new UsageError(`Unknown command: ${name}`);
  const a = { ...args };
  for (const key of tool.required || []) {
    if (a[key] === undefined || a[key] === null || a[key] === '') throw new UsageError(`${name}: ${key} is required`);
  }
  if (tool.confirm && tool.confirm(a) && a.yes !== true) throw new UsageError(`${name} changes or deletes data. Run it again with --yes to confirm.`);
  delete a.yes;
  return tool.run(a, { today: () => new Date().toISOString().slice(0, 10), ...ctx });
}

function parseArgs(argv) {
  const flags = {};
  const words = [];
  for (let i = 0; i < argv.length; i += 1) {
    const t = argv[i];
    if (t === '--') { words.push(...argv.slice(i + 1)); break; }
    if (t.startsWith('--') && t.length > 2) {
      const eq = t.indexOf('=');
      const key = (eq < 0 ? t.slice(2) : t.slice(2, eq)).replace(/-/g, '_');
      if (eq >= 0) flags[key] = t.slice(eq + 1);
      else if (BOOLEAN.has(key)) flags[key] = true;
      else { flags[key] = argv[i + 1]; i += 1; }
    } else words.push(t);
  }
  return { flags, words };
}

function usage() {
  const rows = TOOLS.map((t) => {
    const pos = (t.positional || []).map((p) => ` <${p}>`).join('');
    const flags = Object.keys(t.props).filter((k) => !(t.positional || []).includes(k) && !(t.body === 'spread')).map((k) => `--${k.replace(/_/g, '-')}`).join(' ');
    return `  ${t.name.replace(/_/g, ' ').padEnd(18)}${pos}${flags ? ` [${flags}]` : ''}${t.body ? '  (JSON on stdin, --file or --json)' : ''}\n      ${t.description}`;
  });
  return `invoice: manage invoices, clients, payments and expenses.\n\nUsage: Invoice --cli <command> [args] [--text]\nOutput is JSON. Changes need --yes where noted. Errors go to stderr with a non-zero exit code (1 failed, 2 bad usage).\n\n${rows.join('\n')}\n\n  mcp    Run as an MCP server over stdio for AI tools.\n`;
}

const textOf = (name, data) => {
  if (name === 'list') return `${data.items.map((e) => `${e.number}  ${String(e.client).padEnd(28)}${String(e.total).padStart(11)}  ${e.status}${e.voided ? ' (void)' : ''}`).join('\n') || 'Nothing found'}\n`;
  return `${JSON.stringify(data, null, 2)}\n`;
};

// argv is what follows --cli. Returns what to print and the exit code.
async function runCommand(argv, ctx) {
  const { flags, words } = parseArgs(argv);
  const fail = (code, message) => ({ code, out: '', err: `${JSON.stringify({ ok: false, error: message })}\n` });
  if (!words.length || flags.help || words[0] === 'help') return { code: 0, out: usage(), err: '' };
  if (words[0] === 'version') return { code: 0, out: `${JSON.stringify({ ok: true, version: ctx.version })}\n`, err: '' };
  const [a0, a1] = words;
  let name;
  let rest;
  if (BY_NAME.has(`${a0}_${a1}`)) { name = `${a0}_${a1}`; rest = words.slice(2); } else if (BY_NAME.has(a0)) { name = a0; rest = words.slice(1); } else if (BY_NAME.has(`${a0}_list`)) { name = `${a0}_list`; rest = words.slice(1); } else return fail(2, `Unknown command: ${a0}. Run with help to list them.`);
  const tool = BY_NAME.get(name);
  const args = {};
  (tool.positional || []).forEach((key, i) => { if (rest[i] !== undefined) args[key] = rest[i]; });
  try {
    if (tool.body) {
      let text = flags.json;
      if (text === undefined && flags.file) text = fs.readFileSync(flags.file, 'utf8');
      if (text === undefined && !ctx.isTTY) text = await ctx.stdin();
      if (!String(text || '').trim()) return fail(2, `${name} needs a JSON body on stdin, --file or --json`);
      let body;
      try { body = JSON.parse(text); } catch (e) { return fail(2, `The JSON body is not valid: ${e.message}`); }
      if (tool.body === 'spread') Object.assign(args, body); else args[tool.body] = body;
    }
    for (const [k, v] of Object.entries(flags)) if (k in tool.props || k === 'yes') args[k] = v;
    const data = await callTool(name, args, ctx);
    const out = flags.text ? textOf(name, data) : `${JSON.stringify({ ok: true, ...data }, null, 2)}\n`;
    return { code: 0, out, err: '' };
  } catch (e) {
    if (ctx.log) ctx.log.error(`cli ${name} failed: ${e.message}`);
    return fail(e instanceof UsageError ? 2 : 1, e.message);
  }
}

module.exports = { TOOLS, callTool, runCommand, parseArgs, UsageError, usage };
