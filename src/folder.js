'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

// Where invoices and _app-data live. The choice is kept in <userData>/folder.json, never in the profile, so the
// window can't post a path. INVOICE_OUT overrides everything (tests, dev, CLI scratch runs).
const DEFAULT = () => path.join(os.homedir(), 'Documents', 'Invoices');
const LEGACY = () => path.join(os.homedir(), 'Documents', 'Work', 'Invoices');
const file = (userData) => path.join(userData, 'folder.json');

function saved(userData) {
  try {
    const dir = JSON.parse(fs.readFileSync(file(userData), 'utf8')).dir;
    return typeof dir === 'string' && path.isAbsolute(dir) ? dir : null;
  } catch { return null; }
}

function remember(userData, dir) {
  fs.mkdirSync(userData, { recursive: true, mode: 0o700 });
  fs.writeFileSync(file(userData), JSON.stringify({ dir }, null, 2), { mode: 0o600 });
}

// First run: an install that already has data in the old fixed folder keeps it; everyone else gets
// ~/Documents/Invoices. The answer is written down, so later a missing folder reads as missing (an iCloud
// sign-out, an unplugged drive) instead of quietly starting over somewhere new.
function resolve(userData, { legacy = LEGACY(), fallback = DEFAULT() } = {}) {
  if (process.env.INVOICE_OUT) return { dir: process.env.INVOICE_OUT, fixed: true };
  const known = saved(userData);
  if (known) return { dir: known, fixed: false };
  const dir = fs.existsSync(path.join(legacy, '_app-data')) ? legacy : fallback;
  fs.mkdirSync(dir, { recursive: true });
  remember(userData, dir);
  return { dir, fixed: false };
}

const inside = (child, parent) => path.resolve(child).startsWith(path.resolve(parent) + path.sep);

function checkTarget(from, to) {
  if (path.resolve(from) === path.resolve(to)) return 'That is already the invoices folder';
  if (inside(to, from) || inside(from, to)) return 'Choose a folder that is not inside the current one, or around it';
  return null;
}

const listOf = (dir) => { try { return fs.readdirSync(dir).filter((f) => !f.startsWith('.')); } catch { return []; } };

// Copies everything across without overwriting, then points the saved file paths in history and expenses at
// the new folder. The old folder is left as it was: nothing is deleted.
function copyAcross(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const name of listOf(from)) {
    fs.cpSync(path.join(from, name), path.join(to, name), { recursive: true, force: false, errorOnExist: false, preserveTimestamps: true });
  }
  const swap = (p) => (typeof p === 'string' && inside(p, from) ? path.join(to, path.relative(from, p)) : p);
  const hist = path.join(to, '_app-data', 'history.json');
  try {
    const items = JSON.parse(fs.readFileSync(hist, 'utf8'));
    if (Array.isArray(items)) {
      fs.writeFileSync(hist, JSON.stringify(items.map((e) => ({ ...e, pdf: swap(e.pdf), docx: swap(e.docx) })), null, 2), { mode: 0o600 });
    }
  } catch { /* no history yet */ }
}

module.exports = { DEFAULT, LEGACY, saved, remember, resolve, checkTarget, copyAcross, listOf };
