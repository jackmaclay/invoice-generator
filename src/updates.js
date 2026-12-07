'use strict';
// Electron's own fs reads app.asar as a folder and caches it, so the stat goes through original-fs when present.
let fs;
try { fs = require('original-fs'); } catch { fs = require('fs'); }

// Watches the files that make up the installed app. When they change and then stay still for a few
// polls (so a half-finished build never triggers it), `onReady` fires once. A rebuild replaces the whole
// .app, and copying it in (Finder, ditto) keeps the old modified times, so the inode and size count too.
// A path missing at the start (the hotfix UI files, usually) is optional; one that existed and goes missing
// means a copy is under way.
function watchForUpdate(paths, onReady, { intervalMs = 4000, stableTicks = 2 } = {}) {
  const stamp = () => paths.map((p) => { try { const s = fs.statSync(p); return `${s.ino}:${s.size}:${s.mtimeMs}`; } catch { return '0'; } }).join(',');
  const base = stamp();
  const had = base.split(',').map((x) => x !== '0');
  const midCopy = (now) => now.split(',').some((x, i) => had[i] && x === '0');
  let last = base;
  let stable = 0;
  let fired = false;
  const timer = setInterval(() => {
    if (fired) return;
    const now = stamp();
    if (now === base || midCopy(now)) { last = now; stable = 0; return; }
    stable = now === last ? stable + 1 : 0;
    last = now;
    if (stable >= stableTicks) { fired = true; clearInterval(timer); onReady(); }
  }, intervalMs);
  timer.unref();
  return () => clearInterval(timer);
}

module.exports = { watchForUpdate };
