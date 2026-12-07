'use strict';
const $ = (selector, root = document) => root.querySelector(selector);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = () => iso(new Date());
const currentCurrency = () => (S.currencies || []).find((c) => c.code === S.values.CURRENCY) || { symbol: '£' };
const symbolOf = () => currentCurrency().symbol;
const gbp = (n) => { const d = currentCurrency().decimals === 0 ? 0 : 2; return symbolOf() + n.toLocaleString('en-GB', { minimumFractionDigits: d, maximumFractionDigits: d }); };
const longFromISO = (s) => { const [y, m, d] = s.split('-').map(Number); return `${d} ${MONTHS[m - 1]} ${y}`; };
const isoFromLong = (text) => {
  const m = /^(\d{1,2}) ([A-Za-z]+) (\d{4})$/.exec(String(text).trim());
  return m && MONTHS.includes(m[2]) ? `${m[3]}-${String(MONTHS.indexOf(m[2]) + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}` : '';
};
const dmyFromISO = (s) => { const [y, m, d] = s.split('-'); return `${d}/${m}/${y}`; };
const isoFromDMY = (s) => { const [d, m, y] = s.split('/'); return y ? `${y}-${m}-${d}` : ''; };
const daysBetween = (a, b) => Math.round((new Date(`${b}T12:00:00`) - new Date(`${a}T12:00:00`)) / 86400000);
const addDays = (s, n) => { const d = new Date(`${s}T12:00:00`); d.setDate(d.getDate() + n); return iso(d); };
const tail = (v) => (v ? '••••' + String(v).slice(-2) : '');
const hides = (key) => String(S.values.FORM_HIDE || '').split(',').includes(key);
const company = (billTo) => String(billTo).split(',').pop().trim();
const pm = (pence) => (pence < 0 ? '-' : '') + gbp(Math.abs(pence) / 100);
// Interface text comes from the main process (src/i18n.js) with English filling any gap.
const t = (key, vars) => String((S.strings && S.strings[key]) ?? key).replace(/\{(\w+)\}/g, (m, k) => (vars && vars[k] !== undefined ? vars[k] : m));
// Stored dates are English long dates; this only changes how they are shown.
const shownLong = (text) => {
  const m = /^(\d{1,2}) ([A-Za-z]+) (\d{4})$/.exec(String(text || '').trim());
  return m && MONTHS.includes(m[2]) ? t('date_fmt', { d: Number(m[1]), m: t(`month_${MONTHS.indexOf(m[2]) + 1}`), y: m[3] }) : text;
};
const kindWord = (k) => t(`k_${k}`);
const statusLabel = (s) => (['draft', 'sent', 'paid'].includes(s) ? t(`st_${s}`) : STATUS_TAG[s] ? t(STATUS_TAG[s][0]) : s);
const STATUS_TAG = { part: ['tag_part', 'blue'], void: ['tag_void', ''], credit: ['tag_credit', ''], credited: ['tag_credited', ''], receipt: ['tag_receipt', ''], converted: ['tag_converted', ''], overdue: ['tag_overdue', 'red'], paid: ['tag_paid', 'green'], sent: ['tag_sent', 'orange'] };
// Payment methods are stored in English; only the label is translated.
const METHODS = [['Bank transfer', 'm_bank'], ['Cash', 'm_cash'], ['Card', 'm_card'], ['Cheque', 'm_cheque'], ['Other', 'm_other']];
// Hover text for a status dot: what it means for this document, with the figures.
function statusTip(e) {
  const s = e.effective || e.status || 'draft';
  const by = e.dueISO ? t('tip_by', { date: shownLong(longFromISO(e.dueISO)) }) : '';
  const days = t(e.overdueDays === 1 ? 'days_one' : 'days_n', { n: e.overdueDays });
  if (s === 'overdue') return t('tip_overdue', { days, balance: e.balanceText });
  if (s === 'part') return t('tip_part', { paid: e.paidText, balance: e.balanceText, by });
  if (s === 'sent') return e.kind === 'quote' ? t('tip_quote_sent') : t('tip_sent', { balance: e.balanceText, by });
  if (s === 'paid') return e.overpaid > 0 ? t('tip_overpaid', { amount: e.overpaidText }) : t('tip_paid');
  if (s === 'credited') return t('tip_credited');
  if (s === 'void') return t('tip_void');
  if (s === 'credit') return t('tip_credit');
  if (s === 'receipt') return t('tip_receipt', { number: (e.data && e.data.receipt_for) || '' });
  if (s === 'converted') return e.convertedTo ? t('tip_converted_to', { number: e.convertedTo }) : t('tip_converted');
  return t('tip_draft');
}
// Copy email copies the text and, when there is a PDF, shows it in its folder.
const copiedKey = (r) => (r.revealed ? 'copied_shown' : 'copied_subject');
// A receipt whose invoice's payments have changed since it was made, or the invoice that has one.
const staleMark = (e) => (e.receiptStale ? `<i class="dot stale" title="${esc(e.kind === 'receipt' ? t('tip_stale') : t('tip_stale_inv', { number: e.receipt }))}">!</i>` : '');
// A sheet in the macOS style: grey Cancel, red or blue action, optional tickbox. Enter picks the safe button for a destructive action.
function confirmDialog({ title, text = '', confirm = t('ok'), cancel = t('cancel'), danger = false, checkbox = '' }) {
  return new Promise((resolve) => {
    const box = $('#modal');
    box.innerHTML = `<div class="sheet" role="alertdialog" aria-modal="true" aria-labelledby="m-title"><h2 id="m-title">${esc(title)}</h2>${text ? `<p>${esc(text)}</p>` : ''}
      ${checkbox ? `<label class="chk"><input type="checkbox" id="m-chk"><span>${esc(checkbox)}</span></label>` : ''}
      <div class="actions"><button class="btn" id="m-cancel">${esc(cancel)}</button><button class="btn ${danger ? 'red' : 'primary'}" id="m-ok">${esc(confirm)}</button></div></div>`;
    box.hidden = false;
    const finish = (ok) => {
      const checked = !!($('#m-chk') && $('#m-chk').checked);
      box.hidden = true; box.innerHTML = '';
      document.removeEventListener('keydown', onKey);
      resolve({ ok, checked });
    };
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); finish(false); }
      if (e.key === 'Enter' && document.activeElement && document.activeElement.type !== 'checkbox') { e.preventDefault(); finish(!danger); }
    };
    document.addEventListener('keydown', onKey);
    $('#m-cancel').onclick = () => finish(false);
    $('#m-ok').onclick = () => finish(true);
    box.onmousedown = (e) => { if (e.target === box) finish(false); };
    (danger ? $('#m-cancel') : $('#m-ok')).focus();
  });
}
const shake = (el) => { if (!el) return; el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); };
const clientFor = (billTo) => S.clients.find((c) => c.billTo.toLowerCase() === String(billTo || '').trim().toLowerCase()) || null;
const prefixFor = (kind, base) => (kind === 'quote' ? 'Q' : kind === 'credit' ? 'CN' : '') + base;

// Windows and Linux have no glass sidebar or Quick Look, and Finder is called something else.
const OS = api.platform === 'darwin' ? 'mac' : 'other';
document.documentElement.dataset.os = OS;

const FORM = { kind: 'invoice', fromQuote: null, hide: new Set() };
const S = { period: null, view: 'new', id: null, values: {}, keepHistory: true, history: [], clients: [], emails: {}, ephemeral: null, nextTouched: false };

const GROUPS = [
  ['g_you', ['NAME', 'ADDRESS', 'EMAIL', 'PHONE']],
  ['g_tax', ['VAT_NUMBER', 'VAT_NOTE']],
  ['g_payment', ['ACCOUNT_NAME', 'ACCOUNT_NUMBER', 'SORT_CODE', 'PAYMENT_TERMS_DAYS', 'DEFAULT_RATE']],
  ['g_wording', ['CLOSING_NOTE']],
];
const hint = (k) => ({ PAYMENT_TERMS_DAYS: '14', DEFAULT_RATE: '20' }[k] ?? (S.strings && S.strings[`h_${k}`]) ?? '');

// ---------- the invoice, drawn like the Word template ----------
// ---------- sidebar ----------
const find = (id) => S.history.find((e) => e.id === id) || (S.ephemeral && S.ephemeral.id === id ? S.ephemeral : null);

function applyStatic() {
  document.documentElement.lang = S.lang || 'en';
  document.querySelectorAll('[data-t]').forEach((el) => { el.textContent = t(el.dataset.t); });
  $('#toast-x').setAttribute('aria-label', t('dismiss'));
  $('#toast-x').title = t('dismiss');
  $('#nav-settings').title = t('settings');
}

function renderSide() {
  applyStatic();
  for (const v of ['new', 'overview', 'overdue', 'expenses', 'clients', 'recurring', 'settings']) $(`#nav-${v}`).classList.toggle('on', S.view === v);
  const late = S.history.filter((e) => e.effective === 'overdue').length;
  const review = S.history.filter((e) => e.recurringId && !e.pdf && !e.voided).length;
  for (const [id, n, key] of [['#b-overdue', late, 'badge_overdue'], ['#b-recurring', review, 'badge_review']]) {
    $(id).hidden = !n; $(id).textContent = n; $(id).title = t(n === 1 ? `${key}_one` : `${key}_n`, { n });
  }
  const who = (S.values.NAME || '').trim();
  $('#who').textContent = who || t('settings');
  $('#av').textContent = (who[0] || 'S').toUpperCase();
  $('#hist-label').hidden = !S.keepHistory;
  const box = $('#history');
  if (!S.keepHistory) { box.innerHTML = ''; return; }
  if (!S.history.length) { box.innerHTML = `<div class="empty-h">${t('no_invoices')}</div>`; return; }
  const groups = new Map();
  for (const e of S.history) {
    const key = company(e.billTo);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(e);
  }
  // A receipt or credit note sits under the invoice it belongs to, joined by a small tree line.
  const parentOf = (e) => (e.data && ((e.kind === 'receipt' && e.data.receipt_for) || (e.kind === 'credit' && e.data.credit_for))) || '';
  const invoices = new Set(S.history.filter((e) => (e.kind || 'invoice') === 'invoice').map((e) => e.number));
  const kids = new Map();
  for (const e of S.history) { const p = parentOf(e); if (p && invoices.has(p)) { if (!kids.has(p)) kids.set(p, []); kids.get(p).push(e); } }
  const nested = (e) => { const p = parentOf(e); return !!p && invoices.has(p); };
  const withKids = (e) => [[e, '']].concat((kids.get(e.number) || []).map((k, i, all) => [k, i === all.length - 1 ? ' child last' : ' child']));
  box.innerHTML = [...groups].filter(([, items]) => items.some((e) => !nested(e))).map(([name, items]) => `<div class="group-h">${esc(name)}</div>` + items.filter((e) => !nested(e)).flatMap(withKids).map(([e, cls]) =>
    `<button class="row${cls}${S.view === 'detail' && S.id === e.id ? ' on' : ''}" data-id="${esc(e.id)}"><span class="rn${e.voided ? ' void' : ''}">${esc(e.number)}</span>`
    + `<span class="rp${e.voided ? ' void' : ''}" title="${esc(statusTip(e))}">${e.effective && e.effective !== 'draft' ? `<i class="dot ${e.effective}"></i>` : ''}${staleMark(e)}${esc(e.total)}</span></button>`).join('')).join('');
  box.querySelectorAll('.row').forEach((b) => { b.onclick = () => go('detail', b.dataset.id); });
}

