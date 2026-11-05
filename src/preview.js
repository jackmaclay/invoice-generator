'use strict';
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

// A saved invoice's page shows its real PDF: macOS Quick Look renders page one to an image.
const run = (cmd, args, timeout) => new Promise((resolve, reject) => {
  execFile(cmd, args, { timeout }, (error) => (error ? reject(error) : resolve()));
});

async function pdfToImage(pdf, workDir, size = 1600) {
  await run('/usr/bin/qlmanage', ['-t', '-s', String(size), '-o', workDir, pdf], 20000);
  const png = path.join(workDir, `${path.basename(pdf)}.png`);
  const bytes = fs.readFileSync(png);
  fs.rmSync(png, { force: true });
  return `data:image/png;base64,${bytes.toString('base64')}`;
}

module.exports = { pdfToImage };
