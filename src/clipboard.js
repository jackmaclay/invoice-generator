'use strict';

// Copy email puts the letter on the clipboard and, on a Mac, the PDF next to it as a second pasteboard item,
// so one paste into Mail gives the text and the attachment. Electron's clipboard.write merges every
// ClipboardItem into one pasteboard item (Mail would take the file or the text, not both), so the Mac path
// writes through AppKit with osascript. Anywhere else, or if that fails, only the text is copied and the
// caller shows the PDF in its folder.
const PASTE_BOTH = `ObjC.import('AppKit');
function run(argv) {
  const pb = $.NSPasteboard.generalPasteboard;
  pb.clearContents;
  const letter = $.NSPasteboardItem.alloc.init;
  letter.setStringForType($(argv[1]), 'public.html');
  letter.setStringForType($(argv[0]), 'public.utf8-plain-text');
  return pb.writeObjects($([letter, $.NSURL.fileURLWithPath($(argv[2]))])) ? 'ok' : 'fail';
}`;

function osascript(execFile, args) {
  return new Promise((resolve) => {
    execFile('osascript', ['-l', 'JavaScript', '-e', PASTE_BOTH, ...args], { timeout: 5000 }, (err, out) => resolve(!err && String(out).trim() === 'ok'));
  });
}

// Returns { attached } when the PDF went on the clipboard with the text.
async function copyEmail({ html, text, pdf }, { clipboard, ClipboardItem, platform = process.platform, execFile, exists = () => false }) {
  const body = { html: String(html || ''), text: String(text || '') };
  if (pdf && platform === 'darwin' && execFile && exists(pdf) && await osascript(execFile, [body.text, body.html, String(pdf)])) return { attached: true };
  await clipboard.write([new ClipboardItem({ 'text/html': body.html, 'text/plain': body.text })]);
  return { attached: false };
}

module.exports = { copyEmail, PASTE_BOTH };