async function reload() {
  const [cfg, hist] = await Promise.all([api.getConfig(), api.history()]);
  if (cfg.ok) {
    S.values = Object.fromEntries(cfg.fields.map((f) => [f.key, f.value]));
    S.fields = cfg.fields;
    S.keepHistory = cfg.keepHistory;
    S.currencies = cfg.currencies;
    S.accents = cfg.accents;
    S.fonts = cfg.fonts;
    S.logo = cfg.logo;
    S.strings = cfg.strings;
    S.lang = cfg.lang;
    S.langs = cfg.langs;
    S.styles = cfg.styles;
    S.plainStyles = cfg.plainStyles;
    S.textSizes = cfg.textSizes;
    S.folder = cfg.folder;
    S.folderFixed = cfg.folderFixed;
    S.folderShown = cfg.folderShown;
    showFolderBanner(cfg.folderMissing);
    S.version = cfg.version;
  }
  if (hist.ok) { S.history = hist.items; S.clients = hist.clients; }
}

// Back and forward through the pages and documents viewed, like a browser. A form opened from a document
// (Edit, Duplicate, Issue credit note) is a detour: Back returns to the document it came from.
const NAV = { stack: [], i: -1, stepping: false, inGo: false, detour: false };
function paintNav() {
  $('#nav-back').disabled = !(NAV.detour ? NAV.i >= 0 : NAV.i > 0);
  $('#nav-fwd').disabled = NAV.detour || NAV.i >= NAV.stack.length - 1;
  $('#nav-back').title = t('nav_back'); $('#nav-fwd').title = t('nav_fwd');
}
function step(dir) {
  const target = NAV.detour && dir < 0 ? NAV.i : NAV.i + dir;
  const to = NAV.stack[target];
  if (!to) return;
  NAV.i = target;
  NAV.stepping = true;
  try { go(to.view, to.id); } finally { NAV.stepping = false; }
}
$('#nav-back').onclick = () => step(-1);
$('#nav-fwd').onclick = () => step(1);
document.addEventListener('keydown', (e) => {
  if (!(e.metaKey || e.ctrlKey) || e.altKey || !['[', ']'].includes(e.key)) return;
  e.preventDefault();
  step(e.key === '[' ? -1 : 1);
});

function go(view, id = null) {
  if (S.flush) { S.flush(); S.flush = null; }
  if (!NAV.stepping) {
    const here = NAV.stack[NAV.i];
    if (!here || here.view !== view || here.id !== id) { NAV.stack = NAV.stack.slice(0, NAV.i + 1).concat({ view, id }).slice(-50); NAV.i = NAV.stack.length - 1; }
  }
  NAV.detour = false;
  NAV.inGo = true;
  clearTimeout(PV.timer); PV.seq += 1; PV.zoom = 1;
  S.collect = null;
  S.view = view;
  S.id = id;
  renderSide();
  if (view === 'new') viewNew();
  else if (view === 'settings') viewSettings();
  else if (view === 'reminder') viewReminder(id);
  else if (PAGES[view]) PAGES[view]();
  else viewDetail(find(id));
  NAV.inGo = false;
  paintNav();
}

// ---------- preview: the exact HTML the PDF is printed from ----------
const PV = { seq: 0, timer: null, zoom: 1, fill: false };
const PAGE_W = 794; // A4 at 96 dpi
const PAGE_H = 1123;
const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];

// The page is sized to fit the space available (width and height); zoom multiplies that.
function fitPreview() {
  const box = $('#preview');
  const stage = box && box.querySelector('.pvbox');
  const frame = stage && stage.querySelector('.pvframe');
  if (!frame) return;
  const view = $('#view');
  const tools = box.querySelector('.pvtools');
  const full = box.classList.contains('full');
  const availH = full ? box.clientHeight - (tools ? tools.offsetHeight + 6 : 0) - 32 : Math.max(240, view.clientHeight - (tools ? tools.offsetHeight + 6 : 0) - 58);
  const pageH = Math.max(PAGE_H, frame.dataset.h ? Number(frame.dataset.h) : PAGE_H);
  const fit = Math.min(stage.clientWidth / PAGE_W, availH / PAGE_H);
  const s = (PV.fill ? stage.clientWidth / PAGE_W : fit) * PV.zoom;
  stage.style.height = `${Math.min(availH, Math.ceil(pageH * s))}px`;
  frame.style.width = `${PAGE_W * s}px`;
  frame.style.height = `${pageH * s}px`;
  const iframe = frame.querySelector('iframe');
  if (iframe) { iframe.style.transform = `scale(${s})`; iframe.style.height = `${pageH}px`; }
  const label = box.querySelector('.pvzoom');
  if (label) {
    label.textContent = PV.zoom === 1 ? (PV.fill ? t('pv_fill') : t('pv_fit')) : `${Math.round(PV.zoom * 100)}%`;
    label.title = PV.zoom !== 1 ? t('pv_back') : PV.fill ? t('pv_filling') : t('pv_fitting');
  }
}
window.addEventListener('resize', fitPreview);

function setZoom(z) {
  PV.zoom = Math.min(3, Math.max(0.5, z));
  fitPreview();
}
function stepZoom(dir) {
  const next = dir > 0 ? ZOOMS.find((z) => z > PV.zoom + 0.01) : [...ZOOMS].reverse().find((z) => z < PV.zoom - 0.01);
  if (next) setZoom(next);
}

// Pinch (ctrl + wheel) zooms around the pointer; plain wheel and two-finger drags pan.
function wheelOn(box, e, x, y, inFrame = false) {
  const pb = box.querySelector('.pvbox');
  if (!pb) return;
  if (!e.ctrlKey) {
    const can = pb.scrollWidth > pb.clientWidth + 1 || pb.scrollHeight > pb.clientHeight + 1;
    if (can) { e.preventDefault(); pb.scrollLeft += e.deltaX; pb.scrollTop += e.deltaY; }
    else if (inFrame) $('#view').scrollTop += e.deltaY;
    return;
  }
  e.preventDefault();
  const r = pb.getBoundingClientRect();
  const px = x - r.left, py = y - r.top, old = PV.zoom;
  const fx = (pb.scrollLeft + px) / (pb.scrollWidth || 1), fy = (pb.scrollTop + py) / (pb.scrollHeight || 1);
  setZoom(PV.zoom * Math.exp(-e.deltaY * 0.01));
  if (PV.zoom !== old) { pb.scrollLeft = fx * pb.scrollWidth - px; pb.scrollTop = fy * pb.scrollHeight - py; }
}

function stage(box) {
  if (!box.querySelector('.pvbox')) {
    box.innerHTML = `<div class="pvtools"><button class="pvb pvx" data-z="close" title="${esc(t('pv_close'))}" aria-label="${esc(t('pv_close'))}">×</button><button class="pvb" data-z="out" title="${esc(t('pv_out'))}">−</button><button class="pvb pvzoom" data-z="fit" title="${esc(t('pv_fit_title'))}">${t('pv_fit')}</button><button class="pvb" data-z="in" title="${esc(t('pv_in'))}">+</button><button class="pvb" data-z="full" title="${esc(t('pv_full'))}" aria-label="${esc(t('pv_full'))}"><svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M7.5 1.5h3v3M10.5 1.5L7 5M4.5 10.5h-3v-3M1.5 10.5L5 7"/></svg></button></div>
      <div class="pvbox"><div class="pvframe"></div></div>`;
    box.querySelector('[data-z=out]').onclick = () => stepZoom(-1);
    box.querySelector('[data-z=in]').onclick = () => stepZoom(1);
    box.querySelector('[data-z=fit]').onclick = () => { if (PV.zoom === 1) PV.fill = !PV.fill; setZoom(1); };
    const toggleFull = (on) => { box.classList.toggle('full', on); PV.zoom = 1; fitPreview(); };
    box.querySelector('[data-z=full]').onclick = () => toggleFull(true);
    box.querySelector('[data-z=close]').onclick = () => toggleFull(false);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && box.classList.contains('full')) toggleFull(false); });
    box.querySelector('.pvbox').addEventListener('wheel', (e) => wheelOn(box, e, e.clientX, e.clientY), { passive: false });
  }
  return box.querySelector('.pvframe');
}

function showHTML(box, html) {
  const frame = stage(box);
  let iframe = frame.querySelector('iframe');
  if (!iframe) {
    frame.innerHTML = `<iframe sandbox="allow-same-origin" title="${esc(t('pv_frame'))}"></iframe>`;
    iframe = frame.querySelector('iframe');
    iframe.addEventListener('load', () => {
      const doc = iframe.contentDocument;
      if (doc) doc.addEventListener('wheel', (e) => { const r = iframe.getBoundingClientRect(); const k = r.width / PAGE_W; wheelOn(box, e, r.left + e.clientX * k, r.top + e.clientY * k, true); }, { passive: false });
      frame.dataset.h = String(Math.max(PAGE_H, doc ? doc.documentElement.scrollHeight : 0));
      fitPreview();
    });
  }
  iframe.srcdoc = html;
  fitPreview();
}
function showImage(box, src) {
  const frame = stage(box);
  frame.dataset.h = String(PAGE_H);
  frame.innerHTML = `<img class="pvimg" src="${src}" alt="Invoice preview">`;
  fitPreview();
}
function requestPreview(build, delay) {
  clearTimeout(PV.timer);
  PV.timer = setTimeout(async () => {
    const seq = ++PV.seq;
    const r = await build();
    const box = $('#preview');
    if (seq !== PV.seq || !box) return;
    if (r.ok && r.html) showHTML(box, r.html);
    else if (r.ok && r.image) showImage(box, r.image);
    else if (!r.ok) box.innerHTML = `<div class="pvempty">Preview unavailable: ${esc(r.error)}</div>`;
  }, delay);
}

