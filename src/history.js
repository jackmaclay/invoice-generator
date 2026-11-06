'use strict';
const fs = require('fs');
const path = require('path');

// Past invoices for the sidebar. Holds client names and totals, never bank details.
function createHistory(dir) {
  const file = path.join(dir, 'history.json');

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

  return {
    list: () => read().sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    get: (id) => read().find((item) => item.id === id) || null,
    // Regenerating an invoice overwrites its files, so it replaces its entry.
    add(entry) {
      const key = (item) => item.pdf || item.docx || item.id; // drafts have no file yet
      write([entry, ...read().filter((item) => key(item) !== key(entry))]);
    },
    update(id, patch) {
      write(read().map((item) => (item.id === id ? { ...item, ...patch } : item)));
    },
    remove(id) {
      write(read().filter((item) => item.id !== id));
    },
    clear() {
      write([]);
    },
  };
}

module.exports = { createHistory };
