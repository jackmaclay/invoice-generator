"""Local web form for invoice_generator. Serves on 127.0.0.1 only."""
import json
import os
import subprocess
import threading
from decimal import Decimal, InvalidOperation
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

import invoice_generator as gen

PORT = int(os.environ.get("INVOICE_PORT", 8765))

PAGE = """<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Invoice</title>
<style>
:root { --bg:#fafafa; --card:#fff; --ink:#111; --mute:#777; --line:#e6e6e6; --accent:#111; --on:#fff; }
@media (prefers-color-scheme: dark) {
  :root { --bg:#0d0d0f; --card:#161619; --ink:#f2f2f2; --mute:#8b8b92; --line:#26262b; --accent:#f2f2f2; --on:#111; }
}
* { box-sizing: border-box; }
body { margin:0; background:var(--bg); color:var(--ink); font:15px/1.4 -apple-system, "SF Pro Text", Helvetica, Arial, sans-serif; }
main { max-width:680px; margin:0 auto; padding:48px 20px 80px; }
header { display:flex; justify-content:space-between; align-items:baseline; margin:0 0 24px; }
h1 { font-size:22px; font-weight:600; letter-spacing:-.01em; margin:0; }
nav button { background:none; border:0; font:inherit; color:var(--mute); cursor:pointer; padding:4px 0 4px 16px; }
nav button.on { color:var(--ink); }
.card { background:var(--card); border:1px solid var(--line); border-radius:16px; padding:24px; }
label { display:block; font-size:12px; color:var(--mute); margin:0 0 6px; }
input, textarea { width:100%; padding:10px 12px; font:inherit; color:var(--ink); background:transparent;
        border:1px solid var(--line); border-radius:10px; outline:none; }
textarea { resize:none; }
input:focus, textarea:focus { border-color:var(--mute); }
.warn { color:#c77d00; font-size:12px; margin-top:6px; display:none; }
.grid { display:grid; grid-template-columns:1fr 1fr; gap:14px; }
.full { grid-column:1 / -1; }
h2 { font-size:12px; font-weight:500; color:var(--mute); text-transform:uppercase; letter-spacing:.06em; margin:28px 0 12px; }
.line { display:grid; grid-template-columns:130px 1fr 60px 70px 22px 22px; gap:8px; margin-bottom:8px; align-items:center; }
.line button { background:none; border:0; color:var(--mute); font-size:17px; cursor:pointer; padding:0; line-height:1; }
.line button:hover, .add:hover, .quiet:hover { color:var(--ink); }
.add, .quiet { background:none; border:0; color:var(--mute); font:inherit; cursor:pointer; padding:6px 0; }
.total { display:flex; justify-content:space-between; align-items:baseline; margin-top:22px; padding-top:18px; border-top:1px solid var(--line); }
.total span { color:var(--mute); }
.total strong { font-size:26px; font-weight:600; letter-spacing:-.02em; }
.go { width:100%; margin-top:22px; padding:13px; font:inherit; font-weight:600; color:var(--on); background:var(--accent);
      border:0; border-radius:12px; cursor:pointer; }
.go:disabled { opacity:.5; cursor:default; }
.msg { margin-top:18px; padding:16px; border:1px solid var(--line); border-radius:12px; display:none; }
.msg a, .msg button { color:var(--ink); font:inherit; background:none; border:0; padding:0; margin-right:16px; cursor:pointer; text-decoration:underline; }
.err { color:#d33; margin-top:14px; display:none; }
.note { color:var(--mute); font-size:13px; margin:0 0 18px; }
.row { display:flex; gap:16px; align-items:center; margin-top:22px; }
.row .go { margin:0; width:auto; padding:11px 22px; }
footer { text-align:center; margin-top:28px; }
[hidden] { display:none !important; }
@media (max-width:560px) { .line { grid-template-columns:1fr 1fr 22px 22px; } .line input:nth-child(2) { grid-column:1 / -1; order:3; } }
</style></head><body><main>
<header><h1>Invoice</h1>
  <nav><button id="tab-new" class="on">New</button><button id="tab-set">Settings</button></nav></header>

<section id="new" class="card">
  <div class="grid">
    <div class="full"><label>Bill to</label><input id="bill_to" placeholder="Jane Smith, Acme Ltd" autofocus></div>
    <div class="full"><label>Client address (optional)</label><textarea id="bill_addr" rows="2" placeholder="1 High Street, Town, AB1 2CD"></textarea></div>
    <div class="full"><label>Project</label><input id="project" placeholder="Website redesign"></div>
    <div><label>Invoice number</label><input id="number"></div>
    <div><label>Invoice date</label><input id="date" type="date"><div class="warn" id="warn">Some work is dated after this invoice date.</div></div>
  </div>
  <h2>Work</h2>
  <div id="lines"></div>
  <button class="add" id="add">+ Add line</button>
  <div class="total"><span id="hrs">0.0 hours</span><strong id="total">£0.00</strong></div>
  <button class="go" id="go">Generate invoice</button>
  <div class="err" id="err"></div>
  <div class="msg" id="done"></div>
</section>

<section id="settings" class="card" hidden>
  <p class="note">Printed on every invoice. Saved only on this Mac, in a hidden <code>.env</code> file that only your user can read. Leave a field blank to keep the template's own text.</p>
  <div class="grid" id="fields"></div>
  <div class="row"><button class="go" id="save">Save</button><button class="quiet" id="fromtpl">Fill from template</button><span class="note" id="saved" style="margin:0"></span></div>
</section>

<footer><button class="quiet" id="quit">Quit</button></footer>
</main>
<script>
const $ = id => document.getElementById(id);
const iso = d => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const today = iso(new Date());
let rate = "";
$("date").value = today;

function show(tab) {
  $("new").hidden = tab !== "new"; $("settings").hidden = tab !== "set";
  $("tab-new").className = tab === "new" ? "on" : ""; $("tab-set").className = tab === "set" ? "on" : "";
}
$("tab-new").onclick = () => show("new");
$("tab-set").onclick = () => { show("set"); loadSettings(); };

function addLine(v = {}, after = null) {
  const row = document.createElement("div");
  row.className = "line";
  row.innerHTML = `<input type="date"><input placeholder="Description">
    <input inputmode="decimal" placeholder="Hrs"><input inputmode="decimal" placeholder="Rate">
    <button title="Duplicate, next day">⧉</button><button title="Remove">×</button>`;
  const [d, desc, h, r] = row.querySelectorAll("input");
  d.value = v.date || today; desc.value = v.description || ""; h.value = v.hours || ""; r.value = v.rate ?? rate;
  const [dup, del] = row.querySelectorAll("button");
  dup.onclick = () => {
    const next = new Date(d.value + "T12:00:00"); next.setDate(next.getDate() + 1);
    addLine({ date: iso(next), description: desc.value, hours: h.value, rate: r.value }, row);
    sum();
  };
  del.onclick = () => { row.remove(); sum(); };
  row.addEventListener("input", sum);
  after ? after.after(row) : $("lines").appendChild(row);
}
function lineData() {
  return [...$("lines").children].map(r => {
    const [d, desc, h, rt] = [...r.querySelectorAll("input")].map(i => i.value.trim());
    const [y, m, dd] = d.split("-");
    return { date: d ? `${dd}/${m}/${y}` : "", description: desc, hours: h, rate: rt };
  });
}
function checkDates() {
  const invoice = $("date").value;
  const late = [...$("lines").children].some(r => { const d = r.querySelector("input").value; return d && invoice && d > invoice; });
  $("warn").style.display = late ? "block" : "none";
}
$("date").addEventListener("input", checkDates);
function sum() {
  checkDates();
  let hrs = 0, total = 0;
  for (const l of lineData()) { const h = parseFloat(l.hours) || 0; hrs += h; total += h * (parseFloat(l.rate) || 0); }
  $("hrs").textContent = hrs.toFixed(1) + " hours";
  $("total").textContent = "£" + total.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
async function suggest() {
  const company = $("bill_to").value.split(",").pop().trim();
  if (!company || $("number").dataset.edited) return;
  const words = company.split(/\\s+/);
  const prefix = (words.length > 1 ? words.map(w => w[0]).join("") : company.slice(0, 3)).toUpperCase();
  const r = await fetch("/next?prefix=" + encodeURIComponent(prefix));
  $("number").value = (await r.json()).number;
}
$("bill_to").addEventListener("change", suggest);
$("number").addEventListener("input", () => $("number").dataset.edited = "1");
$("add").onclick = () => addLine();

$("go").onclick = async () => {
  $("err").style.display = "none"; $("done").style.display = "none";
  const [y, m, d] = $("date").value.split("-");
  const long = new Date(+y, m - 1, +d).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const body = { number: $("number").value.trim(), date: long, bill_to: $("bill_to").value.trim(),
                 bill_to_address: $("bill_addr").value.trim(), project: $("project").value.trim(), lines: lineData().filter(l => l.description || l.hours) };
  $("go").disabled = true;
  try {
    const r = await fetch("/generate", { method: "POST", body: JSON.stringify(body) });
    const out = await r.json();
    if (!r.ok) throw new Error(out.error);
    $("done").innerHTML = `<b>${out.number}</b> · ${out.total}<br><br>
      <a href="/file?path=${encodeURIComponent(out.pdf)}" target="_blank">Open PDF</a>
      <button id="rev">Show in Finder</button>`;
    $("rev").onclick = () => fetch("/reveal", { method: "POST", body: JSON.stringify({ path: out.pdf }) });
    $("done").style.display = "block";
  } catch (e) { $("err").textContent = e.message; $("err").style.display = "block"; }
  $("go").disabled = false;
};

async function loadSettings() {
  const { fields } = await (await fetch("/config")).json();
  $("fields").innerHTML = fields.map(f =>
    `<div class="${f.key === "ADDRESS" ? "full" : ""}"><label>${f.label}</label><input data-key="${f.key}" autocomplete="off"></div>`).join("");
  for (const f of fields) {
    const el = document.querySelector(`[data-key="${f.key}"]`);
    el.value = f.value;
    if (f.sensitive) el.addEventListener("focus", () => el.select());
  }
}
$("save").onclick = async () => {
  const values = {};
  document.querySelectorAll("[data-key]").forEach(el => values[el.dataset.key] = el.value);
  const r = await fetch("/config", { method: "POST", body: JSON.stringify(values) });
  const out = await r.json();
  $("saved").textContent = r.ok ? "Saved." : out.error;
  if (r.ok) { rate = out.rate; loadSettings(); }
};
$("fromtpl").onclick = async () => {
  const vals = await (await fetch("/config/template")).json();
  for (const [k, v] of Object.entries(vals)) { const el = document.querySelector(`[data-key="${k}"]`); if (el && v) el.value = v; }
  $("saved").textContent = "Filled from the template. Press Save to keep it.";
};
$("quit").onclick = async () => { await fetch("/quit", { method: "POST", body: "{}" }); document.body.innerHTML = "<p style='text-align:center;margin-top:30vh;color:#888'>Stopped. You can close this tab.</p>"; };

(async () => {
  rate = (await (await fetch("/config")).json()).rate;
  addLine();
})();
</script></body></html>
"""


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def send(self, code, body, ctype="application/json"):
        data = body if isinstance(body, bytes) else body.encode()
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def local_only(self):
        if self.headers.get("Host", "") not in (f"127.0.0.1:{PORT}", f"localhost:{PORT}"):
            self.send(403, json.dumps({"error": "forbidden"}))
            return False
        return True

    def safe_path(self, raw):
        path = Path(raw).resolve()
        if gen.OUT_ROOT.resolve() in path.parents and path.is_file():
            return path
        return None

    def do_GET(self):
        if not self.local_only():
            return
        url = urlparse(self.path)
        query = parse_qs(url.query)
        if url.path == "/":
            self.send(200, PAGE, "text/html; charset=utf-8")
        elif url.path == "/next":
            prefix = "".join(c for c in query.get("prefix", ["INV"])[0] if c.isalnum()).upper() or "INV"
            self.send(200, json.dumps({"number": gen.next_number(prefix)}))
        elif url.path == "/config":
            config = gen.load_config()
            fields = [{"key": k, "label": label, "sensitive": sens, "value": gen.masked(config)[k]}
                      for k, (label, sens) in gen.FIELDS.items()]
            self.send(200, json.dumps({"fields": fields, "rate": config["DEFAULT_RATE"]}))
        elif url.path == "/config/template":
            try:
                self.send(200, json.dumps(gen.template_details()))
            except Exception as e:
                self.send(400, json.dumps({"error": str(e)}))
        elif url.path == "/file":
            path = self.safe_path(query.get("path", [""])[0])
            if path and path.suffix == ".pdf":
                self.send(200, path.read_bytes(), "application/pdf")
            else:
                self.send(404, json.dumps({"error": "not found"}))
        else:
            self.send(404, json.dumps({"error": "not found"}))

    def do_POST(self):
        if not self.local_only():
            return
        payload = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))) or b"{}")
        if self.path == "/generate":
            try:
                for key in ("number", "bill_to", "project"):
                    if not payload.get(key):
                        raise ValueError(f"{key.replace('_', ' ')} is required")
                if not payload.get("lines"):
                    raise ValueError("add at least one line of work")
                _, total, _ = gen.build_lines(payload["lines"])
                docx_path, pdf_path = gen.generate(payload)
                self.send(200, json.dumps({"number": payload["number"], "total": gen.money(total),
                                           "docx": str(docx_path), "pdf": str(pdf_path)}))
            except Exception as e:
                self.send(400, json.dumps({"error": str(e)}))
        elif self.path == "/config":
            try:
                merged = gen.merge_saved(payload)
                if merged["DEFAULT_RATE"]:
                    Decimal(merged["DEFAULT_RATE"])
                if merged["PAYMENT_TERMS_DAYS"] and not merged["PAYMENT_TERMS_DAYS"].isdigit():
                    raise InvalidOperation
                gen.save_config(merged)
                self.send(200, json.dumps({"rate": merged["DEFAULT_RATE"]}))
            except InvalidOperation:
                self.send(400, json.dumps({"error": "Default rate and payment terms must be numbers"}))
        elif self.path == "/reveal":
            path = self.safe_path(payload.get("path", ""))
            if path:
                subprocess.run(["open", "-R", str(path)], check=False)
            self.send(200, "{}")
        elif self.path == "/quit":
            self.send(200, "{}")
            threading.Thread(target=self.server.shutdown, daemon=True).start()
        else:
            self.send(404, json.dumps({"error": "not found"}))


def serve():
    print(f"Invoice generator: http://localhost:{PORT}  (Ctrl-C to stop)")
    ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
