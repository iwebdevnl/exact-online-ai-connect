#!/usr/bin/env python3
"""Controleprotocol op het gevulde datablok, vóór het bouwen.

Gebruik:
    python3 validate_data.py data.json [--server controls_server.json]

1. Structuur en verwijzingen: orderregels naar orders, inkoopregels naar inkooporders, leveringen naar
   orderregels, voorraadposities naar artikelen.
2. Sign-conventies: orderregelbedragen, kostprijs en openstaande bedragen zijn positief; omzet is per
   boekjaar positief (losse creditregels mogen).
3. Herberekende totalen tegen het controls-blok in het bestand (vangt een half overgenomen bestand).
4. Optioneel: het controls-blok tegen de servertotalen uit de omvangstoets (controls_server.json,
   zie references/data-ophalen.md). Dit is de echte onafhankelijke toets: analyze_data telt aan de
   bron, het script telt de geëxporteerde regels; die twee moeten gelijk zijn.
5. Kerncijfers ter referentie, zodat je ze kunt vergelijken met de KPI-tegels in het dashboard.

Exit-code 0 = alles OK; 1 = afwijkingen (niet bouwen, eerst herstellen).
"""
import argparse, json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from datamodel import compute_controls

ok = True
def res(cond, msg):
    global ok
    print(("[OK ] " if cond else "[FOUT] ") + msg)
    if not cond:
        ok = False

