'use strict';
const { app, BrowserWindow, ipcMain, shell, clipboard, safeStorage, nativeTheme, dialog, Menu } = require('electron');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const gen = require('./src/generator');
const cfg = require('./src/config');
const { createHistory } = require('./src/history');
const { createClients } = require('./src/clients');
const { effectiveStatus } = require('./src/status');
const acc = require('./src/accounts');
const { summarise, events, taxYearOf } = require('./src/summary');
const { toCSV } = require('./src/csv');
const { createRecurring, advance, buildDraft, addDaysISO } = require('./src/recurring');
const { createExpenses, CATEGORIES } = require('./src/expenses');
const preview = require('./src/preview');
const invoice = require('./src/invoice');
const i18n = require('./src/i18n');
const { watchForUpdate } = require('./src/updates');
const { htmlToPdf } = require('./src/pdf');

if (process.env.INVOICE_USERDATA) app.setPath('userData', process.env.INVOICE_USERDATA);

const IS_MAC = process.platform === 'darwin';
// INVOICE_PLATFORM only changes how the window looks (to check the Windows and Linux layout on a Mac).
const PLATFORM = process.env.INVOICE_PLATFORM || process.platform;
const TEST = process.env.INVOICE_TEST === '1';
const DEV = process.env.INVOICE_DEV === '1';
const { createLogger } = require('./src/log');
const log = createLogger(process.env.INVOICE_LOG || path.join(app.getPath('userData'), 'logs'));
process.on('uncaughtException', (e) => { log.error(`uncaughtException: ${e.stack || e}`); });
process.on('unhandledRejection', (e) => { log.error(`unhandledRejection: ${e && e.stack || e}`); });

// One window only: a second launch focuses the first.
if (!TEST && !app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => {
  const [win] = BrowserWindow.getAllWindows();
  if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
});
let store;
let history;
let clients;
let recurring;
let expenses;
let pendingReceipt = null; // chosen in the file dialog, copied when the expense is saved
let ready = Promise.resolve();
const bootStarted = Date.now();

// History and clients sit with the invoices for now. Moving them later is one path.
const dataDir = () => process.env.INVOICE_DATA || path.join(gen.outRoot(), '_app-data');

const keepHistory = (values) => values.KEEP_HISTORY !== 'off';
const applyAppearance = (values) => {
  nativeTheme.themeSource = ['light', 'dark'].includes(values.APPEARANCE) ? values.APPEARANCE : 'system';
};

// The logo is copied into the app's own folder and embedded in the invoice as a data URI, so the preview
// and the PDF never read from a path the window chose.
const LOGO_MAX_BYTES = 2 * 1024 * 1024;
const LOGO_MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', svg: 'image/svg+xml' };
const logoPath = (name) => path.join(app.getPath('userData'), name);
function logoData(values) {
  if (!values.LOGO || !cfg.LOGO_FILE.test(values.LOGO)) return '';
  try {
    const ext = values.LOGO.split('.').pop();
    return `data:${LOGO_MIME[ext]};base64,${fs.readFileSync(logoPath(values.LOGO)).toString('base64')}`;
  } catch { return ''; }
}
const withLogo = (values) => ({ ...values, LOGO_DATA: logoData(values) });
const dropLogos = () => {
  for (const f of fs.readdirSync(app.getPath('userData'))) if (cfg.LOGO_FILE.test(f)) fs.rmSync(logoPath(f), { force: true });
};

