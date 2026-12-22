#!/usr/bin/env python3
"""Schrijft een deterministische fixture voor de fictieve "Bakkerij De Voorbeeld B.V." in dezelfde
bestandsvormen als de echte export, zodat analyse.py en build_dashboard.py zonder Exact te testen zijn.

Gebruik: python3 make_fixture.py <werkmap>   geeft <werkmap>/admins.json en <werkmap>/data/vb_*.json

Vijftien maanden (juli 2025 t/m september 2026) met per kwartaal een aangifteboeking en afdracht, en
in het laatst afgesloten kwartaal (Q3 2026) bewust geplaatste bevindingen per controle:
rondrekening (handmatig aangepast btw-bedrag), memoriaal op een btw-rekening, afdracht vorig
kwartaal € 40 te laag, nagekomen boekingen (Q2 klein, Q1 boven € 1.000), ICP met Nederlandse,
Amerikaanse en nummerloze afnemers plus een ongeldig btw-nummer, verlegging met verkeerde rubriek,
EU-afstandsverkopen boven de drempel, regels zonder btw-code, code die niet bij de rekening past,
factuurdatum buiten de periode en voorbelasting op horeca. Nooit als klantdata gebruiken.
"""
import json, os, sys, random, calendar
from datetime import date

W = sys.argv[1] if len(sys.argv) > 1 else "fixture"
os.makedirs(os.path.join(W, "data"), exist_ok=True)
P = "vb"; DIV = 999001
rng = random.Random(42)
n_id = [0]
def gid(kind=0):
    n_id[0] += 1; return f"{kind:08x}-{n_id[0]:04x}-4000-8000-{n_id[0]:012x}"

