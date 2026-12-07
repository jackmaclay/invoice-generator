'use strict';
// Update notice for downloaded copies: reads https://jdmm.dev/invoice/latest.json, shaped
// { "version": "1.3.0", "url": "https://jdmm.dev/invoice", "notes": "..." }. Plain GET, no cookies, no
// identifiers, no query string. Any failure (offline, bad JSON) returns null.
const LATEST_URL = 'https://jdmm.dev/invoice/latest.json';
const DOWNLOAD_HOST = 'jdmm.dev';

function newer(a, b) {
  const parts = (v) => String(v || '').replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
  const x = parts(a);
  const y = parts(b);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}

// Only a page on jdmm.dev is ever opened, whatever the file says.
const safeUrl = (u) => { try { const p = new URL(u); return p.protocol === 'https:' && p.hostname === DOWNLOAD_HOST ? p.href : null; } catch { return null; } };

async function check(current, { fetch = globalThis.fetch, url = LATEST_URL, timeoutMs = 10000 } = {}) {
  try {
    const res = await fetch(url, { credentials: 'omit', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return null;
    const info = await res.json();
    if (!info || !/^\d+\.\d+\.\d+$/.test(String(info.version)) || !newer(info.version, current)) return null;
    return { version: String(info.version), url: safeUrl(info.url) || `https://${DOWNLOAD_HOST}/invoice` };
  } catch { return null; }
}

module.exports = { LATEST_URL, newer, safeUrl, check };
