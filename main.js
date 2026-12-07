'use strict';
const { app, BrowserWindow, ipcMain, shell, clipboard, ClipboardItem, safeStorage, nativeTheme, dialog, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const gen = require('./src/generator');
const cfg = require('./src/config');
const { createHistory } = require('./src/history');
const { createClients } = require('./src/clients');
const { createRecurring } = require('./src/recurring');
const { createExpenses } = require('./src/expenses');
const { createOps } = require('./src/ops');
const { runCommand } = require('./src/cli');
const preview = require('./src/preview');
const invoice = require('./src/invoice');
const i18n = require('./src/i18n');
const { watchForUpdate } = require('./src/updates');
const latest = require('./src/latest');
const { htmlToPdf } = require('./src/pdf');
const { SUPPORT_URL } = require('./src/support');
const { copyEmail } = require('./src/clipboard');
const folders = require('./src/folder');

if (process.env.INVOICE_USERDATA) app.setPath('userData', process.env.INVOICE_USERDATA);

const IS_MAC = process.platform === 'darwin';
// INVOICE_PLATFORM only changes how the window looks (to check the Windows and Linux layout on a Mac).
const PLATFORM = process.env.INVOICE_PLATFORM || process.platform;
const TEST = process.env.INVOICE_TEST === '1';
const DEV = process.env.INVOICE_DEV === '1';
const CLI = process.argv.includes('--cli');
const { createLogger } = require('./src/log');
const log = createLogger(process.env.INVOICE_LOG || path.join(app.getPath('userData'), 'logs'));
process.on('uncaughtException', (e) => { log.error(`uncaughtException: ${e.stack || e}`); });
process.on('unhandledRejection', (e) => { log.error(`unhandledRejection: ${e && e.stack || e}`); });

// One window only: a second launch focuses the first.
if (!TEST && !CLI && !app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => {
  const [win] = BrowserWindow.getAllWindows();
  if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
});
let store;
let history;
let clients;
let recurring;
let expenses;
let ops;
let lastOwnWrite = 0;
let pendingReceipt = null; // chosen in the file dialog, copied when the expense is saved
let ready = Promise.resolve();
const bootStarted = Date.now();

// History and clients sit with the invoices, in the folder chosen in Settings (src/folder.js).
const dataDir = () => process.env.INVOICE_DATA || path.join(gen.outRoot(), '_app-data');
let folder = { dir: '', fixed: true };
function useFolder() {
  folder = folders.resolve(app.getPath('userData'));
  gen.setOutRoot(folder.dir);
}
// A chosen folder that has gone (iCloud signed out, a drive unplugged) is never recreated: every handler that
// reads or writes invoices refuses until it is back, so nothing is numbered or saved against an empty folder.
const folderMissing = () => !folder.fixed && !fs.existsSync(folder.dir);
const NEEDS_FOLDER = /^(invoice|history|clients|recurring|summary|export|expense|file|email):|^preview:pdf$/;
const MISSING_TEXT = 'The invoices folder is missing';

const keepHistory = (values) => values.KEEP_HISTORY !== 'off';
const applyAppearance = (values) => {
  nativeTheme.themeSource = ['light', 'dark'].includes(values.APPEARANCE) ? values.APPEARANCE : 'system';
};

const logo = require('./src/logo');
const userDir = () => app.getPath('userData');
// The data URI is kept until the logo changes, so config:get and the preview don't re-read the file each time.
let logoCache = null;
const logoData = (values) => {
  if (!logoCache || logoCache.name !== values.LOGO) logoCache = { name: values.LOGO, uri: logo.dataUri(values, userDir()) };
  return logoCache.uri;
};
const withLogo = (values) => ({ ...values, LOGO_DATA: logoData(values) });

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
    watchForUpdate([path.join(process.resourcesPath, 'app.asar'), path.join(process.resourcesPath, '..', 'Info.plist'), ...ui], () => {
      log.info('update available');
      if (!win.isDestroyed()) win.webContents.send('update:ready');
    });
  }
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event) => event.preventDefault());
  return win;
}

