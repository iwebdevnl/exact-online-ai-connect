#!/usr/bin/env python3
"""Gedeeld datamodel van de e-commerce cockpits (E-commerce Cockpit en Prijs & Marge Cockpit).

Beide cockpits lezen hetzelfde datablok, gebouwd uit factuurregels op grootboekniveau (verkoopboek),
factuurkoppen, artikelen, relaties en prijzen. Het werkt op een Facturen-abonnement van Exact Online:
er zijn geen orders, leveringen of voorraadposities nodig. De structuur staat in references/datamodel.md.

Regels staan compact als arrays (kolomvolgorde in LINE_COLS) zodat ook een webshop met tienduizenden
factuurregels per jaar in één pagina past.
"""
import json, re, datetime

LINE_COLS = ["inv", "date", "cust", "item", "qty", "amount", "vat", "vatPct", "gl", "channel", "journal", "kind"]
# kind: "S" regel op een verkoopfactuur (ook negatieve korting- of verrekenregels), "C" regel op een creditnota, "O" omzetboeking zonder factuur
COST_COLS = ["date", "item", "amount", "journal"]

DEFAULT_CHANNEL_RULES = [
    {"field": "salesChannel", "match": ".+", "channel": "{value}"},
    {"field": "journal", "match": "bol", "channel": "bol.com"},
    {"field": "journal", "match": "amazon", "channel": "Amazon"},
    {"field": "customerName", "match": "bol\\.com|bol com", "channel": "bol.com"},
    {"field": "customerName", "match": "amazon", "channel": "Amazon"},
    {"field": "yourRef", "match": "^(BOL|bol)[-_ ]?\\d", "channel": "bol.com"},
    {"field": "yourRef", "match": "^(AMZ|amazon)", "channel": "Amazon"},
    {"field": "customerKind", "match": "B2B", "channel": "B2B"},
    {"field": "*", "match": ".*", "channel": "Webshop"},
]
BUSINESS_RE = re.compile(r"\b(b\.?v\.?|n\.?v\.?|v\.?o\.?f\.?|c\.?v\.?|gmbh|ltd|limited|inc|bvba|sprl|sarl|s\.a\.|ag|holding|groep|group|bedrijf|bureau|kantoor|stichting|vereniging|gemeente|installatie|bouw|handel|techniek|service|solutions|consultancy|agency|partners|trading|zonen|zn\.?)\b", re.I)

def num(v, default=0.0):
    if v is None or v == "":
        return default
    try:
        return float(v)
    except (TypeError, ValueError):
        return default

def r2(v):
    return round(num(v) + 0.0, 2)

def day(s):
    if not s:
        return None
    return str(s)[:10]

def trim(s):
    return (s or "").strip() or None

def read_rows(path):
    with open(path, encoding="utf-8") as fh:
        txt = fh.read().strip()
    if not txt:
        return []
    if txt.startswith("["):
        return json.loads(txt)
    if txt.startswith("{"):
        try:
            obj = json.loads(txt)              # één object: een tool-antwoord met data/rows
            return obj.get("data") or (obj.get("results") or {}).get("rows") or obj.get("rows") or []
        except json.JSONDecodeError:
            pass                               # NDJSON: één object per regel
    return [json.loads(l) for l in txt.splitlines() if l.strip()]

ROW_CAP = 10000

def load_export(exports, name, required=False, complete=()):
    """Leest exports/<name>.json plus eventuele delen <name>-1.json, <name>-2.json ...

    Geeft (rijen, opgehaald). Een bestand dat ontbreekt is "niet opgehaald"; een bestand zonder rijen is
    "opgehaald en leeg". Dat verschil komt in de pagina terecht. Een bestand van precies 10.000 rijen is
    vrijwel zeker stil afgekapt en wordt geweigerd, tenzij de naam in `complete` staat.
    """
    import glob, os, sys
    first = os.path.join(exports, name + ".json")
    paths = ([first] if os.path.exists(first) else []) + sorted(glob.glob(os.path.join(exports, name + "-*.json")))
    if not paths:
        if required:
            sys.exit(f"FOUT: verplicht bestand ontbreekt: {first}")
        print(f"  {name}.json ontbreekt: niet opgehaald (de pagina meldt dat; het is geen nul)")
        return [], False
    rows = []
    for p in paths:
        part = read_rows(p)
        if isinstance(part, dict):
            part = part.get("data") or (part.get("results") or {}).get("rows") or part.get("rows") or []
        if len(part) == ROW_CAP and name not in complete:
            sys.exit(f"FOUT: {p} bevat precies {ROW_CAP} rijen. Een antwoord wordt op die grens stil afgekapt, dus dit "
                     f"bestand is vrijwel zeker onvolledig. Splits de vraag (per boekjaar of nummerbereik) en sla de delen op "
                     f"als {name}-1.json, {name}-2.json ..., of geef --complete {name} mee als de telling aan de bron precies {ROW_CAP} is.")
        rows += [r for r in part if isinstance(r, dict)]
    seen = set(); out = []; dup = 0
    for r in rows:
        k = r.get("ID") or r.get("id")
        if k is not None:
            if k in seen:
                dup += 1
                continue
            seen.add(k)
        out.append(r)
    extra = (f", {len(paths)} delen" if len(paths) > 1 else "") + (f", {dup} dubbele rijen uit overlappende delen overgeslagen" if dup else "")
    print(f"  {name}: {len(out)} regels{extra}")
    return out, True

