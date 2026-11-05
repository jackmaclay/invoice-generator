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
    upsert({ billTo, address, prefix }) {
      const key = keyOf(billTo);
      const rest = read().filter((c) => c.key !== key);
      write([...rest, { key, billTo: String(billTo).trim(), address: address || '', prefix: prefix || '' }]);
    },
    remove(billTo) {
      write(read().filter((c) => c.key !== keyOf(billTo)));
    },
  };
}

module.exports = { createClients };
