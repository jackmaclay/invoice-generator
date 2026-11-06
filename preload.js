'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const call = (channel) => (...args) => ipcRenderer.invoke(channel, ...args);

const platformArg = process.argv.find((a) => a.startsWith('--invoice-platform='));

contextBridge.exposeInMainWorld('api', {
  platform: platformArg ? platformArg.split('=')[1] : process.platform,
  getConfig: call('config:get'),
  saveConfig: call('config:save'),
  nextNumber: call('invoice:next'),
  generate: call('invoice:generate'),
  pickLogo: call('logo:pick'),
  removeLogo: call('logo:remove'),
  openLogs: call('app:logs'),
  restart: call('app:restart'),
  onDataChanged: (callback) => ipcRenderer.on('data:changed', () => callback()),
  onUpdateReady: (callback) => ipcRenderer.on('update:ready', () => callback()),
  previewHtml: call('preview:html'),
  previewPdf: call('preview:pdf'),
  history: call('history:list'),
  updateEntry: call('history:update'),
  removeEntry: call('history:remove'),
  clearHistory: call('history:clear'),
  entryEmail: call('history:email'),
  removeClient: call('clients:remove'),
  openFile: call('file:open'),
  reveal: call('file:reveal'),
  copyEmail: call('email:copy'),
  addPayment: call('history:payment'),
  removePayment: call('history:payment-remove'),
  voidEntry: call('history:void'),
  logReminder: call('history:reminder'),
  reminderEmail: call('history:remind-email'),
  saveClient: call('clients:save'),
  addClient: call('clients:add'),
  recurringList: call('recurring:list'),
  addRecurring: call('recurring:add'),
  updateRecurring: call('recurring:update'),
  removeRecurring: call('recurring:remove'),
  summary: call('summary:get'),
  exportCSV: call('export:csv'),
  expenses: call('expense:list'),
  pickReceipt: call('expense:pick-receipt'),
  addExpense: call('expense:add'),
  removeExpense: call('expense:remove'),
  openReceipt: call('expense:open-receipt'),
});
