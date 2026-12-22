#!/usr/bin/env python3
"""Zet de opgehaalde gegevens uit Exact Online om in het datablok (data.json) van de Handelscockpit.

Gebruik:
    python3 build_data.py --exports exports/ --division 1234567 --name "Naam administratie" \
        --snapshot 2026-09-22 --out data.json [--notes notes.json] [--title Handelscockpit] [--maker "Naam"] [--complete naam,naam]

De map exports/ bevat de bestanden uit references/data-ophalen.md (NDJSON-export van analyze_data,
of de rijen uit een tool-antwoord als JSON-array). Ontbreekt een optioneel bestand, dan is dat
onderdeel niet opgehaald: het script legt dat vast en de pagina meldt het (dat is iets anders dan nul).
Een bestand van precies 10.000 rijen wordt geweigerd; splits de vraag in <naam>-1.json, <naam>-2.json.

Sign-conventies zitten hier, zodat de template alleen positieve, eenduidige getallen krijgt:
  - verkooporderregels: AmountDC staat credit (negatief) -> omgekeerd
  - grootboekomzet komt met sign -1 uit analyze_data (positief); kostprijs staat debet (positief)
  - Cashflow/Receivables: AmountDC is negatief voor openstaande verkoopfacturen -> omgekeerd
  - Cashflow/Payments: AmountDC is positief voor openstaande inkoopfacturen -> ongewijzigd
"""
import argparse, json, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from datamodel import num, r2, day, trim, load_export, finalize, write_json

_snake1 = re.compile(r"(.)([A-Z][a-z]+)"); _snake2 = re.compile(r"([a-z0-9])([A-Z])")
def snake(k):
    return _snake2.sub(r"\1_\2", _snake1.sub(r"\1_\2", k)).lower()

LABELS = {"itemGroups": "artikelgroepen", "stockPositions": "voorraadposities", "accounts": "relaties", "salesPrices": "verkoopprijzen",
          "purchasePrices": "inkoopprijzen", "salesOrderHeaders": "verkooporders", "salesOrderLines": "verkooporderregels",
          "salesInvoices": "verkoopfacturen", "glCost": "kostprijs verkopen", "receivables": "openstaande debiteuren",
          "payables": "openstaande crediteuren", "purchaseOrders": "inkooporders", "purchaseOrderLines": "inkooporderregels",
          "purchaseInvoices": "inkoopfacturen", "purchaseInvoiceLines": "inkoopfactuurregels", "goodsDeliveries": "leveringen",
          "goodsDeliveryLines": "leveringsregels"}
NOT_FETCHED = []; COMPLETE = set()