GL = [  # code, omschrijving, type, balance_type, balance_side
 ("1100","Bank",12,"B","D"),("1300","Debiteuren",20,"B","D"),("1600","Crediteuren",22,"B","C"),
 ("1500","Af te dragen BTW hoog",24,"B","C"),("1510","Af te dragen BTW laag",24,"B","C"),("1511","Af te dragen BTW invoer",24,"B","C"),
 ("1512","Af te dragen BTW verwerving EU",24,"B","C"),("1513","Af te dragen BTW privégebruik",24,"B","C"),("1520","Te vorderen BTW",24,"B","C"),("1530","BTW aangifte te betalen",24,"B","C"),
 ("0200","Machines en installaties",30,"B","D"),
 ("8000","Omzet brood en banket (laag)",110,"W","C"),("8010","Omzet catering en non-food (hoog)",110,"W","C"),("8100","Omzet leveringen binnen EU",110,"W","C"),
 ("8110","Omzet export buiten EU",110,"W","C"),("8200","Omzet webshop particulieren EU",110,"W","C"),
 ("7000","Inkoop grondstoffen",111,"W","D"),("7010","Inkoop verpakkingen",111,"W","D"),("4000","Huisvestingskosten",120,"W","D"),("4100","Energie",120,"W","D"),
 ("4300","Representatiekosten",120,"W","D"),("4310","Kantine en lunches",120,"W","D"),("4400","Marketing",120,"W","D"),("4500","Software en licenties",120,"W","D"),
 ("4600","Onderhoud machines",120,"W","D"),("4700","Autokosten",120,"W","D"),("4800","Overige kosten",120,"W","D"),
]
GLD = {g[0]: {"id": gid(1), "code": g[0], "description": g[1], "type": g[2], "balance_type": g[3], "balance_side": g[4]} for g in GL}
CODES = [  # code, omschrijving, pct, type, charged, eu_listing, gl_pay, gl_claim
 ("1","BTW laag tarief 9%",0.09,"E",False,"N","1510","1520"),("2","BTW hoog tarief 21%",0.21,"E",False,"N","1500","1520"),
 ("5","BTW verlegd (binnenland)",0.21,"E",True,"N","1500","1520"),("6","Verkopen buiten de EU",0,"B",False,"N",None,None),
 ("7","Leveringen binnen de EU (ICP)",0,"B",False,"L",None,None),("7D","Diensten binnen de EU (ICP)",0,"B",False,"L",None,None),
 ("9","Invoer buiten EU (verlegd)",0.21,"E",True,"N","1511","1520"),("10","Verwerving binnen EU (verlegd)",0.21,"E",True,"N","1512","1520"),
 ("11","BTW privégebruik",0.21,"E",False,"N","1513","1520"),("20","Vrijgesteld / 0%",0,"B",False,"N",None,None),
]
CD = {c[0]: c for c in CODES}
ACC = [  # key, naam, land, btw-nummer, sales, supplier
 ("hoek","Lunchroom De Hoek","NL","NL861234567B01",True,False),("bistro","Bistro Het Pleintje","NL","NL858765432B01",True,False),
 ("hotel","Hotel De Linde","NL","NL812345678B01",True,False),("super","Buurtsuper Jansen","NL",None,True,False),("school","Basisschool De Regenboog","NL",None,True,False),
 ("cater","Catering Van Dalen","NL","NL859988776B01",True,False),("zorg","Zorggroep Oost","NL","NL855667788B01",True,False),
 ("lumiere","Brasserie Lumière","BE","BE0412345678",True,False),("feinkost","Feinkost Müller GmbH","DE","DE123456789",True,False),
 ("dupont","Boulangerie Dupont","FR",None,True,False),("brooklyn","Brooklyn Bakeshop LLC","US",None,True,False),("zurich","Konditorei Zürich AG","CH",None,True,False),
 ("webbe","Webshop particulieren België","BE",None,True,False),("webde","Webshop particulieren Duitsland","DE",None,True,False),
 ("meel","Meelfabriek Van Dijk B.V.","NL","NL801122334B01",False,True),("energie","EnergieDirect Zakelijk","NL","NL12345678B01",False,True),
 ("verpak","Verpakkingen Groothandel B.V.","NL","NL857711223B01",False,True),("pand","Vastgoed De Korenmolen B.V.","NL","NL854433221B01",False,True),
 ("marketing","Studio Broodnodig","NL","NL862233445B01",False,True),("soft","Kassasoftware Nederland B.V.","NL","NL863344556B01",False,True),
 ("lepel","Restaurant De Gouden Lepel","NL","NL856655443B01",False,True),("geschenk","Relatiegeschenken Deluxe","NL",None,False,True),
 ("oven","Backofenbau Schmidt GmbH","DE","DE987654321",False,True),("choco","Chocolaterie Belge SA","BE","BE0498765432",False,True),
 ("cloud","Cloud Software Inc.","US",None,False,True),("hazel","Hazelnoten Import Anadolu","TR",None,False,True),
 ("bouw","Bouwbedrijf Verbouwing B.V.","NL","NL860011223B01",False,True),("lease","AutoLease Nederland","NL","NL858899001B01",False,True),
]
A = {a[0]: {"id": gid(2), "code": str(100 + i).rjust(18), "name": a[1], "country": a[2] + " ", "vat_number": a[3], "status": "C", "is_sales": a[4], "is_supplier": a[5], "city": "", "type": "A"} for i, a in enumerate(ACC)}

LINES = []
entry_nr = {"70": 25700000, "60": 25600000, "90": 25900000, "20": 25200000}
def D(y, m, d): return f"{y:04d}-{m:02d}-{min(d, calendar.monthrange(y, m)[1]):02d}T00:00:00.000+00:00"
def created_default(y, m, d):
    # ingevoerd rond de factuurdatum (0-6 dagen later), binnen de maand of net erna
    dd = date(y, m, min(d, calendar.monthrange(y, m)[1])); dd = date.fromordinal(dd.toordinal() + rng.randint(0, 6)); return dd.isoformat() + "T10:00:00.000+00:00"