// Hotfix: index.html, app.css and renderer.js in <userData>/ui replace the bundled copies, so UI changes
// ship with `npm run hotfix` and a relaunch. Full builds delete that folder. preload.js is never overridden.
function uiRoot() {
  const dir = path.join(app.getPath('userData'), 'ui');
  return fs.existsSync(path.join(dir, 'index.html')) ? dir : __dirname;
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1120,
    height: 780,
    minWidth: 860,
    minHeight: 560,
    title: 'Invoice',
    // Mac: hidden title bar over a glass window. Windows and Linux: the native frame, an opaque window and a
    // menu bar that stays hidden until Alt is pressed.
    ...(IS_MAC ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 20, y: 20 } } : { autoHideMenuBar: true }),
    ...(TEST
      ? { backgroundColor: '#3a3d47', show: false }
      : IS_MAC
        ? { vibrancy: 'under-window', visualEffectState: 'active', backgroundColor: '#00000000', transparent: true }
        : { backgroundColor: nativeTheme.shouldUseDarkColors ? '#161618' : '#EDEDF0' }),
    webPreferences: {
      additionalArguments: [`--invoice-platform=${PLATFORM}`],
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.loadFile(path.join(uiRoot(), 'index.html'));
  if (DEV) {
    // npm run dev: reload the window when a UI file is saved.
    for (const f of ['index.html', 'app.css', 'renderer.js']) fs.watch(path.join(__dirname, f), () => { if (!win.isDestroyed()) win.webContents.reloadIgnoringCache(); });
  }
  win.webContents.on('console-message', (event) => { if (event.level === 'warning' || event.level === 'error') log.warn(`renderer: ${event.message}`); });
  win.webContents.on('render-process-gone', (_e, d) => log.error(`renderer gone: ${d.reason}`));
  win.webContents.on('did-fail-load', (_e, code, desc) => log.error(`load failed: ${code} ${desc}`));
  win.on('unresponsive', () => log.warn('window unresponsive'));
  // A rebuilt app (or hotfixed UI files) on disk means there is something newer than this running copy.
  if (app.isPackaged && !TEST && !DEV) {
    const ui = ['index.html', 'app.css', 'renderer.js'].map((f) => path.join(app.getPath('userData'), 'ui', f));
    watchForUpdate([path.join(process.resourcesPath, 'app.asar'), ...ui], () => {
      log.info('update available');
      if (!win.isDestroyed()) win.webContents.send('update:ready');
    });
  }
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event) => event.preventDefault());
  return win;
}

const inOutputFolder = (p) => path.resolve(String(p)).startsWith(path.resolve(gen.outRoot()) + path.sep);
const guard = (name, fn) => async (_event, ...args) => {
  const started = Date.now();
  try {
    await ready;
    const result = { ok: true, ...(await fn(...args)) };
    const ms = Date.now() - started;
    if (ms > 2000 || name === 'invoice:generate') log.info(`${name} ok ${ms}ms`);
    return result;
  } catch (error) {
    log.error(`${name} failed: ${error.message}`);
    return { ok: false, error: error.message };
  }
};

const METHODS = ['Bank transfer', 'Cash', 'Card', 'Cheque', 'Other'];
const todayISO = () => gen.isoDate(new Date());
const isISO = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));
const daysBetween = (a, b) => Math.round((new Date(`${b}T12:00:00`) - new Date(`${a}T12:00:00`)) / 86400000);

// History entries plus the money facts the window shows: balance, days overdue, whether a reminder is due.
function decorate(items, all = items) {
  const config = store.load();
  gen.setCurrency(config.CURRENCY);
  const today = todayISO();
  const credits = acc.creditsByNumber(all);
  return items.map((e) => {
    const credited = credits.get(e.number) || 0;
    const effective = effectiveStatus(e, today, credited);
    const balance = acc.balancePence(e, credited);
    const sent = (e.reminders || []).length;
    const remindOn = effective === 'overdue' && sent < gen.REMINDER_DAYS.length ? addDaysISO(e.dueISO, gen.REMINDER_DAYS[sent]) : '';
    return {
      ...e, kind: acc.kindOf(e), effective, totalPence: acc.totalPence(e), paid: acc.paidPence(e), credited, balance,
      balanceText: gen.money(balance), paidText: gen.money(acc.paidPence(e)), creditedText: gen.money(credited),
      payments: acc.paymentsOf(e).map((p) => ({ ...p, text: gen.money(p.amount) })),
      overdueDays: effective === 'overdue' ? daysBetween(e.dueISO, today) : 0,
      remindersSent: sent, remindOn, reminderDue: !!remindOn && remindOn <= today,
    };
  });
}
const creditedFor = (number) => acc.creditsByNumber(history.list()).get(number) || 0;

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

const periodOf = (p) => (p === 'current' || !p ? taxYearOf(todayISO()) : String(p));

