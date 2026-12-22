#!/usr/bin/env python3
"""Controleprotocol op het gevulde datablok van de e-commerce cockpits, vóór het bouwen.

Gebruik:
    python3 validate_data.py data.json [--server controls_server.json]

1. Structuur en verwijzingen: kolomvolgorde van de regels, regels naar facturen, facturen naar relaties,
   regels naar artikelen.
2. Sign-conventies: omzet per boekjaar positief (grootboek AmountDC is omgekeerd), verkoopregels positief,
   creditregels negatief, kostprijsboekingen en openstaande posten positief.
3. Herberekende totalen tegen het controls-blok in het bestand (vangt een half overgenomen bestand).
4. Optioneel: het controls-blok tegen de servertotalen uit de omvangstoets (controls_server.json,
   zie references/data-ophalen.md). Dit is de echte onafhankelijke toets: analyze_data telt aan de bron,
   het script telt de geëxporteerde regels; die twee moeten gelijk zijn.
5. Kerncijfers ter referentie, zodat je ze kunt vergelijken met de KPI-tegels in de cockpit.

Exit-code 0 = alles OK; 1 = afwijkingen (niet bouwen, eerst herstellen).
"""
import argparse, json, os, sys
from collections import Counter, defaultdict
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from datamodel import compute_controls, LINE_COLS, COST_COLS

ok = True
def res(cond, msg):
    global ok
    print(("[OK ] " if cond else "[FOUT] ") + msg)
    if not cond:
        ok = False

def warn(msg):
    print("[LET OP] " + msg)