def emit(journal, jdesc, typ, y, m, d, acc, rows, period=None, created=None):
    """rows: list of (gl, amount, vat_code, vat_type, base) ; voegt een boekstuk toe."""
    entry_nr[journal] += 1; en = entry_nr[journal]; eid = gid(3)
    per = period or m; yr = y if period is None else (y if period <= 12 else y + 1)
    cr = created or created_default(y, m, d)
    a = A.get(acc) if acc else None
    for i, (gl, amt, code, vt, base) in enumerate(rows):
        c = CD.get(code) if code else None
        LINES.append({"id": gid(4), "entry_id": eid, "entry_number": en, "date": D(y, m, d), "financial_year": str(yr), "financial_period": str(per),
                      "gl_account": GLD[gl]["id"], "gl_account_code": gl, "gl_account_description": GLD[gl]["description"], "amount_dc": f"{amt:.2f}",
                      "amount_vat_base_fc": (f"{base:.2f}" if base is not None else None), "amount_vat_fc": None,
                      "vat_code": (code.ljust(3) if code else None), "vat_code_description": (c[1] if c else None), "vat_type": vt, "vat_percentage": (str(c[2]) if c else None),
                      "description": rows_desc[i] if i < len(rows_desc) else "", "account": (a["id"] if a else None), "account_code": (a["code"] if a else None), "account_name": (a["name"] if a else None),
                      "journal_code": journal, "journal_description": jdesc, "type": typ, "line_type": 0, "status": 20, "currency": "EUR", "created": cr, "offset_id": None})
    return en

rows_desc = []
def sale(y, m, d, acc, items, created=None, period=None, vat_override=None, no_vat_lines=False):
    """items: list of (gl, code, netto, omschrijving). Maakt debiteurenregel, V-regels en A-regels."""
    global rows_desc
    rows = []; rows_desc = []
    per_code = {}
    for gl, code, net, desc in items:
        if no_vat_lines: rows.append((gl, -net, None, "S", None)); rows_desc.append(desc); continue
        rows.append((gl, -net, code, "V", -net)); rows_desc.append(desc)
        per_code.setdefault(code, 0.0); per_code[code] += net
    total = sum(net for _, _, net, _ in items)
    for code, base in per_code.items():
        c = CD[code]
        if c[2] and not c[4] and not no_vat_lines:
            vat = round(base * c[2], 2)
            if vat_override is not None: vat = vat_override
            rows.append((c[6], -vat, code, "A", -base)); rows_desc.append(f"BTW {c[1]}"); total += vat
    rows.insert(0, ("1300", round(total, 2), None, "S", None)); rows_desc.insert(0, f"Factuur {A[acc]['name']}")
    return emit("70", "Verkoopboek", 20, y, m, d, acc, rows, period=period, created=created)

def purchase(y, m, d, acc, items, created=None, period=None, skip_o=False, no_vat_lines=False):
    global rows_desc
    rows = []; rows_desc = []; per_code = {}
    for gl, code, net, desc in items:
        if no_vat_lines: rows.append((gl, net, None, "S", None)); rows_desc.append(desc); continue
        rows.append((gl, net, code, "I", net)); rows_desc.append(desc); per_code.setdefault(code, 0.0); per_code[code] += net
    total = sum(net for _, _, net, _ in items)
    for code, base in per_code.items():
        c = CD[code]
        if not c[2] or no_vat_lines: continue
        vat = round(base * c[2], 2)
        if c[4]:  # verlegd: P (af te dragen) en O (voorbelasting), saldo nul
            rows.append((c[6], -vat, code, "P", base)); rows_desc.append(f"Verlegde BTW {c[1]}")
            if not skip_o: rows.append((c[7], vat, code, "O", base)); rows_desc.append(f"Voorbelasting verlegd {c[1]}")
        else:
            rows.append((c[7], vat, code, "O", base)); rows_desc.append(f"Voorbelasting {c[1]}"); total += vat
    rows.insert(0, ("1600", -round(total, 2), None, "S", None)); rows_desc.insert(0, f"Inkoopfactuur {A[acc]['name']}")
    return emit("60", "Inkoopboek", 30, y, m, d, acc, rows, period=period, created=created)

def memo(y, m, d, rows, descs, created=None, typ=90, period=None):
    global rows_desc; rows_desc = descs
    return emit("90", "Memoriaal", typ, y, m, d, None, rows, created=created, period=period)

def bank(y, m, d, rows, descs, acc=None):
    global rows_desc; rows_desc = descs
    return emit("20", "Bank", 40, y, m, d, acc, rows)

