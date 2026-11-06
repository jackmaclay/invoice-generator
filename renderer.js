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

// Interface text comes from the main process (src/i18n.js) with English filling any gap.
const t = (key, vars) => String((S.strings && S.strings[key]) ?? key).replace(/\{(\w+)\}/g, (m, k) => (vars && vars[k] !== undefined ? vars[k] : m));
// Stored dates are English long dates; this only changes how they are shown.
const shownLong = (text) => {
  const m = /^(\d{1,2}) ([A-Za-z]+) (\d{4})$/.exec(String(text || '').trim());
  return m && MONTHS.includes(m[2]) ? t('date_fmt', { d: Number(m[1]), m: t(`month_${MONTHS.indexOf(m[2]) + 1}`), y: m[3] }) : text;
};
const label = (kind, key) => t(`${kind}_${key}`);

// Windows and Linux have no glass sidebar or Quick Look, and Finder is called something else.
const OS = api.platform === 'darwin' ? 'mac' : 'other';
document.documentElement.dataset.os = OS;

const S = { view: 'new', id: null, values: {}, keepHistory: true, history: [], clients: [], emails: {}, ephemeral: null, nextTouched: false };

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
}

function renderSide() {
  applyStatic();
  $('#nav-new').classList.toggle('on', S.view === 'new');
  $('#nav-settings').classList.toggle('on', S.view === 'settings');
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
  box.innerHTML = [...groups].map(([name, items]) => `<div class="group-h">${esc(name)}</div>` + items.map((e) =>
    `<button class="row${S.view === 'detail' && S.id === e.id ? ' on' : ''}" data-id="${esc(e.id)}"><span class="rn">${esc(e.number)}</span>`
    + `<span class="rp">${e.effective && e.effective !== 'draft' ? `<i class="dot ${e.effective}" title="${e.effective}"></i>` : ''}${esc(e.total)}</span></button>`).join('')).join('');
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
    S.version = cfg.version;
  }
  if (hist.ok) { S.history = hist.items; S.clients = hist.clients; }
}

function go(view, id = null) {
  if (S.flush) { S.flush(); S.flush = null; }
  clearTimeout(PV.timer); PV.seq += 1; PV.zoom = 1;
  S.collect = null;
  S.view = view;
  S.id = id;
  renderSide();
  if (view === 'new') viewNew();
  else if (view === 'settings') viewSettings();
  else viewDetail(find(id));
}

// ---------- preview: the exact HTML the PDF is printed from ----------
const PV = { seq: 0, timer: null, zoom: 1 };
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
  const availH = Math.max(240, view.clientHeight - (tools ? tools.offsetHeight + 6 : 0) - 58);
  stage.style.height = `${availH}px`;
  const pageH = Math.max(PAGE_H, frame.dataset.h ? Number(frame.dataset.h) : PAGE_H);
  const fit = Math.min(stage.clientWidth / PAGE_W, availH / PAGE_H);
  const s = fit * PV.zoom;
  frame.style.width = `${PAGE_W * s}px`;
  frame.style.height = `${pageH * s}px`;
  const iframe = frame.querySelector('iframe');
  if (iframe) { iframe.style.transform = `scale(${s})`; iframe.style.height = `${pageH}px`; }
  const label = box.querySelector('.pvzoom');
  if (label) label.textContent = PV.zoom === 1 ? 'Fit' : `${Math.round(PV.zoom * 100)}%`;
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

function stage(box) {
  if (!box.querySelector('.pvbox')) {
    box.innerHTML = `<div class="pvtools"><button class="pvb" data-z="out" title="Zoom out">−</button><button class="pvb pvzoom" data-z="fit" title="Fit to window">Fit</button><button class="pvb" data-z="in" title="Zoom in">+</button></div>
      <div class="pvbox"><div class="pvframe"></div></div>`;
    box.querySelector('[data-z=out]').onclick = () => stepZoom(-1);
    box.querySelector('[data-z=in]').onclick = () => stepZoom(1);
    box.querySelector('[data-z=fit]').onclick = () => setZoom(1);
    box.querySelector('.pvbox').addEventListener('wheel', (e) => {
      if (!e.ctrlKey) return; // pinch on a trackpad arrives as ctrl + wheel
      e.preventDefault();
      setZoom(PV.zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08));
    }, { passive: false });
  }
  return box.querySelector('.pvframe');
}

