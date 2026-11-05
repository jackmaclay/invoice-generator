'use strict';
// Renders build/icon.svg to build/icon.png at 1024px. Run through Electron: npx electron scripts/make-icon.js
const fs = require('fs');
const path = require('path');
const { app, BrowserWindow } = require('electron');

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1024, height: 1024, useContentSize: true, frame: false, transparent: true, show: false, webPreferences: { sandbox: true } });
  const svg = fs.readFileSync(path.join(__dirname, '..', 'build', 'icon.svg'), 'utf8');
  await win.loadURL(`data:text/html,<html><body style="margin:0;background:transparent;overflow:hidden">${encodeURIComponent(svg)}</body></html>`);
  win.showInactive();
  await new Promise((r) => setTimeout(r, 800));
  const image = await win.webContents.capturePage({ x: 0, y: 0, width: 1024, height: 1024 });
  fs.writeFileSync(path.join(__dirname, '..', 'build', 'icon-raw.png'), image.toPNG());
  app.quit();
});