# ------------------------------------------------------------------ maandpatroon
months = [(2025, m) for m in range(7, 13)] + [(2026, m) for m in range(1, 10)]
Q_LAST = (2026, 9)
for (y, m) in months:
    # omzet laag: brood aan horeca en instellingen
    for acc, lo, hi in (("hoek", 1800, 2600), ("bistro", 1200, 1900), ("hotel", 3200, 4400), ("super", 2400, 3100), ("school", 600, 900), ("zorg", 2800, 3600)):
        sale(y, m, rng.randint(2, 27), acc, [("8000", "1", round(rng.uniform(lo, hi), 2), "Brood en banket")])
    # omzet hoog: catering
    for acc, lo, hi in (("cater", 1500, 2800), ("hotel", 700, 1400), ("bistro", 300, 700)):
        sale(y, m, rng.randint(2, 27), acc, [("8010", "2", round(rng.uniform(lo, hi), 2), "Catering en non-food")])
    # ICP: Brasserie Lumière elke maand, Feinkost om de maand
    sale(y, m, rng.randint(3, 25), "lumiere", [("8100", "7", round(rng.uniform(5200, 7400), 2), "Levering banket België")])
    if m % 2 == 0: sale(y, m, rng.randint(3, 25), "feinkost", [("8100", "7", round(rng.uniform(2600, 3400), 2), "Levering banket Duitsland")])
    # export Zwitserland per kwartaal
    if m % 3 == 1: sale(y, m, 15, "zurich", [("8110", "6", round(rng.uniform(2100, 3300), 2), "Export Zwitserland")])
    # webshop particulieren EU (21% NL-btw, geen btw-nummer)
    sale(y, m, rng.randint(5, 26), "webbe", [("8200", "2", round(rng.uniform(900, 1500), 2), "Webshopverkopen particulieren BE")])
    if y == 2026: sale(y, m, rng.randint(5, 26), "webde", [("8200", "2", round(rng.uniform(500, 900), 2), "Webshopverkopen particulieren DE")])
    # inkoop
    purchase(y, m, rng.randint(1, 8), "meel", [("7000", "1", round(rng.uniform(4200, 5600), 2), "Meel en grondstoffen")])
    purchase(y, m, rng.randint(1, 10), "verpak", [("7010", "2", round(rng.uniform(600, 1100), 2), "Verpakkingen")])
    purchase(y, m, 1, "pand", [("4000", "2", 3850.00, "Huur bakkerij en winkel")])
    purchase(y, m, rng.randint(10, 20), "energie", [("4100", "2", round(rng.uniform(1400, 2300), 2), "Gas en elektra")])
    purchase(y, m, rng.randint(3, 25), "marketing", [("4400", "2", round(rng.uniform(350, 900), 2), "Online campagne")])
    purchase(y, m, 5, "soft", [("4500", "2", 289.00, "Kassasoftware abonnement")])
    purchase(y, m, 20, "lease", [("4700", "2", 745.00, "Lease bestelbus")])
    purchase(y, m, rng.randint(8, 24), "lepel", [("4310", "2", round(rng.uniform(140, 320), 2), "Zakenlunch met leverancier")])
    if m % 3 == 2: purchase(y, m, 12, "choco", [("7000", "10", round(rng.uniform(1800, 2600), 2), "Belgische chocolade")])
    if m % 3 == 0: purchase(y, m, 18, "hazel", [("7000", "9", round(rng.uniform(1500, 2200), 2), "Hazelnoten, invoer Turkije")])
    if m % 6 == 0: purchase(y, m, 22, "geschenk", [("4300", "2", 640.00, "Relatiegeschenken klanten")])
    # bankregels zonder btw rechtstreeks op kosten (klein)
    bank(y, m, rng.randint(2, 27), [("4800", 48.50, None, "S", None), ("1100", -48.50, None, "S", None)], ["Parkeerkosten bezorging", "Parkeerkosten bezorging"])
    # privégebruik auto in december
    if m == 12:
        rows_desc = ["Privégebruik bestelbus (correctie)", "BTW privégebruik"]
        emit("90", "Memoriaal", 90, y, 12, 31, None, [("4700", -1400.00, "11", "V", -1400.00), ("1513", -294.00, "11", "A", -1400.00)])

