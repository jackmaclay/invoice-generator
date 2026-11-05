'use strict';
const { BrowserWindow } = require('electron');

// Prints invoice HTML to a PDF in a hidden window: no external converter, same engine as the preview.
async function htmlToPdf(html) {
  const win = new BrowserWindow({ show: false, width: 900, height: 1200, webPreferences: { sandbox: true, contextIsolation: true, javascript: false } });
  try {
    await win.loadURL(`data:text/html;charset=utf-8;base64,${Buffer.from(html).toString('base64')}`);
    return await win.webContents.printToPDF({ preferCSSPageSize: true, printBackground: true });
  } finally {
    win.destroy();
  }
}

module.exports = { htmlToPdf };
