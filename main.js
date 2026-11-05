'use strict';
const { app, BrowserWindow, ipcMain, shell, clipboard, safeStorage, nativeTheme } = require('electron');
const crypto = require('crypto');
const path = require('path');
const gen = require('./src/generator');
const cfg = require('./src/config');
const { createHistory } = require('./src/history');
const { createClients } = require('./src/clients');
const { effectiveStatus } = require('./src/status');

if (process.env.INVOICE_USERDATA) app.setPath('userData', process.env.INVOICE_USERDATA);

const TEST = process.env.INVOICE_TEST === '1';
let store;
let history;
let clients;

// History and clients sit with the invoices for now. Moving them later is one path.
const dataDir = () => process.env.INVOICE_DATA || path.join(gen.outRoot(), '_app-data');

// First launch: take the name and bank details already typed into the template.
async function seedProfile() {
  if (store.exists()) return;
  const values = cfg.blank();
  try {
    Object.assign(values, await gen.templateDetails());
  } catch {
    // no template yet; Settings starts blank
  }
  store.save(values);
}

const keepHistory = (values) => values.KEEP_HISTORY !== 'off';
const applyAppearance = (values) => {
  nativeTheme.themeSource = ['light', 'dark'].includes(values.APPEARANCE) ? values.APPEARANCE : 'system';
};

function createWindow() {
  const win = new BrowserWindow({
    width: 1120,
    height: 780,
    minWidth: 860,
    minHeight: 560,
    title: 'Invoice',
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 20, y: 20 },
    ...(TEST
      ? { backgroundColor: '#3a3d47', show: false }
      : { vibrancy: 'under-window', visualEffectState: 'active', backgroundColor: '#00000000', transparent: true }),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.loadFile(path.join(__dirname, 'index.html'));
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event) => event.preventDefault());
  return win;
}

const inOutputFolder = (p) => path.resolve(String(p)).startsWith(path.resolve(gen.outRoot()) + path.sep);
const guard = (fn) => async (_event, ...args) => {
  try {
    return { ok: true, ...(await fn(...args)) };
  } catch (error) {
    return { ok: false, error: error.message };
  }
};

function registerHandlers() {
  ipcMain.handle('config:get', guard(() => {
    const values = store.load();
    const shown = cfg.masked(values);
    return {
      fields: cfg.FIELDS.map((f) => ({ ...f, value: shown[f.key] })),
      rate: values.DEFAULT_RATE,
      terms: values.PAYMENT_TERMS_DAYS,
      keepHistory: keepHistory(values),
    };
  }));

  ipcMain.handle('config:save', guard((posted) => {
    const merged = cfg.mergeSaved(store.load(), posted);
    const problem = cfg.validate(merged);
    if (problem) throw new Error(problem);
    store.save(merged);
    applyAppearance(merged);
    return { rate: merged.DEFAULT_RATE, terms: merged.PAYMENT_TERMS_DAYS, keepHistory: keepHistory(merged) };
  }));

  ipcMain.handle('config:template', guard(async () => ({ values: await gen.templateDetails() })));

  ipcMain.handle('invoice:next', guard((prefix) => ({ number: gen.nextNumber(String(prefix || 'INV').toUpperCase()) })));

  ipcMain.handle('invoice:generate', guard(async (data) => {
    for (const key of ['number', 'bill_to', 'project']) {
      if (!String(data[key] || '').trim()) throw new Error(`${key.replace('_', ' ')} is required`);
    }
    if (!data.lines || !data.lines.length) throw new Error('Add at least one line of work');
    const config = store.load();
    const { total } = gen.buildLines(data.lines);
    const { docx, pdf } = await gen.generate(data, config);
    const sender = config.NAME || (await gen.templateDetails()).NAME;
    const entry = {
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      number: data.number,
      billTo: data.bill_to,
      project: data.project,
      date: data.date,
      total: gen.money(total),
      dueISO: gen.dueISO(data, config),
      status: 'draft',
      docx,
      pdf,
      data,
    };
    clients.upsert({ billTo: data.bill_to, address: data.bill_to_address || '', prefix: data.number.split('-')[0] });
    if (keepHistory(config)) history.add(entry);
    return { entry: { ...entry, effective: effectiveStatus(entry) }, email: gen.buildEmail(data, total, config, sender) };
  }));

  ipcMain.handle('history:list', guard(() => ({
    items: history.list().map((e) => ({ ...e, effective: effectiveStatus(e) })),
    clients: clients.list(),
  })));
  ipcMain.handle('history:update', guard((id, patch) => {
    const allowed = {};
    if (['draft', 'sent', 'paid'].includes(patch.status)) allowed.status = patch.status;
    history.update(id, allowed);
    return {};
  }));
  ipcMain.handle('history:remove', guard((id) => { history.remove(id); return {}; }));
  ipcMain.handle('history:clear', guard(() => { history.clear(); return {}; }));
  ipcMain.handle('history:email', guard(async (id) => {
    const entry = history.get(id);
    if (!entry) throw new Error('Invoice not found');
    const config = store.load();
    const { total } = gen.buildLines(entry.data.lines);
    const sender = config.NAME || (await gen.templateDetails()).NAME;
    return { email: gen.buildEmail(entry.data, total, config, sender) };
  }));
  ipcMain.handle('clients:remove', guard((billTo) => { clients.remove(billTo); return {}; }));

  ipcMain.handle('file:open', guard((p) => {
    if (!inOutputFolder(p)) throw new Error('Not an invoice file');
    shell.openPath(p);
    return {};
  }));
  ipcMain.handle('file:reveal', guard((p) => {
    if (!inOutputFolder(p)) throw new Error('Not an invoice file');
    shell.showItemInFolder(p);
    return {};
  }));
  ipcMain.handle('email:copy', guard(({ html, text }) => {
    clipboard.write({ html, text });
    return {};
  }));
}

app.whenReady().then(async () => {
  store = cfg.createStore(app.getPath('userData'), safeStorage);
  history = createHistory(dataDir());
  clients = createClients(dataDir());
  await seedProfile();
  applyAppearance(store.load());
  registerHandlers();
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
