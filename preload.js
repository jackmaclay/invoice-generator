'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const call = (channel) => (...args) => ipcRenderer.invoke(channel, ...args);

contextBridge.exposeInMainWorld('api', {
  getConfig: call('config:get'),
  saveConfig: call('config:save'),
  nextNumber: call('invoice:next'),
  generate: call('invoice:generate'),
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
});
