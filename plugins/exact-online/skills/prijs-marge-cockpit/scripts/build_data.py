#!/usr/bin/env python3
"""Zet de opgehaalde gegevens uit Exact Online om in het datablok van de e-commerce cockpits.

Gebruik:
    python3 build_data.py --exports exports/ --division 1234567 --name "Naam administratie" \
        --snapshot 2026-09-25 --out data.json [--rules channels.json] [--notes notes.json] [--title "..."] [--maker "Naam"] [--home-country NL] [--complete naam,naam]

Verplicht in exports/: glLines.json (verkoop- en kostprijsboekingen op regelniveau), glAccounts.json
(rekeningtype per grootboekrekening), items.json. Sterk aanbevolen: salesInvoices.json, accounts.json,
salesPrices.json, itemGroups.json. Optioneel: receivables.json. Zie references/data-ophalen.md.

Werkt op een Facturen-abonnement: geen orders, leveringen of voorraad nodig.
"""
import argparse, json, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from datamodel import (num, r2, day, trim, load_export, finalize, write_json, customer_kind, resolve_channel,
                       DEFAULT_CHANNEL_RULES, LINE_COLS)

_s1 = re.compile(r"(.)([A-Z][a-z]+)"); _s2 = re.compile(r"([a-z0-9])([A-Z])")
def snake(k):
    return _s2.sub(r"\1_\2", _s1.sub(r"\1_\2", k)).lower()

LABELS = {"salesInvoices": "factuurkoppen (kanaal, onverwerkte facturen)", "accounts": "relaties (land, zakelijk of consument)",
          "salesPrices": "lijstprijzen", "itemGroups": "artikelgroepen", "receivables": "openstaande posten"}
NOT_FETCHED = []; COMPLETE = set()

