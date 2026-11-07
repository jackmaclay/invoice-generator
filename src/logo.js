'use strict';
const fs = require('fs');
const path = require('path');
const { LOGO_FILE } = require('./config');

// The logo is copied into the app's own folder and embedded in the invoice as a data URI, so the preview and
// the PDF never read from a path the window chose. Used by the window (main.js) and the command line (ops.js).
const MAX_BYTES = 2 * 1024 * 1024;
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', svg: 'image/svg+xml' };

function dataUri(values, dir) {
  if (!dir || !values.LOGO || !LOGO_FILE.test(values.LOGO)) return '';
  try {
    const ext = values.LOGO.split('.').pop();
    return `data:${MIME[ext]};base64,${fs.readFileSync(path.join(dir, values.LOGO)).toString('base64')}`;
  } catch { return ''; }
}
const withLogo = (values, dir) => ({ ...values, LOGO_DATA: dataUri(values, dir) });
const drop = (dir) => { for (const f of fs.readdirSync(dir)) if (LOGO_FILE.test(f)) fs.rmSync(path.join(dir, f), { force: true }); };

// Copies a chosen image in as logo.<ext> and returns that file name.
function copyIn(source, dir) {
  const ext = path.extname(source).slice(1).toLowerCase();
  if (!MIME[ext]) throw new Error('The logo must be a PNG, JPG or SVG');
  if (fs.statSync(source).size > MAX_BYTES) throw new Error('The logo must be under 2 MB');
  drop(dir);
  const name = `logo.${ext === 'jpeg' ? 'jpg' : ext}`;
  fs.copyFileSync(source, path.join(dir, name));
  return name;
}

module.exports = { MIME, MAX_BYTES, dataUri, withLogo, drop, copyIn };