# eenmalige machines en verbouwing
purchase(2025, 9, 10, "oven", [("0200", "10", 18500.00, "Steenoven, levering Duitsland")])
purchase(2026, 2, 14, "bouw", [("4000", "5", 9800.00, "Verbouwing winkel, btw verlegd")])
purchase(2025, 11, 3, "cloud", [("4500", "5", 1250.00, "Cloud-abonnement jaar (US)")])  # verkeerde rubriek, ook in eerdere kwartalen

# ------------------------------------------------------------------ bevindingen Q3 2026
# ICP-fouten
sale(2026, 8, 12, "hoek", [("8100", "7", 2150.00, "Levering banket (per ongeluk ICP-code)")])
sale(2026, 7, 21, "brooklyn", [("8100", "7", 3900.00, "Export VS met EU-code")])
sale(2026, 8, 5, "dupont", [("8100", "7", 4300.00, "Levering Frankrijk zonder btw-nummer")])
sale(2026, 9, 9, "lumiere", [("8100", "7D", 1850.00, "Bakkerstraining op locatie (dienst)")])
# rondrekening: handmatig aangepast btw-bedrag
sale(2026, 8, 19, "cater", [("8010", "2", 10000.00, "Cateringopdracht bedrijfsfeest")], vat_override=2000.00)
# memoriaal rechtstreeks op btw-rekening
memo(2026, 9, 30, [("1500", -1250.00, None, "S", None), ("4800", 1250.00, None, "S", None)], ["Correctie btw hoog (handmatig)", "Correctie btw hoog (handmatig)"])
# verlegging verkeerde rubriek en niet-sluitende verlegging
purchase(2026, 7, 8, "cloud", [("4500", "5", 1250.00, "Cloud-abonnement jaar (US)")])
purchase(2026, 8, 26, "oven", [("4600", "10", 2400.00, "Onderhoudsbeurt steenoven")], skip_o=True)
purchase(2026, 9, 3, "choco", [("7000", "2", 1980.00, "Chocolade, met Nederlandse btw gefactureerd")])
# regels zonder btw-code
sale(2026, 9, 14, "super", [("8010", "2", 850.00, "Non-food zonder btw-code")], no_vat_lines=True)
rows_desc = []
purchase(2026, 9, 16, "verpak", [("7010", "2", 420.00, "Verpakkingen zonder btw-code")], no_vat_lines=True)
bank(2026, 8, 11, [("4500", 260.00, None, "S", None), ("1100", -260.00, None, "S", None)], ["Software-abonnement via bank, geen factuur", "Software-abonnement via bank, geen factuur"], acc="soft")
# code past niet bij rekening
sale(2026, 7, 29, "zorg", [("8000", "2", 1640.00, "Brood (hoog tarief op laagrekening)")])
sale(2026, 8, 27, "bistro", [("8010", "1", 560.00, "Catering (laag tarief op hoogrekening)")])
# factuurdatum buiten de periode
sale(2026, 6, 30, "hotel", [("8010", "2", 1800.00, "Catering juni, geboekt in juli")], period=7, created="2026-07-06T09:00:00.000+00:00")
purchase(2026, 9, 29, "marketing", [("4400", "2", 480.00, "Campagne september, geboekt in oktober")], period=10, created="2026-10-01T08:00:00.000+00:00")
# nagekomen boekingen in eerdere tijdvakken
purchase(2026, 6, 18, "energie", [("4100", "2", 1480.00, "Nagekomen energiefactuur juni")], created="2026-08-12T11:00:00.000+00:00")
purchase(2026, 6, 24, "verpak", [("7010", "2", 230.00, "Nagekomen verpakkingen juni")], created="2026-08-12T11:05:00.000+00:00")
sale(2026, 3, 27, "cater", [("8010", "2", 7000.00, "Cateringopdracht maart, laat gefactureerd")], created="2026-05-05T14:00:00.000+00:00")

# ------------------------------------------------------------------ aangifteboekingen en afdrachten per kwartaal
def quarter_lines(qy, qms):
    s = {}
    for l in LINES:
        if int(l["financial_year"]) == qy and int(l["financial_period"]) in qms and l["gl_account_code"] in ("1500","1510","1511","1512","1513","1520") and l["vat_type"] in ("A","Z","O","P"):
            s[l["gl_account_code"]] = s.get(l["gl_account_code"], 0.0) + float(l["amount_dc"])
    return s
