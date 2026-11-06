'use strict';
// Launches the real app against a fake template and scratch folders, drives it, and saves screenshots.
// Run: npx electron test/shot.js <output-dir>
const fs = require('fs');
const path = require('path');
const { app, BrowserWindow, nativeTheme } = require('electron');
const { buildTemplate } = require('./fixture');

const out = path.resolve(process.argv[2] || 'shots');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
Object.assign(process.env, {
  INVOICE_TEST: '1', INVOICE_USERDATA: path.join(out, 'userdata'), INVOICE_OUT: path.join(out, 'invoices'),
  INVOICE_TEMPLATE: path.join(out, 'template.docx'),
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

process.on('unhandledRejection', (e) => { fs.writeFileSync(path.join(out, 'error.txt'), String(e && e.stack || e)); app.exit(1); });
app.whenReady().then(async () => {
  await buildTemplate(process.env.INVOICE_TEMPLATE);
  require('../main.js');
  await sleep(1500);
  const win = BrowserWindow.getAllWindows()[0];
  win.showInactive();
  const rlog = [];
  win.webContents.on('console-message', (e) => rlog.push(`[console ${e.level}] ${e.message} (${path.basename(e.sourceId || '')}:${e.lineNumber})`));
  win.webContents.on('did-fail-load', (_e, code, desc) => rlog.push(`[did-fail-load] ${code} ${desc}`));
  win.webContents.on('preload-error', (_e, file, error) => rlog.push(`[preload-error] ${file}: ${error}`));
  win.webContents.on('render-process-gone', (_e, details) => rlog.push(`[render-process-gone] ${details.reason}`));
  win.webContents.reload();
  // The profile loads in the background; wait until the window has it.
  for (let i = 0; i < 60; i++) { await sleep(500); if (await win.webContents.executeJavaScript('!!(window.S && S.fields)').catch(() => false)) break; }
  const run = (code) => win.webContents.executeJavaScript(code);
  const shot = async (name) => { await sleep(500); fs.writeFileSync(path.join(out, `${name}.png`), (await win.webContents.capturePage()).toPNG()); };
  const log = [];

  fs.writeFileSync(path.join(out, 'early-log.txt'), rlog.join('\n'));
  await shot('1-new-empty');
  await run(`(async () => {
    const set = (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
    set('f-bill', 'Jane Smith, Acme Ltd'); set('f-addr', '1 High Street\\nTown, AB1 2CD'); set('f-project', 'Website redesign');
    await new Promise(r => setTimeout(r, 400));
    const row = document.querySelector('.line');
    row.querySelector('[data-k=description]').value = 'Development work'; row.querySelector('[data-k=hours]').value = '8'; row.querySelector('[data-k=rate]').value = '20';
    row.dispatchEvent(new Event('input', { bubbles: true }));
    row.querySelectorAll('button')[0].click();
    return document.getElementById('f-number').value;
  })()`).then((n) => log.push(`suggested number: ${n}`));
  await shot('2-new-filled');

  await run(`document.getElementById('go').click()`);
  await sleep(9000);
  log.push('after generate view title: ' + await run(`document.getElementById('title').textContent`));
  await shot('3-detail');

  await run(`document.querySelector('#seg [data-s=sent]').click()`);
  await sleep(800);
  await shot('4-detail-sent');

  await run(`document.getElementById('nav-settings').click()`);
  await shot('5-settings');

  nativeTheme.themeSource = 'light';
  await sleep(600);
  await shot('5b-settings-light');
  await run(`document.getElementById('nav-new').click()`);
  await shot('5c-new-light');
  nativeTheme.themeSource = 'dark';
  await sleep(600);
  await run(`document.getElementById('nav-new').click()`);
  await shot('6-new-dark');
  await run(`document.querySelector('#history .row').click()`);
  await shot('7-detail-dark');

  const files = fs.readdirSync(path.join(out, 'invoices'), { recursive: true }).map(String);
  log.push('files: ' + files.join(', '));
  fs.writeFileSync(path.join(out, 'log.txt'), log.concat(rlog).join('\n'));
  app.quit();
});