function showHTML(box, html) {
  const frame = stage(box);
  let iframe = frame.querySelector('iframe');
  if (!iframe) {
    frame.innerHTML = '<iframe sandbox="allow-same-origin" title="Invoice preview"></iframe>';
    iframe = frame.querySelector('iframe');
    iframe.addEventListener('load', () => {
      const doc = iframe.contentDocument;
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
// Lines reorder by dragging the grip, or with Option + up/down while the grip is focused.
function wireGrip(row) {
  const grip = row.querySelector('.grip');
  grip.addEventListener('mousedown', () => { row.draggable = true; });
  grip.addEventListener('mouseup', () => { row.draggable = false; });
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

function lineRow(v = {}, after = null) {
  const row = document.createElement('div');
  row.className = 'line';
  row.innerHTML = `<button class="ico grip" title="${esc(t('reorder'))}" aria-label="${esc(t('reorder_label'))}">⠿</button>
    <input data-k="description" placeholder="${esc(t('description'))}"><input type="date" data-k="date">
    <input data-k="hours" inputmode="decimal" placeholder="${esc(t('hrs'))}"><input data-k="rate" inputmode="decimal" placeholder="${esc(t('rate'))}">
    <button class="ico dup" title="${esc(t('dup_line'))}">⧉</button><button class="ico del" title="${esc(t('remove'))}">×</button>`;
  const set = (k, val) => { row.querySelector(`[data-k=${k}]`).value = val; };
  set('date', v.date || today()); set('description', v.description || ''); set('hours', v.hours || ''); set('rate', v.rate ?? S.values.DEFAULT_RATE ?? '');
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
    address: $('#f-addr').value.trim(), project: $('#f-project').value.trim(),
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
    else localStorage.setItem(DRAFT_KEY, JSON.stringify({ number: f.number, date: f.dateISO, billTo: f.billTo, address: f.address, project: f.project, lines: f.lines.map((l) => ({ date: l.iso, description: l.description, hours: l.hours, rate: l.rate })) }));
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
  return {
    number: f.number, date: f.dateISO ? longFromISO(f.dateISO) : '', bill_to: f.billTo, bill_to_address: f.address, project: f.project,
    lines: f.lines.filter((l) => l.description || l.hours).map(({ date, description, hours, rate }) => ({ date, description, hours, rate })),
  };
}

function refresh() {
  const f = readForm();
  if (S.view === 'new' && !S.editId) saveDraft(f);
  const used = f.lines.filter((l) => l.description || l.hours);
  const hours = used.reduce((a, l) => a + (parseFloat(l.hours) || 0), 0);
  const total = used.reduce((a, l) => a + (parseFloat(l.hours) || 0) * (parseFloat(l.rate) || 0), 0);
  $('#tot').textContent = gbp(total);
  const terms = S.values.PAYMENT_TERMS_DAYS;
  $('#sub').textContent = `${t('hours_n', { n: hours.toFixed(1) })}${terms && f.dateISO ? ` · ${t('due_on', { date: shownLong(longFromISO(addDays(f.dateISO, Number(terms)))) })}` : ''}`;
  $('#warn').hidden = !f.lines.some((l) => l.iso && f.dateISO && l.iso > f.dateISO);
  requestPreview(() => api.previewHtml({ data: bodyFrom(f) }), 80);
}

async function suggestNumber() {
  const bill = $('#f-bill').value.trim();
  if (!bill) return;
  const known = S.clients.find((c) => c.billTo.toLowerCase() === bill.toLowerCase());
  if (known && !$('#f-addr').value.trim()) { $('#f-addr').value = known.address; refresh(); }
  if (S.nextTouched) return;
  const name = company(bill);
  const words = name.split(/\s+/);
  const prefix = known && known.prefix ? known.prefix : (words.length > 1 ? words.map((w) => w[0]).join('') : name.slice(0, 3)).toUpperCase();
  const res = await api.nextNumber(prefix);
  if (res.ok) { $('#f-number').value = res.number; refresh(); }
}

function viewNew(prefill = null, editId = null) {
  S.editId = editId;
  const draft = prefill ? null : loadDraft();
  $('#title').textContent = editId ? t('edit_invoice') : t('new_invoice');
  S.nextTouched = !!((prefill && prefill.number) || (draft && draft.number));
  $('#view').innerHTML = `<div class="cols"><div class="form">
    <p class="cap">${t('client')}</p><div class="g">
      <div class="fr"><label>${t('bill_to')}</label><input id="f-bill" list="clients" placeholder="${esc(t('bill_to_ph'))}" autocomplete="off"></div>
      <div class="fr"><label>${t('address')}</label><textarea id="f-addr" placeholder="${esc(t('optional'))}"></textarea></div>
      <div class="fr"><label>${t('project')}</label><input id="f-project" placeholder="${esc(t('project_ph'))}"></div></div>
    <p class="cap">${t('invoice')}</p><div class="g">
      <div class="fr"><label>${t('number')}</label><input id="f-number"></div>
      <div class="fr"><label>${t('date')}</label><input id="f-date" type="date"></div></div>
    <p class="cap">${t('work')}</p><div class="g" id="lines"></div>
    <button class="link" id="add">${t('add_line')}</button>
    <div class="warn" id="warn" hidden>${t('warn_dates')}</div>
    <div class="bar"><button class="btn primary" id="go">${t('save')}</button><span class="note" id="msg"></span>
      <div class="tot"><div class="note" id="sub"></div><b id="tot"></b></div></div>
  </div><div class="preview" id="preview"></div></div>
  <datalist id="clients">${S.clients.map((c) => `<option value="${esc(c.billTo)}">`).join('')}</datalist>`;
  $('#f-addr').closest('.fr').hidden = hides('address');
  $('#f-project').closest('.fr').hidden = hides('project');
  $('#f-date').value = today();
  if (prefill) {
    $('#f-bill').value = prefill.billTo; $('#f-addr').value = prefill.address; $('#f-project').value = prefill.project; $('#f-number').value = prefill.number || '';
    if (prefill.dateISO) $('#f-date').value = prefill.dateISO;
    prefill.lines.forEach((l) => $('#lines').appendChild(lineRow(l)));
  } else if (draft) {
    $('#f-bill').value = draft.billTo || ''; $('#f-addr').value = draft.address || ''; $('#f-project').value = draft.project || ''; $('#f-number').value = draft.number || '';
    if (draft.date) $('#f-date').value = draft.date;
    draft.lines.forEach((l) => $('#lines').appendChild(lineRow(l)));
  } else {
    $('#lines').appendChild(lineRow());
  }
  wireLineDrop($('#lines'));
  $('#add').onclick = () => { $('#lines').appendChild(lineRow()); refresh(); };
  $('#f-bill').addEventListener('change', suggestNumber);
  $('#f-number').addEventListener('input', () => { S.nextTouched = true; });
  $('#view').querySelector('.form').addEventListener('input', refresh);
  $('#go').onclick = generate;
  refresh();
  if (prefill && !prefill.number) suggestNumber();
}

async function generate() {
  const f = readForm();
  const body = { ...bodyFrom(f), editId: S.editId || undefined };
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

// ---------- past invoice ----------
function viewDetail(entry) {
  if (!entry) { go('new'); return; }
  $('#title').textContent = entry.number;
  const d = entry.data;
  const status = entry.effective || entry.status || 'draft';
  const segment = ['draft', 'sent', 'paid'].map((s) => `<button data-s="${s}" class="${(entry.status || 'draft') === s ? 'on' : ''}">${t(`st_${s}`)}</button>`).join('');
  $('#view').innerHTML = `<div class="cols"><div>
    <h1>${esc(entry.number)}</h1>
    <div class="g">
      <div class="info"><span>${t('client')}</span><span>${esc(entry.billTo)}</span></div>
      ${entry.project ? `<div class="info"><span>${t('project')}</span><span>${esc(entry.project)}</span></div>` : ''}
      <div class="info"><span>${t('date')}</span><span>${esc(shownLong(entry.date))}</span></div>
      <div class="info"><span>${t('total')}</span><span class="stat">${status !== 'draft' ? `<i class="dot ${status}"></i>` : ''}${esc(entry.total)}</span></div>
      ${entry.sentAt ? `<div class="info"><span>${t('sent')}</span><span>${esc(shownLong(longFromISO(entry.sentAt)))}</span></div>` : ''}
      ${entry.dueISO ? `<div class="info"><span>${t('due')}</span><span class="${status === 'overdue' ? 'od' : ''}">${esc(shownLong(longFromISO(entry.dueISO)))}${status === 'overdue' ? ` · ${t(daysBetween(entry.dueISO, today()) === 1 ? 'overdue_one' : 'overdue_other', { n: daysBetween(entry.dueISO, today()) })}` : ''}</span></div>` : ''}
      ${entry.paidAt ? `<div class="info"><span>${t('paid')}</span><span>${esc(shownLong(longFromISO(entry.paidAt)))}</span></div>` : ''}</div>
    ${S.history.some((e) => e.id === entry.id) ? `<p class="cap">${t('status')}</p><div class="seg" id="seg">${segment}</div>` : ''}
    <div class="bar"><button class="btn primary" id="copy">${t('copy_email')}</button><button class="btn" id="pdf">${t('open_pdf')}</button><button class="btn" id="rev">${t(OS === 'mac' ? 'show_finder' : 'show_folder')}</button><button class="btn" id="edit">${t('edit')}</button><button class="btn" id="dup">${t('dup_new')}</button></div>
    <div class="bar"><span class="note" id="msg"></span></div>
    ${S.history.some((e) => e.id === entry.id) ? `<div class="bar"><button class="btn danger" id="del">${t('remove_history')}</button></div>` : ''}
  </div><div class="preview" id="preview"></div></div>`;
  if (entry.pdf && OS === 'mac') requestPreview(() => api.previewPdf(entry.pdf), 0);
  else requestPreview(() => api.previewHtml({ data: d, config: null }), 0);
  const msg = $('#msg');
  $('#pdf').onclick = async () => { const r = await api.openFile(entry.pdf); if (!r.ok) { msg.className = 'note err'; msg.textContent = t('pdf_moved'); } };
  $('#rev').onclick = () => api.reveal(entry.pdf || entry.docx);
  $('#copy').onclick = async () => {
    let email = S.emails[entry.id];
    if (!email) { const r = await api.entryEmail(entry.id); if (!r.ok) { msg.className = 'note err'; msg.textContent = r.error; return; } email = r.email; }
    const r = await api.copyEmail(email);
    msg.className = r.ok ? 'note ok' : 'note err';
    msg.textContent = r.ok ? t('copied_subject', { subject: email.subject }) : r.error;
  };
  $('#dup').onclick = () => viewNew({
    billTo: d.bill_to, address: d.bill_to_address || '', project: d.project, number: '',
    lines: d.lines.map((l) => ({ date: isoFromDMY(l.date) || today(), description: l.description, hours: l.hours, rate: l.rate })),
  });
  $('#edit').onclick = () => viewNew({
    billTo: d.bill_to, address: d.bill_to_address || '', project: d.project, number: d.number, dateISO: isoFromLong(d.date),
    lines: d.lines.map((l) => ({ date: isoFromDMY(l.date) || today(), description: l.description, hours: l.hours, rate: l.rate })),
  }, S.history.some((e) => e.id === entry.id) ? entry.id : null);
  const seg = $('#seg');
  if (seg) seg.querySelectorAll('button').forEach((b) => { b.onclick = async () => { await api.updateEntry(entry.id, { status: b.dataset.s }); await reload(); go('detail', entry.id); }; });
  const del = $('#del');
  if (del) del.onclick = async () => {
    if (del.dataset.armed !== '1') { del.dataset.armed = '1'; del.textContent = t('click_remove'); return; }
    await api.removeEntry(entry.id); await reload(); go('new');
  };
}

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
    number: 'AL-2026-001', date: longFromISO(today()), bill_to: 'Jane Smith, Acme Ltd', bill_to_address: '1 High Street\nTown, AB1 2CD', project: 'Website redesign',
    lines: [{ date: dmyFromISO(today()), description: 'Development work', hours: '8', rate: values.DEFAULT_RATE || '20' }],
  };
  requestPreview(() => api.previewHtml({ data, config: values }), 120);
}

function viewSettings() {
  $('#title').textContent = t('settings');
  const by = Object.fromEntries((S.fields || []).map((f) => [f.key, f]));
  const row = (k) => `<div class="fr"><label>${esc(t(`f_${k}`))}</label><input data-key="${k}" autocomplete="off" placeholder="${esc(hint(k))}"></div>`;
  $('#view').innerHTML = `<div class="cols"><div>
    ${GROUPS.map(([title, keys]) => `<p class="cap">${t(title)}</p><div class="g">${keys.map(row).join('')}</div>`).join('')}
    <p class="cap">${t('g_form')}</p><div class="g">
      <div class="fr"><label>${t('show_address')}</label><button class="sw" id="show-address" role="switch"></button></div>
      <div class="fr"><label>${t('project')}</label><button class="sw" id="show-project" role="switch"></button></div></div>
    <p class="cap">${t('g_app')}</p><div class="g">
      <div class="fr"><label>${t('appearance')}</label><div class="seg icons end" id="appearance">
        ${[['system', ICON_MONITOR], ['light', ICON_SUN], ['dark', ICON_MOON]].map(([a, svg]) => `<button data-a="${a}" title="${esc(t(`ap_${a}`))}" aria-label="${esc(t(`ap_${a}`))}">${svg}</button>`).join('')}</div></div>
      <div class="fr"><label>${t('invoice_style')}</label><select id="style">${(S.styles || []).map((a) => `<option value="${a}">${t(`style_${a}`)}</option>`).join('')}</select></div>
      <div class="fr"><label>${t('logo')}</label><div class="logo-pick end"><img class="logo-thumb" id="logo-img" alt="" title="${esc(t('change_logo'))}" hidden>
        <button class="link" id="logo-choose">${t('choose')}</button><button class="link" id="logo-clear" hidden>${t('remove')}</button></div></div>
      <div class="fr"><label>${t('accent')}</label><div class="swatches" id="accent">
        ${(S.accents || []).map((a) => `<button data-a="${a.hex}" title="${esc(a.name)}" style="background:#${a.hex}"></button>`).join('')}</div></div>
      <div class="fr"><label>${t('text_size')}</label><select id="size">${(S.textSizes || []).map((a) => `<option value="${a}">${t(`size_${a}`)}</option>`).join('')}</select></div>
      <div class="fr"><label>${t('font')}</label><select id="font">${(S.fonts || []).map((f) => `<option value="${esc(f.name)}">${esc(f.name ? f.label : t('font_match'))}</option>`).join('')}</select></div>
      <div class="fr"><label>${t('language')}</label><select id="language">${(S.langs || []).map((l) => `<option value="${l.code}">${esc(l.name)}</option>`).join('')}</select></div>
      <div class="fr"><label>${t('currency')}</label><select id="currency">${(S.currencies || []).map((c) => `<option value="${c.code}">${c.code} ${esc(c.symbol.trim())} · ${esc(c.name)}</option>`).join('')}</select></div>
      <div class="fr"><label>${t('keep_history')}</label><button class="sw" id="keep" role="switch"></button></div>
      <div class="fr"><label>${t('log_files')}</label><button class="link end" id="logs">${t('open_folder')}</button></div>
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
  let style = S.values.STYLE || 'classic';
  let accent = S.values.ACCENT || '2563EB';
  const hiddenNow = new Set(String(S.values.FORM_HIDE || '').split(',').filter(Boolean));
  const paint = () => {
    $('#appearance').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.a === appearance));
    $('#keep').classList.toggle('on', keep);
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
  paint();
  $('#appearance').querySelectorAll('button').forEach((b) => { b.onclick = () => { appearance = b.dataset.a; paint(); S.queueSave(0); }; });
  $('#keep').onclick = () => { keep = !keep; paint(); S.queueSave(0); };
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
  $('#font').value = S.values.FONT || '';
  $('#font').onchange = settingsPreview;
  $('#language').value = S.lang || 'en';
  $('#language').onchange = async () => {
    await api.saveConfig({ ...S.collect(), LANGUAGE: $('#language').value });
    await reload(); renderSide(); viewSettings();
  };
  $('#size').value = S.values.TEXT_SIZE || 'medium';
  $('#size').onchange = () => { settingsPreview(); S.queueSave(0); };
  $('#accent').querySelectorAll('button').forEach((b) => { b.onclick = () => { accent = b.dataset.a; paint(); settingsPreview(); S.queueSave(0); }; });
  $('#view').addEventListener('input', () => { settingsPreview(); S.queueSave(600); });
  const msg = $('#msg');
  const clear = $('#clear');
  clear.onclick = async () => {
    if (clear.dataset.armed !== '1') { clear.dataset.armed = '1'; clear.textContent = t('click_clear'); return; }
    await api.clearHistory(); await reload(); renderSide(); clear.dataset.armed = ''; clear.textContent = t('clear_history');
    msg.className = 'note ok'; msg.textContent = t('history_cleared');
  };
  S.collect = () => {
    const values = {};
    document.querySelectorAll('input[data-key]').forEach((el) => { values[el.dataset.key] = el.value; });
    values.APPEARANCE = appearance;
    values.CURRENCY = $('#currency').value;
    values.STYLE = style; values.ACCENT = accent; values.FONT = $('#font').value; values.TEXT_SIZE = $('#size').value; values.LANGUAGE = $('#language').value;
    values.KEEP_HISTORY = keep ? 'on' : 'off';
    values.LOGO = S.values.LOGO || '';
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

// ---------- update toast ----------
api.onUpdateReady(() => { $('#toast').hidden = false; });
$('#toast-x').onclick = () => { $('#toast').hidden = true; };
$('#toast-go').onclick = async () => {
  if (S.flush) S.flush(); // settings typed a moment ago are saved first; the invoice draft already autosaves
  await api.restart();
};

// ---------- start ----------
$('#nav-new').onclick = () => go('new');
$('#nav-settings').onclick = () => go('settings');
(async () => {
  await reload();
  go('new');
})();