// The window leaves LOGO out (logo:pick and logo:remove own it), so a save racing them can't undo it and the
// Settings preview still shows the saved logo.
const mergePosted = (current, posted) => ({ ...cfg.mergeSaved(current, posted), ...('LOGO' in posted ? {} : { LOGO: current.LOGO || '' }) });

const guard = (name, fn) => async (_event, ...args) => {
  const started = Date.now();
  try {
    await ready;
    if (NEEDS_FOLDER.test(name) && folderMissing()) { folderWatch.tell(); throw new Error(MISSING_TEXT); }
    const result = { ok: true, ...(await fn(...args)) };
    lastOwnWrite = Date.now();
    const ms = Date.now() - started;
    if (ms > 2000 || name === 'invoice:generate') log.info(`${name} ok ${ms}ms`);
    return result;
  } catch (error) {
    log.error(`${name} failed: ${error.message}`);
    return { ok: false, error: error.message };
  }
};

// The window's handlers are thin: the work is in src/ops.js, which the command line (src/cli.js) shares.
function registerHandlers() {
  // Live preview: the exact HTML the PDF is printed from. Real bank details stay in the main process
  // except inside this document, which is the invoice itself.
  ipcMain.handle('preview:html', guard('preview:html', (req) => {
    const config = req.config ? mergePosted(store.load(), req.config) : store.load();
    return { html: invoice.invoiceHTML(req.data || {}, withLogo(config)) };
  }));
  ipcMain.handle('preview:pdf', guard('preview:pdf', async (p) => {
    if (!IS_MAC) throw new Error('A saved PDF is previewed with Quick Look, which is Mac only');
    if (!ops.inOutputFolder(p)) throw new Error('Not an invoice file');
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
      folder: folder.dir,
      folderShown: folder.dir.startsWith(app.getPath('home') + path.sep) ? `~${folder.dir.slice(app.getPath('home').length)}` : folder.dir,
      folderFixed: folder.fixed,
      folderMissing: folderMissing(),
    };
  }));
  ipcMain.handle('logo:pick', guard('logo:pick', async () => {
    const win = BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows()[0];
    const picked = await dialog.showOpenDialog(win, { title: 'Choose a logo', properties: ['openFile'], filters: [{ name: 'Image', extensions: ['png', 'jpg', 'jpeg', 'svg'] }] });
    if (picked.canceled || !picked.filePaths.length) return { logo: null };
    const name = logo.copyIn(picked.filePaths[0], userDir());
    logoCache = null;
    await store.save({ ...store.load(), LOGO: name });
    log.info('logo set');
    return { logo: logoData({ LOGO: name }) };
  }));
  ipcMain.handle('logo:remove', guard('logo:remove', async () => {
    logo.drop(userDir());
    logoCache = null;
    await store.save({ ...store.load(), LOGO: '' });
    log.info('logo removed');
    return {};
  }));
  // The folder is chosen in the native dialog here; the window never sends a path.
  ipcMain.handle('folder:pick', guard('folder:pick', async () => {
    if (folder.fixed) throw new Error('INVOICE_OUT sets the folder for this run');
    const win = BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows()[0];
    const picked = await dialog.showOpenDialog(win, { title: 'Choose the invoices folder', buttonLabel: 'Use Folder', properties: ['openDirectory', 'createDirectory'] });
    if (picked.canceled || !picked.filePaths.length) return { folder: null };
    const from = folder.dir;
    const to = picked.filePaths[0];
    const problem = folders.checkTarget(from, to);
    if (problem) throw new Error(problem);
    if (!folderMissing() && folders.listOf(from).length) {
      const answer = await dialog.showMessageBox(win, {
        type: 'question', buttons: ['Copy Files', "Don't Copy", 'Cancel'], defaultId: 0, cancelId: 2,
        message: 'Copy your invoices to the new folder?',
        detail: `Invoices, history and clients are copied from ${from}. Files already in the new folder are kept. The old folder is not deleted.`,
      });
      if (answer.response === 2) return { folder: null };
      if (answer.response === 0) { folders.copyAcross(from, to); log.info('invoices folder copied'); }
    }
    folders.remember(app.getPath('userData'), to);
    useFolder();
    makeData();
    folderWatch.restart();
    log.info('invoices folder changed');
    return { folder: folder.dir };
  }));
  ipcMain.handle('folder:reveal', guard('folder:reveal', () => { if (!folderMissing()) shell.openPath(folder.dir); return {}; }));
  ipcMain.handle('app:download', guard('app:download', () => { if (newest) shell.openExternal(newest.url); return {}; }));
  ipcMain.handle('app:restart', () => { log.info('restart for update'); app.relaunch(); app.exit(0); });
  ipcMain.handle('app:support', guard('app:support', () => { shell.openExternal(SUPPORT_URL); return {}; }));
  ipcMain.handle('app:logs', guard('app:logs', () => { shell.openPath(log.dir); return {}; }));

  ipcMain.handle('config:save', guard('config:save', async (posted) => {
    const merged = mergePosted(store.load(), posted);
    const problem = cfg.validate(merged);
    if (problem) throw new Error(problem);
    await store.save(merged);
    applyAppearance(merged);
    gen.setCurrency(merged.CURRENCY);
    log.info('settings saved');
    return { rate: merged.DEFAULT_RATE, terms: merged.PAYMENT_TERMS_DAYS, keepHistory: keepHistory(merged) };
  }));

  ipcMain.handle('invoice:next', guard('invoice:next', (prefix) => ({ number: ops.nextNumber(prefix) })));
  ipcMain.handle('invoice:generate', guard('invoice:generate', (data) => ops.generate(data)));

  ipcMain.handle('history:list', guard('history:list', () => ops.list()));
  ipcMain.handle('history:update', guard('history:update', (id, patch) => { if (patch.status) ops.setStatus(id, patch.status); return {}; }));
  ipcMain.handle('history:payment', guard('history:payment', (id, p, opts) => { ops.addPayment(id, p, opts || {}); return {}; }));
  ipcMain.handle('history:payment-remove', guard('history:payment-remove', (id, paymentId) => { ops.removePayment(id, paymentId); return {}; }));
  ipcMain.handle('history:receipt', guard('history:receipt', (id) => ops.makeReceipt(id)));
  ipcMain.handle('history:void', guard('history:void', (id, on) => { ops.setVoid(id, on); return {}; }));
  ipcMain.handle('history:reminder', guard('history:reminder', (id) => { ops.markReminder(id); return {}; }));
  ipcMain.handle('history:remind-email', guard('history:remind-email', (id) => ({ email: ops.reminderEmail(id) })));
  ipcMain.handle('history:remove', guard('history:remove', (id) => { ops.removeEntry(id); return {}; }));
  ipcMain.handle('history:clear', guard('history:clear', () => { ops.clearHistory(); return {}; }));
  ipcMain.handle('history:email', guard('history:email', (id) => ({ email: ops.documentEmail(id) })));

  ipcMain.handle('clients:remove', guard('clients:remove', (billTo) => { ops.clients.remove(billTo); return {}; }));
  ipcMain.handle('clients:save', guard('clients:save', (billTo, patch) => { ops.clients.save(billTo, patch); return {}; }));
  ipcMain.handle('clients:add', guard('clients:add', (billTo, address) => { ops.clients.add(billTo, address); return {}; }));

  ipcMain.handle('recurring:list', guard('recurring:list', () => ({ items: ops.recurring.list() })));
  ipcMain.handle('recurring:add', guard('recurring:add', (entryId, every, start) => { ops.addRecurring(entryId, every, start); return {}; }));
  ipcMain.handle('recurring:update', guard('recurring:update', (id, patch) => { ops.recurring.setActive(id, patch.active); return {}; }));
  ipcMain.handle('recurring:remove', guard('recurring:remove', (id) => { ops.recurring.remove(id); return {}; }));

  ipcMain.handle('summary:get', guard('summary:get', (period) => ({ summary: ops.summary(period) })));
  ipcMain.handle('export:csv', guard('export:csv', (what, period) => {
    const out = ops.exportCsv(what, period);
    shell.showItemInFolder(out.file);
    return out;
  }));

  ipcMain.handle('expense:list', guard('expense:list', () => ({ items: ops.expenses.list(), categories: ops.CATEGORIES })));
  ipcMain.handle('expense:pick-receipt', guard('expense:pick-receipt', async () => {
    const r = await dialog.showOpenDialog(BrowserWindow.getFocusedWindow(), {
      title: 'Choose a receipt', properties: ['openFile'], filters: [{ name: 'Receipts', extensions: ['pdf', 'png', 'jpg', 'jpeg', 'heic', 'webp', 'gif'] }],
    });
    pendingReceipt = r.canceled || !r.filePaths[0] ? null : r.filePaths[0];
    return { name: pendingReceipt ? path.basename(pendingReceipt) : '' };
  }));
  ipcMain.handle('expense:add', guard('expense:add', (x) => {
    ops.expenses.add(x, x.withReceipt ? pendingReceipt : null);
    pendingReceipt = null;
    return {};
  }));
  ipcMain.handle('expense:remove', guard('expense:remove', (id) => { ops.expenses.remove(id); return {}; }));
  ipcMain.handle('expense:open-receipt', guard('expense:open-receipt', (id) => {
    const p = ops.expenses.receiptPath(ops.expenses.get(id));
    if (!p || !fs.existsSync(p)) throw new Error('No receipt saved for this expense');
    shell.openPath(p);
    return {};
  }));

  ipcMain.handle('file:open', guard('file:open', (p) => {
    if (!ops.inOutputFolder(p)) throw new Error('Not an invoice file');
    shell.openPath(p);
    return {};
  }));
  ipcMain.handle('file:reveal', guard('file:reveal', (p) => {
    if (!ops.inOutputFolder(p)) throw new Error('Not an invoice file');
    shell.showItemInFolder(p);
    return {};
  }));
  // The letter goes on the clipboard and the PDF is shown selected in its folder, ready to drag into the email.
  ipcMain.handle('email:copy', guard('email:copy', async ({ html, text, pdf }) => {
    await copyEmail({ html, text }, { clipboard, ClipboardItem });
    const revealed = !!pdf && ops.inOutputFolder(pdf) && fs.existsSync(pdf);
    if (revealed) shell.showItemInFolder(pdf);
    return { revealed };
  }));
}