def close(a, b, tol=0.05):
    return abs(float(a) - float(b)) <= tol

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("data"); ap.add_argument("--server", help="JSON met servertotalen uit de omvangstoets")
    a = ap.parse_args()
    d = json.load(open(a.data, encoding="utf-8"))
    for k in ["meta", "controls", "lineCols", "costCols", "groups", "items", "accounts", "invoices", "lines", "cogs", "receivables"]:
        res(k in d, f"blok '{k}' aanwezig")
    if not ok:
        sys.exit(1)
    res(d["lineCols"] == LINE_COLS, "kolomvolgorde regels = " + ",".join(LINE_COLS))
    res(d["costCols"] == COST_COLS, "kolomvolgorde kostprijs = " + ",".join(COST_COLS))
    ci = LINE_COLS.index
    INV, DATE, CUST, ITEM, QTY, AMT, KIND, CH = ci("inv"), ci("date"), ci("cust"), ci("item"), ci("qty"), ci("amount"), ci("kind"), ci("channel")
    L = d["lines"]
    res(all(len(l) == len(LINE_COLS) for l in L), "elke regel heeft alle kolommen")
    res(all(l[DATE] and len(l[DATE]) == 10 for l in L), "elke regel heeft een datum (JJJJ-MM-DD)")

    # 1. verwijzingen
    items = {i["code"] for i in d["items"]}
    inv_keys = {(i["nr"] if i["nr"] else "id:" + str(i.get("id"))) for i in d["invoices"]}
    inv_nrs = {i["nr"] for i in d["invoices"] if i["nr"]}
    accts = {a_["code"] for a_ in d["accounts"] if a_.get("code")}
    orphan = sum(1 for l in L if l[INV] and l[INV] not in inv_nrs)
    res(orphan == 0, f"elke factuurregel hoort bij een factuurkop ({orphan} zonder kop)")
    unknown_items = Counter(l[ITEM] for l in L if l[ITEM] and l[ITEM] not in items)
    if unknown_items:
        warn(f"{len(unknown_items)} artikelcodes op regels staan niet in de artikelstam (verwijderd of niet opgehaald): {[k for k, _ in unknown_items.most_common(5)]}; hun omzet telt mee, kostprijs en groep zijn onbekend")
    else:
        res(True, "regels verwijzen naar bekende artikelen")
    no_item = sum(1 for l in L if not l[ITEM] and l[KIND] != "O")
    if no_item:
        warn(f"{no_item} factuurregels zonder artikelcode (tekstregels, verzendkosten of handmatige boekingen); die tellen wel mee in omzet, niet in artikelanalyses")
    unknown_cust = {i["cust"] for i in d["invoices"] if i.get("cust") and i["cust"] not in accts}
    res(not unknown_cust, f"facturen verwijzen naar bekende relaties ({len(unknown_cust)} onbekend)")
    no_cust = sum(1 for i in d["invoices"] if not i.get("cust"))
    if no_cust:
        warn(f"{no_cust} facturen zonder relatiecode")
    res(all(l[KIND] in ("S", "C", "O") for l in L), "regelsoort is S, C of O")
    res(all(l[CH] for l in L), "elke regel heeft een kanaal")
    res(all(bool(l[INV]) == (l[KIND] != "O") for l in L), "regels zonder factuur zijn overige omzet (O) en andersom")

    # 2. sign-conventies
    by_year = defaultdict(float)
    for l in L:
        by_year[l[DATE][:4]] += l[AMT]
    for y in sorted(by_year):
        if by_year[y] > 0:
            res(True, f"omzet {y} positief na omkeren van AmountDC: {by_year[y]:,.2f}")
        else:
            warn(f"omzet {y} is per saldo niet positief ({by_year[y]:,.2f}): meer gecrediteerd dan gefactureerd, of het teken is niet omgekeerd; controleer tegen de W&V")
    neg_s = sum(1 for l in L if l[KIND] == "S" and l[AMT] < -0.005)
    if neg_s > max(3, len(L) * 0.01):
        warn(f"{neg_s} negatieve regels op gewone facturen (korting, termijnverrekening of correcties); ze verlagen de omzet en tellen niet als retour")
    else:
        res(True, f"verkoopregels (S) positief ({neg_s} negatieve regels, korting- of correctieregels mogen)")
    pos_c = sum(1 for l in L if l[KIND] == "C" and l[AMT] > 0.005)
    if pos_c > max(3, len(L) * 0.01):
        warn(f"{pos_c} positieve regels op creditnota's; controleer of het factuurtype klopt")
    else:
        res(True, f"creditregels (C) negatief ({pos_c} positieve regels)")
    cogs = d["cogs"]; CA = COST_COLS.index("amount")
    if sum(c[CA] for c in cogs) >= 0:
        res(True, f"kostprijsboekingen (type 111) per saldo debet/positief: {sum(c[CA] for c in cogs):,.2f}")
    else:
        warn(f"kostprijsboekingen (type 111) per saldo credit: {sum(c[CA] for c in cogs):,.2f}")
    open_tot = sum(r["open"] for r in d["receivables"]); open_neg = sum(1 for r in d["receivables"] if r["open"] < -0.005)
    res(open_tot >= -0.005, f"openstaande debiteuren per saldo positief (Receivables.AmountDC is omgekeerd): {open_tot:,.2f}")
    if open_neg:
        warn(f"{open_neg} openstaande posten met een negatief bedrag (creditnota's of vooruitbetalingen die nog verrekend moeten worden)")
    for nf in d["meta"].get("notFetched") or []:
        warn("niet opgehaald: " + nf + " (de pagina meldt dit; het is geen nul)")
    credit_types = sum(1 for i in d["invoices"] if i["type"] in (8021, 8024))
    unproc = [i for i in d["invoices"] if not i.get("processed")]
    print(f"      {credit_types} creditnota's · {len(unproc)} onverwerkte facturen buiten het grootboek: {sum(i['amount'] for i in unproc):,.2f}")

    # 3. controls in het bestand tegen herberekening
    rec = compute_controls(d); c = d["controls"]
    for key in ["lines", "invoices", "cogs", "items", "accounts", "receivables"]:
        for sub, val in rec[key].items():
            have = (c.get(key) or {}).get(sub)
            res(have is not None and close(have, val), f"controls.{key}.{sub}: bestand {have} = herberekend {val}")
    for y, val in rec["revenueByYear"].items():
        res(close(c["revenueByYear"].get(y, 0), val), f"controls.revenueByYear.{y}: {c['revenueByYear'].get(y)} = {val}")
    res(sorted(c.get("channels", [])) == rec["channels"], f"controls.channels: {c.get('channels')}")

    # 4. servertotalen
    if a.server:
        s = json.load(open(a.server, encoding="utf-8"))
        def cmp(path, have, want, tol=0.05):
            res(want is None or close(have, want, tol), f"server {path}: export {have} vs server {want}")
        cmp("lines.count", c["lines"]["count"], (s.get("lines") or {}).get("count"))
        cmp("lines.amount", c["lines"]["amount"], (s.get("lines") or {}).get("amount"))
        for y, want in (s.get("revenueByYear") or {}).items():
            cmp(f"revenueByYear.{y}", c["revenueByYear"].get(str(y), 0), want)
        cmp("invoices.count", c["invoices"]["count"], (s.get("invoices") or {}).get("count"))
        cmp("cogs.amount", c["cogs"]["amount"], (s.get("cogs") or {}).get("amount"))
        cmp("items.count", c["items"]["count"], (s.get("items") or {}).get("count"))
        cmp("accounts.count", c["accounts"]["count"], (s.get("accounts") or {}).get("count"))
        cmp("receivables.open", c["receivables"]["open"], (s.get("receivables") or {}).get("open"))
    else:
        print("      (geen --server opgegeven: de vergelijking met de omvangstoets is overgeslagen)")

    # 5. kerncijfers
    year = str(d["meta"]["currentYear"]); snap = d["meta"]["generated"]
    yl = [l for l in L if l[DATE][:4] == year]
    rev = sum(l[AMT] for l in yl); credit = -sum(l[AMT] for l in yl if l[KIND] == "C")
    sales_inv = {l[INV] for l in yl if l[KIND] == "S"}
    cost_by = {i["code"]: (i.get("costAvg") or i.get("costStd") or 0) for i in d["items"]}
    cost = sum(l[QTY] * cost_by.get(l[ITEM], 0) for l in yl if l[KIND] != "O" and cost_by.get(l[ITEM]))
    rev_with = sum(l[AMT] for l in yl if l[KIND] != "O" and cost_by.get(l[ITEM]))
    per_ch = defaultdict(float)
    for l in yl:
        per_ch[l[CH]] += l[AMT]
    print(f"\nKerncijfers {d['meta']['divisionName']} (stand {snap}, boekjaar {year}):")
    print(f"  netto-omzet {rev:,.2f} · creditnota's {credit:,.2f} · facturen {len(sales_inv)} · gemiddelde factuur {rev / len(sales_inv) if sales_inv else 0:,.2f}")
    print(f"  omzet met kostprijs {rev_with:,.2f} · kostprijs {cost:,.2f} · brutomarge {rev_with - cost:,.2f}" + (f" ({(rev_with - cost) / rev_with * 100:.1f}%)" if rev_with else ""))
    print("  per kanaal: " + " · ".join(f"{k} {v:,.2f}" for k, v in sorted(per_ch.items(), key=lambda kv: -kv[1])))
    print(f"  debiteuren {c['receivables']['open']:,.2f} ({c['receivables']['count']}) · artikelen {c['items']['count']} ({c['items']['withCost']} met kostprijs, {c['items']['withListPrice']} met lijstprijs)")
    print("\nRESULTAAT:", "OK, bouwen kan" if ok else "AFWIJKINGEN, eerst herstellen")
    sys.exit(0 if ok else 1)

if __name__ == "__main__":
    main()
