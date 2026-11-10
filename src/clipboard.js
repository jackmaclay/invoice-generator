'use strict';

// Electron 45's clipboard takes ClipboardItems and returns a promise; the old write({ html, text }) throws,
// which left Copy email with nothing to paste. HTML and plain text go in one item so Mail gets the card
// and plain-text editors get the text.
async function copyEmail({ html, text }, { clipboard, ClipboardItem }) {
  await clipboard.write([new ClipboardItem({ 'text/html': String(html || ''), 'text/plain': String(text || '') })]);
}

module.exports = { copyEmail };
