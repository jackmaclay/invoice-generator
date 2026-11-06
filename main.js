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


  ipcMain.handle('invoice:next', guard('invoice:next', (prefix) => ({ number: gen.nextNumber(String(prefix || 'INV').toUpperCase()) })));

  ipcMain.handle('invoice:generate', guard('invoice:generate', async (data) => {
    const hidden = String(store.load().FORM_HIDE || '').split(',');
    for (const key of ['number', 'bill_to', 'project'].filter((k) => !hidden.includes(k))) {
      if (!String(data[key] || '').trim()) throw new Error(`${key.replace('_', ' ')} is required`);
    }
    if (!data.lines || !data.lines.length) throw new Error('Add at least one line of work');
    const config = store.load();
    gen.setCurrency(config.CURRENCY);
    const editId = data.editId;
    delete data.editId;
    const old = editId ? history.get(editId) : null;
    const { total } = gen.buildLines(data.lines);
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
      id: old ? old.id : crypto.randomUUID(),
      createdAt: old ? old.createdAt : new Date().toISOString(),
      number: data.number,
      billTo: data.bill_to,
      project: data.project,
      date: data.date,
      total: gen.money(total),
      dueISO: gen.dueISO(data, config),
      status: old ? old.status : 'draft',
      docx,
      pdf,
      data,
    };
    clients.upsert({ billTo: data.bill_to, address: data.bill_to_address || '', prefix: data.number.split('-')[0] });
    if (keepHistory(config) || old) history.add(entry);
    return { entry: { ...entry, effective: effectiveStatus(entry) }, email: gen.buildEmail(data, total, config, sender) };
  }));

  ipcMain.handle('history:list', guard('history:list', () => ({
    items: history.list().map((e) => ({ ...e, effective: effectiveStatus(e) })),
    clients: clients.list(),
  })));
  ipcMain.handle('history:update', guard('history:update', (id, patch) => {
    const allowed = {};
    const entry = history.get(id) || {};
    const today = gen.isoDate(new Date());
    if (['draft', 'sent', 'paid'].includes(patch.status)) {
      allowed.status = patch.status;
      if (patch.status === 'draft') { allowed.sentAt = null; allowed.paidAt = null; }
      if (patch.status === 'sent') { allowed.sentAt = entry.sentAt || today; allowed.paidAt = null; }
      if (patch.status === 'paid') allowed.paidAt = entry.paidAt || today;
    }
    history.update(id, allowed);
    return {};
  }));
  ipcMain.handle('history:remove', guard('history:remove', (id) => { history.remove(id); return {}; }));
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
