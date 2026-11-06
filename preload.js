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
});
