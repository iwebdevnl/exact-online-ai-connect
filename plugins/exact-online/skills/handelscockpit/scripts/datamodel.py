#!/usr/bin/env python3
"""Gedeelde hulpfuncties en de afronding van het datamodel van de Handelscockpit.

Wordt gebruikt door build_data.py (echte exports), make_fixture.py (fictieve data) en
validate_data.py (controle). De structuur van het datablok staat in references/datamodel.md.
"""
import json, datetime

def num(v, default=0.0):
    """analyze_data levert BIGNUMERIC-kolommen soms als tekst; lege waarden worden 0."""
    if v is None or v == "":
        return default
    try:
        return float(v)
    except (TypeError, ValueError):
        return default

def r2(v):
    return round(num(v) + 0.0, 2)

def day(s):
    """ISO-datum (YYYY-MM-DD) uit een Exact-timestamp, of None als leeg."""
    if not s:
        return None
    return str(s)[:10]

def trim(s):
    """Relatiecodes komen uit Exact met voorloopspaties; zonder trim matcht niets."""
    return (s or "").strip() or None

def read_rows(path):
    """Leest JSON (array) of NDJSON (één object per regel), zoals de export van analyze_data die levert."""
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

def compute_controls(d):
    """Onafhankelijk herberekende totalen over de arrays in het datablok.

    De template toont ze in de voettekst; validate_data.py vergelijkt ze met de
    servertotalen uit de omvangstoets (references/data-ophalen.md, stap 1).
    """
    orders, lines, gl_rev, gl_cost = d["orders"], d["orderLines"], d["glRev"], d["glCost"]
    years_rev = sorted(set(g["y"] for g in gl_rev)); years_cost = sorted(set(g["y"] for g in gl_cost))
    return {
        "orders": {"count": len(orders), "amountExclVat": r2(sum(o["amount"] for o in orders))},
        "orderLines": {"count": len(lines), "amount": r2(sum(l["amount"] for l in lines)), "qty": r2(sum(l["qty"] for l in lines)),
                       "delivered": r2(sum(l["del"] for l in lines)), "invoiced": r2(sum(l["inv"] for l in lines))},
        "glRevenue": {str(y): r2(sum(g["amount"] for g in gl_rev if g["y"] == y)) for y in years_rev},
        "glCost": {str(y): r2(sum(g["amount"] for g in gl_cost if g["y"] == y)) for y in years_cost},
        "glRevenueItems": {str(y): len(set(g["item"] for g in gl_rev if g["y"] == y and g["item"])) for y in years_rev},
        "invoices": {"count": len(d["invoices"]), "amountExclVat": r2(sum(i["amount"] for i in d["invoices"]))},
        "receivables": {"count": len(d["receivables"]), "open": r2(sum(r["open"] for r in d["receivables"]))},
        "payables": {"count": len(d["payables"]), "open": r2(sum(p["open"] for p in d["payables"]))},
        "stock": {"positions": len(d["stock"]), "current": r2(sum(s["cur"] for s in d["stock"])), "planIn": r2(sum(s["pin"] for s in d["stock"])),
                  "planOut": r2(sum(s["pout"] for s in d["stock"])), "negative": sum(1 for s in d["stock"] if s["cur"] < 0), "positive": sum(1 for s in d["stock"] if s["cur"] > 0)},
        "purchaseOrders": {"count": len(d["purchaseOrders"]), "amount": r2(sum(p["amount"] for p in d["purchaseOrders"]))},
        "purchaseInvoices": {"count": len(d["purchaseInvoices"]), "amount": r2(sum(p["amount"] for p in d["purchaseInvoices"]))},
        "items": {"count": len(d["items"]), "stockItems": sum(1 for i in d["items"] if i["isStock"])},
    }

def default_notes(d, controls):
    """Toelichtingen die de template toont; alleen waar de data er aanleiding toe geeft."""
    notes = {
        "scope": ("Omzet, kostprijs en marge komen uit het grootboek (rekeningtype 110 omzet, 111 kostprijs verkopen, exclusief jaarafsluiting). "
                  "Orderintake komt uit de verkooporders (exclusief btw). Voorraadwaarde is berekend met de gemiddelde kostprijs van het artikel, anders de standaard kostprijs; alleen positieve posities tellen mee."),
    }
    po_n = controls["purchaseOrders"]["count"]; pi_n = controls["purchaseInvoices"]["count"]
    if po_n + pi_n < 10:
        notes["purchaseThin"] = (f"Deze administratie bevat weinig inkoopdata: {po_n} inkooporder(s) en {pi_n} inkoopfactuur(en). "
                                 "De inkoopkant toont daarom vooral de structuur; de crediteurenpositie en de kostprijs verkopen uit het grootboek zijn wél volledig.")
    neg = controls["stock"]["negative"]
    if neg:
        notes["negativeStock"] = (f"{neg} voorraadpositie(s) staan negatief: er is meer geleverd of gefactureerd dan ontvangen. "
                                  "Het dashboard toont dat als signaal en telt negatieve posities niet mee in de voorraadwaarde.")
    return notes

def finalize(d, meta, notes=None):
    """Vult meta, controls en notes aan en geeft het complete datablok terug."""
    controls = compute_controls(d)
    years = sorted(set([g["y"] for g in d["glRev"]] + [int(o["date"][:4]) for o in d["orders"] if o.get("date")] + [int(i["date"][:4]) for i in d["invoices"] if i.get("date")]))
    snapshot = meta.get("generated") or datetime.date.today().isoformat()
    warehouses = {}
    for s in d["stock"]:
        warehouses.setdefault(s["wh"], s.get("whName") or s["wh"])
    for o in d["orders"]:
        if o.get("wh"):
            warehouses.setdefault(o["wh"], o.get("whName") or o["wh"])
    for w in meta.get("warehouses", []) or []:
        warehouses[w["code"]] = w["name"]
    m = {
        "title": meta.get("title") or "Handelscockpit",
        "maker": meta.get("maker") or "",
        "division": meta.get("division"), "divisionName": meta.get("divisionName") or "",
        "generated": snapshot, "source": meta.get("source") or "Exact Online",
        "currency": meta.get("currency") or "EUR", "years": years,
        "currentYear": meta.get("currentYear") or int(snapshot[:4]),
        "warehouses": [{"code": c, "name": n} for c, n in sorted(warehouses.items())],
        "notFetched": list(meta.get("notFetched") or []),
    }
    merged = default_notes(d, controls)
    for k, v in (notes or {}).items():
        if v is None:
            merged.pop(k, None)
        else:
            merged[k] = v
    m["notes"] = merged
    out = {"meta": m, "controls": controls}
    for k in ["groups", "items", "stock", "accounts", "salesPrices", "purchasePrices", "orders", "orderLines", "invoices",
              "glRev", "glCost", "receivables", "payables", "purchaseOrders", "poLines", "purchaseInvoices", "deliveries"]:
        out[k] = d.get(k, [])
    # hulpvelden die alleen voor de opbouw dienden
    for s in out["stock"]:
        s.pop("whName", None)
    for o in out["orders"]:
        o.pop("whName", None)
    return out

def write_json(obj, path):
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(obj, fh, ensure_ascii=False, separators=(",", ":"))