def close(a, b, tol=0.05):
    return abs(float(a) - float(b)) <= tol

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("data"); ap.add_argument("--server", help="JSON met servertotalen uit de omvangstoets")
    a = ap.parse_args()
    d = json.load(open(a.data, encoding="utf-8"))
    for k in ["meta", "controls", "items", "stock", "orders", "orderLines", "invoices", "glRev", "glCost", "receivables", "payables", "purchaseOrders", "poLines", "deliveries"]:
        res(k in d, f"blok '{k}' aanwezig")
    if not ok:
        sys.exit(1)
    items = {i["code"] for i in d["items"]}; orders = {o["nr"] for o in d["orders"]}; pos = {p["nr"] for p in d["purchaseOrders"]}
    lines_by_order = {}
    for l in d["orderLines"]:
        lines_by_order.setdefault(l["order"], set()).add(l["line"])

    # 1. verwijzingen
    res(all(l["order"] in orders for l in d["orderLines"]), "elke orderregel hoort bij een verkooporder")
    res(all(l["po"] in pos for l in d["poLines"] if l["po"] is not None), "elke inkoopregel hoort bij een inkooporder")
    missing = [s["item"] for s in d["stock"] if s["item"] not in items]
    res(not missing, f"voorraadposities verwijzen naar bekende artikelen ({len(missing)} onbekend)")
    bad = sum(1 for dl in d["deliveries"] for l in dl["lines"] if l["order"] not in orders or l["line"] not in lines_by_order.get(l["order"], set()))
    res(bad == 0, f"leveringsregels verwijzen naar bestaande orderregels ({bad} zonder match; op tijd-berekening mist die dan)")
    unknown_items = {l["item"] for l in d["orderLines"] if l["item"] and l["item"] not in items}
    res(not unknown_items, f"orderregels verwijzen naar bekende artikelen ({len(unknown_items)} onbekend: {sorted(unknown_items)[:5]})")

    # 2. sign-conventies en grenzen
    res(all(l["amount"] >= -0.005 or l["qty"] < 0 for l in d["orderLines"]), "orderregelbedragen positief (AmountDC is omgekeerd)")
    res(all(l["del"] <= l["qty"] + 1e-6 for l in d["orderLines"] if l["qty"] >= 0), "geleverd nooit groter dan besteld")
    res(all(g["amount"] >= -0.005 for g in d["glCost"]) or sum(g["amount"] for g in d["glCost"]) > 0, "kostprijs verkopen debet (positief)")
    for y in sorted({g["y"] for g in d["glRev"]}):
        tot = sum(g["amount"] for g in d["glRev"] if g["y"] == y)
        if tot > 0:
            res(True, f"omzet {y} positief na sign -1: {tot:,.2f}")
        else:
            print(f"[LET OP] omzet {y} is per saldo niet positief ({tot:,.2f}): meer gecrediteerd dan gefactureerd, of het teken is niet omgekeerd; controleer tegen de W&V")
        cost = sum(g["amount"] for g in d["glCost"] if g["y"] == y)
        if tot > 0 and abs(cost) < 0.005:
            print(f"[LET OP] {y}: omzet {tot:,.2f} maar geen kostprijs verkopen geboekt (rekeningtype 111); de marge van 100% is dan geen echte marge, zeg dat in de overdracht")
    for label, key in (("debiteuren", "receivables"), ("crediteuren", "payables")):
        tot = sum(r["open"] for r in d[key]); neg = sum(1 for r in d[key] if r["open"] < -0.005)
        res(tot >= -0.005, f"openstaande {label} per saldo positief: {tot:,.2f}")
        if neg:
            print(f"[LET OP] {neg} openstaande {label}posten met een negatief bedrag (creditnota's of vooruitbetalingen die nog verrekend moeten worden)")
    for nf in d["meta"].get("notFetched") or []:
        print("[LET OP] niet opgehaald: " + nf + " (de pagina meldt dit; het is geen nul)")
    unproc = [i for i in d["invoices"] if i["status"] == 20]
    print(f"      {len(unproc)} onverwerkte verkoopfacturen (status 20) buiten het grootboek: {sum(i['amount'] for i in unproc):,.2f}")

    # 3. controls in het bestand tegen herberekening
    rec = compute_controls(d); c = d["controls"]
    for key in ["orders", "orderLines", "invoices", "receivables", "payables", "stock", "purchaseOrders", "items"]:
        for sub, val in rec[key].items():
            have = (c.get(key) or {}).get(sub)
            res(have is not None and close(have, val), f"controls.{key}.{sub}: bestand {have} = herberekend {val}")
    for y, val in rec["glRevenue"].items():
        res(close(c["glRevenue"].get(y, 0), val), f"controls.glRevenue.{y}: {c['glRevenue'].get(y)} = {val}")
    for y, val in rec["glCost"].items():
        res(close(c["glCost"].get(y, 0), val), f"controls.glCost.{y}: {c['glCost'].get(y)} = {val}")

    # 4. servertotalen
    if a.server:
        s = json.load(open(a.server, encoding="utf-8"))
        def cmp(path, have, want, tol=0.05):
            res(want is None or close(have, want, tol), f"server {path}: export {have} vs server {want}")
        cmp("orders.count", c["orders"]["count"], s.get("orders", {}).get("count"))
        cmp("orders.amountExclVat", c["orders"]["amountExclVat"], s.get("orders", {}).get("amountExclVat"))
        for y, want in (s.get("glRevenue") or {}).items():
            cmp(f"glRevenue.{y}", c["glRevenue"].get(y, 0), want)
        for y, want in (s.get("glCost") or {}).items():
            cmp(f"glCost.{y}", c["glCost"].get(y, 0), want)
        cmp("receivables.count", c["receivables"]["count"], s.get("receivables", {}).get("count"))
        cmp("receivables.open", c["receivables"]["open"], s.get("receivables", {}).get("open"))
        cmp("payables.count", c["payables"]["count"], s.get("payables", {}).get("count"))
        cmp("payables.open", c["payables"]["open"], s.get("payables", {}).get("open"))
        cmp("stock.positions", c["stock"]["positions"], s.get("stock", {}).get("positions"))
        cmp("purchaseOrders.count", c["purchaseOrders"]["count"], s.get("purchaseOrders", {}).get("count"))
        cmp("items.count", c["items"]["count"], s.get("items", {}).get("count"))
    else:
        print("      (geen --server opgegeven: de vergelijking met de omvangstoets is overgeslagen)")

    # 5. kerncijfers
    snap = d["meta"]["generated"]; year = str(d["meta"]["currentYear"])
    rev = c["glRevenue"].get(year, 0); cost = c["glCost"].get(year, 0)
    bo = [l for l in d["orderLines"] if l["qty"] - l["del"] > 1e-6]
    print(f"\nKerncijfers {d['meta']['divisionName']} (stand {snap}, boekjaar {year}):")
    print(f"  omzet {rev:,.2f} · kostprijs {cost:,.2f} · brutomarge {rev - cost:,.2f}" + (f" ({(rev - cost) / rev * 100:.1f}%)" if rev else ""))
    print(f"  orderintake (alle orders) {c['orders']['amountExclVat']:,.2f} in {c['orders']['count']} orders · backorderregels {len(bo)} · waarde {sum((l['qty'] - l['del']) * l['price'] for l in bo):,.2f}")
    print(f"  debiteuren {c['receivables']['open']:,.2f} ({c['receivables']['count']}) · crediteuren {c['payables']['open']:,.2f} ({c['payables']['count']})")
    print(f"  voorraadposities {c['stock']['positions']} · negatief {c['stock']['negative']} · inkooporders {c['purchaseOrders']['count']}")
    print("\nRESULTAAT:", "OK, bouwen kan" if ok else "AFWIJKINGEN, eerst herstellen")
    sys.exit(0 if ok else 1)

if __name__ == "__main__":
    main()