// Downloaded copies look for a newer version on launch and once a day, unless Settings turns it off.
// INVOICE_LATEST_URL points it elsewhere for testing; test and dev runs skip it otherwise.
let newest = null;
function checkLatest(win) {
  const url = process.env.INVOICE_LATEST_URL || (app.isPackaged && !TEST && !DEV ? latest.LATEST_URL : null);
  if (!url) return;
  const run = async () => {
    await ready;
    if (store.load().UPDATE_CHECK === 'off') return;
    const found = await latest.check(app.getVersion(), { url });
    if (!found || (newest && newest.version === found.version) || win.isDestroyed()) return;
    newest = found;
    log.info(`newer version ${found.version}`);
    if (win.webContents.isLoading()) win.webContents.once('did-finish-load', () => win.webContents.send('update:newer', { version: found.version }));
    else win.webContents.send('update:newer', { version: found.version });
  };
  run();
  setInterval(run, 24 * 60 * 60 * 1000).unref();
}

// Changes made outside the window (the command line) show up without a relaunch. The window's own writes
// are ignored for a moment so it does not redraw under its own click.
// It also polls for the folder itself: when it goes the window shows a notice, when it comes back the
// window reloads.
const folderWatch = { tell() {}, restart() {} };
function watchData(win) {
  let timer = null;
  let watcher = null;
  let wasMissing = false;
  const files = new Set(['history.json', 'clients.json', 'expenses.json', 'recurring.json']);
  const send = (channel, arg) => { if (!win.isDestroyed()) win.webContents.send(channel, arg); };
  const start = () => {
    if (watcher) { watcher.close(); watcher = null; }
    if (folderMissing()) return;
    try {
      fs.mkdirSync(dataDir(), { recursive: true, mode: 0o700 });
      watcher = fs.watch(dataDir(), (_type, name) => {
        if (!files.has(String(name || '').replace(/\.tmp$/, ''))) return;
        clearTimeout(timer);
        timer = setTimeout(() => {
          if (Date.now() - lastOwnWrite < 1500) return;
          send('data:changed');
        }, 300);
      });
      watcher.on('error', () => { watcher = null; });
    } catch (e) { log.warn(`data watch failed: ${e.message}`); }
  };
  const check = () => {
    const missing = folderMissing();
    if (missing === wasMissing) return;
    wasMissing = missing;
    log.info(missing ? 'invoices folder missing' : 'invoices folder back');
    if (!missing) start();
    send('folder:state', { missing, folder: folder.dir });
  };
  folderWatch.tell = check;
  folderWatch.restart = () => { wasMissing = folderMissing(); start(); send('folder:state', { missing: wasMissing, folder: folder.dir }); };
  wasMissing = folderMissing();
  start();
  setInterval(check, 3000).unref();
}

