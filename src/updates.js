'use strict';
const fs = require('fs');

// Watches the files that make up the installed app. When they change and then stay still for a few
// polls (so a half-finished build never triggers it), `onReady` fires once.
function watchForUpdate(paths, onReady, { intervalMs = 4000, stableTicks = 2 } = {}) {
  const stamp = () => paths.map((p) => { try { return fs.statSync(p).mtimeMs; } catch { return 0; } }).join(',');
  const base = stamp();
  let last = base;
  let stable = 0;
  let fired = false;
  const timer = setInterval(() => {
    if (fired) return;
    const now = stamp();
    if (now === base || now.split(',').includes('0')) { last = now; stable = 0; return; }
    stable = now === last ? stable + 1 : 0;
    last = now;
    if (stable >= stableTicks) { fired = true; clearInterval(timer); onReady(); }
  }, intervalMs);
  timer.unref();
  return () => clearInterval(timer);
}

module.exports = { watchForUpdate };