def customer_kind(name, classification=None, vat_number=None):
    """B2B of B2C op basis van btw-nummer, classificatie of naamvorm. Een heuristiek; de skill zegt dat ook."""
    if vat_number:
        return "B2B"
    if classification and re.search(r"zakelijk|b2b|bedrijf|dealer|retailer|groothandel|wederverkoper", classification, re.I):
        return "B2B"
    if classification and re.search(r"particulier|consument|b2c|webshop", classification, re.I):
        return "B2C"
    return "B2B" if BUSINESS_RE.search(name or "") else "B2C"

def resolve_channel(rules, ctx):
    """Eerste regel die matcht wint. ctx: salesChannel, journal, customerName, classification, yourRef, customerKind."""
    for r in rules:
        f = r.get("field", "*")
        val = "" if f == "*" else (ctx.get(f) or "")
        if f == "*" or (val and re.search(r["match"], val, re.I)):
            ch = r["channel"].replace("{value}", val.strip())
            return ch
    return "Webshop"

def compute_controls(d):
    lines = d["lines"]; ci = LINE_COLS.index
    inv_col, amt_col, qty_col, kind_col, date_col = ci("inv"), ci("amount"), ci("qty"), ci("kind"), ci("date")
    years = sorted({l[date_col][:4] for l in lines})
    return {
        "lines": {"count": len(lines), "amount": r2(sum(l[amt_col] for l in lines)), "qty": r2(sum(l[qty_col] for l in lines))},
        "revenueByYear": {y: r2(sum(l[amt_col] for l in lines if l[date_col][:4] == y)) for y in years},
        "creditByYear": {y: r2(sum(l[amt_col] for l in lines if l[date_col][:4] == y and l[kind_col] == "C")) for y in years},
        "invoices": {"count": len(d["invoices"]), "amountExclVat": r2(sum(i["amount"] for i in d["invoices"])),
                     "creditNotes": sum(1 for i in d["invoices"] if i["type"] in (8021, 8024))},
        "cogs": {"count": len(d.get("cogs", [])), "amount": r2(sum(c[COST_COLS.index("amount")] for c in d.get("cogs", [])))},
        "items": {"count": len(d["items"]), "withCost": sum(1 for i in d["items"] if i["costStd"] or i["costAvg"]), "withListPrice": sum(1 for i in d["items"] if i["listPrice"])},
        "accounts": {"count": len(d["accounts"]), "b2b": sum(1 for a in d["accounts"] if a["kind"] == "B2B"), "b2c": sum(1 for a in d["accounts"] if a["kind"] == "B2C")},
        "receivables": {"count": len(d["receivables"]), "open": r2(sum(r["open"] for r in d["receivables"]))},
        "channels": sorted({l[ci("channel")] for l in lines}),
    }

def default_notes(d, controls):
    notes = {"scope": ("Omzet komt uit de verkoopboekingen in het grootboek (rekeningtype 110, exclusief jaarafsluiting) op regelniveau, met factuurnummer, relatie, artikel, aantal en btw-code. "
                       "Creditnota's tellen negatief mee. Kostprijs en marge zijn indicatief: aantal maal de kostprijs van het artikel (gemiddeld, anders standaard). "
                       "Kanalen zijn herkend uit verkoopkanaal, dagboek, relatie en referentie volgens de regels in de voettekst.")}
    if controls["items"]["withCost"] < controls["items"]["count"] * 0.5:
        notes["costThin"] = (f"Slechts {controls['items']['withCost']} van {controls['items']['count']} artikelen hebben een kostprijs; marge is voor de rest onbekend en staat apart.")
    if len(controls["channels"]) <= 1:
        notes["singleChannel"] = "In deze administratie is maar één verkoopkanaal herkend. Kanaalherkenning gebruikt verkoopkanaal, dagboek, relatienaam en referentie; pas de regels aan als de administratie kanalen anders vastlegt."
    return notes

def finalize(d, meta, notes=None, rules=None):
    controls = compute_controls(d)
    snapshot = meta.get("generated") or datetime.date.today().isoformat()
    years = sorted({int(y) for y in controls["revenueByYear"].keys()} | {int(i["date"][:4]) for i in d["invoices"] if i.get("date")})
    m = {
        "title": meta.get("title") or "E-commerce Cockpit", "maker": meta.get("maker") or "",
        "division": meta.get("division"), "divisionName": meta.get("divisionName") or "",
        "generated": snapshot, "source": meta.get("source") or "Exact Online",
        "currency": meta.get("currency") or "EUR", "years": years, "currentYear": meta.get("currentYear") or int(snapshot[:4]),
        "channels": controls["channels"], "channelRules": rules or DEFAULT_CHANNEL_RULES,
        "ossThreshold": meta.get("ossThreshold", 10000), "homeCountry": meta.get("homeCountry") or "NL",
        "notFetched": list(meta.get("notFetched") or []),
    }
    merged = default_notes(d, controls)
    for k, v in (notes or {}).items():
        if v is None:
            merged.pop(k, None)
        else:
            merged[k] = v
    m["notes"] = merged
    out = {"meta": m, "controls": controls, "lineCols": LINE_COLS, "costCols": COST_COLS}
    for k in ["groups", "items", "accounts", "invoices", "lines", "cogs", "receivables", "vatCodes"]:
        out[k] = d.get(k, [])
    return out

def write_json(obj, path):
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(obj, fh, ensure_ascii=False, separators=(",", ":"))
