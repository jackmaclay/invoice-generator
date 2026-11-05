'use strict';
const fs = require('fs');
const path = require('path');

// Size-capped log: app.log rolls to app.log.1 and app.log.2, so it can never grow without limit.
// Log events and error messages only; never invoice contents or profile values.
function createLogger(dir, { maxBytes = 512 * 1024, keep = 3 } = {}) {
  const file = path.join(dir, 'app.log');
  try { fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); } catch { /* logging must never break the app */ }

  function rotate() {
    try {
      if (fs.statSync(file).size < maxBytes) return;
    } catch { return; }
    for (let i = keep - 1; i >= 1; i--) {
      const from = i === 1 ? file : `${file}.${i - 1}`;
      try { fs.renameSync(from, `${file}.${i}`); } catch { /* missing */ }
    }
    try { fs.renameSync(file, `${file}.1`); } catch { /* missing */ }
  }

  function write(level, message) {
    const text = String(message instanceof Error ? message.stack || message.message : message).slice(0, 4000);
    try {
      rotate();
      fs.appendFileSync(file, `${new Date().toISOString()} ${level} ${text}\n`, { mode: 0o600 });
    } catch { /* ignore */ }
  }

  return {
    dir, file,
    info: (m) => write('INFO ', m),
    warn: (m) => write('WARN ', m),
    error: (m) => write('ERROR', m),
  };
}

module.exports = { createLogger };