def load(exports, name, required=False):
    """Leest exports/<name>.json in elke vorm die de tools leveren en normaliseert sleutels naar snake_case."""
    rows, fetched = load_export(exports, name, required, COMPLETE)
    if not fetched:
        NOT_FETCHED.append(LABELS.get(name, name))
    out = []
    for r in rows:
        if not isinstance(r, dict):
            continue
        if "__metadata" in r:
            r = {k: v for k, v in r.items() if k != "__metadata"}
        out.append({snake(k): v for k, v in r.items()})
    return out

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--exports", required=True); ap.add_argument("--division", type=int, required=True)
    ap.add_argument("--name", required=True, help="Naam van de administratie zoals get_started die geeft")
    ap.add_argument("--snapshot", required=True, help="Peildatum YYYY-MM-DD (de dag van ophalen)")
    ap.add_argument("--out", default="data.json"); ap.add_argument("--notes", help="JSON met toelichtingen: scope, purchaseThin, negativeStock, demo")
    ap.add_argument("--title", default="Handelscockpit"); ap.add_argument("--maker", default="", help="Naam in de voettekst; leeg laat die weg")
    ap.add_argument("--complete", default="", help="Kommagescheiden bestandsnamen waarvan de telling aan de bron precies 10.000 is")
    ap.add_argument("--current-year", type=int, help="Boekjaar dat standaard geselecteerd staat (standaard: jaar van de peildatum)")
    a = ap.parse_args()
    E = a.exports
    COMPLETE.update(x.strip() for x in a.complete.split(",") if x.strip())
    print("Exports inlezen uit", E)

    groups_raw = load(E, "itemGroups"); items_raw = load(E, "items", True); stock_raw = load(E, "stockPositions")
    accounts_raw = load(E, "accounts"); sales_prices_raw = load(E, "salesPrices"); purchase_prices_raw = load(E, "purchasePrices")
    so_raw = load(E, "salesOrderHeaders"); sol_raw = load(E, "salesOrderLines"); inv_raw = load(E, "salesInvoices")
    glrev_raw = load(E, "glRevenue", True); glcost_raw = load(E, "glCost")
    recv_raw = load(E, "receivables"); pay_raw = load(E, "payables")
    po_raw = load(E, "purchaseOrders"); pol_raw = load(E, "purchaseOrderLines"); pi_raw = load(E, "purchaseInvoices"); pil_raw = load(E, "purchaseInvoiceLines")
    gd_raw = load(E, "goodsDeliveries"); gdl_raw = load(E, "goodsDeliveryLines")

    # ---------------------------------------------------------------- stamgegevens
    groups = [{"code": g.get("code"), "name": g.get("description") or g.get("code")} for g in groups_raw]
    group_name = {g["code"]: g["name"] for g in groups}
    sales_price = {}
    for p in sorted(sales_prices_raw, key=lambda x: (x.get("start_date") or "")):
        if p.get("account"):
            continue                                    # klantspecifieke prijzen horen niet in de lijstprijs
        sales_price[p.get("item_code")] = num(p.get("price"))
    items = []
    for it in items_raw:
        gcode = it.get("item_group_code") or ""
        items.append({
            "code": it["code"], "id": it.get("id"), "desc": it.get("description") or it["code"],
            "group": gcode, "groupName": it.get("item_group_description") or group_name.get(gcode) or "Zonder artikelgroep",
            "unit": trim(it.get("unit")) or "", "costStd": r2(it.get("cost_price_standard")),
            "costAvg": r2(it.get("average_cost")) if it.get("average_cost") not in (None, "") else None,
            "salesPrice": r2(sales_price.get(it["code"], 0)),
            "isStock": bool(it.get("is_stock_item")), "isSales": bool(it.get("is_sales_item")), "isPurchase": bool(it.get("is_purchase_item")),
            "glRevenue": it.get("gl_revenue_code"), "glCosts": it.get("gl_costs_code"), "glStock": it.get("gl_stock_code"),
            "created": day(it.get("created")),
        })
    if not groups:
        seen = {}
        for it in items:
            if it["group"] and it["group"] not in seen:
                seen[it["group"]] = it["groupName"]
        groups = [{"code": c, "name": n} for c, n in seen.items()]
    item_by_id = {it["id"]: it["code"] for it in items if it["id"]}

    stock = [{"item": s.get("item_code"), "wh": s.get("warehouse_code") or "", "whName": s.get("warehouse_description") or s.get("warehouse_code") or "",
              "cur": num(s.get("current_stock")), "free": num(s.get("free_stock")), "res": num(s.get("reserved_stock")),
              "pin": num(s.get("planning_in")), "pout": num(s.get("planning_out")), "proj": num(s.get("projected_stock")),
              "reorder": num(s.get("reorder_point"))} for s in stock_raw]

    accounts = []
    for a_ in accounts_raw:
        accounts.append({"id": a_.get("id"), "code": trim(a_.get("code")), "name": a_.get("name") or "", "city": trim(a_.get("city")),
                         "country": trim(a_.get("country")) or "", "countryName": a_.get("country_name") or "",
                         "isSales": bool(a_.get("is_sales")), "isSupplier": bool(a_.get("is_supplier")), "status": a_.get("status"),
                         "since": day(a_.get("customer_since")), "payCondSales": a_.get("payment_condition_sales_description"),
                         "leadDays": num(a_.get("purchase_lead_days"))})
    acct_by_id = {x["id"]: x for x in accounts}

    purchase_prices = [{"item": p.get("item_code"), "supplierId": p.get("account"),
                        "supplierName": p.get("account_name") or acct_by_id.get(p.get("account"), {}).get("name"),
                        "price": r2(p.get("price")), "qty": num(p.get("quantity"), 1), "unit": trim(p.get("unit")), "start": day(p.get("start_date"))}
                       for p in purchase_prices_raw]

    # ---------------------------------------------------------------- verkoop
    orders = []
    for h in so_raw:
        orders.append({"id": h.get("order_id"), "nr": int(num(h.get("order_number"))), "date": day(h.get("order_date")), "delDate": day(h.get("delivery_date")),
                       "custId": h.get("ordered_by"), "custName": h.get("ordered_by_name") or "", "invToName": h.get("invoice_to_name"),
                       "status": int(num(h.get("status"))), "delStatus": int(num(h.get("delivery_status"))), "invStatus": int(num(h.get("invoice_status"))),
                       "amount": r2(h.get("amount_fc_excl_vat")), "total": r2(h.get("amount_dc")),
                       "wh": h.get("warehouse_code") or "", "whName": h.get("warehouse_description") or "", "salesperson": h.get("salesperson_full_name"),
                       "desc": h.get("description"), "created": day(h.get("created"))})
    order_lines = [{"order": int(num(l.get("order_number"))), "line": int(num(l.get("line_number"))), "item": l.get("item_code"),
                    "qty": num(l.get("quantity")), "del": num(l.get("quantity_delivered")), "inv": num(l.get("quantity_invoiced")),
                    "price": r2(l.get("net_price")), "amount": r2(-num(l.get("amount_dc"))),
                    "delDate": day(l.get("delivery_date")), "delStatus": int(num(l.get("delivery_status"))), "invStatus": int(num(l.get("invoice_status"))),
                    "unit": trim(l.get("unit_code"))} for l in sol_raw]
    invoices = [{"nr": int(num(i.get("invoice_number"))), "date": day(i.get("invoice_date")), "due": day(i.get("due_date")),
                 "orderNr": int(num(i.get("order_number"))) if i.get("order_number") not in (None, "") else None,
                 "custId": i.get("invoice_to"), "custName": i.get("invoice_to_name") or i.get("ordered_by_name") or "",
                 "status": int(num(i.get("status"))), "type": int(num(i.get("type"))), "typeTxt": i.get("type_description"),
                 "amount": r2(i.get("amount_fc_excl_vat")), "total": r2(i.get("amount_dc")), "salesperson": i.get("salesperson_full_name"),
                 "desc": i.get("description")} for i in inv_raw if num(i.get("line_number")) == 0]

    def gl_rows(raw, amount_key):
        out = []
        for g in raw:
            out.append({"y": int(num(g.get("financial_year"))), "p": int(num(g.get("financial_period"))), "item": g.get("item_code") or None,
                        "acct": trim(g.get("account_code")), "acctName": g.get("account_name"),
                        "gl": g.get("gl_account_code"), "glName": g.get("gl_account_description"), "journal": g.get("journal_code"),
                        "amount": r2(g.get(amount_key) if g.get(amount_key) is not None else g.get(amount_key.lower())), "qty": num(g.get("aantal")), "n": int(num(g.get("regels")))})
        return out
    gl_rev = gl_rows(glrev_raw, "omzet"); gl_cost = gl_rows(glcost_raw, "kostprijs")

    # ---------------------------------------------------------------- open posten
    def open_items(raw, sign):
        return [{"acct": trim(r.get("account_code")), "acctName": r.get("account_name") or "",
                 "invNr": int(num(r.get("invoice_number"))) if r.get("invoice_number") not in (None, "") else None,
                 "invDate": day(r.get("invoice_date")), "due": day(r.get("due_date")),
                 "open": r2(sign * num(r.get("amount_dc"))), "total": r2(abs(num(r.get("transaction_amount_dc")))),
                 "status": int(num(r.get("status"))), "desc": r.get("description"),
                 "orderNr": int(num(r.get("order_number"))) if r.get("order_number") not in (None, "") else None,
                 "payDays": num(r.get("payment_days")), "yourRef": r.get("your_ref")} for r in raw]
    receivables = open_items(recv_raw, -1); payables = open_items(pay_raw, 1)

    # ---------------------------------------------------------------- inkoop
    purchase_orders = []
    for p in po_raw:
        if num(p.get("line_number")) != 0:
            continue                                     # de sync-tabel is plat: alleen kopregels
        purchase_orders.append({"id": p.get("purchase_order_id"), "nr": int(num(p.get("order_number"))), "date": day(p.get("order_date")), "receiptDate": day(p.get("receipt_date")),
                                "supplierId": p.get("supplier"), "supplierCode": trim(p.get("supplier_code")), "supplierName": p.get("supplier_name") or "",
                                "status": int(num(p.get("order_status"))), "receiptStatus": int(num(p.get("receipt_status"))), "invStatus": int(num(p.get("invoice_status"))),
                                "amount": r2(p.get("amount_dc")), "vat": r2(p.get("vat_amount")), "wh": p.get("warehouse_code") or "", "whName": p.get("warehouse_description") or "",
                                "desc": p.get("description"), "yourRef": p.get("your_ref"), "agent": p.get("purchase_agent_full_name")})
    po_by_id = {p["id"]: p for p in purchase_orders}
    po_lines = []
    for l in pol_raw:
        po = po_by_id.get(l.get("purchase_order_id"))
        po_lines.append({"po": po["nr"] if po else None, "poId": l.get("purchase_order_id"), "line": int(num(l.get("line_number"))),
                         "item": l.get("item_code") or item_by_id.get(l.get("item")), "desc": l.get("description"),
                         "qty": num(l.get("quantity")), "received": num(l.get("received_quantity")), "invoiced": num(l.get("invoiced_quantity")),
                         "price": r2(l.get("net_price")), "listPrice": r2(l.get("unit_price")), "amount": r2(l.get("amount_dc")),
                         "receiptDate": day(l.get("receipt_date"))})
    pil_by_inv = {}
    for l in pil_raw:
        if l.get("invoice_id"):
            pil_by_inv.setdefault(l["invoice_id"], []).append(l)
    purchase_invoices = []
    for i in pi_raw:
        if not i.get("id"):
            continue
        sup = i.get("supplier")
        purchase_invoices.append({"id": i["id"], "nr": int(num(i.get("entry_number"))), "date": day(i.get("invoice_date")), "due": day(i.get("due_date")),
                                  "supplierId": sup, "supplierName": i.get("supplier_name") or acct_by_id.get(sup, {}).get("name", ""),
                                  "amount": r2(num(i.get("amount")) - num(i.get("vat_amount"))), "total": r2(i.get("amount")), "vat": r2(i.get("vat_amount")),
                                  "status": int(num(i.get("status"))), "type": int(num(i.get("type"))), "desc": i.get("description"), "yourRef": i.get("your_ref"),
                                  "lines": [{"item": l.get("item_code") or item_by_id.get(l.get("item")), "desc": l.get("description"), "qty": num(l.get("quantity")),
                                             "price": r2(l.get("net_price")), "listPrice": r2(l.get("unit_price")), "amount": r2(l.get("amount"))} for l in pil_by_inv.get(i["id"], [])]})

    gdl_by_entry = {}
    for l in gdl_raw:
        gdl_by_entry.setdefault(l.get("entry_id"), []).append(l)
    deliveries = [{"id": d.get("entry_id"), "nr": int(num(d.get("delivery_number"))), "date": day(d.get("delivery_date")),
                   "acct": trim(d.get("delivery_account_code")), "acctName": d.get("delivery_account_name") or "", "wh": d.get("warehouse_code") or "",
                   "desc": d.get("description"),
                   "lines": [{"item": l.get("item_code"), "qtyOrdered": num(l.get("quantity_ordered")), "qty": num(l.get("quantity_delivered")),
                              "order": int(num(l.get("sales_order_number"))), "line": int(num(l.get("sales_order_line_number")))} for l in gdl_by_entry.get(d.get("entry_id"), [])]}
                  for d in gd_raw]

    notes = json.load(open(a.notes, encoding="utf-8")) if a.notes else None
    data = finalize({"groups": groups, "items": items, "stock": stock, "accounts": accounts,
                     "salesPrices": [{"item": k, "price": r2(v)} for k, v in sales_price.items() if v],
                     "purchasePrices": purchase_prices, "orders": orders, "orderLines": order_lines, "invoices": invoices,
                     "glRev": gl_rev, "glCost": gl_cost, "receivables": receivables, "payables": payables,
                     "purchaseOrders": purchase_orders, "poLines": po_lines, "purchaseInvoices": purchase_invoices, "deliveries": deliveries},
                    {"title": a.title, "maker": a.maker, "division": a.division, "divisionName": a.name, "generated": a.snapshot, "currentYear": a.current_year,
                     "notFetched": NOT_FETCHED},
                    notes)
    write_json(data, a.out)
    print("geschreven:", a.out, os.path.getsize(a.out), "bytes")
    print(json.dumps(data["controls"], indent=1, ensure_ascii=False))

if __name__ == "__main__":
    main()