function makeOps() {
  store = cfg.createStore(app.getPath('userData'), (TEST || DEV) ? null : safeStorage);
  useFolder();
  makeData();
}
function makeData() {
  history = createHistory(dataDir());
  clients = createClients(dataDir());
  recurring = createRecurring(dataDir());
  expenses = createExpenses(dataDir());
  ops = createOps({ store, history, clients, recurring, expenses, log, renderPdf: htmlToPdf, paths: { dataDir: dataDir(), userData: userDir() } });
}

// `Invoice --cli <command>`: no window, one command, JSON out, then exit. See src/cli.js.
async function runCli() {
  if (app.dock) app.dock.hide();
  makeOps();
  let code = 1;
  try {
    if (folderMissing()) throw new Error(`${MISSING_TEXT}: ${folder.dir}`);
    await store.init();
    gen.setCurrency(store.load().CURRENCY);
    const argv = process.argv.slice(process.argv.indexOf('--cli') + 1);
    const stdin = () => new Promise((resolve) => {
      let text = '';
      process.stdin.setEncoding('utf8');
      process.stdin.on('data', (c) => { text += c; });
      process.stdin.on('end', () => resolve(text));
    });
    const ctx = { ops, version: app.getVersion(), stdin, isTTY: !!process.stdin.isTTY, log };
    if (argv[0] === 'mcp') {
      await require('./src/mcp').serve(ctx);
      app.exit(0);
      return;
    }
    const result = await runCommand(argv, ctx);
    await new Promise((resolve) => process.stdout.write(result.out, resolve));
    if (result.err) await new Promise((resolve) => process.stderr.write(result.err, resolve));
    code = result.code;
  } catch (e) {
    log.error(`cli failed: ${e.message}`);
    process.stderr.write(`${JSON.stringify({ ok: false, error: e.message })}\n`);
  }
  app.exit(code);
}

if (CLI) {
  app.whenReady().then(runCli);
} else {
  app.whenReady().then(async () => {
    // Test runs use plain Electron, which would ask the keychain for "Electron Safe Storage" every time.
    makeOps();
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
    const win = createWindow();
    watchData(win);
    checkLatest(win);
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('before-quit', () => log.info('quit'));
  app.on('window-all-closed', () => {
    if (!IS_MAC) app.quit();
  });
}
