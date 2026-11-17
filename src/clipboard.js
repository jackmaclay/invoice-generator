'use strict';

// Copy email puts the plain letter on the clipboard; main then shows the PDF selected in Finder to drag in.
// Two trailing line breaks leave the cursor below the letter, where the PDF is dropped.
// Mail keeps only the file when a paste carries a file and text, so the PDF is not put on the clipboard.
async function copyEmail({ html, text }, { clipboard, ClipboardItem }) {
  await clipboard.write([new ClipboardItem({ 'text/html': String(html || '') + '<br><br>', 'text/plain': String(text || '') + '\n\n' })]);
}

module.exports = { copyEmail };