def load(exports, name, required=False):
    rows, fetched = load_export(exports, name, required, COMPLETE)
    if not fetched:
        NOT_FETCHED.append(LABELS.get(name, name))
    return [{snake(k): v for k, v in r.items() if k != "__metadata"} for r in rows]

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--exports", required=True); ap.add_argument("--division", type=int, required=True)
    ap.add_argument("--name", required=True); ap.add_argument("--snapshot", required=True)
    ap.add_argument("--out", default="data.json"); ap.add_argument("--rules", help="JSON-lijst met kanaalregels (zie references/datamodel.md)")
    ap.add_argument("--notes"); ap.add_argument("--title", default="E-commerce Cockpit"); ap.add_argument("--maker", default="", help="Naam in de voettekst ('Gemaakt door ...'); leeg laat die weg")
    ap.add_argument("--complete", default="", help="Kommagescheiden bestandsnamen waarvan de telling aan de bron precies 10.000 is")
    ap.add_argument("--home-country", default="NL"); ap.add_argument("--oss-threshold", type=float, default=10000)
    ap.add_argument("--current-year", type=int)
    a = ap.parse_args()
    E = a.exports
    COMPLETE.update(x.strip() for x in a.complete.split(",") if x.strip())
    rules = json.load(open(a.rules, encoding="utf-8")) if a.rules else DEFAULT_CHANNEL_RULES
    print("Exports inlezen uit", E)

    gl_raw = load(E, "glLines", True); gla_raw = load(E, "glAccounts", True); items_raw = load(E, "items", True)
    inv_raw = load(E, "salesInvoices"); acc_raw = load(E, "accounts"); sp_raw = load(E, "salesPrices")
    grp_raw = load(E, "itemGroups"); recv_raw = load(E, "receivables")

    gl_type = {str(g.get("code")).strip(): int(num(g.get("type"))) for g in gla_raw}
    rev_gl = {c for c, t in gl_type.items() if t == 110}; cost_gl = {c for c, t in gl_type.items() if t == 111}
    if not rev_gl:
        sys.exit("FOUT: geen omzetrekeningen (type 110) in glAccounts.json")

    # ---------------------------------------------------------------- stamgegevens
    groups = [{"code": g.get("code"), "name": g.get("description") or g.get("code")} for g in grp_raw]
    gname = {g["code"]: g["name"] for g in groups}
    list_price = {}
    for p in sorted(sp_raw, key=lambda x: (x.get("start_date") or "")):
        if p.get("account"):
            continue
        list_price[p.get("item_code")] = num(p.get("price"))
    items = []
    for it in items_raw:
        gcode = it.get("item_group_code") or ""
        items.append({"code": it["code"], "id": it.get("id"), "desc": it.get("description") or it["code"], "group": gcode,
                      "groupName": it.get("item_group_description") or gname.get(gcode) or "Zonder artikelgroep",
                      "unit": trim(it.get("unit")) or "", "costStd": r2(it.get("cost_price_standard")),
                      "costAvg": r2(it.get("average_cost")) if it.get("average_cost") not in (None, "") else None,
                      "listPrice": r2(list_price.get(it["code"], 0)), "isStock": bool(it.get("is_stock_item")), "isSales": bool(it.get("is_sales_item")),
                      "created": day(it.get("created"))})
    if not groups:
        seen = {}
        for it in items:
            if it["group"]:
                seen.setdefault(it["group"], it["groupName"])
        groups = [{"code": c, "name": n} for c, n in seen.items()]

    accounts = []; acct_by_id = {}; acct_by_code = {}
    for x in acc_raw:
        rec = {"id": x.get("id"), "code": trim(x.get("code")), "name": x.get("name") or "", "city": trim(x.get("city")),
               "country": (trim(x.get("country")) or "").upper(), "countryName": x.get("country_name") or "",
               "kind": customer_kind(x.get("name"), x.get("classification_description"), x.get("vat_number")),
               "classification": x.get("classification_description"), "since": day(x.get("customer_since")),
               "isSales": bool(x.get("is_sales")), "isSupplier": bool(x.get("is_supplier"))}
        accounts.append(rec); acct_by_id[rec["id"]] = rec
        if rec["code"]:
            acct_by_code[rec["code"]] = rec

    # ---------------------------------------------------------------- facturen (koppen) met kanaal
    inv_by_nr = {}
    for i in inv_raw:
        if num(i.get("line_number")) != 0:
            continue
        nr = int(num(i.get("invoice_number"))) or None          # onverwerkte facturen hebben nog geen nummer
        key = nr if nr else "id:" + str(i.get("invoice_id"))
        acc = acct_by_id.get(i.get("invoice_to")) or {}
        inv_by_nr[key] = {"nr": nr, "date": day(i.get("invoice_date")), "due": day(i.get("due_date")),
                         "custId": i.get("invoice_to"), "cust": acc.get("code"), "custName": i.get("invoice_to_name") or i.get("ordered_by_name") or acc.get("name", ""),
                         "status": int(num(i.get("status"))), "type": int(num(i.get("type"))),
                         "amount": r2(i.get("amount_fc_excl_vat")), "total": r2(i.get("amount_dc")),
                         "salesChannel": i.get("sales_channel_description"), "yourRef": i.get("your_ref"), "desc": i.get("description"),
                         "payCond": i.get("payment_condition_description"), "salesperson": i.get("salesperson_full_name"), "orderNr": int(num(i.get("order_number"))) if i.get("order_number") not in (None, "") else None}

    # ---------------------------------------------------------------- regels uit het grootboek
    lines = []; cogs = []; journals = {}; vat_codes = {}
    lines_by_inv = {}
    for g in gl_raw:
        glc = str(g.get("gl_account_code") or "").strip()
        if glc in cost_gl:
            cogs.append([day(g.get("date")), g.get("item_code") or None, r2(g.get("amount_dc")), g.get("journal_code")])
            continue
        if glc not in rev_gl:
            continue
        inv = int(num(g.get("invoice_number"))) if g.get("invoice_number") not in (None, "", 0) else None
        code = trim(g.get("account_code"))
        if code and code not in acct_by_code and g.get("account_name"):
            acct_by_code[code] = {"id": None, "code": code, "name": g.get("account_name"), "city": None, "country": "", "countryName": "", "kind": customer_kind(g.get("account_name")), "classification": None, "since": None, "isSales": True, "isSupplier": False}
            accounts.append(acct_by_code[code])
        journals[g.get("journal_code")] = g.get("journal_description")
        amount = r2(-num(g.get("amount_dc")))
        qty = num(g.get("quantity"))
        hdr = inv_by_nr.get(inv) if inv else None
        if hdr is None and inv:
            hdr = inv_by_nr[inv] = {"nr": inv, "date": day(g.get("date")), "due": None, "custId": (acct_by_code.get(code) or {}).get("id"), "cust": code,
                                    "custName": g.get("account_name") or "", "status": 50, "type": 8021 if amount < 0 else 8020, "amount": 0.0, "total": 0.0,
                                    "salesChannel": None, "yourRef": g.get("your_ref"), "desc": g.get("description"), "payCond": None, "salesperson": None, "orderNr": None}
            hdr["_fromLines"] = True
        kind = "O" if not inv else ("C" if hdr["type"] in (8021, 8024) else "S")   # negatieve regels op een gewone factuur (korting, termijnverrekening) blijven verkoop
        vat = trim(g.get("vat_code")); vat_pct = num(g.get("vat_percentage"))
        if vat and vat not in vat_codes:
            vat_codes[vat] = {"code": vat, "desc": trim(g.get("vat_code_description")) or "", "pct": vat_pct}
        lines.append([inv, day(g.get("date")), code, g.get("item_code") or None, qty, amount, vat, vat_pct, glc, None, g.get("journal_code"), kind])
        if inv:
            lines_by_inv.setdefault(inv, []).append(lines[-1])
    # het factuurbedrag volgt de grootboekregels zodra die er zijn (verwerkte facturen); onverwerkte houden hun kopbedrag
    kind_col = LINE_COLS.index("kind"); amt_col = LINE_COLS.index("amount")
    for nr, hdr in inv_by_nr.items():
        # een kop die uit de grootboekregels is afgeleid: creditnota als het factuurtotaal negatief is,
        # niet als toevallig de eerste regel (een korting) negatief is
        if hdr.pop("_fromLines", None) and nr in lines_by_inv:
            hdr["type"] = 8021 if sum(l[amt_col] for l in lines_by_inv[nr]) < 0 else 8020
            for l in lines_by_inv[nr]:
                l[kind_col] = "C" if hdr["type"] == 8021 else "S"
        if nr in lines_by_inv:
            hdr["amount"] = r2(sum(l[LINE_COLS.index("amount")] for l in lines_by_inv[nr]))
            hdr["processed"] = True
        else:
            hdr["processed"] = hdr.get("status") == 50
    # kanaal per factuur, daarna op de regels
    ch_col = LINE_COLS.index("channel")
    for nr, hdr in inv_by_nr.items():
        acc = acct_by_code.get(hdr.get("cust")) or acct_by_id.get(hdr.get("custId")) or {}
        jc = (lines_by_inv.get(nr) or [[None] * len(LINE_COLS)])[0][LINE_COLS.index("journal")]
        ctx = {"salesChannel": hdr.get("salesChannel"), "journal": journals.get(jc) or "", "customerName": hdr.get("custName") or acc.get("name"),
               "classification": acc.get("classification"), "yourRef": hdr.get("yourRef"), "customerKind": acc.get("kind") or customer_kind(hdr.get("custName"))}
        hdr["channel"] = resolve_channel(rules, ctx)
        for l in lines_by_inv.get(nr, []):
            l[ch_col] = hdr["channel"]
    for l in lines:
        if l[ch_col] is None:
            l[ch_col] = "Overige omzet"
    invoices = sorted(inv_by_nr.values(), key=lambda h: (h["date"] or "", h["nr"] or 0))
    for h in invoices:
        h.pop("salesChannel", None)
        if h.get("cust") in acct_by_code and h.get("custName") == acct_by_code[h["cust"]]["name"]:
            h.pop("custName", None)                       # naam staat al bij de relatie
        for k in ("salesperson", "orderNr", "custId", "desc"):
            if not h.get(k):
                h.pop(k, None)

    receivables = [{"inv": int(num(r.get("invoice_number"))) if r.get("invoice_number") not in (None, "") else None, "cust": trim(r.get("account_code")),
                    "open": r2(-num(r.get("amount_dc"))), "due": day(r.get("due_date"))} for r in recv_raw]

    notes = json.load(open(a.notes, encoding="utf-8")) if a.notes else None
    data = finalize({"groups": groups, "items": items, "accounts": accounts, "invoices": invoices, "lines": lines, "cogs": cogs, "receivables": receivables,
                     "vatCodes": sorted(vat_codes.values(), key=lambda v: v["code"])},
                    {"title": a.title, "maker": a.maker, "division": a.division, "divisionName": a.name, "generated": a.snapshot,
                     "currentYear": a.current_year, "homeCountry": a.home_country, "ossThreshold": a.oss_threshold,
                     "notFetched": NOT_FETCHED}, notes, rules)
    write_json(data, a.out)
    print("geschreven:", a.out, os.path.getsize(a.out), "bytes")
    print(json.dumps(data["controls"], indent=1, ensure_ascii=False))

if __name__ == "__main__":
    main()
