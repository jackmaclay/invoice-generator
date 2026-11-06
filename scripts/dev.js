'use strict';
// npm run dev: runs the app from source against made-up data in ./.dev, so real invoices and the real
// profile are never touched and the keychain is never asked. UI files reload on save; main.js, preload.js
// and src/ restart the app. Not needed day to day.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { buildTemplate } = require('../test/fixture');

const root = path.join(__dirname, '..');
const dev = path.join(root, '.dev');
const userdata = path.join(dev, 'userdata');
fs.mkdirSync(userdata, { recursive: true });

const profile = path.join(userdata, 'profile.json');
if (!fs.existsSync(profile)) {
  fs.writeFileSync(profile, JSON.stringify({
    NAME: 'Dev Person', ADDRESS: '1 Example Street, Sampletown', EMAIL: 'dev@example.com', PHONE: '01234 567890',
    VAT_NOTE: 'VAT not applicable', PAYMENT_TERMS_DAYS: '14', ACCOUNT_NAME: 'Dev Person', ACCOUNT_NUMBER: '12345678',
    SORT_CODE: '11-22-33', DEFAULT_RATE: '20', CURRENCY: 'GBP', STYLE: 'classic', ACCENT: '2563EB',
  }, null, 2), { mode: 0o600 });
}

let child = null;
let restarting = false;
function start() {
  child = spawn(path.join(root, 'node_modules', '.bin', 'electron'), ['.'], {
    cwd: root,
    stdio: 'inherit',
    env: {
      ...process.env,
      INVOICE_DEV: '1',
      INVOICE_USERDATA: userdata,
      INVOICE_OUT: path.join(dev, 'invoices'),
      INVOICE_TEMPLATE: path.join(dev, 'template.docx'),
      INVOICE_LOG: path.join(dev, 'logs'),
    },
  });
  child.on('exit', () => {
    if (restarting) { restarting = false; start(); } else process.exit(0);
  });
}

let timer = null;
const restart = () => {
  clearTimeout(timer);
  timer = setTimeout(() => { if (child) { restarting = true; child.kill(); } }, 150);
};
for (const target of ['main.js', 'preload.js', 'src']) {
  fs.watch(path.join(root, target), { recursive: true }, restart);
}

buildTemplate(path.join(dev, 'template.docx')).catch(() => {}).finally(start);
console.log('Invoice dev: data in .dev/. UI edits reload, main/src edits restart. Ctrl+C to stop.');