// ---------- new invoice ----------
// Lines reorder by dragging the grip, or with Option (Alt off the Mac) + up/down while the grip is focused.
function wireGrip(row) {
  const grip = row.querySelector('.grip');
  grip.addEventListener('mousedown', () => {
    row.draggable = true;
    // A release anywhere, not only on the grip, stops the row being draggable (or its inputs can't select text).
    document.addEventListener('mouseup', () => { if (!S.drag) row.draggable = false; }, { once: true });
  });
  row.addEventListener('dragstart', (e) => { S.drag = row; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', 'line'); row.classList.add('moving'); });
  row.addEventListener('dragend', () => { row.draggable = false; row.classList.remove('moving'); S.drag = null; refresh(); });
  grip.addEventListener('keydown', (e) => {
    if (!e.altKey || !['ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    const other = e.key === 'ArrowUp' ? row.previousElementSibling : row.nextElementSibling;
    if (!other) return;
    other.parentNode.insertBefore(row, e.key === 'ArrowUp' ? other : other.nextSibling);
    grip.focus();
    refresh();
  });
}
function wireLineDrop(box) {
  box.addEventListener('dragover', (e) => {
    if (!S.drag) return;
    e.preventDefault();
    const over = e.target.closest('.line');
    if (!over || over === S.drag) return;
    const r = over.getBoundingClientRect();
    box.insertBefore(S.drag, e.clientY < r.top + r.height / 2 ? over : over.nextSibling);
  });
  box.addEventListener('drop', (e) => { if (S.drag) e.preventDefault(); });
}

// ---------- new invoice, quote or credit note ----------
const defaultRate = () => {
  const bill = document.getElementById('f-bill');
  const c = bill ? clientFor(bill.value) : null;
  return (c && c.rate) || S.values.DEFAULT_RATE || '';
};
function lineRow(v = {}, after = null) {
  const row = document.createElement('div');
  row.className = 'line';
  row.innerHTML = `<button class="ico grip" title="${esc(t('reorder', { key: OS === 'mac' ? 'Option' : 'Alt' }))}" aria-label="${esc(t('reorder_label'))}">⠿</button>
    <input data-k="description" placeholder="${esc(t('description'))}"><input type="date" data-k="date">
    <input data-k="hours" inputmode="decimal" placeholder="${esc(t('hrs'))}"><input data-k="rate" inputmode="decimal" placeholder="${esc(t('rate'))}">
    <button class="ico dup" title="${esc(t('dup_line'))}">⧉</button><button class="ico del" title="${esc(t('remove_line'))}">×</button>`;
  const set = (k, val) => { row.querySelector(`[data-k=${k}]`).value = val; };
  set('date', v.date || today()); set('description', v.description || ''); set('hours', v.hours || ''); set('rate', v.rate ?? defaultRate());
  const dup = row.querySelector('.dup');
  const del = row.querySelector('.del');
  wireGrip(row);
  dup.onclick = () => {
    const get = (k) => row.querySelector(`[data-k=${k}]`).value;
    $('#lines').insertBefore(lineRow({ date: addDays(get('date'), 1), description: get('description'), hours: get('hours'), rate: get('rate') }), row.nextSibling);
    refresh();
  };
  del.onclick = () => { row.remove(); refresh(); };
  row.addEventListener('input', refresh);
  return row;
}

function readForm() {
  return {
    number: $('#f-number').value.trim(), dateISO: $('#f-date').value, billTo: $('#f-bill').value.trim(),
    address: $('#f-addr').value.trim(), project: $('#f-project').value.trim(), hide: [...FORM.hide].sort().join(','),
    kind: FORM.kind, creditFor: ($('#f-credit') || { value: '' }).value.trim(),
    lines: [...$('#lines').children].map((r) => {
      const g = (k) => r.querySelector(`[data-k=${k}]`).value.trim();
      return { date: g('date') ? dmyFromISO(g('date')) : '', iso: g('date'), description: g('description'), hours: g('hours'), rate: g('rate') };
    }),
  };
}

// The unfinished invoice survives relaunches and rebuilds. Cleared once it is generated.
const DRAFT_KEY = 'invoice-draft';
function saveDraft(f) {
  try {
    const empty = !f.billTo && !f.address && !f.project && f.lines.every((l) => !l.description && !l.hours);
    if (empty) localStorage.removeItem(DRAFT_KEY);
    else localStorage.setItem(DRAFT_KEY, JSON.stringify({ kind: f.kind, hide: f.hide, creditFor: f.creditFor, number: f.number, date: f.dateISO, billTo: f.billTo, address: f.address, project: f.project, lines: f.lines.map((l) => ({ date: l.iso, description: l.description, hours: l.hours, rate: l.rate })) }));
  } catch (e) { console.warn(`draft not saved: ${e.message}`); }
}
function loadDraft() {
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
    return d && Array.isArray(d.lines) && d.lines.length ? d : null;
  } catch { return null; }
}
const clearDraft = () => { try { localStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ } };

function bodyFrom(f) {
  const credit = f.kind === 'credit';
  // A credit note is typed with positive numbers and stored as a negative amount.
  const rateOf = (r) => (credit && r !== '' && Number.isFinite(parseFloat(r)) ? String(-Math.abs(parseFloat(r))) : r);
  const body = {
    kind: f.kind, number: f.number, date: f.dateISO ? longFromISO(f.dateISO) : '', bill_to: f.billTo, hide: f.hide,
    // An unticked field keeps its text in the form (so ticking it again brings it back) but is not sent.
    bill_to_address: FORM.hide.has('address') ? '' : f.address, project: FORM.hide.has('project') ? '' : f.project,
    lines: f.lines.filter((l) => l.description || l.hours).map(({ date, description, hours, rate }) => ({ date, description, hours, rate: rateOf(rate) })),
  };
  if (credit && f.creditFor) body.credit_for = f.creditFor;
  const c = clientFor(f.billTo);
  if (c && c.terms) body.terms = c.terms;
  return body;
}

function refresh() {
  const f = readForm();
  if (S.view === 'new' && !S.editId) saveDraft(f);
  const used = f.lines.filter((l) => l.description || l.hours);
  const hours = used.reduce((a, l) => a + (parseFloat(l.hours) || 0), 0);
  const sign = f.kind === 'credit' ? -1 : 1;
  const total = sign * used.reduce((a, l) => a + (parseFloat(l.hours) || 0) * (parseFloat(l.rate) || 0), 0);
  $('#tot').textContent = pm(Math.round(total * 100));
  const c = clientFor(f.billTo);
  const terms = (c && c.terms) || S.values.PAYMENT_TERMS_DAYS;
  const when = f.kind === 'invoice' ? (terms && f.dateISO ? ` · ${t('due_on', { date: shownLong(longFromISO(addDays(f.dateISO, Number(terms)))) })}` : '')
    : f.kind === 'quote' && f.dateISO ? ` · ${t('valid_until_on', { date: shownLong(longFromISO(addDays(f.dateISO, 30))) })}` : '';
  $('#sub').textContent = `${t('hours_n', { n: hours.toFixed(1) })}${when}`;
  $('#warn').hidden = !f.lines.some((l) => l.iso && f.dateISO && l.iso > f.dateISO);
  requestPreview(() => api.previewHtml({ data: bodyFrom(f) }), 80);
}

async function suggestNumber() {
  const bill = $('#f-bill').value.trim();
  if (!bill) return;
  const known = clientFor(bill);
  if (known && !$('#f-addr').value.trim()) { $('#f-addr').value = known.address; }
  if (known && known.rate) {
    document.querySelectorAll('#lines [data-k=rate]').forEach((el) => { if (!el.value || el.value === String(S.values.DEFAULT_RATE)) el.value = known.rate; });
  }
  refresh();
  if (S.nextTouched) return;
  const name = company(bill);
  const words = name.split(/\s+/);
  const base = known && known.prefix ? known.prefix : (words.length > 1 ? words.map((w) => w[0]).join('') : name.slice(0, 3)).toUpperCase();
  const res = await api.nextNumber(prefixFor(FORM.kind, base));
  if (res.ok) { $('#f-number').value = res.number; refresh(); }
}

function viewNew(prefill = null, editId = null) {
  S.editId = editId;
  if (!NAV.inGo) { NAV.detour = true; paintNav(); }
  const draft = prefill ? null : loadDraft();
  FORM.kind = (prefill && prefill.kind) || (draft && draft.kind) || 'invoice';
  FORM.fromQuote = (prefill && prefill.fromQuote) || null;
  // Address and project can be left off this document only; the Settings switch is the starting point.
  const own = (prefill && prefill.hide !== undefined && prefill.hide !== null) ? prefill.hide : draft && typeof draft.hide === 'string' ? draft.hide : null;
  FORM.hide = new Set(String(own !== null ? own : (S.values.FORM_HIDE || '')).split(',').filter(Boolean));
  const titleNow = () => { $('#title').textContent = t(`title_${editId ? 'edit' : 'new'}_${FORM.kind}`); };
  S.nextTouched = !!((prefill && prefill.number) || (draft && draft.number));
  $('#view').innerHTML = `<div class="cols"><div class="form">
    <p class="cap">${t('client')}</p><div class="g">
      <div class="fr"><label>${t('name')}</label><input id="f-name" placeholder="${esc(t('name_ph'))}" autocomplete="off"><div class="suggest" id="f-sug" hidden></div></div>
      <div class="fr"><label>${t('company')}</label><input id="f-co" placeholder="${esc(t('company_ph'))}" autocomplete="off"><input id="f-bill" type="hidden"></div>
      <div class="fr" data-show="address"><label class="ticklbl"><input type="checkbox" class="tick" title="${esc(t('tick_show'))}" aria-label="${esc(t('tick_show'))}">${t('address')}</label><textarea id="f-addr" placeholder="${esc(t('optional'))}"></textarea></div>
      <div class="fr" data-show="project"><label class="ticklbl"><input type="checkbox" class="tick" title="${esc(t('tick_show'))}" aria-label="${esc(t('tick_show'))}">${t('project')}</label><input id="f-project" placeholder="${esc(t('project_ph'))}"></div></div>
    <p class="cap">${t('g_document')}</p><div class="g">
      <div class="fr"><label>${t('type')}</label><select id="f-kind">${['invoice', 'quote', 'credit'].map((k) => `<option value="${k}">${kindWord(k)}</option>`).join('')}</select></div>
      <div class="fr" id="f-credit-row" hidden><label>${t('credit_for_invoice')}</label><input id="f-credit" list="invnums" placeholder="${esc(t('optional'))}" autocomplete="off"></div>
      <div class="fr"><label>${t('number')}</label><input id="f-number"></div>
      <div class="fr"><label>${t('date')}</label><input id="f-date" type="date"></div></div>
    <p class="cap">${t('work')}</p><div class="g" id="lines"></div>
    <button class="link" id="add">${t('add_line')}</button>
    <div class="warn" id="warn" hidden>${t('warn_dates')}</div>
    <div class="bar"><button class="btn primary" id="go">${t('save')}</button><span class="note" id="msg"></span>
      <div class="tot"><div class="note" id="sub"></div><b id="tot"></b></div></div>
  </div><div class="preview" id="preview"></div></div>
  <datalist id="invnums">${S.history.filter((e) => (e.kind || 'invoice') === 'invoice').map((e) => `<option value="${esc(e.number)}">`).join('')}</datalist>
  <datalist id="clients">${S.clients.map((c) => `<option value="${esc(c.billTo)}">`).join('')}</datalist>`;
  const paintShow = () => document.querySelectorAll('[data-show]').forEach((row) => {
    const on = !FORM.hide.has(row.dataset.show);
    row.querySelector('.tick').checked = on;
    row.classList.toggle('off', !on);
    row.querySelector('textarea, input:not(.tick)').disabled = !on;
  });
  document.querySelectorAll('[data-show] .tick').forEach((box) => {
    box.onchange = () => { const k = box.closest('[data-show]').dataset.show; if (box.checked) FORM.hide.delete(k); else FORM.hide.add(k); paintShow(); refresh(); };
  });
  paintShow();
  $('#f-date').value = today();
  const paintKind = () => {
    $('#f-kind').value = FORM.kind;
    $('#f-credit-row').hidden = FORM.kind !== 'credit';
    titleNow();
  };
  $('#f-kind').onchange = () => { FORM.kind = $('#f-kind').value; paintKind(); if (!S.nextTouched) suggestNumber(); refresh(); };
  const setBill = (b) => { const [n, c] = splitName(b); $('#f-name').value = n; $('#f-co').value = c; $('#f-bill').value = joinName(n, c); };
  if (prefill) {
    setBill(prefill.billTo); $('#f-addr').value = prefill.address; $('#f-project').value = prefill.project; $('#f-number').value = prefill.number || '';
    if (prefill.dateISO) $('#f-date').value = prefill.dateISO;
    if (prefill.creditFor) $('#f-credit').value = prefill.creditFor;
    prefill.lines.forEach((l) => $('#lines').appendChild(lineRow(l)));
  } else if (draft) {
    setBill(draft.billTo || ''); $('#f-addr').value = draft.address || ''; $('#f-project').value = draft.project || ''; $('#f-number').value = draft.number || '';
    if (draft.date) $('#f-date').value = draft.date;
    if (draft.creditFor) $('#f-credit').value = draft.creditFor;
    draft.lines.forEach((l) => $('#lines').appendChild(lineRow(l)));
  } else {
    $('#lines').appendChild(lineRow());
  }
  wireLineDrop($('#lines'));
  paintKind();
  $('#add').onclick = () => { $('#lines').appendChild(lineRow()); refresh(); };
  const syncBill = () => { $('#f-bill').value = joinName($('#f-name').value, $('#f-co').value); };
  $('#f-name').addEventListener('change', () => {
    const hit = S.clients.find((c) => c.billTo.toLowerCase() === $('#f-name').value.trim().toLowerCase());
    if (hit) setBill(hit.billTo);
  });
  const sug = $('#f-sug');
  const showSug = () => {
    const q = $('#f-name').value.trim().toLowerCase();
    const hits = S.clients.filter((c) => c.billTo.toLowerCase().includes(q) && c.billTo.toLowerCase() !== q).slice(0, 6);
    sug.innerHTML = hits.map((c, i) => `<button type="button" data-i="${i}">${esc(c.billTo)}</button>`).join('');
    sug.hidden = !hits.length;
    sug.querySelectorAll('button').forEach((b) => { b.onmousedown = (e) => { e.preventDefault(); setBill(hits[Number(b.dataset.i)].billTo); sug.hidden = true; $('#f-bill').dispatchEvent(new Event('change')); refresh(); }; });
  };
  $('#f-name').addEventListener('focus', showSug); $('#f-name').addEventListener('input', showSug);
  $('#f-name').addEventListener('blur', () => { sug.hidden = true; });
  $('#f-name').addEventListener('input', syncBill); $('#f-co').addEventListener('input', syncBill);
  $('#f-name').addEventListener('change', () => { syncBill(); $('#f-bill').dispatchEvent(new Event('change')); });
  $('#f-co').addEventListener('change', () => { syncBill(); $('#f-bill').dispatchEvent(new Event('change')); });
  $('#f-bill').addEventListener('change', suggestNumber);
  $('#f-number').addEventListener('input', () => { S.nextTouched = true; });
  $('#view').querySelector('.form').addEventListener('input', refresh);
  $('#go').onclick = generate;
  refresh();
  if (prefill && !prefill.number) suggestNumber();
}

async function generate() {
  const f = readForm();
  const body = { ...bodyFrom(f), editId: S.editId || undefined, fromQuote: FORM.fromQuote || undefined };
  const msg = $('#msg');
  msg.className = 'note'; msg.textContent = t('generating');
  $('#go').disabled = true;
  const res = await api.generate(body);
  $('#go').disabled = false;
  if (!res.ok) { msg.className = 'note err'; msg.textContent = res.error; return; }
  if (!body.editId) clearDraft();
  delete S.emails[body.editId];
  S.emails[res.entry.id] = res.email;
  S.ephemeral = res.entry;
  await reload();
  go('detail', res.entry.id);
}

// ---------- past invoice, quote or credit note ----------
const nextMonthISO = (s) => { const [y, m, d] = s.split('-').map(Number); return iso(new Date(y, m, Math.min(d, new Date(y, m + 1, 0).getDate()), 12)); };
const linesBack = (d, abs = false) => d.lines.map((l) => ({
  date: isoFromDMY(l.date) || today(), description: l.description, hours: l.hours,
  rate: abs && l.rate !== '' && l.rate != null ? String(Math.abs(parseFloat(l.rate))) : l.rate,
}));

function viewDetail(entry) {
  if (!entry) { go('new'); return; }
  const kind = entry.kind || 'invoice';
  const d = entry.data;
  const stored = S.history.some((e) => e.id === entry.id);
  const status = entry.effective || entry.status || 'draft';
  const client = clientFor(entry.billTo);
  const tag = STATUS_TAG[status];
  $('#title').textContent = entry.number;
  const hasPays = (entry.payments || []).length > 0;
  const statusText = status === 'draft' ? t('tip_draft') : status === 'overdue' ? t('st_overdue_days', { days: t(entry.overdueDays === 1 ? 'days_one' : 'days_n', { n: entry.overdueDays }) })
    : status === 'paid' && entry.overpaid > 0 ? t('st_overpaid', { amount: entry.overpaidText }) : tag ? t(tag[0]) : status === 'paid' ? t('st_paid') : t('st_sent');
  let actions = '';
  if (stored && !entry.voided && kind === 'quote' && !entry.convertedTo) actions = entry.status === 'sent' ? `<button class="btn wide" id="unsent">${t('unmark_sent')}</button>` : `<button class="btn primary wide" id="mark">${t('doc_mark_sent')}</button>`;
  if (stored && !entry.voided && kind === 'invoice') {
    if (status === 'draft') actions = `<button class="btn primary wide" id="mark">${t('doc_mark_sent')}</button>`;
    else if (status === 'paid') actions = hasPays ? `<button class="btn wide" id="undo">${t('undo_payment')}</button>` : '';
    else if (!['void', 'credit', 'credited', 'converted'].includes(status)) actions = `<button class="btn green${hasPays ? ' wide' : ''}" id="paidfull">${t('paid_in_full')}</button>${hasPays ? '' : `<button class="btn" id="unsent">${t('unmark_sent')}</button>`}`;
  }
  const part = kind === 'invoice' && entry.paid > 0 && status !== 'paid';
  const late = status === 'overdue';
  // An invoice links to its receipt; a receipt goes stale when the invoice's payments change after it was made.
  const receiptOf = kind === 'invoice' && entry.receipt ? S.history.find((e) => e.kind === 'receipt' && e.number === entry.receipt) : null;
  const invoiceOf = kind === 'receipt' ? S.history.find((e) => (e.kind || 'invoice') === 'invoice' && e.number === d.receipt_for) : null;
  const canReceipt = kind === 'invoice' && stored && !entry.voided && entry.paid > 0;
  // The receipt page can remake itself from its invoice, as long as the invoice still stands.
  const canRemake = kind === 'receipt' && stored && !entry.voided && invoiceOf && !invoiceOf.voided && invoiceOf.paid > 0 && invoiceOf.receipt === entry.number;
  const receiptBtn = canRemake ? 'update_receipt' : !canReceipt ? '' : !receiptOf ? 'make_receipt' : entry.receiptStale ? 'update_receipt' : 'open_receipt';
  const info = (k, v, cls = '') => `<div class="info"><span>${k}</span><span class="${cls}">${v}</span></div>`;
  const rows = [
    kind === 'invoice' || kind === 'quote' ? info(t('status'), `<b>${esc(statusText)}</b>`) : '',
    info(t('client'), esc(entry.billTo)),
    client && client.email ? info(t('email'), esc(client.email)) : '',
    entry.project ? info(t('project'), esc(entry.project)) : '',
    info(t('date'), esc(shownLong(entry.date))),
    info(kind === 'credit' ? t('credit') : kind === 'receipt' ? t('amount_paid') : t('total'), `<span class="stat" title="${esc(statusTip(entry))}">${status !== 'draft' && STATUS_TAG[status] ? `<i class="dot ${status}"></i>` : ''}${staleMark(entry)}${esc(kind === 'credit' ? pm(Math.abs(entry.totalPence)) : entry.total)}</span>`),
    part ? info(t('paid_so_far'), esc(entry.paidText)) : '',
    kind === 'invoice' && entry.credited > 0 ? info(t('credited'), esc(entry.creditedText)) : '',
    kind === 'invoice' && status !== 'paid' && status !== 'draft' && !entry.voided ? info(t('balance_due'), `<b>${esc(entry.balanceText)}</b>`) : '',
    entry.sentAt ? info(t('sent'), esc(shownLong(longFromISO(entry.sentAt)))) : '',
    kind === 'invoice' && entry.dueISO ? info(t('due'), esc(shownLong(longFromISO(entry.dueISO))), late ? 'od' : '') : '',
    kind === 'quote' && entry.date ? info(t('valid_until'), esc(shownLong(longFromISO(addDays(isoFromLong(entry.date), 30))))) : '',
    entry.paidAt && status === 'paid' ? info(t('paid_on'), esc(shownLong(longFromISO(entry.paidAt)))) : '',
    kind === 'credit' && d.credit_for ? info(t('credit_for'), esc(d.credit_for)) : '',
    kind === 'receipt' && d.receipt_for ? info(t('receipt_for'), esc(d.receipt_for)) : '',
    receiptOf ? info(t('k_receipt'), esc(receiptOf.number)) : '',
    entry.convertedTo ? info(t('converted_to'), esc(entry.convertedTo)) : '',
    entry.voided ? info(t('voided'), esc(entry.voidedAt ? shownLong(longFromISO(entry.voidedAt)) : ''), 'od') : '',
  ].join('');
  const canPay = kind === 'invoice' && stored && !entry.voided && entry.balance > 0;
  const payRows = (entry.payments || []).map((p) => `<div class="info"><span>${p.date ? esc(dmyFromISO(p.date)) : ''}${p.method ? ` · ${esc(((METHODS.find(([v]) => v === p.method) || [])[1] && t(METHODS.find(([v]) => v === p.method)[1])) || p.method)}` : ''}</span>`
    + `<span>${esc(p.text)}${p.id !== 'legacy' && stored ? ` <button class="xbtn" data-pay="${esc(p.id)}" title="${esc(t('remove_payment_amt', { amount: p.text }))}">×</button>` : ''}</span></div>`).join('');
  const payForm = canPay ? `<div class="fr"><label>${t('amount')}</label><input id="p-amt" inputmode="decimal" value="${(entry.balance / 100).toFixed(2)}"></div>
      <div class="fr"><label>${t('date')}</label><input id="p-date" type="date" value="${today()}"></div>
      <div class="fr"><label>${t('method')}</label><select id="p-method">${METHODS.map(([v, k]) => `<option value="${v}">${t(k)}</option>`).join('')}</select></div>
      <button class="rowbtn" id="p-go">${t('record_payment')}</button>` : '';
  const showPay = kind === 'invoice' && stored && !entry.voided && (payRows || payForm);
  const hasFile = !!entry.pdf;
  $('#view').innerHTML = `<div class="cols"><div>
    <h1>${esc(entry.number)}${kind !== 'invoice' ? `<span class="tag">${esc(kindWord(kind).toUpperCase())}</span>` : ''}${tag && status !== 'draft' && !['sent', 'paid'].includes(status) && kind !== status ? `<span class="tag ${tag[1]}">${esc(t(tag[0]))}</span>` : ''}</h1>
    <div class="g">${rows}</div>
    ${actions ? `<div class="bar acts">${actions}</div>` : ''}
    ${showPay ? `<p class="cap">${t('payments')}</p><div class="g">${payRows}${payForm}</div>${canPay ? '<p class="note err perr" id="p-err" hidden></p>' : ''}` : ''}
    <div class="bar acts"><button class="btn primary wide" id="copy">${t('copy_email')}</button></div><div class="bar tight acts">${hasFile ? `<button class="btn" id="pdf">${t('open_pdf')}</button><button class="btn" id="rev">${t(OS === 'mac' ? 'show_finder' : 'show_folder')}</button>` : ''}${kind === 'receipt' ? '' : `<button class="btn" id="edit">${t('edit')}</button><button class="btn" id="dup">${t('dup_new')}</button>`}</div>
    ${stored && !entry.voided ? `<div class="bar tight acts">${receiptBtn ? `<button class="btn" id="receipt">${t(receiptBtn)}</button>` : ''}${kind === 'invoice' ? `<button class="btn" id="credit">${t('issue_credit')}</button><button class="btn" id="repeat">${t('repeat')}</button>` : ''}${kind === 'quote' && !entry.convertedTo ? `<button class="btn" id="convert">${t('convert')}</button>` : ''}</div>` : ''}
    <div class="g block" id="rep" hidden>
      <div class="fr"><label>${t('repeat_lbl')}</label><select id="r-every"><option value="monthly">${t('every_month')}</option><option value="weekly">${t('every_week')}</option></select></div>
      <div class="fr"><label>${t('next_draft')}</label><input id="r-start" type="date"></div>
      <div class="fr"><label></label><button class="btn primary" id="r-go">${t('start_repeating')}</button></div></div>
    ${kind === 'receipt' && entry.receiptStale ? `<p class="note err center">${t('receipt_stale')}</p>` : ''}
    <div class="bar"><span class="note" id="msg"></span></div>
    ${stored ? `<div class="bar acts"><button class="btn" id="void">${entry.voided ? t('restore') : t('void')}</button><button class="btn danger" id="del">${t('delete')}</button></div>` : ''}
  </div><div class="preview" id="preview"></div></div>`;
  if (entry.pdf && OS === 'mac') requestPreview(() => api.previewPdf(entry.pdf), 0);
  else requestPreview(() => api.previewHtml({ data: d, config: null }), 0);
  const msg = $('#msg');
  const fail = (text) => { msg.className = 'note err'; msg.textContent = text; };
  const refreshHere = async () => { await reload(); go('detail', entry.id); };
  if (hasFile) {
    $('#pdf').onclick = async () => { const r = await api.openFile(entry.pdf); if (!r.ok) fail(t('pdf_moved')); };
    $('#rev').onclick = () => api.reveal(entry.pdf || entry.docx);
  }
  $('#copy').onclick = async () => {
    let email = S.emails[entry.id];
    if (!email) { const r = await api.entryEmail(entry.id); if (!r.ok) { fail(r.error); return; } email = r.email; }
    const r = await api.copyEmail({ ...email, pdf: entry.pdf || '' });
    msg.className = r.ok ? 'note ok' : 'note err';
    msg.textContent = r.ok ? `${t(copiedKey(r), { subject: email.subject })}${client && client.email ? t('copied_to', { to: client.email }) : ''}` : r.error;
  };
  if ($('#dup')) $('#dup').onclick = () => viewNew({
    kind, billTo: d.bill_to, address: d.bill_to_address || '', project: d.project, hide: d.hide, number: '', creditFor: d.credit_for || '', lines: linesBack(d, kind === 'credit'),
  });
  if ($('#edit')) $('#edit').onclick = () => viewNew({
    kind, billTo: d.bill_to, address: d.bill_to_address || '', project: d.project, hide: d.hide, number: d.number, dateISO: isoFromLong(d.date), creditFor: d.credit_for || '',
    lines: linesBack(d, kind === 'credit'),
  }, stored ? entry.id : null);
  const setStatus = (id, status) => { const b = $(id); if (b) b.onclick = async () => { await api.updateEntry(entry.id, { status }); await refreshHere(); }; };
  setStatus('#mark', 'sent');
  setStatus('#unsent', 'draft');
  setStatus('#paidfull', 'paid');
  if ($('#undo')) {
    $('#undo').onclick = async () => {
      const last = (entry.payments || [])[entry.payments.length - 1];
      if (last && last.id !== 'legacy') await api.removePayment(entry.id, last.id);
      else await api.updateEntry(entry.id, { status: 'sent' });
      await refreshHere();
    };
  }
  if ($('#p-go')) {
    const payError = (text) => { $('#p-err').textContent = text; $('#p-err').hidden = false; shake($('#p-go')); shake($('#p-err')); };
    $('#p-go').onclick = async () => {
      $('#p-err').hidden = true;
      const pence = Math.round(parseFloat($('#p-amt').value) * 100);
      if (Number.isFinite(pence) && pence < 0) { payError(t('err_credit')); return; }
      if (!Number.isFinite(pence) || pence <= 0) { payError(t('err_amount')); return; }
      const over = pence - entry.balance;
      let opts = {};
      if (over > 0) {
        const c = await confirmDialog({
          title: t('over_title'), text: t('over_text', { extra: gbp(over / 100), balance: entry.balanceText }),
          confirm: t('record_anyway'), checkbox: t('over_check', { extra: gbp(over / 100) }),
        });
        if (!c.ok) return;
        opts = { allowOver: true, creditNote: c.checked };
      }
      const r = await api.addPayment(entry.id, { amount: $('#p-amt').value, date: $('#p-date').value, method: $('#p-method').value }, opts);
      if (!r.ok) { payError(r.error); return; }
      await refreshHere();
    };
  }
  document.querySelectorAll('[data-pay]').forEach((b) => { b.onclick = async () => { await api.removePayment(entry.id, b.dataset.pay); await refreshHere(); }; });
  if ($('#receipt')) {
    $('#receipt').onclick = async () => {
      if (receiptBtn === 'open_receipt') { go('detail', receiptOf.id); return; }
      const r = await api.makeReceipt(kind === 'receipt' ? invoiceOf.id : entry.id);
      if (!r.ok) { fail(r.error); return; }
      S.emails[r.entry.id] = r.email;
      await reload(); renderSide(); go('detail', r.entry.id);
    };
  }
  if ($('#credit')) $('#credit').onclick = () => viewNew({
    kind: 'credit', billTo: d.bill_to, address: d.bill_to_address || '', project: d.project, hide: d.hide, number: '', creditFor: entry.number, lines: linesBack(d, true),
  });
  if ($('#convert')) $('#convert').onclick = () => viewNew({
    kind: 'invoice', fromQuote: entry.id, billTo: d.bill_to, address: d.bill_to_address || '', project: d.project, hide: d.hide, number: '', lines: linesBack(d),
  });
  if ($('#repeat')) {
    $('#repeat').onclick = () => {
      const box = $('#rep');
      box.hidden = !box.hidden;
      const next = nextMonthISO(isoFromLong(entry.date) || today());
      $('#r-start').value = next < today() ? today() : next;
    };
    $('#r-every').onchange = () => { if ($('#r-every').value === 'weekly') $('#r-start').value = addDays(today(), 7); };
    $('#r-go').onclick = async () => {
      const every = $('#r-every').value;
      const r = await api.addRecurring(entry.id, every, $('#r-start').value);
      if (!r.ok) { fail(r.error); return; }
      await reload(); renderSide();
      $('#rep').hidden = true;
      msg.className = 'note ok'; msg.textContent = t(every === 'weekly' ? 'repeats_weekly' : 'repeats_monthly');
    };
  }
  const v = $('#void');
  if (v) {
    v.onclick = async () => {
      if (entry.voided) { await api.voidEntry(entry.id, false); await refreshHere(); return; }
      const c = await confirmDialog({
        title: t('void_title', { number: entry.number }), text: t('void_text'), confirm: t('void'), cancel: t('void_cancel'), danger: true,
      });
      if (!c.ok) return;
      await api.voidEntry(entry.id, true); await refreshHere();
    };
  }
  const del = $('#del');
  if (del) {
    del.onclick = async () => {
      const c = await confirmDialog({ title: t('delete_title', { number: entry.number }), text: t('delete_text'), confirm: t('delete'), danger: true });
      if (c.ok) { await api.removeEntry(entry.id); await reload(); go('new'); }
    };
  }
}

// ---------- overview, overdue, expenses, clients, repeating ----------
const monthLabel = (key) => { const [y, m] = key.split('-'); return `${t(`month_${Number(m)}`)} ${y}`; };
// Expense categories are stored in English; only the label is translated.
const catLabel = (cats, c) => { const i = cats.indexOf(c); return i < 0 ? c : t(`cat_${i}`); };
const infoRow = (k, v, cls = '') => `<div class="info"><span>${k}</span><span class="${cls}">${v}</span></div>`;
const confirmButton = (button, opts, action) => {
  button.onclick = async () => { const c = await confirmDialog({ danger: true, ...opts }); if (c.ok) await action(c); };
};

async function viewOverview() {
  $('#title').textContent = t('nav_overview');
  $('#view').innerHTML = '<div class="one" id="ov"></div>';
  const r = await api.summary(S.period || 'current');
  const box = $('#ov');
  if (S.view !== 'overview' || !box) return;
  if (!r.ok) { box.innerHTML = `<div class="empty">${esc(r.error)}</div>`; return; }
  const m = r.summary;
  S.period = m.period;
  box.innerHTML = `<div class="bar"><select id="ov-period" class="btn">${['all', ...m.years].map((y) => `<option value="${esc(y)}">${y === 'all' ? t('all_time') : esc(t('tax_year', { y }))}</option>`).join('')}</select>
      <span class="grow"></span><button class="btn" id="ov-inc">${t('export_income')}</button><button class="btn" id="ov-exp">${t('export_expenses')}</button></div>
    <p class="cap">${m.period === 'all' ? t('all_time') : esc(t('tax_year_span', { y: m.period }))}</p>
    <div class="g">${infoRow(t('invoiced'), pm(m.invoiced))}${infoRow(t('received'), pm(m.received))}${infoRow(t('expenses'), pm(m.expenses))}${infoRow(t('profit'), `<b>${pm(m.profit)}</b>`)}</div>
    <p class="cap">${t('owed_cap')}</p>
    <div class="g">${infoRow(t('outstanding'), pm(m.outstanding))}${infoRow(t('overdue'), pm(m.overdue), m.overdue ? 'od' : '')}</div>
    <p class="cap">${t('by_month')}</p>
    ${m.months.length ? `<table class="tbl"><thead><tr><th>${t('month')}</th><th>${t('invoiced')}</th><th>${t('received')}</th><th>${t('expenses')}</th></tr></thead><tbody>${m.months.map((x) =>
      `<tr><td>${monthLabel(x.key)}</td><td>${pm(x.invoiced)}</td><td>${pm(x.received)}</td><td>${pm(x.expenses)}</td></tr>`).join('')}</tbody></table>` : `<div class="g"><div class="info"><span>${t('nothing_period')}</span><span></span></div></div>`}
    <p class="cap">${t('by_client')}</p>
    ${m.clients.length ? `<table class="tbl"><thead><tr><th>${t('client')}</th><th>${t('invoiced')}</th><th>${t('received')}</th><th>${t('owed')}</th></tr></thead><tbody>${m.clients.map((x) =>
      `<tr><td>${esc(x.client)}</td><td>${pm(x.invoiced)}</td><td>${pm(x.received)}</td><td>${pm(x.outstanding)}</td></tr>`).join('')}</tbody></table>` : `<div class="g"><div class="info"><span>${t('no_clients')}</span><span></span></div></div>`}
    <div class="bar"><span class="note" id="msg"></span></div>`;
  $('#ov-period').value = m.period;
  $('#ov-period').onchange = () => { S.period = $('#ov-period').value; viewOverview(); };
  const exportIt = (what) => async () => {
    const x = await api.exportCSV(what, S.period);
    $('#msg').className = x.ok ? 'note ok' : 'note err';
    $('#msg').textContent = x.ok ? t('exported', { file: x.file.split(/[\\/]/).pop(), rows: x.rows }) : x.error;
  };
  $('#ov-inc').onclick = exportIt('income');
  $('#ov-exp').onclick = exportIt('expenses');
}

function viewOverdue() {
  $('#title').textContent = t('nav_overdue');
  const late = S.history.filter((e) => e.effective === 'overdue').sort((a, b) => b.overdueDays - a.overdueDays);
  const total = late.reduce((a, e) => a + e.balance, 0);
  if (!late.length) { $('#view').innerHTML = `<div class="empty">${t('nothing_overdue')}</div>`; return; }
  $('#view').innerHTML = `<div class="one">
    ${late.map((e) => {
    const c = clientFor(e.billTo);
    const last = (e.reminders || []).slice(-1)[0];
    const next = e.remindersSent >= 3 ? t('all_sent') : e.reminderDue ? t('due_now') : t('on_date', { date: shownLong(longFromISO(e.remindOn)) });
    return `<div class="block" data-id="${esc(e.id)}"><p class="cap">${esc(company(e.billTo))} · ${esc(e.number)}</p><div class="g">
      ${infoRow(t('balance_due'), `<b>${esc(e.balanceText)}</b>`)}${infoRow(t('due'), `${esc(shownLong(longFromISO(e.dueISO)))} · ${t(e.overdueDays === 1 ? 'overdue_one' : 'overdue_other', { n: e.overdueDays })}`, 'od')}
      ${infoRow(t('reminders_sent'), `${e.remindersSent}${last ? ` · ${esc(t('last_on', { date: shownLong(longFromISO(last.date)) }))}` : ''}`)}${infoRow(t('next_reminder'), esc(next), e.reminderDue ? 'od' : '')}
      ${c && c.email ? infoRow(t('email'), esc(c.email)) : ''}</div>
      <div class="bar tight"><button class="btn primary" data-a="copy">${t(`copy_rem_${Math.min(2, e.remindersSent) + 1}`)}</button><button class="btn" data-a="log">${t('mark_sent')}</button><button class="btn" data-a="open">${t('open_invoice')}</button><span class="note" data-m></span></div></div>`;
  }).join('')}</div>`;
  document.querySelectorAll('.block[data-id]').forEach((blk) => {
    const id = blk.dataset.id;
    const say = (ok, text) => { const n = blk.querySelector('[data-m]'); n.className = `note ${ok ? 'ok' : 'err'}`; n.textContent = text; };
    blk.querySelector('[data-a=copy]').onclick = async () => {
      const r = await api.reminderEmail(id);
      if (!r.ok) { say(false, r.error); return; }
      const inv = S.history.find((x) => x.id === id);
      const c = await api.copyEmail({ ...r.email, pdf: (inv && inv.pdf) || '' });
      say(c.ok, c.ok ? t(copiedKey(c), { subject: r.email.subject }) : c.error);
    };
    blk.querySelector('[data-a=log]').onclick = async () => { await api.logReminder(id); await reload(); renderSide(); viewOverdue(); };
    blk.querySelector('[data-a=open]').onclick = () => go('detail', id);
  });
}

async function viewExpenses() {
  $('#title').textContent = t('nav_expenses');
  const r = await api.expenses();
  if (S.view !== 'expenses') return;
  if (!r.ok) { $('#view').innerHTML = `<div class="empty">${esc(r.error)}</div>`; return; }
  const total = r.items.reduce((a, x) => a + x.amount, 0);
  $('#view').innerHTML = `<div class="one"><p class="cap">${t('add_expense_cap')}</p><div class="g">
    <div class="fr"><label>${t('date')}</label><input id="x-date" type="date" value="${today()}"></div>
    <div class="fr"><label>${t('category')}</label><select id="x-cat">${r.categories.map((c) => `<option value="${esc(c)}">${esc(catLabel(r.categories, c))}</option>`).join('')}</select></div>
    <div class="fr"><label>${t('description')}</label><input id="x-desc" placeholder="${esc(t('what_for'))}" autocomplete="off"></div>
    <div class="fr"><label>${t('amount_paid')}</label><input id="x-amt" inputmode="decimal" placeholder="0.00" autocomplete="off"></div>
    <div class="fr"><label>${t('vat_included')}</label><input id="x-vat" inputmode="decimal" placeholder="0.00" autocomplete="off"></div>
    <div class="fr"><label>${t('receipt')}</label><span class="end"><span class="note" id="x-name"></span> <button class="linkbtn" id="x-pick">${t('choose_file')}</button></span></div></div>
    <div class="bar"><button class="btn primary" id="x-add">${t('add_expense')}</button><span class="note" id="msg"></span></div>
    <p class="cap">${r.items.length === 1 ? t('expenses_one') : t('expenses_n', { n: r.items.length })}</p>
    ${r.items.length ? `<table class="tbl"><thead><tr><th>${t('date')}</th><th>${t('category')}</th><th>${t('description')}</th><th>${t('amount')}</th><th>${t('vat')}</th><th></th></tr></thead><tbody>${r.items.map((x) =>
    `<tr><td>${esc(dmyFromISO(x.date))}</td><td>${esc(catLabel(r.categories, x.category))}</td><td>${esc(x.description)}</td><td>${pm(x.amount)}</td><td>${pm(x.vat)}</td>
      <td>${x.hasReceipt ? `<button class="linkbtn" data-r="${esc(x.id)}">${t('receipt')}</button> ` : ''}<button class="xbtn" data-x="${esc(x.id)}" title="${esc(t('remove_expense'))}">×</button></td></tr>`).join('')}</tbody>
      <tfoot><tr><td colspan="3">${t('total')}</td><td>${pm(total)}</td><td></td><td></td></tr></tfoot></table>` : `<div class="g"><div class="info"><span>${t('no_expenses')}</span><span></span></div></div>`}</div>`;
  let withReceipt = false;
  const msg = $('#msg');
  $('#x-pick').onclick = async () => {
    const p = await api.pickReceipt();
    withReceipt = !!(p.ok && p.name);
    $('#x-name').textContent = withReceipt ? p.name : '';
  };
  $('#x-add').onclick = async () => {
    const res = await api.addExpense({ date: $('#x-date').value, category: $('#x-cat').value, description: $('#x-desc').value, amount: $('#x-amt').value, vat: $('#x-vat').value, withReceipt });
    if (!res.ok) { msg.className = 'note err'; msg.textContent = res.error; return; }
    viewExpenses();
  };
  document.querySelectorAll('[data-r]').forEach((b) => { b.onclick = async () => { const x = await api.openReceipt(b.dataset.r); if (!x.ok) { msg.className = 'note err'; msg.textContent = x.error; } }; });
  document.querySelectorAll('[data-x]').forEach((b) => { confirmButton(b, { title: t('del_expense_title'), text: t('del_expense_text'), confirm: t('delete') }, async () => { await api.removeExpense(b.dataset.x); viewExpenses(); }); });
}

const splitName = (b) => { const i = String(b).lastIndexOf(','); return i < 0 ? [String(b).trim(), ''] : [b.slice(0, i).trim(), b.slice(i + 1).trim()]; };
const joinName = (n, c) => [n.trim(), c.trim()].filter(Boolean).join(', ');
function viewClients() {
  $('#title').textContent = t('nav_clients');
  const owed = (c) => S.history.filter((e) => e.kind === 'invoice' && e.billTo.toLowerCase() === c.billTo.toLowerCase() && !e.voided && e.status !== 'draft').reduce((a, e) => a + e.balance, 0);
  const field = (k, label, ph, c, area) => `<div class="fr"><label>${label}</label>${area ? `<textarea data-k="${k}" placeholder="${ph}"></textarea>` : `<input data-k="${k}" placeholder="${ph}" autocomplete="off"${k === 'rate' || k === 'terms' ? ' inputmode="decimal"' : ''}>`}</div>`;
  $('#view').innerHTML = `<div class="one"><p class="cap">${t('add_client_cap')}</p><div class="g">
    <div class="fr"><label>${t('name')}</label><input id="c-first" placeholder="${esc(t('name_ph'))}" autocomplete="off"></div>
    <div class="fr"><label>${t('company')}</label><input id="c-co" placeholder="${esc(t('company_ph'))}" autocomplete="off"></div>
    <div class="fr"><label>${t('address')}</label><textarea id="c-addr" placeholder="${esc(t('optional'))}"></textarea></div></div>
    <div class="bar"><button class="btn primary" id="c-add">${t('add_client')}</button><span class="note" id="msg"></span></div>
    ${S.clients.length ? S.clients.map((c, i) => `<div class="block" data-i="${i}"><button class="chead" data-head><span>${esc(c.billTo)}</span><span class="dim">${esc(t('owed_edit', { amount: pm(owed(c)) }))}</span></button><div class="g" hidden>
      ${field('first', t('name'), esc(t('name_ph')), c)}${field('co', t('company'), esc(t('company_ph')), c)}${field('email', t('contact_email'), 'name@example.com', c)}${field('rate', t('default_rate'), esc(S.values.DEFAULT_RATE || '20'), c)}${field('terms', t('terms_days'), esc(S.values.PAYMENT_TERMS_DAYS || '14'), c)}
      ${field('prefix', t('number_prefix'), esc(t('automatic')), c)}${field('address', t('address'), esc(t('optional')), c, true)}${field('notes', t('notes'), esc(t('notes_ph')), c, true)}
      ${infoRow(t('owed_now'), pm(owed(c)))}</div>
      <div class="bar tight" hidden><button class="btn danger" data-del>${t('remove_client')}</button></div></div>`).join('') : `<div class="empty">${t('no_clients_long')}</div>`}</div>`;
  const msg = $('#msg');
  $('#c-add').onclick = async () => {
    const r = await api.addClient(joinName($('#c-first').value, $('#c-co').value), $('#c-addr').value);
    if (!r.ok) { msg.className = 'note err'; msg.textContent = r.error; return; }
    await reload(); viewClients();
  };
  document.querySelectorAll('.block[data-i]').forEach((blk) => {
    const c = S.clients[Number(blk.dataset.i)];
    blk.querySelector('[data-head]').onclick = () => { for (const el of blk.querySelectorAll(':scope > .g, :scope > .bar')) el.hidden = !el.hidden; };
    const [n0, c0] = splitName(c.billTo);
    blk.querySelectorAll('[data-k]').forEach((el) => { el.value = el.dataset.k === 'first' ? n0 : el.dataset.k === 'co' ? c0 : (c[el.dataset.k] || ''); });
    let timer = null;
    const save = async () => {
      const patch = {};
      blk.querySelectorAll('[data-k]').forEach((el) => { patch[el.dataset.k] = el.value; });
      patch.billTo = joinName(patch.first || '', patch.co || '');
      delete patch.first; delete patch.co;
      const r = await api.saveClient(c.billTo, patch);
      msg.className = r.ok ? 'note ok' : 'note err';
      msg.textContent = r.ok ? t('saved_name', { name: company(c.billTo) }) : r.error;
      if (r.ok) Object.assign(c, patch);
    };
    blk.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(save, 500); });
    confirmButton(blk.querySelector('[data-del]'), { title: t('remove_title', { name: company(c.billTo) }), text: t('remove_client_text'), confirm: t('remove') }, async () => { await api.removeClient(c.billTo); await reload(); viewClients(); });
  });
}

async function viewRecurring() {
  $('#title').textContent = t('nav_recurring');
  const r = await api.recurringList();
  if (S.view !== 'recurring') return;
  if (!r.ok) { $('#view').innerHTML = `<div class="empty">${esc(r.error)}</div>`; return; }
  const drafts = S.history.filter((e) => e.recurringId && !e.pdf && !e.voided);
  const templates = S.history.filter((e) => (e.kind || 'invoice') === 'invoice' && !e.voided && e.data);
  const every = (x) => (x === 'weekly' ? t('every_week') : t('every_month'));
  $('#view').innerHTML = `<div class="one"><div class="bar"><button class="btn primary" id="new-rep">${t('new_repeating')}</button></div>
    <div class="g block" id="rep-new" hidden>
      <div class="fr"><label>${t('use_template')}</label><select id="rn-tpl">${templates.map((e) => `<option value="${esc(e.id)}">${esc(e.number)} · ${esc(company(e.billTo))} · ${esc(e.total)}</option>`).join('')}</select></div>
      <div class="fr"><label>${t('repeat_lbl')}</label><select id="rn-every"><option value="monthly">${t('every_month')}</option><option value="weekly">${t('every_week')}</option></select></div>
      <div class="fr"><label>${t('next_draft')}</label><input id="rn-start" type="date"></div>
      <div class="fr"><label></label><button class="btn primary" id="rn-go">${t('start_repeating')}</button></div>
      <div class="fr" id="rn-errrow" hidden><label></label><span class="note err end" id="rn-err"></span></div></div>
    <p class="cap">${t('schedules')}</p>
    ${r.items.length ? `<table class="tbl left" id="rep-table"><thead><tr><th>${t('client')}</th>${hides('project') ? '' : `<th>${t('project')}</th>`}<th>${t('repeats')}</th><th>${t('next_draft')}</th><th class="n">${t('amount')}</th></tr></thead><tbody>${r.items.map((x) => `
      <tr class="pick" data-id="${esc(x.id)}"><td>${esc(company(x.billTo))}${x.active ? '' : `<span class="tag">${t('paused')}</span>`}</td>${hides('project') ? '' : `<td>${esc(x.project)}</td>`}<td>${every(x.every)}</td><td>${esc(shownLong(longFromISO(x.next)))}</td><td class="n">${esc(x.totalText)}</td></tr>
      <tr class="detail" data-for="${esc(x.id)}" hidden><td colspan="${hides('project') ? 4 : 5}"><div class="lines">${x.lines.map((l) => `<div>${esc(l.description || '')}${l.hours ? ` · ${esc(t('hours_short', { n: l.hours }))}` : ''}${l.rate ? ` ${esc(t('at_rate', { rate: l.rate }))}` : ''}</div>`).join('')}</div>
        <div class="bar tight"><button class="btn" data-a="toggle">${x.active ? t('pause') : t('resume')}</button><button class="btn danger" data-a="del">${t('stop_repeating')}</button></div></td></tr>`).join('')}</tbody></table>`
    : `<div class="g"><div class="info"><span>${t('nothing_repeats')}</span><span></span></div></div>`}
    <p class="cap">${t('drafts_review')}${drafts.length ? ` (${drafts.length})` : ''}</p>
    ${drafts.length ? `<table class="tbl left"><tbody>${drafts.map((e) => `<tr class="pick" data-d="${esc(e.id)}"><td>${esc(e.number)}</td><td>${esc(company(e.billTo))}</td><td class="n">${esc(e.total)}</td></tr>`).join('')}</tbody></table>`
    : `<div class="g"><div class="info"><span>${t('no_drafts')}</span><span></span></div></div>`}</div>`;
  document.querySelectorAll('[data-d]').forEach((row) => { row.onclick = () => go('detail', row.dataset.d); });
  document.querySelectorAll('tr.pick[data-id]').forEach((row) => {
    row.onclick = () => { const d = document.querySelector(`tr.detail[data-for="${row.dataset.id}"]`); d.hidden = !d.hidden; row.classList.toggle('open', !d.hidden); };
  });
  document.querySelectorAll('tr.detail').forEach((row) => {
    const sch = r.items.find((x) => x.id === row.dataset.for);
    row.querySelector('[data-a=toggle]').onclick = async () => { await api.updateRecurring(sch.id, { active: !sch.active }); viewRecurring(); };
    confirmButton(row.querySelector('[data-a=del]'), { title: t('stop_title', { name: company(sch.billTo) }), text: t('stop_text'), confirm: t('stop_repeating') }, async () => { await api.removeRecurring(sch.id); viewRecurring(); });
  });
  const startFor = () => {
    const e = templates.find((x) => x.id === $('#rn-tpl').value);
    const next = nextMonthISO(isoFromLong(e ? e.data.date : '') || today());
    $('#rn-start').value = $('#rn-every').value === 'weekly' ? addDays(today(), 7) : next < today() ? today() : next;
  };
  $('#new-rep').onclick = () => { $('#rep-new').hidden = !$('#rep-new').hidden; startFor(); };
  $('#rn-tpl').onchange = startFor;
  $('#rn-every').onchange = startFor;
  $('#rn-go').onclick = async () => {
    $('#rn-errrow').hidden = true;
    const bad = (text) => { $('#rn-err').textContent = text; $('#rn-errrow').hidden = false; shake($('#rn-go')); };
    if (!$('#rn-tpl').value) { bad(t('need_template')); return; }
    const res = await api.addRecurring($('#rn-tpl').value, $('#rn-every').value, $('#rn-start').value);
    if (!res.ok) { bad(res.error); return; }
    await reload(); renderSide(); viewRecurring();
  };
}

const PAGES = { overview: viewOverview, overdue: viewOverdue, expenses: viewExpenses, clients: viewClients, recurring: viewRecurring };

// ---------- settings ----------
const ICON_MONITOR = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>';
const ICON_SUN = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
const ICON_MOON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';
function typedValues() {
  const v = { ...S.values };
  document.querySelectorAll('[data-key]').forEach((el) => { v[el.dataset.key] = el.type === 'button' ? el.dataset.value : el.value; });
  return v;
}
function settingsPreview() {
  const values = S.collect ? S.collect() : typedValues();
  const data = {
    number: 'AL-2026-001', date: longFromISO(today()), bill_to: 'Jane Smith, Acme Ltd', bill_to_address: '1 High Street\nTown, AB1 2CD', project: t('project_ph'),
    lines: [{ date: dmyFromISO(today()), description: t('sample_work'), hours: '8', rate: values.DEFAULT_RATE || '20' }],
  };
  requestPreview(() => api.previewHtml({ data, config: values }), 120);
}

const REMINDER_DEFAULT = [
  'Just a quick reminder that invoice {number} for {project} was due on {due}. If you have already paid, please ignore this and thank you.',
  'I am following up on invoice {number} for {project}, which was due on {due} and is still unpaid. Could you let me know when I can expect payment?',
  'This is a final reminder about invoice {number} for {project}. It was due on {due} and is now {days} days overdue. Please arrange payment this week, or tell me if there is a problem.',
];
function viewReminder(n) {
  $('#title').textContent = t(`rem_${n}`);
  const vars = [['{number}', t('v_number')], ['{project}', t('project')], ['{due}', t('v_due')], ['{days}', t('v_days')]];
  $('#view').innerHTML = `<div class="one"><div class="bar tight">${vars.map(([v, l]) => `<button class="btn" data-v="${v}">${esc(l)}</button>`).join('')}</div>
    <div class="g block"><textarea id="rem-text" class="big" placeholder="${esc(REMINDER_DEFAULT[n - 1])}"></textarea></div>${S.lang && S.lang !== 'en' ? `<p class="note">${t('rem_english')}</p>` : ''}
    <div class="bar"><button class="btn primary" id="rem-save">${t('save')}</button><button class="btn" id="rem-reset">${t('use_default')}</button><button class="btn" id="rem-back">${t('back')}</button><span class="note" id="msg"></span></div></div>`;
  const box = $('#rem-text');
  box.value = S.values[`REMINDER_${n}`] || REMINDER_DEFAULT[n - 1];
  document.querySelectorAll('[data-v]').forEach((b) => { b.onclick = () => { box.setRangeText(b.dataset.v, box.selectionStart, box.selectionEnd, 'end'); box.focus(); }; });
  const save = async (text) => {
    const r = await api.saveConfig({ ...S.values, [`REMINDER_${n}`]: text });
    if (!r.ok) { $('#msg').className = 'note err'; $('#msg').textContent = r.error; return; }
    await reload(); go('settings');
  };
  $('#rem-save').onclick = () => save(box.value.trim() === REMINDER_DEFAULT[n - 1] ? '' : box.value);
  $('#rem-reset').onclick = () => { box.value = REMINDER_DEFAULT[n - 1]; box.focus(); };
  $('#rem-back').onclick = () => go('settings');
  box.focus();
}
function viewSettings() {
  $('#title').textContent = t('settings');
  const by = Object.fromEntries((S.fields || []).map((f) => [f.key, f]));
  // The address prints as lines on the invoice, so it gets a box that keeps them.
  const row = (k) => `<div class="fr"><label>${esc(t(`f_${k}`))}</label>${k === 'ADDRESS' ? `<textarea data-key="${k}" placeholder="${esc(hint(k))}"></textarea>` : `<input data-key="${k}" autocomplete="off" placeholder="${esc(hint(k))}">`}</div>`;
  $('#view').innerHTML = `<div class="cols"><div>
    ${GROUPS.map(([title, keys]) => `<p class="cap">${t(title)}</p><div class="g">${keys.map(row).join('')}</div>`).join('')}
    <p class="cap">${t('g_form')}</p><div class="g">
      <div class="fr"><label>${t('show_address')}</label><button class="sw" id="show-address" role="switch"></button></div>
      <div class="fr"><label>${t('project')}</label><button class="sw" id="show-project" role="switch"></button></div></div>
    <p class="cap">${t('g_followup')}</p><div class="g">
      ${[1, 2, 3].map((n) => `<div class="fr"><label>${t('rem_' + n)}</label><button class="link end" data-rem="${n}">${S.values['REMINDER_' + n] ? t('edit') : t('default')}</button></div>`).join('')}</div>
    <p class="cap">${t('g_app')}</p><div class="g">
      <div class="fr"><label>${t('appearance')}</label><div class="seg icons end" id="appearance">
        ${[['system', ICON_MONITOR], ['light', ICON_SUN], ['dark', ICON_MOON]].map(([a, svg]) => `<button data-a="${a}" title="${esc(t(`ap_${a}`))}" aria-label="${esc(t(`ap_${a}`))}">${svg}</button>`).join('')}</div></div>
      <div class="fr"><label>${t('invoice_style')}</label><select id="style">${(S.styles || []).map((a) => `<option value="${a}">${t(`style_${a}`)}</option>`).join('')}</select></div>
      <div class="fr"><label>${t('logo')}</label><div class="logo-pick end"><img class="logo-thumb" id="logo-img" alt="" title="${esc(t('change_logo'))}" hidden>
        <button class="link" id="logo-choose">${t('choose')}</button><button class="link" id="logo-clear" hidden>${t('remove')}</button></div></div>
      <div class="fr"><label>${t('accent')}</label><div class="swatches" id="accent">
        ${(S.accents || []).map((a) => `<button data-a="${a.hex}" title="${esc(t(`acc_${a.name}`))}" style="background:#${a.hex}"></button>`).join('')}</div></div>
      <div class="fr"><label>${t('text_size')}</label><select id="size">${(S.textSizes || []).map((a) => `<option value="${a}">${t(`size_${a}`)}</option>`).join('')}</select></div>
      <div class="fr"><label>${t('font')}</label><select id="font">${(S.fonts || []).map((f) => `<option value="${esc(f.name)}">${esc(f.name ? f.label : t('font_match'))}</option>`).join('')}</select></div>
      <div class="fr"><label>${t('language')}</label><select id="language">${(S.langs || []).map((l) => `<option value="${l.code}">${esc(l.name)}</option>`).join('')}</select></div>
      <div class="fr"><label>${t('currency')}</label><select id="currency">${(S.currencies || []).map((c) => `<option value="${c.code}">${c.code} ${esc(c.symbol.trim())} · ${esc(c.name)}</option>`).join('')}</select></div>
      <div class="fr"><label>${t('f_folder')}</label><div class="folder-pick end"><button class="link dim folder-path" id="folder-path" title="${esc(S.folder || '')}">${esc(S.folderShown || '')}</button>${S.folderFixed ? '' : `<button class="link" id="folder-change">${t('change')}</button>`}</div></div>
      <div class="fr"><label>${t('update_check')}</label><button class="sw" id="update-check" role="switch"></button></div>
      <div class="fr"><label>${t('keep_history')}</label><button class="sw" id="keep" role="switch"></button></div>
      <div class="fr"><label>${t('log_files')}</label><button class="link end" id="logs">${t('open_folder')}</button></div>
      <div class="fr solo"><button class="btn primary" id="support">${t('support_btn')}</button></div>
      <div class="fr"><label>${t('version')}</label><span class="end dim">${esc(S.version || '')}</span></div>
      <div class="fr"><label>${t('history')}</label><button class="link end" id="clear">${t('clear_history')}</button></div></div>
    <div class="bar"><span class="note" id="msg"></span></div>
  </div><div class="preview" id="preview"></div></div>`;
  for (const k of Object.keys(by)) {
    const el = document.querySelector(`[data-key="${k}"]`);
    if (el) { el.value = by[k].value; if (by[k].sensitive) el.addEventListener('focus', () => el.select()); }
  }
  let appearance = S.values.APPEARANCE || 'system';
  let keep = S.values.KEEP_HISTORY !== 'off';
  let updates = S.values.UPDATE_CHECK !== 'off';
  let style = S.values.STYLE || 'classic';
  let accent = S.values.ACCENT || '2563EB';
  const hiddenNow = new Set(String(S.values.FORM_HIDE || '').split(',').filter(Boolean));
  const paint = () => {
    $('#appearance').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.a === appearance));
    $('#keep').classList.toggle('on', keep);
    $('#update-check').classList.toggle('on', updates);
    for (const k of ['address', 'project']) $(`#show-${k}`).classList.toggle('on', !hiddenNow.has(k));
    $('#logo-img').hidden = !S.logo;
    $('#logo-clear').hidden = !S.logo;
    $('#logo-choose').hidden = !!S.logo;
    if (S.logo) $('#logo-img').src = S.logo;
    $('#style').value = style;
    $('#accent').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.a === accent));
    $('#accent').closest('.fr').hidden = (S.plainStyles || []).includes(style);
  };
  $('#currency').value = S.values.CURRENCY || 'GBP';
  $('#currency').onchange = () => { settingsPreview(); };
  $('#logs').onclick = () => api.openLogs();
  $('#support').onclick = () => api.openSupport();
  document.querySelectorAll('[data-rem]').forEach((b) => { b.onclick = () => go('reminder', b.dataset.rem); });
  paint();
  $('#appearance').querySelectorAll('button').forEach((b) => { b.onclick = () => { appearance = b.dataset.a; paint(); S.queueSave(0); }; });
  $('#keep').onclick = () => { keep = !keep; paint(); S.queueSave(0); };
  $('#update-check').onclick = () => { updates = !updates; paint(); S.queueSave(0); };
  if ($('#folder-change')) $('#folder-change').onclick = chooseFolder;
  $('#folder-path').onclick = () => api.revealFolder();
  for (const k of ['address', 'project']) {
    $(`#show-${k}`).onclick = () => { if (hiddenNow.has(k)) hiddenNow.delete(k); else hiddenNow.add(k); paint(); settingsPreview(); S.queueSave(0); };
  }
  const chooseLogo = async () => {
    const r = await api.pickLogo();
    if (!r.ok) { $('#msg').className = 'note err'; $('#msg').textContent = r.error; return; }
    if (r.logo === null) return;
    await reload(); paint(); settingsPreview();
  };
  $('#logo-choose').onclick = chooseLogo;
  $('#logo-img').onclick = chooseLogo;
  $('#logo-clear').onclick = async () => { await api.removeLogo(); await reload(); paint(); settingsPreview(); };
  $('#style').onchange = () => { style = $('#style').value; paint(); settingsPreview(); S.queueSave(0); };
  $('#language').value = S.lang || 'en';
  $('#language').onchange = async () => {
    await api.saveConfig({ ...S.collect(), LANGUAGE: $('#language').value });
    await reload(); renderSide(); viewSettings();
  };
  $('#size').value = S.values.TEXT_SIZE || 'medium';
  $('#size').onchange = () => { settingsPreview(); S.queueSave(0); };
  $('#font').value = S.values.FONT || '';
  $('#font').onchange = settingsPreview;
  $('#accent').querySelectorAll('button').forEach((b) => { b.onclick = () => { accent = b.dataset.a; paint(); settingsPreview(); S.queueSave(0); }; });
  // On the page's own root, which goes when the page does: a listener on #view would outlive Settings and
  // fire the Settings preview and save on every keystroke in the invoice form.
  $('#view').firstElementChild.addEventListener('input', () => { settingsPreview(); S.queueSave(600); });
  const msg = $('#msg');
  const clear = $('#clear');
  clear.onclick = async () => {
    if (clear.dataset.armed !== '1') { clear.dataset.armed = '1'; clear.textContent = t('click_clear'); return; }
    await api.clearHistory(); await reload(); renderSide(); clear.dataset.armed = ''; clear.textContent = t('clear_history');
    msg.className = 'note ok'; msg.textContent = t('history_cleared');
  };
  S.collect = () => {
    const values = {};
    document.querySelectorAll('input[data-key], textarea[data-key]').forEach((el) => { values[el.dataset.key] = el.value; });
    for (const n of [1, 2, 3]) values[`REMINDER_${n}`] = S.values[`REMINDER_${n}`] || '';
    values.APPEARANCE = appearance;
    values.CURRENCY = $('#currency').value;
    values.STYLE = style; values.ACCENT = accent; values.FONT = $('#font').value; values.TEXT_SIZE = $('#size').value; values.LANGUAGE = $('#language').value;
    values.KEEP_HISTORY = keep ? 'on' : 'off';
    values.UPDATE_CHECK = updates ? 'on' : 'off';
    values.FORM_HIDE = [...hiddenNow].join(',');
    return values;
  };
  // Settings save themselves: text after a short pause, switches and menus straight away.
  let timer = null;
  let chain = Promise.resolve();
  let fade = null;
  const persist = () => {
    const values = S.collect();
    chain = chain.then(async () => {
      const r = await api.saveConfig(values);
      const m = $('#msg');
      if (!r.ok) { if (m) { m.className = 'note err'; m.textContent = r.error; } return; }
      await reload(); renderSide();
      const m2 = $('#msg');
      if (m2) { m2.className = 'note ok'; m2.textContent = t('saved'); clearTimeout(fade); fade = setTimeout(() => { const n = $('#msg'); if (n && n.textContent === t('saved')) n.textContent = ''; }, 1500); }
    });
  };
  const queue = (delay) => { clearTimeout(timer); timer = setTimeout(() => { timer = null; persist(); }, delay); };
  S.flush = () => { if (timer) { clearTimeout(timer); timer = null; persist(); } };
  S.queueSave = queue;
  S.values = { ...S.values };
  settingsPreview();
}

