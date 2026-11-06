'use strict';
const fs = require('fs');
const path = require('path');

// Remembered clients so the bill-to field can fill in the rest.
function createClients(dir) {
  const file = path.join(dir, 'clients.json');

  function read() {
    try {
      const items = JSON.parse(fs.readFileSync(file, 'utf8'));
      return Array.isArray(items) ? items : [];
    } catch {
      return [];
    }
  }

  function write(items) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(items, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, file);
    fs.chmodSync(file, 0o600);
  }

  const keyOf = (billTo) => String(billTo).trim().toLowerCase();

  return {
    list: () => read().sort((a, b) => a.billTo.localeCompare(b.billTo)),
    // Keeps the contact details a client already has; only what is given (and not empty) is replaced.
    upsert({ billTo, address, prefix }) {
      const key = keyOf(billTo);
      const old = read().find((c) => c.key === key) || {};
      const rest = read().filter((c) => c.key !== key);
      write([...rest, { email: '', rate: '', terms: '', notes: '', ...old, key, billTo: String(billTo).trim(),
        address: address || old.address || '', prefix: prefix || old.prefix || '' }]);
    },
    // Contact details edited on the Clients page.
    save(billTo, patch) {
      const key = keyOf(billTo);
      const old = read().find((c) => c.key === key);
      if (!old) throw new Error('Client not found');
      const clean = {};
      for (const f of ['address', 'email', 'notes', 'prefix']) if (typeof patch[f] === 'string') clean[f] = patch[f].slice(0, 500);
      for (const f of ['rate', 'terms']) if (typeof patch[f] === 'string') {
        const v = patch[f].trim();
        if (v && !/^\d+(\.\d+)?$/.test(v)) throw new Error(`${f === 'rate' ? 'Rate' : 'Terms'} must be a number`);
        clean[f] = v;
      }
      if (typeof patch.billTo === 'string' && patch.billTo.trim() && keyOf(patch.billTo) !== key) {
        if (read().some((c) => c.key === keyOf(patch.billTo))) throw new Error('A client with that name exists');
        clean.billTo = patch.billTo.trim(); clean.key = keyOf(patch.billTo);
      }
      write(read().map((c) => (c.key === key ? { ...c, ...clean } : c)));
    },
    remove(billTo) {
      write(read().filter((c) => c.key !== keyOf(billTo)));
    },
  };
}

module.exports = { createClients };
