#!/usr/bin/env python3
"""Maakt een fictieve maar intern consistente dataset voor de Handelscockpit.

Gebruik:
    python3 make_fixture.py voorbeeld-data.json [--seed 7] [--snapshot 2026-09-22]

Het bedrijf is verzonnen: "Noordzij Technische Groothandel (demo)", een technische groothandel met
twee magazijnen, vijf artikelgroepen, ruim veertig klanten en tien leveranciers. Alle namen, artikelen
en bedragen zijn fictief en herleiden naar niemand. De dataset volgt dezelfde structuur en dezelfde
sign-conventies als build_data.py, zodat template, validator en rendercheck er één op één op draaien.

Consistentie die de template verwacht en die hier bewaakt wordt:
  - elke verkoopfactuurregel levert een omzetregel (type 110, dagboek 70) en een kostprijsregel (type 111, dagboek 90)
    in het grootboek; onverwerkte facturen (status 20) staan bewust NIET in het grootboek
  - orderregels: geleverd <= besteld, gefactureerd <= geleverd; de orderstatus volgt uit de regels
  - goederenleveringen verwijzen naar bestaande orderregels
  - inkoopregels: ontvangen <= besteld; de ontvangststatus volgt uit de regels
  - voorraadpositie: verwacht = actueel + inkomend - uitgaand, waarbij inkomend de open inkoopregels en
    uitgaand de open verkooporderregels per magazijn zijn
  - open posten: openstaand > 0, met een spreiding in ouderdom
"""
import argparse, datetime, os, random, sys, uuid
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from datamodel import r2, finalize, write_json

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("out", nargs="?", default="voorbeeld-data.json")
    ap.add_argument("--seed", type=int, default=7); ap.add_argument("--snapshot", default="2026-09-22")
    ap.add_argument("--division", type=int, default=999001)
    a = ap.parse_args()
    rnd = random.Random(a.seed)
    SNAP = datetime.date.fromisoformat(a.snapshot)
    def guid():
        return str(uuid.UUID(int=rnd.getrandbits(128)))
    def iso(d):
        return d.isoformat()
    def month_add(d, n):
        y, m = d.year, d.month + n
        while m > 12: y += 1; m -= 12
        while m < 1: y -= 1; m += 12
        return datetime.date(y, m, 1)

    # ------------------------------------------------------------ stamgegevens
    groups = [{"code": "GER", "name": "Handgereedschap"}, {"code": "ELE", "name": "Elektrisch gereedschap"},
              {"code": "BEV", "name": "Bevestigingsmateriaal"}, {"code": "PBM", "name": "Persoonlijke bescherming"},
              {"code": "MAC", "name": "Machines en compressoren"}, {"code": "DST", "name": "Diensten"}]
    warehouses = [{"code": "ZWL", "name": "Hoofdmagazijn Zwolle"}, {"code": "APD", "name": "Filiaal Apeldoorn"}]
    # (code, omschrijving, groep, kostprijs, verkoopprijs, seizoensgevoelig, populariteit)
    ITEMS = [
        ("GER-1001", "Steeksleutelset 8-delig chroom", "GER", 18.5, 32.0, 0, 6), ("GER-1002", "Dopsleutelset 46-delig", "GER", 41.0, 69.0, 0, 5),
        ("GER-1003", "Waterpomptang 250 mm", "GER", 9.8, 17.5, 0, 7), ("GER-1004", "Hamer 300 g fiberglas", "GER", 7.2, 13.9, 0, 6),
        ("GER-1005", "Schroevendraaierset 12-delig VDE", "GER", 22.0, 39.5, 0, 5), ("GER-1006", "Rolmaat 5 m magnetisch", "GER", 4.6, 9.5, 0, 9),
        ("GER-1007", "Waterpas 60 cm aluminium", "GER", 11.0, 19.9, 0, 4), ("GER-1008", "Kniptang zijsnijder 160 mm", "GER", 8.4, 15.5, 0, 5),
        ("GER-1009", "Ratelsleutelset 7-delig", "GER", 27.0, 48.0, 0, 3), ("GER-1010", "Gereedschapskoffer 20 inch", "GER", 24.0, 44.0, 0, 3),
        ("ELE-2001", "Accuboormachine 18V incl. 2 accu's", "ELE", 118.0, 199.0, 0, 7), ("ELE-2002", "Slagschroevendraaier 18V", "ELE", 96.0, 165.0, 0, 5),
        ("ELE-2003", "Haakse slijper 125 mm 900W", "ELE", 54.0, 89.0, 0, 6), ("ELE-2004", "Decoupeerzaag 650W", "ELE", 62.0, 105.0, 0, 3),
        ("ELE-2005", "Cirkelzaag 190 mm 1400W", "ELE", 98.0, 169.0, 1, 3), ("ELE-2006", "Boorhamer SDS-plus 800W", "ELE", 124.0, 209.0, 1, 4),
        ("ELE-2007", "Schuurmachine excentrisch 125 mm", "ELE", 58.0, 99.0, 1, 3), ("ELE-2008", "Accu 18V 5,0 Ah", "ELE", 46.0, 79.0, 0, 8),
        ("ELE-2009", "Snellader 18V", "ELE", 28.0, 49.0, 0, 5), ("ELE-2010", "Werklamp LED 30W accu", "ELE", 33.0, 59.0, 0, 4),
        ("ELE-2011", "Multitool oscillerend 300W", "ELE", 49.0, 85.0, 0, 2), ("ELE-2012", "Heteluchtpistool 2000W", "ELE", 26.0, 45.0, 0, 2),
        ("BEV-3001", "Spaanplaatschroef 4,0x40 (200 st)", "BEV", 4.1, 7.9, 1, 10), ("BEV-3002", "Spaanplaatschroef 5,0x60 (200 st)", "BEV", 6.3, 11.9, 1, 9),
        ("BEV-3003", "Houtdraadbout M8x80 (50 st)", "BEV", 8.9, 15.9, 1, 5), ("BEV-3004", "Keilbout M10x90 (25 st)", "BEV", 12.4, 21.9, 1, 4),
        ("BEV-3005", "Plug nylon 8 mm (100 st)", "BEV", 2.6, 5.4, 1, 9), ("BEV-3006", "Tapschroef RVS 4,2x32 (500 st)", "BEV", 14.0, 24.9, 0, 4),
        ("BEV-3007", "Draadstang M10 1 m verzinkt", "BEV", 2.9, 5.6, 0, 6), ("BEV-3008", "Moer M10 verzinkt (100 st)", "BEV", 3.4, 6.5, 0, 6),
        ("BEV-3009", "Ringen M10 (100 st)", "BEV", 1.9, 3.9, 0, 5), ("BEV-3010", "Chemisch anker 300 ml", "BEV", 9.6, 17.9, 1, 4),
        ("BEV-3011", "Popnagel alu 4x10 (500 st)", "BEV", 7.1, 12.9, 0, 3), ("BEV-3012", "Kabelbinder 300 mm (100 st)", "BEV", 2.2, 4.5, 0, 7),
        ("PBM-4001", "Veiligheidsbril helder", "PBM", 2.4, 5.9, 0, 9), ("PBM-4002", "Werkhandschoen nitril mt 10", "PBM", 1.9, 4.2, 0, 10),
        ("PBM-4003", "Veiligheidshelm wit", "PBM", 7.8, 14.9, 1, 4), ("PBM-4004", "Gehoorkap SNR 31", "PBM", 12.5, 22.9, 0, 4),
        ("PBM-4005", "Stofmasker FFP2 (20 st)", "PBM", 9.0, 16.9, 1, 6), ("PBM-4006", "Veiligheidsschoen S3 mt 43", "PBM", 39.0, 69.0, 0, 5),
        ("PBM-4007", "Werkbroek stretch mt 52", "PBM", 34.0, 59.0, 0, 4), ("PBM-4008", "Signaalhesje oranje", "PBM", 3.1, 6.9, 1, 6),
        ("PBM-4009", "Kniebeschermers gel", "PBM", 11.0, 19.9, 0, 3), ("PBM-4010", "Valharnas 2-punts", "PBM", 58.0, 99.0, 1, 2),
        ("MAC-5001", "Compressor 50 l 2 pk", "MAC", 189.0, 319.0, 1, 3), ("MAC-5002", "Compressor 100 l 3 pk", "MAC", 315.0, 529.0, 1, 2),
        ("MAC-5003", "Lasapparaat inverter 160A", "MAC", 265.0, 449.0, 0, 2), ("MAC-5004", "Tafelzaag 254 mm 2000W", "MAC", 390.0, 649.0, 1, 1),
        ("MAC-5005", "Hogedrukreiniger 150 bar", "MAC", 148.0, 249.0, 1, 3), ("MAC-5006", "Bouwstofzuiger 30 l", "MAC", 132.0, 229.0, 0, 3),
        ("MAC-5007", "Betonmolen 140 l", "MAC", 210.0, 359.0, 1, 1), ("MAC-5008", "Aggregaat 3 kVA", "MAC", 420.0, 699.0, 1, 1),
        ("MAC-5009", "Kolomboormachine 500W", "MAC", 178.0, 299.0, 0, 1), ("MAC-5010", "Trilplaat 60 kg", "MAC", 640.0, 1049.0, 1, 1),
        ("DST-9001", "Montage-uur monteur", "DST", 0.0, 62.5, 0, 3), ("DST-9002", "Bezorgkosten", "DST", 0.0, 12.5, 0, 6),
    ]
    items = []
    for code, desc, grp, cost, price, seas, pop in ITEMS:
        is_stock = grp != "DST"
        items.append({"code": code, "id": guid(), "desc": desc, "group": grp, "groupName": next(g["name"] for g in groups if g["code"] == grp),
                      "unit": "uur" if code == "DST-9001" else "st", "costStd": cost, "costAvg": r2(cost * rnd.uniform(0.97, 1.04)) if is_stock else None,
                      "salesPrice": price, "isStock": is_stock, "isSales": True, "isPurchase": is_stock,
                      "glRevenue": "8200" if grp == "DST" else "8000", "glCosts": None if grp == "DST" else "7000", "glStock": None if grp == "DST" else "3000",
                      "created": "2024-03-01", "_seas": seas, "_pop": pop})
    ITEM = {i["code"]: i for i in items}
    stock_items = [i for i in items if i["isStock"]]

    CUSTOMERS = [("Installatiebedrijf De Ruiter", "Zwolle", "NL"), ("Bouwbedrijf Van Alphen & Zonen", "Deventer", "NL"), ("Garage Timmermans", "Apeldoorn", "NL"),
                 ("Schildersbedrijf Kleurrijk", "Kampen", "NL"), ("Hoveniersbedrijf Groenwerk", "Epe", "NL"), ("Aannemersbedrijf Bosch & Partners", "Zutphen", "NL"),
                 ("Klusbedrijf Handig Hans", "Raalte", "NL"), ("Loodgietersbedrijf Waterval", "Hattem", "NL"), ("Elektro Techniek Veluwe", "Ermelo", "NL"),
                 ("Dakdekkersbedrijf Bovenop", "Nunspeet", "NL"), ("Timmerfabriek De Eik", "Heerde", "NL"), ("Metaalbewerking Staalvast", "Almelo", "NL"),
                 ("Gemeente Werkbedrijf Oost", "Enschede", "NL"), ("Woningcorporatie Thuisbasis", "Zwolle", "NL"), ("Interieurbouw Van der Meer", "Meppel", "NL"),
                 ("Stukadoorsbedrijf Gladde Muur", "Hardenberg", "NL"), ("Tegelzettersbedrijf Rechtuit", "Ommen", "NL"), ("Sloopwerken Breekijzer", "Hengelo", "NL"),
                 ("Zonnepanelen Montage Helder", "Lelystad", "NL"), ("Autoschade Centrum Noord", "Dronten", "NL"), ("Scheepswerf De Meerpaal", "Urk", "NL"),
                 ("Bouwmarkt Doe-Het-Zelf Salland", "Wijhe", "NL"), ("Onderhoudsbedrijf Altijd Netjes", "Steenwijk", "NL"), ("Kozijnenfabriek Uitzicht", "Emmeloord", "NL"),
                 ("Verhuurbedrijf Machinepark", "Nijkerk", "NL"), ("Wegenbouw Asfaltweg", "Harderwijk", "NL"), ("Steigerbouw Hoogwerk", "Genemuiden", "NL"),
                 ("Glaszetterij Doorkijk", "Zwolle", "NL"), ("Rioolservice Doorstroom", "Deventer", "NL"), ("Isolatiebedrijf Warmhuis", "Apeldoorn", "NL"),
                 ("Bouwgroep Vlaanderen bvba", "Antwerpen", "BE"), ("Technische Dienst Limburg bv", "Hasselt", "BE"), ("Handwerk Müller GmbH", "Münster", "DE"),
                 ("Baustoffe Rheinland GmbH", "Kleve", "DE"), ("Facilitair Bedrijf Campus", "Wageningen", "NL"), ("Sportvelden Onderhoud Groen", "Zeewolde", "NL"),
                 ("Keukenmontage Strak", "Zwolle", "NL"), ("Badkamerspecialist Helder Water", "Kampen", "NL"), ("Zorginstelling De Linde", "Deventer", "NL"),
                 ("Evenementenbouw Podium", "Almere", "NL"), ("Vloerenbedrijf Egaal", "Apeldoorn", "NL"), ("Container Service Wisselaar", "Zwolle", "NL")]
    SUPPLIERS = [("Metaalgroothandel Rijnmond B.V.", "Rotterdam", "NL"), ("ToolTech Import GmbH", "Dortmund", "DE"), ("Fastfix Bevestiging B.V.", "Tilburg", "NL"),
                 ("SafetyFirst Europe B.V.", "Eindhoven", "NL"), ("Compressoren Van Dam", "Barneveld", "NL"), ("Accu & Power Trading", "Venlo", "NL"),
                 ("Nordic Machinery AB", "Göteborg", "SE"), ("Werkkleding De Schans", "Groningen", "NL"), ("Elektro Import Benelux", "Genk", "BE"),
                 ("Logistiek & Transport Kuipers", "Zwolle", "NL")]
    COUNTRY = {"NL": "Nederland", "BE": "België", "DE": "Duitsland", "SE": "Zweden"}
    accounts = []
    for i, (n, city, c) in enumerate(CUSTOMERS):
        accounts.append({"id": guid(), "code": str(1001 + i), "name": n, "city": city, "country": c, "countryName": COUNTRY[c], "isSales": True, "isSupplier": False,
                         "status": "C", "since": iso(datetime.date(2019 + i % 6, 1 + (i * 5) % 12, 1 + i % 27)), "payCondSales": "30 dagen" if i % 3 else "14 dagen", "leadDays": 0,
                         "_size": rnd.choice([0.4, 0.7, 1.0, 1.0, 1.4, 2.2, 3.5]) if i not in (0, 1, 13) else 4.0})
    for i, (n, city, c) in enumerate(SUPPLIERS):
        accounts.append({"id": guid(), "code": str(5001 + i), "name": n, "city": city, "country": c, "countryName": COUNTRY[c], "isSales": False, "isSupplier": True,
                         "status": "C", "since": None, "payCondSales": None, "leadDays": rnd.choice([5, 7, 10, 14, 21])})
    customers = [x for x in accounts if x["isSales"]]; suppliers = [x for x in accounts if x["isSupplier"]]
    # elke artikelgroep heeft een vaste hoofdleverancier en soms een tweede
    SUP_FOR = {"GER": [suppliers[0], suppliers[1]], "ELE": [suppliers[1], suppliers[8]], "BEV": [suppliers[2], suppliers[0]], "PBM": [suppliers[3], suppliers[7]], "MAC": [suppliers[4], suppliers[6]]}
    purchase_prices = []
    for it in stock_items:
        for k, s in enumerate(SUP_FOR[it["group"]]):
            if k == 1 and rnd.random() < 0.55:
                continue
            purchase_prices.append({"item": it["code"], "supplierId": s["id"], "supplierName": s["name"], "price": r2(it["costStd"] * (1.0 if k == 0 else rnd.uniform(0.96, 1.12))),
                                    "qty": 1, "unit": it["unit"], "start": "2026-01-01"})
    sales_prices = [{"item": it["code"], "price": it["salesPrice"]} for it in items]

    # ------------------------------------------------------------ omzet: facturen en grootboek (jan 2025 .. peildatum)
    def season(m, seas):
        base = {1: 0.82, 2: 0.88, 3: 1.02, 4: 1.08, 5: 1.12, 6: 1.10, 7: 0.92, 8: 0.80, 9: 1.06, 10: 1.10, 11: 1.02, 12: 0.78}[m]
        return base if not seas else base * {1: 0.7, 2: 0.8, 3: 1.1, 4: 1.25, 5: 1.3, 6: 1.25, 7: 1.0, 8: 0.85, 9: 1.15, 10: 1.1, 11: 0.85, 12: 0.6}[m]
    dead_items = {"MAC-5009", "GER-1009", "BEV-3011"}   # wel voorraad, in 2026 niet verkocht
    weights_items = [i["_pop"] for i in stock_items]
    gl_rev = {}; gl_cost = {}; invoices = []; receivables = []
    inv_nr = 26700000; growth = 1.0
    first = datetime.date(2025, 1, 1)
    m = first
    while m <= SNAP:
        growth *= 1.012
        n_inv = int(52 * season(m.month, 0) * growth * rnd.uniform(0.9, 1.1))
        last_day = (month_add(m, 1) - datetime.timedelta(days=1))
        for _ in range(n_inv):
            cust = rnd.choices(customers, weights=[c["_size"] for c in customers])[0]
            d = m + datetime.timedelta(days=rnd.randint(0, (min(last_day, SNAP) - m).days))
            inv_nr += 1
            lines = []
            for _ in range(rnd.randint(1, 5)):
                it = rnd.choices(stock_items, weights=weights_items)[0]
                if it["code"] in dead_items and m.year == 2026:
                    continue
                qty = max(1, int(rnd.expovariate(1 / (14 if it["group"] in ("BEV", "PBM") else 4))) + 1) * (5 if it["group"] == "BEV" else 1)
                qty = int(qty * season(m.month, it["_seas"]))
                if qty <= 0:
                    continue
                price = r2(it["salesPrice"] * rnd.uniform(0.9, 1.0) * cust["_size"] ** -0.03)
                lines.append((it, qty, price))
            if rnd.random() < 0.18:
                lines.append((ITEM["DST-9002"], 1, 12.5))
            if rnd.random() < 0.08:
                lines.append((ITEM["DST-9001"], rnd.randint(2, 8), 62.5))
            if not lines:
                continue
            amount = r2(sum(q * p for _, q, p in lines))
            unprocessed = d >= SNAP - datetime.timedelta(days=9) and rnd.random() < 0.6   # recente facturen nog niet verwerkt
            status = 20 if unprocessed else 50
            due = d + datetime.timedelta(days=14 if cust["payCondSales"] == "14 dagen" else 30)
            invoices.append({"nr": inv_nr, "date": iso(d), "due": iso(due), "orderNr": None, "custId": cust["id"], "custName": cust["name"],
                             "status": status, "type": 8020, "typeTxt": "Factuur", "amount": amount, "total": r2(amount * 1.21), "salesperson": rnd.choice(["Marieke Jansen", "Ruben Voorbeeld", "Sanne Bakker"]),
                             "desc": "Levering " + m.strftime("%B").lower()})
            if not unprocessed:
                for it, q, p in lines:
                    gl = it["glRevenue"]; glname = "Omzet diensten en montage" if gl == "8200" else ("Omzet EU-leveringen" if cust["country"] != "NL" else "Omzet binnenland hoog tarief")
                    glc = "8100" if (gl == "8000" and cust["country"] != "NL") else gl
                    k = (d.year, d.month, it["code"], cust["code"], glc)
                    r = gl_rev.setdefault(k, {"y": d.year, "p": d.month, "item": it["code"], "acct": cust["code"], "acctName": cust["name"], "gl": glc, "glName": glname, "journal": "70", "amount": 0.0, "qty": 0.0, "n": 0})
                    r["amount"] = r2(r["amount"] + q * p); r["qty"] += q; r["n"] += 1
                    if it["costStd"]:
                        kc = (d.year, d.month, it["code"], cust["code"])
                        c = gl_cost.setdefault(kc, {"y": d.year, "p": d.month, "item": it["code"], "acct": cust["code"], "acctName": cust["name"], "gl": "7000", "glName": "Kostprijs verkopen", "journal": "90", "amount": 0.0, "qty": 0.0, "n": 0})
                        c["amount"] = r2(c["amount"] + q * (it["costAvg"] or it["costStd"])); c["qty"] += q; c["n"] += 1
                # openstaand: recente facturen deels, oudere zelden (slechte betalers)
                age = (SNAP - d).days
                p_open = 0.85 if age <= 30 else (0.35 if age <= 60 else (0.12 if age <= 120 else 0.02))
                if rnd.random() < p_open:
                    part = 1.0 if rnd.random() < 0.9 else rnd.uniform(0.3, 0.8)
                    receivables.append({"acct": cust["code"], "acctName": cust["name"], "invNr": inv_nr, "invDate": iso(d), "due": iso(due), "open": r2(amount * 1.21 * part),
                                        "total": r2(amount * 1.21), "status": 20, "desc": "Levering " + m.strftime("%B").lower(), "orderNr": None, "payDays": 14 if cust["payCondSales"] == "14 dagen" else 30, "yourRef": None})
        # overige opbrengsten zonder artikel: kleine memoriaalpost per kwartaal
        if m.month in (3, 6, 9, 12) and m <= SNAP:
            k = (m.year, m.month, None, None, "8900")
            gl_rev[k] = {"y": m.year, "p": m.month, "item": None, "acct": None, "acctName": None, "gl": "8900", "glName": "Overige bedrijfsopbrengsten", "journal": "20", "amount": r2(rnd.uniform(800, 2600)), "qty": 0.0, "n": 1}
        m = month_add(m, 1)
    gl_rev = list(gl_rev.values()); gl_cost = list(gl_cost.values())

    # ------------------------------------------------------------ verkooporders (maart .. peildatum) met regels en leveringen
    orders = []; order_lines = []; deliveries = []
    so_nr = 20250900; deliv_nr = 26900000
    d = datetime.date(2025, 10, 1)
    while d <= SNAP:
        for _ in range(rnd.choice([0, 1, 1, 1, 2, 2, 3])):
            so_nr += 1
            cust = rnd.choices(customers, weights=[c["_size"] for c in customers])[0]
            wh = warehouses[0] if rnd.random() < 0.72 else warehouses[1]
            del_date = d + datetime.timedelta(days=rnd.choice([2, 3, 5, 7, 10, 14]))
            age = (SNAP - del_date).days
            oid = guid(); lines = []
            for ln in range(1, rnd.randint(1, 6) + 1):
                it = rnd.choices(stock_items, weights=weights_items)[0]
                if it["code"] in dead_items and d.year == 2026:
                    it = ITEM["GER-1006"]
                qty = max(1, int(rnd.expovariate(1 / 6)) + 1) * (5 if it["group"] == "BEV" else 1)
                price = r2(it["salesPrice"] * rnd.uniform(0.9, 1.0))
                # leveringsvoortgang: oud = geleverd, recent = open, een deel hangt (te laat)
                if age > 60:
                    delivered = qty if rnd.random() < 0.995 else rnd.randint(0, qty - 1)
                elif age > 21:
                    delivered = qty if rnd.random() < 0.975 else rnd.randint(0, qty - 1)
                elif age > 0:
                    delivered = qty if rnd.random() < 0.6 else (rnd.randint(0, qty) if rnd.random() < 0.5 else 0)
                else:
                    delivered = 0 if rnd.random() < 0.8 else rnd.randint(0, qty)
                if it["code"] in ("MAC-5010", "MAC-5008") and age < 75 and rnd.random() < 0.7:
                    delivered = 0                              # lange levertijd: blijft hangen
                invoiced = delivered if rnd.random() < 0.9 else 0
                lines.append({"order": so_nr, "line": ln, "item": it["code"], "qty": float(qty), "del": float(delivered), "inv": float(invoiced), "price": price,
                              "amount": r2(qty * price), "delDate": iso(del_date), "delStatus": 21 if delivered >= qty else (20 if delivered else 12),
                              "invStatus": 21 if invoiced >= qty else (20 if invoiced else 12), "unit": it["unit"]})
            tot_q = sum(l["qty"] for l in lines); tot_d = sum(l["del"] for l in lines); tot_i = sum(l["inv"] for l in lines)
            dstat = 21 if tot_d >= tot_q else (20 if tot_d else 12); istat = 21 if tot_i >= tot_q else (20 if tot_i else 12)
            status = 21 if (dstat == 21 and istat == 21) else (20 if (tot_d or tot_i) else 12)
            orders.append({"id": oid, "nr": so_nr, "date": iso(d), "delDate": iso(del_date), "custId": cust["id"], "custName": cust["name"], "invToName": cust["name"],
                           "status": status, "delStatus": dstat, "invStatus": istat, "amount": r2(sum(l["amount"] for l in lines)), "total": r2(sum(l["amount"] for l in lines) * 1.21),
                           "wh": wh["code"], "whName": wh["name"], "salesperson": rnd.choice(["Marieke Jansen", "Ruben Voorbeeld", "Sanne Bakker", None]),
                           "desc": rnd.choice(["Bestelling via webshop", "Telefonische bestelling", "Afroep raamcontract", "Balieverkoop", None]), "created": iso(d)})
            order_lines.extend(lines)
            # goederenleveringen voor geleverde regels: meestal op tijd, soms 1 tot 12 dagen te laat
            dl = [l for l in lines if l["del"] > 0]
            if dl:
                deliv_nr += 1
                actual = del_date + (datetime.timedelta(days=rnd.randint(1, 12)) if rnd.random() < 0.14 else datetime.timedelta(days=-rnd.randint(0, 2)))
                actual = min(actual, SNAP)
                deliveries.append({"id": guid(), "nr": deliv_nr, "date": iso(actual), "acct": cust["code"], "acctName": cust["name"], "wh": wh["code"], "desc": "Levering order " + str(so_nr),
                                   "lines": [{"item": l["item"], "qtyOrdered": l["qty"], "qty": l["del"], "order": so_nr, "line": l["line"]} for l in dl]})
        d += datetime.timedelta(days=1)

    # ------------------------------------------------------------ inkooporders, ontvangsten, inkoopfacturen, crediteuren
    purchase_orders = []; po_lines = []; purchase_invoices = []; payables = []
    po_nr = 26800000; pi_nr = 26600000
    d = datetime.date(2026, 1, 6)
    while d <= SNAP:
        if rnd.random() < 0.32:
            po_nr += 1
            grp = rnd.choice(["GER", "ELE", "BEV", "PBM", "MAC"])
            sup = SUP_FOR[grp][0] if rnd.random() < 0.75 else SUP_FOR[grp][-1]
            wh = warehouses[0] if rnd.random() < 0.8 else warehouses[1]
            receipt = d + datetime.timedelta(days=int(sup["leadDays"]) + rnd.randint(0, 6))
            age = (SNAP - receipt).days
            pid = guid(); lines = []
            cands = [i for i in stock_items if i["group"] == grp]
            for ln in range(1, rnd.randint(1, 4) + 1):
                it = rnd.choice(cands)
                qty = rnd.choice([50, 100, 150, 200, 300]) if grp in ("BEV", "PBM") else rnd.choice([4, 6, 10, 12, 20, 24])
                pp = next((p["price"] for p in purchase_prices if p["item"] == it["code"] and p["supplierId"] == sup["id"]), it["costStd"])
                price = r2(pp * rnd.uniform(0.98, 1.03))
                if age > 14:
                    received = qty if rnd.random() < 0.92 else rnd.randint(0, qty - 1)
                elif age > 0:
                    received = qty if rnd.random() < 0.5 else 0
                else:
                    received = 0
                po_lines.append({"po": po_nr, "poId": pid, "line": ln, "item": it["code"], "desc": it["desc"], "qty": float(qty), "received": float(received),
                                 "invoiced": float(received if rnd.random() < 0.85 else 0), "price": price, "listPrice": r2(pp), "amount": r2(qty * price), "receiptDate": iso(receipt)})
                lines.append(po_lines[-1])
            tq = sum(l["qty"] for l in lines); tr = sum(l["received"] for l in lines); ti = sum(l["invoiced"] for l in lines)
            rstat = 30 if tr >= tq else (20 if tr else 10); istat = 30 if ti >= tq else (20 if ti else 10)
            amount = r2(sum(l["amount"] for l in lines))
            purchase_orders.append({"id": pid, "nr": po_nr, "date": iso(d), "receiptDate": iso(receipt), "supplierId": sup["id"], "supplierCode": sup["code"], "supplierName": sup["name"],
                                    "status": 30 if (rstat == 30 and istat == 30) else (20 if (tr or ti) else 10), "receiptStatus": rstat, "invStatus": istat,
                                    "amount": amount, "vat": r2(amount * 0.21), "wh": wh["code"], "whName": wh["name"],
                                    "desc": rnd.choice(["Aanvulling voorraad", "Bestelling voor klantorder", "Seizoensinkoop", None]), "yourRef": None, "agent": "Ruben Vos"})
            if ti > 0:
                pi_nr += 1
                inv_amount = r2(sum(l["invoiced"] * l["price"] for l in lines))
                idate = receipt + datetime.timedelta(days=rnd.randint(0, 5)); due = idate + datetime.timedelta(days=30)
                purchase_invoices.append({"id": guid(), "nr": pi_nr, "date": iso(min(idate, SNAP)), "due": iso(due), "supplierId": sup["id"], "supplierName": sup["name"],
                                          "amount": inv_amount, "total": r2(inv_amount * 1.21), "vat": r2(inv_amount * 0.21), "status": 20 if (SNAP - idate).days < 45 else 50, "type": 8030,
                                          "desc": "Inkooporder " + str(po_nr), "yourRef": "F-" + str(pi_nr),
                                          "lines": [{"item": l["item"], "desc": l["desc"], "qty": l["invoiced"], "price": l["price"], "listPrice": l["listPrice"], "amount": r2(l["invoiced"] * l["price"])} for l in lines if l["invoiced"]]})
                page = (SNAP - idate).days
                if rnd.random() < (0.9 if page <= 30 else (0.4 if page <= 60 else 0.1)):
                    payables.append({"acct": sup["code"], "acctName": sup["name"], "invNr": pi_nr, "invDate": iso(min(idate, SNAP)), "due": iso(due), "open": r2(inv_amount * 1.21),
                                     "total": r2(inv_amount * 1.21), "status": 20, "desc": "Inkooporder " + str(po_nr), "orderNr": None, "payDays": 30, "yourRef": "F-" + str(pi_nr)})
        d += datetime.timedelta(days=1)
    # vaste kosten crediteuren zonder artikel
    for n_, amt, dd in [("Logistiek & Transport Kuipers", 2380.0, 12), ("Logistiek & Transport Kuipers", 2415.5, -18), ("Elektro Import Benelux", 1815.0, 40)]:
        sup = next(s for s in suppliers if s["name"] == n_)
        pi_nr += 1
        due = SNAP - datetime.timedelta(days=dd)
        payables.append({"acct": sup["code"], "acctName": sup["name"], "invNr": pi_nr, "invDate": iso(due - datetime.timedelta(days=30)), "due": iso(due), "open": amt, "total": amt,
                         "status": 20, "desc": "Transport en diensten", "orderNr": None, "payDays": 30, "yourRef": "F-" + str(pi_nr)})

    # ------------------------------------------------------------ voorraadposities: consistent met open verkoop- en inkoopregels
    open_so = {}
    for l in order_lines:
        if l["qty"] > l["del"]:
            o = next(x for x in orders if x["nr"] == l["order"])
            k = (l["item"], o["wh"]); open_so[k] = open_so.get(k, 0.0) + (l["qty"] - l["del"])
    open_po = {}
    for l in po_lines:
        if l["qty"] > l["received"]:
            p = next(x for x in purchase_orders if x["nr"] == l["po"])
            k = (l["item"], p["wh"]); open_po[k] = open_po.get(k, 0.0) + (l["qty"] - l["received"])
    sold_2026 = {}
    for g in gl_rev:
        if g["y"] == 2026 and g["item"]:
            sold_2026[g["item"]] = sold_2026.get(g["item"], 0.0) + g["qty"]
    stock = []
    negatives = {"ELE-2008", "PBM-4002"}          # twee artikelen die door een ontbrekende ontvangstboeking negatief staan
    for it in stock_items:
        for wh in warehouses:
            share = 0.75 if wh["code"] == "ZWL" else 0.25
            monthly = sold_2026.get(it["code"], 0.0) / 9.0 * share
            cover_m = rnd.choice([0.7, 1.0, 1.4, 1.8, 2.5, 3.2])
            if it["code"] in dead_items:
                cur = float(rnd.randint(6, 30) if wh["code"] == "ZWL" else rnd.randint(0, 4))
            else:
                cur = float(round(monthly * cover_m + (rnd.randint(2, 8) if it["group"] in ("BEV", "PBM") else rnd.randint(0, 2))))
            if it["code"] in negatives and wh["code"] == "ZWL":
                cur = -float(rnd.randint(4, 30))
            pin = open_po.get((it["code"], wh["code"]), 0.0); pout = open_so.get((it["code"], wh["code"]), 0.0)
            reorder = float(round(monthly * 0.5)) if wh["code"] == "ZWL" and it["code"] not in dead_items else 0.0
            res = min(cur, pout) if cur > 0 else 0.0
            stock.append({"item": it["code"], "wh": wh["code"], "whName": wh["name"], "cur": cur, "free": cur - res, "res": res, "pin": pin, "pout": pout, "proj": cur + pin - pout, "reorder": reorder})

    for it in items:
        it.pop("_seas", None); it.pop("_pop", None)
    for c in accounts:
        c.pop("_size", None)

    data = finalize({"groups": groups, "items": items, "stock": stock, "accounts": accounts, "salesPrices": sales_prices, "purchasePrices": purchase_prices,
                     "orders": orders, "orderLines": order_lines, "invoices": invoices, "glRev": gl_rev, "glCost": gl_cost,
                     "receivables": receivables, "payables": payables, "purchaseOrders": purchase_orders, "poLines": po_lines,
                     "purchaseInvoices": purchase_invoices, "deliveries": deliveries},
                    {"title": "Handelscockpit", "division": a.division, "divisionName": "Noordzij Technische Groothandel (demo)",
                     "generated": a.snapshot, "source": "fictieve demo-administratie (geen Exact-koppeling)", "currentYear": SNAP.year, "warehouses": warehouses},
                    {"demo": "Dit is een demonstratie met een verzonnen handelsbedrijf. Alle namen, artikelen en bedragen zijn fictief; de opbouw en berekeningen zijn identiek aan een dashboard op een echte Exact Online-administratie."})
    os.makedirs(os.path.dirname(os.path.abspath(a.out)), exist_ok=True)
    write_json(data, a.out)
    c = data["controls"]
    print("geschreven:", a.out, os.path.getsize(a.out), "bytes")
    print(f"orders {c['orders']['count']} / {c['orders']['amountExclVat']:.0f} · facturen {c['invoices']['count']} · omzet {c['glRevenue']} · kostprijs {c['glCost']}")
    print(f"debiteuren {c['receivables']['count']} / {c['receivables']['open']:.0f} · crediteuren {c['payables']['count']} / {c['payables']['open']:.0f} · inkooporders {c['purchaseOrders']['count']} · voorraadposities {c['stock']['positions']} (neg {c['stock']['negative']})")

if __name__ == "__main__":
    main()