// ---------- tooltips ----------
// The native title tooltip waits over a second and can't be sped up, so hover text shows in our own bubble
// after 300ms. Any element with a title takes part: the title moves to data-tip on first hover (which stops
// the native one) and is read again whenever code sets a new title.
const TIP = { el: null, timer: null, on: null };
function hideTip() { clearTimeout(TIP.timer); TIP.on = null; if (TIP.el) TIP.el.classList.remove('show'); }
document.addEventListener('mouseover', (e) => {
  const host = e.target.closest && e.target.closest('[title], [data-tip]');
  if (host === TIP.on) return;
  hideTip();
  if (!host) return;
  if (host.hasAttribute('title')) { host.dataset.tip = host.getAttribute('title'); host.removeAttribute('title'); }
  if (!host.dataset.tip) return;
  TIP.on = host;
  TIP.timer = setTimeout(() => {
    if (TIP.on !== host || !host.isConnected) return;
    if (!TIP.el) { TIP.el = document.createElement('div'); TIP.el.className = 'tip'; TIP.el.setAttribute('role', 'tooltip'); document.body.appendChild(TIP.el); }
    TIP.el.textContent = host.dataset.tip;
    const r = host.getBoundingClientRect();
    const w = TIP.el.offsetWidth;
    const h = TIP.el.offsetHeight;
    const below = r.bottom + 6 + h < window.innerHeight;
    TIP.el.style.left = `${Math.max(6, Math.min(window.innerWidth - w - 6, r.left + r.width / 2 - w / 2))}px`;
    TIP.el.style.top = `${below ? r.bottom + 6 : r.top - h - 6}px`;
    TIP.el.classList.add('show');
  }, 300);
});
for (const ev of ['mousedown', 'keydown', 'wheel', 'blur']) window.addEventListener(ev, hideTip, true);

