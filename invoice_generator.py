#!/usr/bin/env python3
"""Fill the Word invoice template and export a PDF.

    python3 invoice_generator.py invoice.json     build from a JSON file
    python3 invoice_generator.py ui               open the web form

The template stays in Documents. Your own details (bank, contact) live in the
hidden `.env` next to this file, which is mode 0600 and never committed.
"""
import json
import os
import re
import shutil
import subprocess
import sys
import zipfile
from datetime import date, datetime, timedelta
from decimal import Decimal
from pathlib import Path
from xml.sax.saxutils import escape

HERE = Path(__file__).resolve().parent
INVOICES = Path.home() / "Documents" / "Work" / "Invoices"
TEMPLATE = Path(os.environ.get("INVOICE_TEMPLATE", INVOICES / "template.docx"))
OUT_ROOT = Path(os.environ.get("INVOICE_OUT", INVOICES))
ENV_PATH = Path(os.environ.get("INVOICE_ENV", HERE / ".env"))
SOFFICE = shutil.which("soffice") or "/opt/homebrew/bin/soffice"

# key: (label, sensitive). Blank values leave the template's own text alone.
FIELDS = {
    "NAME": ("Name", False),
    "ADDRESS": ("Address", False),
    "EMAIL": ("Email", False),
    "PHONE": ("Phone", False),
    "VAT_NUMBER": ("VAT number", False),
    "VAT_NOTE": ("VAT note if not registered (e.g. VAT not applicable)", False),
    "PAYMENT_TERMS_DAYS": ("Payment terms (days)", False),
    "ACCOUNT_NAME": ("Account name", False),
    "ACCOUNT_NUMBER": ("Account number", True),
    "SORT_CODE": ("Sort code", True),
    "DEFAULT_RATE": ("Default hourly rate (£)", False),
}
MASK = "••••"
TEXT = r"<w:t(?:\s[^>]*)?>(.*?)</w:t>"
CELL_MARGINS = '<w:tblCellMar><w:left w:w="10" w:type="dxa"/><w:right w:w="10" w:type="dxa"/></w:tblCellMar>'


def load_config():
    values = {}
    if ENV_PATH.exists():
        for line in ENV_PATH.read_text(encoding="utf8").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, raw = line.split("=", 1)
            raw = raw.strip()
            values[key.strip()] = json.loads(raw) if raw.startswith('"') else raw
    return {key: values.get(key, "") for key in FIELDS}


def save_config(values):
    body = "\n".join(f"{k}={json.dumps(values.get(k, ''), ensure_ascii=False)}" for k in FIELDS)
    tmp = ENV_PATH.with_name(ENV_PATH.name + ".tmp")
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf8") as f:
        f.write("# invoice-generator private details. Do not commit or share.\n" + body + "\n")
    os.replace(tmp, ENV_PATH)
    os.chmod(ENV_PATH, 0o600)


def masked(config):
    return {k: (MASK + v[-2:] if FIELDS[k][1] and v else v) for k, v in config.items()}


def merge_saved(posted):
    """Posted values win, except a masked sensitive value keeps what is stored."""
    current = load_config()
    merged = {}
    for key in FIELDS:
        value = str(posted.get(key, "")).strip()
        merged[key] = current[key] if FIELDS[key][1] and value.startswith(MASK) else value
    return merged


def money(value):
    return f"£{Decimal(value):,.2f}"


def hours_text(value):
    return f"{Decimal(value):.1f}"


def long_date(d):
    return f"{d.day} {d:%B %Y}"


def slug(text):
    return re.sub(r"[^A-Za-z0-9]+", "-", text).strip("-")


def fill(xml, placeholder, value):
    """Replace one placeholder text node; fail loudly if the template changed."""
    old = f">{placeholder}<"
    if old not in xml:
        raise ValueError(f"template has no {placeholder}")
    text = escape(value).replace("\n", '</w:t><w:br/><w:t xml:space="preserve">')
    return xml.replace(old, f">{text}<", 1)


def build_lines(lines):
    """Normalise input lines to display strings and work out the totals."""
    rows, total, total_hours = [], Decimal(0), Decimal(0)
    for line in lines:
        hours = Decimal(str(line["hours"])) if str(line.get("hours", "")).strip() else None
        rate = Decimal(str(line["rate"])) if str(line.get("rate", "")).strip() else None
        if hours is not None and rate is not None:
            amount = hours * rate
        else:
            amount = Decimal(str(line["amount"]))
        total += amount
        total_hours += hours or 0
        rows.append((
            line["date"], line["description"],
            hours_text(hours) if hours is not None else "",
            money(rate) if rate is not None else "",
            money(amount),
        ))
    return rows, total, total_hours