quarters = [((2025, (7, 8, 9)), (2025, 10)), ((2025, (10, 11, 12)), (2026, 1)), ((2026, (1, 2, 3)), (2026, 4)), ((2026, (4, 5, 6)), (2026, 7))]
short_pay = {(2026, (4, 5, 6)): 40.00}
for (qy, qms), (py, pm) in quarters:
    s = quarter_lines(qy, qms)
    # alleen regels die vóór de aangiftedatum zijn ingevoerd (nagekomen regels horen er niet in)
    s = {}
    deadline = f"{py:04d}-{pm:02d}-{calendar.monthrange(py, pm)[1]:02d}"
    for l in LINES:
        if int(l["financial_year"]) == qy and int(l["financial_period"]) in qms and l["gl_account_code"] in ("1500","1510","1511","1512","1513","1520") and l["vat_type"] in ("A","Z","O","P") and l["created"][:10] <= deadline:
            s[l["gl_account_code"]] = s.get(l["gl_account_code"], 0.0) + float(l["amount_dc"])
    rows = []; descs = []; net = 0.0
    for gl, amt in s.items():
        rows.append((gl, -round(amt, 2), None, "S", None)); descs.append(f"BTW-aangifte Q{(qms[0]-1)//3+1} {qy}"); net += amt
    rows.append(("1530", round(net, 2), None, "S", None)); descs.append(f"BTW-aangifte Q{(qms[0]-1)//3+1} {qy}")
    memo(py, pm, 20, rows, descs, typ=50, created=f"{py:04d}-{pm:02d}-20T09:00:00.000+00:00")
    pay = -round(net) - short_pay.get((qy, qms), 0.0)
    bank(py, pm, 28, [("1530", pay, None, "S", None), ("1100", -pay, None, "S", None)], [f"Belastingdienst omzetbelasting Q{(qms[0]-1)//3+1} {qy}", f"Belastingdienst omzetbelasting Q{(qms[0]-1)//3+1} {qy}"])

# ------------------------------------------------------------------ wegschrijven
def jl(name, rows):
    with open(os.path.join(W, "data", f"{P}_{name}.json"), "w", encoding="utf-8") as f:
        for r in rows: f.write(json.dumps(r, ensure_ascii=False) + "\n")
jl("lines", LINES)
jl("glaccounts", list(GLD.values()))
jl("vatcodes", [{"code": c[0], "description": c[1], "percentage": c[2], "type": c[3], "vat_transaction_type": "B", "charged": c[4], "eu_sales_listing": c[5], "gl_to_pay_code": c[6], "gl_to_claim_code": c[7], "oss_country": None, "is_blocked": False} for c in CODES])
jl("accounts", list(A.values()))
tot = {}
for l in LINES: tot[l["gl_account_code"]] = tot.get(l["gl_account_code"], 0.0) + float(l["amount_dc"])
jl("gl_total", [{"gl_account_code": k, "amt": round(v, 2), "n": sum(1 for l in LINES if l["gl_account_code"] == k)} for k, v in tot.items()])
vies = []
for a in A.values():
    v = a["vat_number"]
    if not v or a["name"] in ("Verpakkingen Groothandel B.V.",): continue  # één nummer bewust niet gecontroleerd
    vies.append({"vat_number": v, "account_name": a["name"], "valid": a["name"] != "Feinkost Müller GmbH", "registered_name": a["name"].upper() if a["name"] != "Feinkost Müller GmbH" else "",
                 "registered_address": "FICTIEF ADRES" if a["name"] != "Feinkost Müller GmbH" else "", "checked_at": "2026-10-01", "error": None})
jl("vies", vies)
json.dump({"code": DIV, "description": "Bakkerij De Voorbeeld B.V.", "country": "NL", "vat_number": "NL812345670B01", "currency": "EUR"}, open(os.path.join(W, "data", f"{P}_division.json"), "w"))
json.dump([{"prefix": P, "name": "Bakkerij De Voorbeeld B.V.", "division": DIV}], open(os.path.join(W, "admins.json"), "w"))
print(f"fixture: {len(LINES)} regels, {len(A)} relaties, {len(CODES)} btw-codes -> {W}")