function registerHandlers() {
  // Live preview: the exact HTML the PDF is printed from. Real bank details stay in the main process
  // except inside this document, which is the invoice itself.
  ipcMain.handle('preview:html', guard('preview:html', (req) => {
    const config = req.config ? cfg.mergeSaved(store.load(), req.config) : store.load();
    return { html: invoice.invoiceHTML(req.data || {}, withLogo(config)) };
  }));
  ipcMain.handle('preview:pdf', guard('preview:pdf', async (p) => {
    if (!IS_MAC) throw new Error('A saved PDF is previewed with Quick Look, which is Mac only');
    if (!inOutputFolder(p)) throw new Error('Not an invoice file');
    const work = path.join(app.getPath('userData'), 'preview');
    fs.mkdirSync(work, { recursive: true, mode: 0o700 });
    const copy = path.join(work, 'saved.pdf');
    fs.copyFileSync(p, copy);
    const image = await preview.pdfToImage(copy, work);
    fs.rmSync(copy, { force: true });
    return { image };
  }));
  ipcMain.handle('config:get', guard('config:get', () => {
    const values = store.load();
    const shown = cfg.masked(values);
    return {
      fields: cfg.FIELDS.map((f) => ({ ...f, value: shown[f.key] })),
      rate: values.DEFAULT_RATE,
      terms: values.PAYMENT_TERMS_DAYS,
      keepHistory: keepHistory(values),
      currencies: cfg.CURRENCIES,
      accents: cfg.ACCENTS,
      fonts: cfg.FONTS,
      logo: logoData(values),
      lang: i18n.known(values.LANGUAGE),
      langs: i18n.LANGUAGES,
      strings: i18n.strings(values.LANGUAGE),
      styles: cfg.STYLES,
      plainStyles: cfg.PLAIN_STYLES,
      textSizes: cfg.TEXT_SIZES,
      version: app.getVersion(),
    };
  }));
  ipcMain.handle('logo:pick', guard('logo:pick', async () => {
    const win = BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows()[0];
    const picked = await dialog.showOpenDialog(win, { title: 'Choose a logo', properties: ['openFile'], filters: [{ name: 'Image', extensions: ['png', 'jpg', 'jpeg', 'svg'] }] });
    if (picked.canceled || !picked.filePaths.length) return { logo: null };
    const source = picked.filePaths[0];
    const ext = path.extname(source).slice(1).toLowerCase();
    if (!LOGO_MIME[ext]) throw new Error('The logo must be a PNG, JPG or SVG');
    if (fs.statSync(source).size > LOGO_MAX_BYTES) throw new Error('The logo must be under 2 MB');
    dropLogos();
    const name = `logo.${ext === 'jpeg' ? 'jpg' : ext}`;
    fs.copyFileSync(source, logoPath(name));
    await store.save({ ...store.load(), LOGO: name });
    log.info('logo set');
    return { logo: logoData({ LOGO: name }) };
  }));
  ipcMain.handle('logo:remove', guard('logo:remove', async () => {
    dropLogos();
    await store.save({ ...store.load(), LOGO: '' });
    log.info('logo removed');
    return {};
  }));
  ipcMain.handle('app:restart', () => { log.info('restart for update'); app.relaunch(); app.exit(0); });
  ipcMain.handle('app:logs', guard('app:logs', () => { shell.openPath(log.dir); return {}; }));

  ipcMain.handle('config:save', guard('config:save', async (posted) => {
    const merged = cfg.mergeSaved(store.load(), posted);
    const problem = cfg.validate(merged);
    if (problem) throw new Error(problem);
    await store.save(merged);
    applyAppearance(merged);
    gen.setCurrency(merged.CURRENCY);
    log.info('settings saved');
    return { rate: merged.DEFAULT_RATE, terms: merged.PAYMENT_TERMS_DAYS, keepHistory: keepHistory(merged) };
  }));


  ipcMain.handle('invoice:next', guard('invoice:next', (prefix) => ({ number: gen.nextNumber(String(prefix || 'INV').toUpperCase(), undefined, history.list().map((e) => e.number)) })));

  ipcMain.handle('invoice:generate', guard('invoice:generate', async (data) => {
    const hidden = String(store.load().FORM_HIDE || '').split(',');
    for (const key of ['number', 'bill_to', 'project'].filter((k) => !hidden.includes(k))) {
      if (!String(data[key] || '').trim()) throw new Error(`${key.replace('_', ' ')} is required`);
    }
    if (!data.lines || !data.lines.length) throw new Error('Add at least one line of work');
    const config = store.load();
    gen.setCurrency(config.CURRENCY);
    const kind = gen.KINDS.includes(data.kind) ? data.kind : 'invoice';
    data.kind = kind;
    const editId = data.editId;
    const fromQuote = data.fromQuote;
    delete data.editId;
    delete data.fromQuote;
    if (!String(data.credit_for || '').trim() || kind !== 'credit') delete data.credit_for;
    if (!String(data.terms ?? '').trim()) delete data.terms;
    const old = editId ? history.get(editId) : null;
    if (history.list().some((e) => e.number === data.number && e.id !== (old && old.id))) throw new Error(`${data.number} is already used`);
    const { total } = gen.buildLines(data.lines);
    if (kind === 'credit' && total >= 0) throw new Error('A credit note needs a total to take off');
    const { docx, pdf } = await gen.generate(data, withLogo(config), { render: htmlToPdf });
    if (old) {
      // Editing: drop the old entry, and its files if the name changed.
      for (const f of [old.docx, old.pdf]) {
        if (f && f !== docx && f !== pdf && inOutputFolder(f)) { try { fs.unlinkSync(f); } catch { /* already gone */ } }
      }
      history.remove(old.id);
    }
    const sender = config.NAME || 'Invoice';
    const entry = {
      ...(old || {}),
      id: old ? old.id : crypto.randomUUID(),
      createdAt: old ? old.createdAt : new Date().toISOString(),
      kind,
      number: data.number,
      billTo: data.bill_to,
      project: data.project,
      date: data.date,
      total: gen.money(total),
      totalPence: total,
      dueISO: kind === 'invoice' ? gen.dueISO(data, config) : '',
      status: old ? old.status : 'draft',
      docx,
      pdf,
      data,
    };
    if (old && kind === 'invoice' && (entry.payments || []).length) Object.assign(entry, acc.settle(entry, creditedFor(entry.number), todayISO()));
    clients.upsert({ billTo: data.bill_to, address: data.bill_to_address || '', prefix: kind === 'invoice' ? data.number.split('-')[0] : '' });
    if (keepHistory(config) || old) history.add(entry);
    if (fromQuote && history.get(fromQuote)) history.update(fromQuote, { convertedTo: data.number, status: 'sent' });
    return { entry: decorate([entry], history.list())[0], email: gen.buildEmail(data, total, config, sender) };
  }));

  ipcMain.handle('history:list', guard('history:list', () => {
    runRecurring();
    return { items: decorate(history.list()), clients: clients.list() };
  }));
  ipcMain.handle('history:update', guard('history:update', (id, patch) => {
    const entry = history.get(id);
    if (!entry) throw new Error('Invoice not found');
    const kind = acc.kindOf(entry);
    const today = todayISO();
    if (kind === 'quote') {
      if (['draft', 'sent'].includes(patch.status)) history.update(id, { status: patch.status, sentAt: patch.status === 'sent' ? entry.sentAt || today : null });
      return {};
    }
    if (kind !== 'invoice') return {};
    if (['draft', 'sent', 'paid'].includes(patch.status)) {
      const credited = creditedFor(entry.number);
      if (patch.status === 'paid') {
        const payments = [...(entry.payments || [])];
        const balance = acc.balancePence({ ...entry, payments }, credited);
        if (balance > 0) payments.push({ id: crypto.randomUUID(), date: today, amount: balance, method: 'Marked paid' });
        history.update(id, { payments, ...acc.settle({ ...entry, payments }, credited, today), status: 'paid', paidAt: entry.paidAt || today });
      } else if (patch.status === 'sent') {
        // Back from paid: payments that came from "Marked paid" go, real ones stay.
        const payments = (entry.payments || []).filter((p) => p.method !== 'Marked paid');
        history.update(id, { payments, status: 'sent', sentAt: entry.sentAt || today, paidAt: null });
      } else {
        history.update(id, { payments: [], status: 'draft', sentAt: null, paidAt: null });
      }
    }
    return {};
  }));
  ipcMain.handle('history:payment', guard('history:payment', (id, p, opts = {}) => {
    const entry = history.get(id);
    if (!entry || acc.kindOf(entry) !== 'invoice' || entry.voided) throw new Error('Invoice not found');
    const amount = Math.round(Number(p.amount) * 100);
    if (!Number.isFinite(amount) || amount <= 0) throw new Error('Enter an amount');
    const credited = creditedFor(entry.number);
    const over = amount - acc.balancePence(entry, credited);
    if (over > 0 && !opts.allowOver) throw new Error('That is more than the balance due');
    const date = isISO(p.date) ? p.date : todayISO();
    const payments = [...(entry.payments || []), { id: crypto.randomUUID(), date, amount, method: METHODS.includes(p.method) ? p.method : 'Other' }];
    history.update(id, { payments, ...acc.settle({ ...entry, payments }, credited, todayISO()) });
    if (over > 0 && opts.creditNote) {
      // The extra comes back as a credit note draft, for review and a PDF like a repeating draft.
      gen.setCurrency(store.load().CURRENCY);
      const number = gen.nextNumber(`CN${String(entry.number).split('-')[0]}`, Number(date.slice(0, 4)), history.list().map((e) => e.number));
      history.add(acc.creditDraft(entry, over, number, date));
    }
    return {};
  }));
  ipcMain.handle('history:payment-remove', guard('history:payment-remove', (id, paymentId) => {
    const entry = history.get(id);
    if (!entry) throw new Error('Invoice not found');
    const payments = (entry.payments || []).filter((p) => p.id !== paymentId);
    history.update(id, { payments, ...acc.settle({ ...entry, payments }, creditedFor(entry.number), todayISO()) });
    return {};
  }));
  ipcMain.handle('history:void', guard('history:void', (id, on) => {
    if (!history.get(id)) throw new Error('Invoice not found');
    history.update(id, { voided: !!on, voidedAt: on ? todayISO() : null });
    return {};
  }));
  ipcMain.handle('history:reminder', guard('history:reminder', (id) => {
    const entry = history.get(id);
    if (!entry) throw new Error('Invoice not found');
    history.update(id, { reminders: [...(entry.reminders || []), { date: todayISO(), level: Math.min(3, (entry.reminders || []).length + 1) }] });
    return {};
  }));
  ipcMain.handle('history:remind-email', guard('history:remind-email', (id) => {
    const [entry] = decorate(history.list().filter((e) => e.id === id), history.list());
    if (!entry) throw new Error('Invoice not found');
    const config = store.load();
    const email = gen.buildReminder(entry.data, entry.balance, config, config.NAME || 'Invoice',
      { level: entry.remindersSent + 1, dueISO: entry.dueISO, daysOverdue: entry.overdueDays });
    return { email };
  }));
  ipcMain.handle('history:remove', guard('history:remove', (id) => {
    const e = history.get(id);
    if (e) for (const f of [e.pdf, e.docx]) { if (f && inOutputFolder(f)) { try { fs.unlinkSync(f); } catch { /* already gone */ } } }
    history.remove(id); return {};
  }));
  ipcMain.handle('history:clear', guard('history:clear', () => { history.clear(); return {}; }));
  ipcMain.handle('history:email', guard('history:email', async (id) => {
    const entry = history.get(id);
    if (!entry) throw new Error('Invoice not found');
    const config = store.load();
    gen.setCurrency(config.CURRENCY);
    const { total } = gen.buildLines(entry.data.lines);
    const sender = config.NAME || 'Invoice';
    return { email: gen.buildEmail(entry.data, total, config, sender) };
  }));
  ipcMain.handle('clients:remove', guard('clients:remove', (billTo) => { clients.remove(billTo); return {}; }));

  ipcMain.handle('clients:save', guard('clients:save', (billTo, patch) => { clients.save(billTo, patch); return {}; }));
  ipcMain.handle('clients:add', guard('clients:add', (billTo, address) => {
    if (!String(billTo || '').trim()) throw new Error('Enter a client name');
    clients.upsert({ billTo, address: address || '' });
    return {};
  }));

  ipcMain.handle('recurring:list', guard('recurring:list', () => {
    const config = store.load();
    gen.setCurrency(config.CURRENCY);
    return { items: recurring.list().map((s) => ({ ...s, totalText: gen.money(gen.buildLines(s.lines).total) })) };
  }));
  ipcMain.handle('recurring:add', guard('recurring:add', (entryId, every, start) => {
    const entry = history.get(entryId);
    if (!entry || acc.kindOf(entry) !== 'invoice') throw new Error('Invoice not found');
    if (!['weekly', 'monthly'].includes(every)) throw new Error('Pick weekly or monthly');
    if (!isISO(start)) throw new Error('Pick a start date');
    const d = entry.data;
    recurring.add({
      billTo: d.bill_to, address: d.bill_to_address || '', project: d.project, prefix: String(d.number).split('-')[0], terms: d.terms || '',
      lines: d.lines.map(({ description, hours, rate, amount }) => ({ description, hours, rate, amount })), every, next: start,
    });
    runRecurring();
    return {};
  }));
  ipcMain.handle('recurring:update', guard('recurring:update', (id, patch) => { recurring.update(id, { active: !!patch.active }); return {}; }));
  ipcMain.handle('recurring:remove', guard('recurring:remove', (id) => { recurring.remove(id); return {}; }));

  ipcMain.handle('summary:get', guard('summary:get', (period) => {
    const config = store.load();
    gen.setCurrency(config.CURRENCY);
    return { summary: summarise(history.list(), expenses.list(), { today: todayISO(), period: periodOf(period) }) };
  }));
  ipcMain.handle('export:csv', guard('export:csv', (what, period) => {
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
    shell.showItemInFolder(file);
    log.info(`export ${what} ${rows.length} rows`);
    return { file, rows: rows.length };
  }));

  ipcMain.handle('expense:list', guard('expense:list', () => ({
    items: expenses.list().map((x) => ({ ...x, hasReceipt: !!x.receipt })), categories: CATEGORIES,
  })));
  ipcMain.handle('expense:pick-receipt', guard('expense:pick-receipt', async () => {
    const r = await dialog.showOpenDialog(BrowserWindow.getFocusedWindow(), {
      title: 'Choose a receipt', properties: ['openFile'], filters: [{ name: 'Receipts', extensions: ['pdf', 'png', 'jpg', 'jpeg', 'heic', 'webp', 'gif'] }],
    });
    pendingReceipt = r.canceled || !r.filePaths[0] ? null : r.filePaths[0];
    return { name: pendingReceipt ? path.basename(pendingReceipt) : '' };
  }));
  ipcMain.handle('expense:add', guard('expense:add', (x) => {
    const toPence = (v) => Math.round(Number(String(v ?? '').trim() || 0) * 100);
    const src = x.withReceipt ? pendingReceipt : null;
    expenses.add({ date: x.date, category: x.category, description: x.description, amount: toPence(x.amount), vat: toPence(x.vat) }, src);
    pendingReceipt = null;
    return {};
  }));
  ipcMain.handle('expense:remove', guard('expense:remove', (id) => { expenses.remove(id); return {}; }));
  ipcMain.handle('expense:open-receipt', guard('expense:open-receipt', (id) => {
    const p = expenses.receiptPath(expenses.get(id));
    if (!p || !fs.existsSync(p)) throw new Error('No receipt saved for this expense');
    shell.openPath(p);
    return {};
  }));

  ipcMain.handle('file:open', guard('file:open', (p) => {
    if (!inOutputFolder(p)) throw new Error('Not an invoice file');
    shell.openPath(p);
    return {};
  }));
  ipcMain.handle('file:reveal', guard('file:reveal', (p) => {
    if (!inOutputFolder(p)) throw new Error('Not an invoice file');
    shell.showItemInFolder(p);
    return {};
  }));
  ipcMain.handle('email:copy', guard('email:copy', ({ html, text }) => {
    clipboard.write({ html, text });
    return {};
  }));
}

app.whenReady().then(async () => {
  // Test runs use plain Electron, which would ask the keychain for "Electron Safe Storage" every time.
  store = cfg.createStore(app.getPath('userData'), (TEST || DEV) ? null : safeStorage);
  history = createHistory(dataDir());
  clients = createClients(dataDir());
  recurring = createRecurring(dataDir());
  expenses = createExpenses(dataDir());
  // The first safeStorage call can take several seconds, so the window opens straight away and
  // anything that needs the profile waits on `ready`.
  ready = (async () => {
    await store.init();
    applyAppearance(store.load());
    gen.setCurrency(store.load().CURRENCY);
    log.info(`profile ready ${Date.now() - bootStarted}ms after start`);
  })();
  ready.catch((e) => log.error(`profile failed to load: ${e.stack || e}`));
  log.info(`start v${app.getVersion()} electron ${process.versions.electron} ${process.platform} ${process.arch}`);
  if (!IS_MAC) Menu.setApplicationMenu(null);
  registerHandlers();
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('before-quit', () => log.info('quit'));
app.on('window-all-closed', () => {
  if (!IS_MAC) app.quit();
});