def set_text(fragment, value):
    return re.sub(r"(<w:t(?:\s[^>]*)?>)(.*?)(</w:t>)", lambda m: m.group(1) + escape(value) + m.group(3),
                  fragment, count=1, flags=re.S)


def tighten_tables(xml):
    """LibreOffice's default cell margins wrap the narrow columns; Word's saved copy sets these."""
    def one(m):
        table = m.group(0)
        return table if "<w:tblCellMar>" in table else table.replace("</w:tblPr>", CELL_MARGINS + "</w:tblPr>", 1)
    return re.sub(r"<w:tbl>.*?</w:tbl>", one, xml, flags=re.S)


def payment_rows(table):
    """Yield (label, value cell xml, row xml) for each row of the payment table."""
    for row in re.findall(r"<w:tr[ >].*?</w:tr>", table, re.S):
        cells = re.findall(r"<w:tc>.*?</w:tc>", row, re.S)
        label = "".join(re.findall(TEXT, cells[0], re.S))
        yield label, cells[1], row


def template_details(template=TEMPLATE):
    """The name and bank details currently typed into the template."""
    with zipfile.ZipFile(template) as z:
        xml = z.read("word/document.xml").decode("utf8")
    head = xml[:xml.find("<w:tbl>")]
    name = "".join(re.findall(TEXT, re.findall(r"<w:p[ >].*?</w:p>", head, re.S)[1], re.S))
    pay = {label: "".join(re.findall(TEXT, cell, re.S))
           for label, cell, _ in payment_rows(re.findall(r"<w:tbl>.*?</w:tbl>", xml, re.S)[3])}
    return {"NAME": name, "ACCOUNT_NAME": pay.get("Account name:", ""),
            "ACCOUNT_NUMBER": pay.get("Account number:", ""), "SORT_CODE": pay.get("Sort code:", "")}


def apply_config(xml, config, extra_rows=()):
    """Put the saved name, contact lines and bank details into the template."""
    tables = re.findall(r"<w:tbl>.*?</w:tbl>", xml, re.S)
    head_end = xml.find("<w:tbl>")
    paragraphs = re.findall(r"<w:p[ >].*?</w:p>", xml[:head_end], re.S)
    name_para = paragraphs[1]
    new_name = set_text(name_para, config["NAME"]) if config["NAME"] else name_para

    contact = [config["ADDRESS"], " · ".join(x for x in (config["EMAIL"], config["PHONE"]) if x),
               f"VAT number: {config['VAT_NUMBER']}" if config["VAT_NUMBER"] else config["VAT_NOTE"]]
    contact = [c for c in contact if c]
    if contact:
        def spaced(para, after):
            return para.replace('<w:spacing w:after="300"/>', f'<w:spacing w:after="{after}"/>')
        new_name = spaced(new_name, 0)
        lines = [spaced(set_text(name_para, c), 300 if i == len(contact) - 1 else 0)
                 for i, c in enumerate(contact)]
        new_name += "".join(lines)
    xml = xml.replace(name_para, new_name, 1)

    pay = tables[3]
    wanted = {"Account name:": config["ACCOUNT_NAME"], "Account number:": config["ACCOUNT_NUMBER"],
              "Sort code:": config["SORT_CODE"]}
    new_pay = pay
    for label, cell, row in payment_rows(pay):
        if wanted.get(label):
            new_pay = new_pay.replace(row, row.replace(cell, set_text(cell, wanted[label]), 1), 1)
    if extra_rows:
        last = [row for _, _, row in payment_rows(new_pay)][-1]
        label_cell, value_cell = re.findall(r"<w:tc>.*?</w:tc>", last, re.S)[:2]
        added = "".join(last.replace(label_cell, set_text(label_cell, label), 1)
                        .replace(value_cell, set_text(value_cell, value), 1) for label, value in extra_rows)
        new_pay = new_pay.replace(last, last + added, 1)
    return xml.replace(pay, new_pay, 1)


