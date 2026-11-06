'use strict';
// Launches the real app against scratch folders, drives it, and saves screenshots.
// Run: npx electron test/shot.js <output-dir>
const fs = require('fs');
const path = require('path');
const { app, BrowserWindow, nativeTheme } = require('electron');

const out = path.resolve(process.argv[2] || 'shots');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
Object.assign(process.env, {
  INVOICE_TEST: '1', INVOICE_USERDATA: path.join(out, 'userdata'), INVOICE_OUT: path.join(out, 'invoices'),
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

process.on('unhandledRejection', (e) => { fs.writeFileSync(path.join(out, 'error.txt'), String(e && e.stack || e)); app.exit(1); });
app.whenReady().then(async () => {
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
  const shot = async (name) => { await sleep(500); await win.webContents.capturePage(); await sleep(150); fs.writeFileSync(path.join(out, `${name}.png`), (await win.webContents.capturePage()).toPNG()); };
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

  // Logo, hidden project field and keyboard reordering of lines.
  fs.writeFileSync(path.join(out, 'userdata', 'logo.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="40"><rect width="120" height="40" rx="8" fill="#2563EB"/><text x="60" y="26" font-size="16" text-anchor="middle" fill="#fff" font-family="Helvetica">ACME</text></svg>');
  await run(`api.saveConfig({ ...S.values, LOGO: 'logo.svg' }).then((r) => reload().then(() => JSON.stringify(r)))`).then((r) => log.push('logo save: ' + r)).catch((e) => log.push('logo save failed: ' + e.message));
  await run(`document.getElementById('add').click()`);
  log.push('reorder: ' + await run(`(() => {
    const rows = () => [...document.querySelectorAll('#lines .line')];
    rows()[1].querySelector('[data-k=description]').value = 'Second'; rows()[1].querySelector('[data-k=hours]').value = '1'; rows()[1].querySelector('[data-k=rate]').value = '20'; rows()[1].dispatchEvent(new Event('input', { bubbles: true }));
    rows()[1].querySelector('.grip').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', altKey: true, bubbles: true }));
    return rows().map((r) => r.querySelector('[data-k=description]').value).join(' > ');
  })()`));
  await shot('2b-new-logo-reordered');

  await run(`document.getElementById('go').click()`);
  await sleep(9000);
  log.push('after generate view title: ' + await run(`document.getElementById('title').textContent`));
  await shot('3-detail');

  await run(`document.querySelector('#seg [data-s=sent]').click()`);
  await sleep(800);
  await shot('4-detail-sent');

  await run(`document.getElementById('nav-settings').click()`);
  await shot('5-settings');
  await run(`document.getElementById('show-project').click()`);
  await sleep(900);
  await shot('5a-settings-project-hidden');
  await run(`document.getElementById('view').scrollTop = 99999`);
  await shot('5a2-settings-app');
  await run(`document.getElementById('show-project').click()`);
  for (const style of ['modern', 'minimal', 'bold', 'compact']) {
    await run(`(() => { const el = document.getElementById('style'); el.value = '${style}'; el.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await sleep(900);
    await shot(`5s-style-${style}`);
  }
  await run(`(() => { const el = document.getElementById('size'); el.value = 'large'; el.dispatchEvent(new Event('change', { bubbles: true })); const c = document.querySelector('[data-key=CLOSING_NOTE]'); c.value = 'Many thanks,'; c.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await sleep(900);
  log.push('large applied: ' + await run(`(() => { const h = document.querySelector('iframe').srcdoc; return [h.includes('11.5pt'), h.includes('Many thanks,'), document.getElementById('size').value].join(' '); })()`));
  await shot('5t-compact-large-closing');
  await run(`(() => { const el = document.getElementById('style'); el.value = 'classic'; el.dispatchEvent(new Event('change', { bubbles: true })); const z = document.getElementById('size'); z.value = 'medium'; z.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await sleep(900);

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

  // Other languages: the interface and the invoice follow the Language setting.
  for (const lang of ['de', 'es']) {
    await run(`document.getElementById('nav-settings').click()`);
    await sleep(400);
    await run(`(() => { const el = document.getElementById('language'); el.value = '${lang}'; el.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await sleep(1200);
    await shot(`8-${lang}-settings`);
    await run(`document.getElementById('nav-new').click()`);
    await shot(`8-${lang}-new`);
    await run(`document.querySelector('#history .row').click()`);
    await shot(`8-${lang}-detail`);
  }
  await run(`document.getElementById('nav-settings').click()`);
  await sleep(400);
  await run(`(() => { const el = document.getElementById('language'); el.value = 'en'; el.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await sleep(800);

  const files = fs.readdirSync(path.join(out, 'invoices'), { recursive: true }).map(String);
  log.push('files: ' + files.join(', '));
  fs.writeFileSync(path.join(out, 'log.txt'), log.concat(rlog).join('\n'));
  app.quit();
});
