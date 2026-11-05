'use strict';
const $ = (selector, root = document) => root.querySelector(selector);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = () => iso(new Date());
const gbp = (n) => '£' + n.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const longFromISO = (s) => { const [y, m, d] = s.split('-').map(Number); return `${d} ${MONTHS[m - 1]} ${y}`; };
const isoFromLong = (text) => {
  const m = /^(\d{1,2}) ([A-Za-z]+) (\d{4})$/.exec(String(text).trim());
  return m && MONTHS.includes(m[2]) ? `${m[3]}-${String(MONTHS.indexOf(m[2]) + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}` : '';
};
const dmyFromISO = (s) => { const [y, m, d] = s.split('-'); return `${d}/${m}/${y}`; };
const isoFromDMY = (s) => { const [d, m, y] = s.split('/'); return y ? `${y}-${m}-${d}` : ''; };
const addDays = (s, n) => { const d = new Date(`${s}T12:00:00`); d.setDate(d.getDate() + n); return iso(d); };
const tail = (v) => (v ? '••••' + String(v).slice(-2) : '');
const company = (billTo) => String(billTo).split(',').pop().trim();

const S = { view: 'new', id: null, values: {}, keepHistory: true, history: [], clients: [], emails: {}, ephemeral: null, nextTouched: false };

const GROUPS = [
  ['You', ['NAME', 'ADDRESS', 'EMAIL', 'PHONE']],
  ['Tax', ['VAT_NUMBER', 'VAT_NOTE']],
  ['Payment', ['ACCOUNT_NAME', 'ACCOUNT_NUMBER', 'SORT_CODE', 'PAYMENT_TERMS_DAYS', 'DEFAULT_RATE']],
];
const HINTS = { ADDRESS: 'Street, town, postcode', VAT_NOTE: 'VAT not applicable', PAYMENT_TERMS_DAYS: '14', DEFAULT_RATE: '20' };

// ---------- the invoice, drawn like the Word template ----------
function paperHTML({ profile: p, number, dateISO, billTo, address, project, lines }) {
  const contact = [p.ADDRESS, [p.EMAIL, p.PHONE].filter(Boolean).join(' · '), p.VAT_NUMBER ? `VAT number: ${p.VAT_NUMBER}` : p.VAT_NOTE].filter(Boolean);
  const shown = lines.filter((l) => l.description || l.hours);
  let hours = 0;
  let total = 0;
  const rows = shown.map((l) => {
    const h = parseFloat(l.hours) || 0;
    const r = parseFloat(l.rate) || 0;
    hours += h;
    total += h * r;
    return `<tr><td>${esc(l.date)}</td><td>${esc(l.description)}</td><td class="n">${h ? h.toFixed(1) : ''}</td><td class="n">${r ? gbp(r) : ''}</td><td class="n">${h && r ? gbp(h * r) : ''}</td></tr>`;
  }).join('') || '<tr><td class="faint">DD/MM/YYYY</td><td class="faint">Description of work</td><td class="faint n">0.0</td><td class="faint n">£0.00</td><td class="faint n">£0.00</td></tr>';
  const due = p.PAYMENT_TERMS_DAYS && dateISO ? longFromISO(addDays(dateISO, Number(p.PAYMENT_TERMS_DAYS))) : '';
  const first = (p.NAME || '').split(' ')[0];
  const billLines = [billTo, ...String(address || '').split('\n').filter(Boolean)].map(esc).join('<br>');
  return `<div class="paper"><h2>INVOICE</h2>
    <div class="nm"><div>${esc(p.NAME) || '&nbsp;'}</div>${contact.map((c) => `<div>${esc(c)}</div>`).join('')}</div>
    <table class="meta"><tr><td>Invoice number:</td><td>${esc(number) || '<span class="faint">[Invoice number]</span>'}</td></tr>
      <tr><td>Invoice date:</td><td>${dateISO ? longFromISO(dateISO) : ''}</td></tr>
      <tr><td>Bill to:</td><td>${billLines || '<span class="faint">[Client contact, Client company]</span>'}</td></tr>
      <tr><td>Project:</td><td>${esc(project) || '<span class="faint">[Project name]</span>'}</td></tr></table>
    <h3>Work performed</h3>
    <table class="work"><tr><th>Date</th><th>Description</th><th>Hours</th><th>Rate</th><th>Amount</th></tr>${rows}</table>
    <table class="tt"><tr><td>Total hours</td><td>${hours.toFixed(1)}</td></tr><tr><td><b>Total due</b></td><td><b>${gbp(total)}</b></td></tr></table>
    <h3>Payment details</h3>
    <table class="pay"><tr><td>Account name:</td><td>${esc(p.ACCOUNT_NAME)}</td></tr><tr><td>Account number:</td><td>${esc(tail(p.ACCOUNT_NUMBER))}</td></tr>
      <tr><td>Sort code:</td><td>${esc(tail(p.SORT_CODE))}</td></tr><tr><td>Payment reference:</td><td>${esc(number)}</td></tr>
      ${due ? `<tr><td>Payment due:</td><td>${esc(due)} (${esc(p.PAYMENT_TERMS_DAYS)} days)</td></tr>` : ''}</table>
    <div class="thanks">Thanks,<br>${esc(first)}</div></div>`;
}