def payment_extras(data, config):
    """Reference and due date rows added under the bank details."""
    extras = [("Payment reference:", data["number"])]
    days = str(config["PAYMENT_TERMS_DAYS"]).strip()
    if days:
        try:
            due = datetime.strptime(data["date"], "%d %B %Y") + timedelta(days=int(days))
            extras.append(("Payment due:", f"{due.day} {due:%B %Y} ({days} days)"))
        except ValueError:
            pass
    return extras


def render_docx(data, template=TEMPLATE, config=None):
    rows, total, total_hours = build_lines(data["lines"])
    config = load_config() if config is None else config
    address = (data.get("bill_to_address") or "").strip()
    bill_to = data["bill_to"] + ("\n" + address if address else "")
    with zipfile.ZipFile(template) as z:
        parts = {n: z.read(n) for n in z.namelist()}
    xml = parts["word/document.xml"].decode("utf8")
    t_head, t_work, t_total, _ = re.findall(r"<w:tbl>.*?</w:tbl>", xml, re.S)

    head = t_head
    for placeholder, value in (
        ("[Invoice number]", data["number"]),
        ("[Date]", data["date"]),
        ("[Client contact, Client company]", bill_to),
        ("[Project name]", data["project"]),
    ):
        head = fill(head, placeholder, value)

    work_rows = re.findall(r"<w:tr[ >].*?</w:tr>", t_work, re.S)
    out_rows = []
    for d, desc, h, r, amt in rows:
        row = work_rows[1]
        for placeholder, value in (
            ("[DD/MM/YYYY]", d), ("[Description of work]", desc), ("[0.0]", h),
            ("[£0.00]", r), ("[£0.00]", amt),
        ):
            row = fill(row, placeholder, value)
        out_rows.append(row)
    work = t_work.replace(work_rows[1], "".join(out_rows))

    totals = fill(t_total, "[0.0]", hours_text(total_hours))
    totals = fill(totals, "[£0.00]", money(total))

    for old, new in ((t_head, head), (t_work, work), (t_total, totals)):
        xml = xml.replace(old, new, 1)
    xml = apply_config(xml, config, payment_extras(data, config))
    xml = tighten_tables(xml)
    parts["word/document.xml"] = xml.encode("utf8")
    return parts


def next_number(prefix, year=None, root=None):
    """Next PREFIX-YYYY-NNN, looking at files already in the invoices folder."""
    year = year or date.today().year
    root = root or OUT_ROOT
    pattern = re.compile(rf"^{re.escape(prefix)}-{year}-(\d+)")
    used = [int(m.group(1)) for p in root.rglob("*") if (m := pattern.match(p.name))]
    return f"{prefix}-{year}-{max(used, default=0) + 1:03d}"


def generate(data, out_dir=None, pdf=True, template=TEMPLATE, config=None):
    client = data.get("client") or data["bill_to"].split(",")[-1].strip()
    out_dir = Path(out_dir) if out_dir else OUT_ROOT / slug(client)
    out_dir.mkdir(parents=True, exist_ok=True)
    owner = (load_config() if config is None else config)["NAME"] or template_details(template)["NAME"]
    base = f"{data['number']}_{slug(owner) or 'Invoice'}_{slug(client)}-Invoice"
    docx_path = out_dir / f"{base}.docx"
    parts = render_docx(data, template, config)
    with zipfile.ZipFile(docx_path, "w", zipfile.ZIP_DEFLATED) as z:
        for name, content in parts.items():
            z.writestr(name, content)
    pdf_path = None
    if pdf:
        subprocess.run(
            [SOFFICE, "--headless", "--convert-to", "pdf", "--outdir", str(out_dir), str(docx_path)],
            check=True, capture_output=True, timeout=120,
        )
        pdf_path = docx_path.with_suffix(".pdf")
    return docx_path, pdf_path


def main(argv):
    if len(argv) >= 2 and argv[1] == "ui":
        sys.path.insert(0, str(HERE))
        import invoice_ui
        invoice_ui.serve()
        return
    if len(argv) < 2:
        sys.exit(__doc__)
    data = json.loads(Path(argv[1]).read_text())
    data.setdefault("date", long_date(date.today()))
    docx_path, pdf_path = generate(data, pdf="--no-pdf" not in argv)
    print(docx_path)
    if pdf_path:
        print(pdf_path)


if __name__ == "__main__":
    main(sys.argv)
