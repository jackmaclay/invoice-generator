'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { watchForUpdate } = require('../src/updates');
const latest = require('../src/latest');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('update watcher fires when the bundle is replaced with the old modified time, and missing hotfix files are ignored', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inv-upd-'));
  const asar = path.join(dir, 'app.asar');
  fs.writeFileSync(asar, 'v1');
  const old = fs.statSync(asar).mtime;
  let fired = 0;
  const stop = watchForUpdate([asar, path.join(dir, 'ui', 'index.html')], () => { fired += 1; }, { intervalMs: 20, stableTicks: 2 });
  await wait(80);
  assert.equal(fired, 0);
  fs.rmSync(asar);
  await wait(50);
  assert.equal(fired, 0);
  fs.writeFileSync(`${asar}.new`, 'v1');
  fs.renameSync(`${asar}.new`, asar);
  fs.utimesSync(asar, old, old);
  await wait(200);
  assert.equal(fired, 1);
  stop();
});

test('latest: only a newer version is reported, and only jdmm.dev links are opened', async () => {
  assert.ok(latest.newer('1.3.0', '1.2.0'));
  assert.ok(latest.newer('1.10.0', '1.9.9'));
  assert.ok(!latest.newer('1.2.0', '1.2.0'));
  assert.ok(!latest.newer('1.1.9', '1.2.0'));
  const reply = (body, ok = true) => async () => ({ ok, json: async () => body });
  assert.deepStrictEqual(await latest.check('1.2.0', { fetch: reply({ version: '1.3.0', url: 'https://jdmm.dev/invoice' }) }), { version: '1.3.0', url: 'https://jdmm.dev/invoice' });
  assert.strictEqual((await latest.check('1.2.0', { fetch: reply({ version: '1.3.0', url: 'https://evil.example/x' }) })).url, 'https://jdmm.dev/invoice');
  assert.strictEqual(await latest.check('1.3.0', { fetch: reply({ version: '1.3.0' }) }), null);
  assert.strictEqual(await latest.check('1.2.0', { fetch: reply({}, false) }), null);
  assert.strictEqual(await latest.check('1.2.0', { fetch: async () => { throw new Error('offline'); } }), null);
  let asked = null;
  await latest.check('1.2.0', { fetch: async (u, opts) => { asked = { u, opts }; return { ok: false }; } });
  assert.strictEqual(asked.u, latest.LATEST_URL);
  assert.strictEqual(asked.opts.credentials, 'omit');
});