// ---------- sidebar ----------
const find = (id) => S.history.find((e) => e.id === id) || (S.ephemeral && S.ephemeral.id === id ? S.ephemeral : null);

function renderSide() {
  $('#nav-new').classList.toggle('on', S.view === 'new');
  $('#nav-settings').classList.toggle('on', S.view === 'settings');
  const who = (S.values.NAME || '').trim();
  $('#who').textContent = who || 'Settings';
  $('#av').textContent = (who[0] || 'S').toUpperCase();
  $('#hist-label').hidden = !S.keepHistory;
  const box = $('#history');
  if (!S.keepHistory) { box.innerHTML = ''; return; }
  if (!S.history.length) { box.innerHTML = '<div class="empty-h">No invoices yet</div>'; return; }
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
  }
  if (hist.ok) { S.history = hist.items; S.clients = hist.clients; }
}

function go(view, id = null) {
  S.view = view;
  S.id = id;
  renderSide();
  if (view === 'new') viewNew();
  else if (view === 'settings') viewSettings();
  else viewDetail(find(id));
}

// ---------- new invoice ----------
function lineRow(v = {}, after = null) {
  const row = document.createElement('div');
  row.className = 'line';
  row.innerHTML = `<input data-k="description" placeholder="Description"><input type="date" data-k="date">
    <input data-k="hours" inputmode="decimal" placeholder="Hrs"><input data-k="rate" inputmode="decimal" placeholder="Rate">
    <button class="ico dup" title="Duplicate, next day">⧉</button><button class="ico del" title="Remove">×</button>`;
  const set = (k, val) => { row.querySelector(`[data-k=${k}]`).value = val; };
  set('date', v.date || today()); set('description', v.description || ''); set('hours', v.hours || ''); set('rate', v.rate ?? S.values.DEFAULT_RATE ?? '');
  const [dup, del] = row.querySelectorAll('button');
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

function refresh() {
  const f = readForm();
  const used = f.lines.filter((l) => l.description || l.hours);
  const hours = used.reduce((a, l) => a + (parseFloat(l.hours) || 0), 0);
  const total = used.reduce((a, l) => a + (parseFloat(l.hours) || 0) * (parseFloat(l.rate) || 0), 0);
  $('#tot').textContent = gbp(total);
  const terms = S.values.PAYMENT_TERMS_DAYS;
  $('#sub').textContent = `${hours.toFixed(1)} hours${terms && f.dateISO ? ` · due ${longFromISO(addDays(f.dateISO, Number(terms)))}` : ''}`;
  $('#warn').hidden = !f.lines.some((l) => l.iso && f.dateISO && l.iso > f.dateISO);
  $('#preview').innerHTML = paperHTML({ profile: S.values, ...f });
}

async function suggestNumber() {
  const bill = $('#f-bill').value.trim();
  if (!bill) return;
  const known = S.clients.find((c) => c.billTo.toLowerCase() === bill.toLowerCase());
  if (known && !$('#f-addr').value.trim()) $('#f-addr').value = known.address;
  if (S.nextTouched) return;
  const name = company(bill);
  const words = name.split(/\s+/);
  const prefix = known && known.prefix ? known.prefix : (words.length > 1 ? words.map((w) => w[0]).join('') : name.slice(0, 3)).toUpperCase();
  const res = await api.nextNumber(prefix);
  if (res.ok) { $('#f-number').value = res.number; refresh(); }
}

function viewNew(prefill = null) {
  $('#title').textContent = 'New invoice';
  S.nextTouched = !!(prefill && prefill.number);
  $('#view').innerHTML = `<div class="cols"><div class="form">
    <p class="cap">Client</p><div class="g">
      <div class="fr"><label>Bill to</label><input id="f-bill" list="clients" placeholder="Jane Smith, Acme Ltd" autocomplete="off"></div>
      <div class="fr"><label>Address</label><textarea id="f-addr" placeholder="Optional"></textarea></div>
      <div class="fr"><label>Project</label><input id="f-project" placeholder="Website redesign"></div></div>
    <p class="cap">Invoice</p><div class="g">
      <div class="fr"><label>Number</label><input id="f-number"></div>
      <div class="fr"><label>Date</label><input id="f-date" type="date"></div></div>
    <p class="cap">Work</p><div class="g" id="lines"></div>
    <button class="link" id="add">Add line</button>
    <div class="warn" id="warn" hidden>Some work is dated after the invoice date.</div>
    <div class="bar"><button class="btn primary" id="go">Generate</button><span class="note" id="msg"></span>
      <div class="tot"><div class="note" id="sub"></div><b id="tot"></b></div></div>
  </div><div class="preview" id="preview"></div></div>
  <datalist id="clients">${S.clients.map((c) => `<option value="${esc(c.billTo)}">`).join('')}</datalist>`;
  $('#f-date').value = today();
  if (prefill) {
    $('#f-bill').value = prefill.billTo; $('#f-addr').value = prefill.address; $('#f-project').value = prefill.project; $('#f-number').value = prefill.number || '';
    prefill.lines.forEach((l) => $('#lines').appendChild(lineRow(l)));
  } else {
    $('#lines').appendChild(lineRow());
  }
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
  const body = {
    number: f.number, date: f.dateISO ? longFromISO(f.dateISO) : '', bill_to: f.billTo, bill_to_address: f.address, project: f.project,
    lines: f.lines.filter((l) => l.description || l.hours).map(({ date, description, hours, rate }) => ({ date, description, hours, rate })),
  };
  const msg = $('#msg');
  msg.className = 'note'; msg.textContent = 'Generating…';
  $('#go').disabled = true;
  const res = await api.generate(body);
  $('#go').disabled = false;
  if (!res.ok) { msg.className = 'note err'; msg.textContent = res.error; return; }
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
  const segment = ['draft', 'sent', 'paid'].map((s) => `<button data-s="${s}" class="${(entry.status || 'draft') === s ? 'on' : ''}">${s[0].toUpperCase() + s.slice(1)}</button>`).join('');
  $('#view').innerHTML = `<div class="cols"><div>
    <h1>${esc(entry.number)}</h1>
    <div class="g">
      <div class="info"><span>Client</span><span>${esc(entry.billTo)}</span></div>
      <div class="info"><span>Project</span><span>${esc(entry.project)}</span></div>
      <div class="info"><span>Date</span><span>${esc(entry.date)}</span></div>
      <div class="info"><span>Total</span><span class="stat">${status !== 'draft' ? `<i class="dot ${status}"></i>` : ''}${esc(entry.total)}</span></div>
      ${entry.dueISO ? `<div class="info"><span>Due</span><span>${esc(longFromISO(entry.dueISO))}${status === 'overdue' ? ' · overdue' : ''}</span></div>` : ''}</div>
    ${S.history.some((e) => e.id === entry.id) ? `<p class="cap">Status</p><div class="seg" id="seg">${segment}</div>` : ''}
    <div class="bar"><button class="btn primary" id="copy">Copy email</button><button class="btn" id="pdf">Open PDF</button><button class="btn" id="rev">Show in Finder</button><button class="btn" id="dup">Duplicate as new</button></div>
    <div class="bar"><span class="note" id="msg"></span></div>
    ${S.history.some((e) => e.id === entry.id) ? '<div class="bar"><button class="btn danger" id="del">Remove from history</button></div>' : ''}
  </div><div class="preview">${paperHTML({
    profile: S.values, number: d.number, dateISO: isoFromLong(d.date), billTo: d.bill_to, address: d.bill_to_address, project: d.project,
    lines: d.lines.map((l) => ({ ...l, date: l.date })),
  })}</div></div>`;
  const msg = $('#msg');
  $('#pdf').onclick = async () => { const r = await api.openFile(entry.pdf); if (!r.ok) { msg.className = 'note err'; msg.textContent = 'The PDF has moved or been deleted.'; } };
  $('#rev').onclick = () => api.reveal(entry.pdf || entry.docx);
  $('#copy').onclick = async () => {
    let email = S.emails[entry.id];
    if (!email) { const r = await api.entryEmail(entry.id); if (!r.ok) { msg.className = 'note err'; msg.textContent = r.error; return; } email = r.email; }
    const r = await api.copyEmail(email);
    msg.className = r.ok ? 'note ok' : 'note err';
    msg.textContent = r.ok ? `Copied. Subject: ${email.subject}` : r.error;
  };
  $('#dup').onclick = () => viewNew({
    billTo: d.bill_to, address: d.bill_to_address || '', project: d.project, number: '',
    lines: d.lines.map((l) => ({ date: isoFromDMY(l.date) || today(), description: l.description, hours: l.hours, rate: l.rate })),
  });
  const seg = $('#seg');
  if (seg) seg.querySelectorAll('button').forEach((b) => { b.onclick = async () => { await api.updateEntry(entry.id, { status: b.dataset.s }); await reload(); go('detail', entry.id); }; });
  const del = $('#del');
  if (del) del.onclick = async () => {
    if (del.dataset.armed !== '1') { del.dataset.armed = '1'; del.textContent = 'Click again to remove'; return; }
    await api.removeEntry(entry.id); await reload(); go('new');
  };
}

// ---------- settings ----------
function typedValues() {
  const v = { ...S.values };
  document.querySelectorAll('[data-key]').forEach((el) => { v[el.dataset.key] = el.type === 'button' ? el.dataset.value : el.value; });
  return v;
}
function settingsPreview() {
  const p = typedValues();
  $('#preview').innerHTML = paperHTML({
    profile: p, number: 'AL-2026-001', dateISO: today(), billTo: 'Jane Smith, Acme Ltd', address: '1 High Street\nTown, AB1 2CD', project: 'Website redesign',
    lines: [{ date: dmyFromISO(today()), description: 'Development work', hours: '8', rate: p.DEFAULT_RATE || '20' }],
  });
}

function viewSettings() {
  $('#title').textContent = 'Settings';
  const by = Object.fromEntries((S.fields || []).map((f) => [f.key, f]));
  const row = (k) => `<div class="fr"><label>${esc(by[k].label)}</label><input data-key="${k}" autocomplete="off" placeholder="${esc(HINTS[k] || '')}"></div>`;
  $('#view').innerHTML = `<div class="cols"><div>
    ${GROUPS.map(([title, keys]) => `<p class="cap">${title}</p><div class="g">${keys.map(row).join('')}</div>`).join('')}
    <p class="cap">App</p><div class="g">
      <div class="fr"><label>Appearance</label><div style="justify-self:end" class="seg" id="appearance">
        ${['system', 'light', 'dark'].map((a) => `<button data-a="${a}">${a[0].toUpperCase() + a.slice(1)}</button>`).join('')}</div></div>
      <div class="fr"><label>Keep invoice history</label><button class="sw" id="keep" role="switch"></button></div>
      <div class="fr"><label>History</label><button class="link" id="clear" style="justify-self:end;padding:0">Clear history</button></div></div>
    <div class="bar"><button class="btn primary" id="save">Save</button><button class="btn" id="tpl">Import from template</button><span class="note" id="msg"></span></div>
  </div><div class="preview" id="preview"></div></div>`;
  for (const k of Object.keys(by)) {
    const el = document.querySelector(`[data-key="${k}"]`);
    if (el) { el.value = by[k].value; if (by[k].sensitive) el.addEventListener('focus', () => el.select()); }
  }
  let appearance = S.values.APPEARANCE || 'system';
  let keep = S.values.KEEP_HISTORY !== 'off';
  const paint = () => {
    $('#appearance').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.a === appearance));
    $('#keep').classList.toggle('on', keep);
  };
  paint();
  $('#appearance').querySelectorAll('button').forEach((b) => { b.onclick = () => { appearance = b.dataset.a; paint(); }; });
  $('#keep').onclick = () => { keep = !keep; paint(); };
  $('#view').addEventListener('input', settingsPreview);
  const msg = $('#msg');
  const clear = $('#clear');
  clear.onclick = async () => {
    if (clear.dataset.armed !== '1') { clear.dataset.armed = '1'; clear.textContent = 'Click again to clear'; return; }
    await api.clearHistory(); await reload(); renderSide(); clear.dataset.armed = ''; clear.textContent = 'Clear history';
    msg.className = 'note ok'; msg.textContent = 'History cleared';
  };
  $('#tpl').onclick = async () => {
    const r = await api.templateDetails();
    if (!r.ok) { msg.className = 'note err'; msg.textContent = r.error; return; }
    for (const [k, v] of Object.entries(r.values)) { const el = document.querySelector(`[data-key="${k}"]`); if (el && v) el.value = v; }
    settingsPreview();
    msg.className = 'note'; msg.textContent = 'Imported. Press Save to keep it.';
  };
  $('#save').onclick = async () => {
    const values = {};
    document.querySelectorAll('input[data-key]').forEach((el) => { values[el.dataset.key] = el.value; });
    values.APPEARANCE = appearance;
    values.KEEP_HISTORY = keep ? 'on' : 'off';
    const r = await api.saveConfig(values);
    if (!r.ok) { msg.className = 'note err'; msg.textContent = r.error; return; }
    await reload(); renderSide(); viewSettings();
    const m = $('#msg'); m.className = 'note ok'; m.textContent = 'Saved';
  };
  S.values = { ...S.values };
  settingsPreview();
}

// ---------- start ----------
$('#nav-new').onclick = () => go('new');
$('#nav-settings').onclick = () => go('settings');
(async () => {
  await reload();
  go('new');
})();