// ---------- changes made outside the window (the command line) ----------
let externalBusy = false;
api.onDataChanged(async () => {
  if (externalBusy || !S.view) return; // not started yet
  externalBusy = true;
  try {
    await reload();
    const editing = ['new', 'settings'].includes(S.view) || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement && document.activeElement.tagName);
    if (editing) renderSide();
    else if (S.view === 'detail' && !find(S.id)) go('new');
    else go(S.view, S.id);
  } finally { externalBusy = false; }
});

// ---------- invoices folder ----------
// Shown while the chosen folder is gone (iCloud signed out, a drive unplugged); main refuses data calls meanwhile.
function showFolderBanner(missing) {
  $('#folder-banner').hidden = !missing;
  if (missing) $('#folder-text').textContent = t('folder_missing', { folder: S.folder || '' });
}
async function chooseFolder() {
  const r = await api.pickFolder();
  if (!r.ok) { const m = $('#msg'); if (m) { m.className = 'note err'; m.textContent = r.error; } return; }
  if (!r.folder) return;
  await reload(); renderSide(); go(S.view, S.id);
}
$('#folder-choose').onclick = chooseFolder;
api.onFolderState(async (state) => {
  S.folder = state.folder;
  showFolderBanner(state.missing);
  if (!state.missing && S.view) { await reload(); renderSide(); go(S.view, S.id); }
});

// ---------- toast: a rebuilt app to restart into, or a newer version to download ----------
// A pending restart wins over the download notice.
function showToast(kind, info) {
  if (S.toast === 'restart' && kind !== 'restart') return;
  S.toast = kind;
  $('#toast-text').textContent = kind === 'restart' ? t('update_available') : t('new_version', { v: info.version });
  $('#toast-go').textContent = kind === 'restart' ? t('restart') : t('download');
  $('#toast').hidden = false;
}
api.onUpdateReady(() => showToast('restart'));
api.onNewVersion((info) => showToast('download', info));
$('#toast-x').onclick = () => { $('#toast').hidden = true; S.toast = null; };
$('#toast-go').onclick = async () => {
  if (S.toast === 'download') { $('#toast').hidden = true; S.toast = null; await api.openDownload(); return; }
  if (S.flush) S.flush(); // settings typed a moment ago are saved first; the invoice draft already autosaves
  await api.restart();
};

// ---------- start ----------
$('#nav-new').onclick = () => go('new');
for (const v of Object.keys(PAGES)) $(`#nav-${v}`).onclick = () => go(v);
$('#nav-settings').onclick = () => go('settings');
(async () => {
  await reload();
  go('new');
})();
