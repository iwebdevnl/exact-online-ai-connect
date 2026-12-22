#!/usr/bin/env python3
"""Fictieve, intern consistente e-commerce dataset voor de E-commerce Cockpit en de Prijs & Marge Cockpit.

Gebruik:
    python3 make_fixture.py voorbeeld-data.json [--seed 7] [--snapshot 2026-09-25]

Het bedrijf is verzonnen: "Bloom & Berg Living (demo)", een webwinkel in woon- en tuinartikelen die
verkoopt via de eigen webshop, bol.com, Amazon en aan winkeliers (B2B). Alle namen, artikelen en
bedragen zijn fictief. De dataset volgt dezelfde structuur en sign-conventies als build_data.py.

Consistentie:
  - elke factuur heeft regels; het factuurbedrag is de som van de regels
  - creditnota's (type 8021) verwijzen via yourRef naar de oorspronkelijke factuur en hebben negatieve regels
  - btw-code en omzetrekening volgen land en klanttype (NL 21%, EU-consument OSS-tarief van het land,
    EU-bedrijf 0% ICP, buiten EU 0% export)
  - onverwerkte facturen (status 20) van de laatste dagen hebben nog geen grootboekregels
  - kostprijsboekingen (type 111) staan per maand als inkoopwaarde, zoals in een Facturen-administratie
"""
import argparse, datetime, os, random, sys, uuid
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from datamodel import r2, finalize, write_json, LINE_COLS

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("out", nargs="?", default="voorbeeld-data.json")
    ap.add_argument("--seed", type=int, default=7); ap.add_argument("--snapshot", default="2026-09-25"); ap.add_argument("--division", type=int, default=999002)
    a = ap.parse_args()
    rnd = random.Random(a.seed)
    SNAP = datetime.date.fromisoformat(a.snapshot)
    guid = lambda: str(uuid.UUID(int=rnd.getrandbits(128)))
    iso = lambda d: d.isoformat()

    groups = [{"code": "VER", "name": "Verlichting"}, {"code": "DEC", "name": "Woondecoratie"}, {"code": "TUI", "name": "Tuin en terras"},
              {"code": "KEU", "name": "Keuken en tafel"}, {"code": "TEX", "name": "Textiel en kussens"}, {"code": "CAD", "name": "Cadeau en seizoen"}, {"code": "SRV", "name": "Diensten"}]
    # (code, omschrijving, groep, kostprijs, lijstprijs, seizoen, populariteit, retourkans)
    ITEMS = [
        ("VER-101", "Tafellamp Nova messing", "VER", 22.0, 59.95, "W", 7, .06), ("VER-102", "Hanglamp Orbit zwart 40 cm", "VER", 38.0, 99.0, "W", 6, .07),
        ("VER-103", "Vloerlamp Arc marmer", "VER", 64.0, 169.0, "W", 3, .09), ("VER-104", "Wandlamp Duo goud", "VER", 18.5, 49.95, "W", 5, .06),
        ("VER-105", "LED-lichtsnoer 10 m", "VER", 6.2, 19.95, "W", 9, .04), ("VER-106", "Kaarsenhouder set van 3", "VER", 7.5, 24.95, "W", 8, .03),
        ("VER-107", "Buitenlantaarn solar", "VER", 11.0, 34.95, "S", 6, .08), ("VER-108", "Leeslamp Focus dimbaar", "VER", 27.0, 69.95, "W", 4, .07),
        ("VER-109", "Ledlamp E27 warmwit 3-pack", "VER", 4.1, 12.95, "N", 9, .02), ("VER-110", "Plafondlamp Cloud", "VER", 45.0, 129.0, "W", 2, .1),
        ("DEC-201", "Vaas Terra 30 cm", "DEC", 9.0, 29.95, "N", 8, .05), ("DEC-202", "Wandspiegel rond 60 cm", "DEC", 24.0, 69.95, "N", 5, .11),
        ("DEC-203", "Fotolijst eiken 30x40", "DEC", 5.5, 17.95, "N", 7, .04), ("DEC-204", "Kunstplant olijfboom 150 cm", "DEC", 31.0, 89.0, "N", 4, .07),
        ("DEC-205", "Wandklok Nordic 40 cm", "DEC", 12.0, 39.95, "N", 5, .06), ("DEC-206", "Dienblad mango hout", "DEC", 8.0, 24.95, "N", 7, .03),
        ("DEC-207", "Poster set botanisch 3 st", "DEC", 4.0, 14.95, "N", 8, .05), ("DEC-208", "Plantenstandaard zwart", "DEC", 9.5, 29.95, "N", 5, .05),
        ("DEC-209", "Wandrek metaal 3 planken", "DEC", 21.0, 59.95, "N", 4, .12), ("DEC-210", "Geurkaars sandelhout", "DEC", 5.0, 16.95, "W", 9, .02),
        ("TUI-301", "Loungeset Ibiza 4-delig", "TUI", 240.0, 599.0, "S", 2, .05), ("TUI-302", "Plantenbak cortenstaal 60 cm", "TUI", 39.0, 99.0, "S", 4, .04),
        ("TUI-303", "Tuinfakkel bamboe 6 st", "TUI", 6.0, 19.95, "S", 7, .03), ("TUI-304", "Hangmat katoen", "TUI", 17.0, 49.95, "S", 6, .06),
        ("TUI-305", "Parasol 3 m grijs", "TUI", 48.0, 129.0, "S", 4, .08), ("TUI-306", "Vuurschaal staal 60 cm", "TUI", 34.0, 89.0, "S", 5, .05),
        ("TUI-307", "Buitenkleed 160x230", "TUI", 22.0, 59.95, "S", 5, .07), ("TUI-308", "Tuinbank acacia", "TUI", 78.0, 199.0, "S", 3, .06),
        ("TUI-309", "Waterornament solar", "TUI", 26.0, 69.95, "S", 3, .1), ("TUI-310", "Plantenspuit koper", "TUI", 5.0, 14.95, "S", 7, .02),
        ("KEU-401", "Servies set 12-delig stone", "KEU", 28.0, 79.95, "N", 5, .07), ("KEU-402", "Bestekset 24-delig mat zwart", "KEU", 19.0, 54.95, "N", 5, .05),
        ("KEU-403", "Snijplank eiken groot", "KEU", 11.0, 34.95, "N", 7, .03), ("KEU-404", "Theepot glas 1,2 l", "KEU", 8.5, 26.95, "W", 6, .06),
        ("KEU-405", "Koffiemokken set 4 st", "KEU", 6.0, 19.95, "N", 9, .04), ("KEU-406", "Wijnglazen set 6 st", "KEU", 9.0, 27.95, "N", 7, .08),
        ("KEU-407", "Broodtrommel bamboe", "KEU", 12.0, 36.95, "N", 5, .04), ("KEU-408", "Kruidenrek 12 potjes", "KEU", 14.0, 42.95, "N", 4, .05),
        ("KEU-409", "Schaal keramiek 28 cm", "KEU", 7.0, 22.95, "N", 7, .06), ("KEU-410", "Tafelloper linnen", "KEU", 5.5, 17.95, "N", 6, .05),
        ("TEX-501", "Sierkussen velvet 45x45", "TEX", 6.5, 19.95, "N", 10, .1), ("TEX-502", "Plaid wol 130x170", "TEX", 16.0, 49.95, "W", 7, .09),
        ("TEX-503", "Vloerkleed jute 160x230", "TEX", 32.0, 89.0, "N", 5, .14), ("TEX-504", "Dekbedovertrek katoen 200x220", "TEX", 21.0, 59.95, "N", 6, .12),
        ("TEX-505", "Gordijn linnen 140x260", "TEX", 18.0, 54.95, "N", 5, .13), ("TEX-506", "Badmat katoen 60x90", "TEX", 6.0, 17.95, "N", 8, .06),
        ("TEX-507", "Handdoeken set 4 st", "TEX", 9.5, 29.95, "N", 8, .05), ("TEX-508", "Kussensloop set 2 st", "TEX", 4.5, 14.95, "N", 8, .07),
        ("TEX-509", "Bankhoes stretch", "TEX", 13.0, 39.95, "N", 4, .18), ("TEX-510", "Deurmat kokos 60x90", "TEX", 7.0, 21.95, "N", 7, .04),
        ("CAD-601", "Cadeauset thee & mok", "CAD", 8.0, 24.95, "Q4", 6, .04), ("CAD-602", "Adventskalender kaarsen", "CAD", 9.0, 29.95, "Q4", 7, .03),
        ("CAD-603", "Kerstboomverlichting 20 m", "CAD", 9.5, 29.95, "Q4", 8, .06), ("CAD-604", "Kerstballen set 40 st", "CAD", 7.0, 24.95, "Q4", 8, .05),
        ("CAD-605", "Paasdecoratie set", "CAD", 4.5, 14.95, "P", 5, .04), ("CAD-606", "Cadeaubon 25 euro", "CAD", 0.0, 25.0, "Q4", 5, .0),
        ("CAD-607", "Wenskaarten set 10 st", "CAD", 2.0, 8.95, "N", 6, .01), ("CAD-608", "Kerstkrans 40 cm", "CAD", 12.0, 39.95, "Q4", 5, .05),
        ("SRV-901", "Verzendkosten", "SRV", 0.0, 4.95, "N", 0, .0), ("SRV-902", "Cadeauverpakking", "SRV", 0.5, 2.95, "N", 0, .0),
    ]
    items = []
    for code, desc, grp, cost, price, seas, pop, ret in ITEMS:
        items.append({"code": code, "id": guid(), "desc": desc, "group": grp, "groupName": next(g["name"] for g in groups if g["code"] == grp),
                      "unit": "st", "costStd": cost, "costAvg": r2(cost * rnd.uniform(0.97, 1.05)) if cost and grp != "SRV" else None,
                      "listPrice": price, "isStock": grp != "SRV", "isSales": True, "created": "2024-06-01", "_seas": seas, "_pop": pop, "_ret": ret})
    ITEM = {i["code"]: i for i in items}
    sellable = [i for i in items if i["group"] != "SRV"]
    # tien artikelen zonder kostprijs (nieuw of nooit ingevuld): marge onbekend, precies wat de cockpit moet signaleren
    for code in ("DEC-207", "KEU-410", "TEX-508", "CAD-607", "VER-109", "TUI-310"):
        ITEM[code]["costStd"] = 0.0; ITEM[code]["costAvg"] = None
    ITEM["DEC-209"]["listPrice"] = 0.0     # artikel zonder lijstprijs
    # dunne marges: inkoop gestegen, verkoopprijs niet aangepast (verhaal voor de Prijs & Marge Cockpit)
    for code, cost in (("TEX-503", 62.0), ("KEU-401", 56.0), ("TUI-305", 92.0), ("VER-110", 95.0)):
        ITEM[code]["costStd"] = cost; ITEM[code]["costAvg"] = r2(cost * rnd.uniform(0.99, 1.03))
    # prijsruis per artikel: de meeste strak op de lijstprijs, een paar met onderhandelde of handmatige prijzen
    for it in items:
        it["_noise"] = 0.12 if it["code"] in ("TUI-301", "TUI-308", "DEC-204", "VER-103") else 0.015
    PRICE_ERROR = (datetime.date(2026, 8, 10), datetime.date(2026, 8, 16))   # prijsfout op bol.com: olijfboom voor 19 in plaats van 89 euro
    def price_factor(it, d, channel):
        if it["code"] == "DEC-204" and channel == "bol.com" and PRICE_ERROR[0] <= d <= PRICE_ERROR[1]:
            return 19.0 / it["listPrice"]
        f = 1.0
        if it["group"] == "VER" and d >= datetime.date(2026, 5, 1) and channel in ("bol.com", "Amazon"): f *= 0.87   # prijsdruk marktplaatsen
        if it["group"] == "VER" and d >= datetime.date(2026, 6, 1) and channel == "Webshop": f *= 0.92
        return f
    def line_disc(it, d, channel, base):
        if channel == "Webshop" and d.year == 2026 and d.month == 7 and it["group"] == "TUI":
            return max(base, 0.30)                                                                  # zomeractie tuin en terras
        return base

    FIRST = ["Anna", "Bram", "Cas", "Daan", "Emma", "Fleur", "Gijs", "Hanna", "Iris", "Jesse", "Kim", "Lars", "Mila", "Noah", "Olivia", "Pim", "Roos", "Sem", "Tess", "Vera", "Wout", "Yara", "Zoë", "Luuk", "Sara", "Finn", "Nora", "Thijs", "Lotte", "Milan"]
    LAST = ["de Vries", "Jansen", "Bakker", "Visser", "Smit", "Meijer", "de Boer", "Mulder", "Bos", "Vos", "Peters", "Hendriks", "van Dijk", "Kok", "Dekker", "Brouwer", "de Groot", "Willems", "Koster", "Prins",
            "Müller", "Schmidt", "Schneider", "Fischer", "Weber", "Wagner", "Becker", "Hoffmann", "Peeters", "Janssens", "Maes", "Jacobs", "Mertens", "Claes", "Dubois", "Lambert", "Martin", "Bernard", "Gruber", "Huber"]
    CITY = {"NL": ["Utrecht", "Zwolle", "Haarlem", "Breda", "Nijmegen", "Groningen", "Leiden", "Amersfoort", "Tilburg", "Enschede"], "BE": ["Gent", "Antwerpen", "Leuven", "Brugge", "Mechelen"],
            "DE": ["Köln", "Münster", "Hamburg", "Düsseldorf", "Bremen"], "FR": ["Lille", "Lyon", "Nantes"], "AT": ["Wien", "Graz"], "CH": ["Zürich", "Bern"]}
    CNAME = {"NL": "Nederland", "BE": "België", "DE": "Duitsland", "FR": "Frankrijk", "AT": "Oostenrijk", "CH": "Zwitserland"}
    OSS_RATE = {"BE": 0.21, "DE": 0.19, "FR": 0.20, "AT": 0.20}
    CHANNEL_COUNTRY = {"Webshop": [("NL", .78), ("BE", .15), ("DE", .07)], "bol.com": [("NL", .85), ("BE", .15)], "Amazon": [("DE", .68), ("FR", .15), ("AT", .1), ("NL", .04), ("CH", .03)], "B2B": [("NL", .7), ("BE", .2), ("DE", .1)]}
    CHANNEL_SHARE = [("Webshop", .48), ("bol.com", .28), ("Amazon", .16), ("B2B", .08)]
    def pick(weighted):
        r = rnd.random(); acc = 0
        for k, w in weighted:
            acc += w
            if r <= acc:
                return k
        return weighted[-1][0]

    accounts = []; b2c_pool = {ch: [] for ch in CHANNEL_COUNTRY}
    code_seq = [10000]
    def new_consumer(channel):
        c = pick(CHANNEL_COUNTRY[channel]); code_seq[0] += 1
        rec = {"id": guid(), "code": str(code_seq[0]), "name": f"{rnd.choice(FIRST)[0]}. {rnd.choice(LAST)}", "city": rnd.choice(CITY[c]), "country": c, "countryName": CNAME[c],
               "kind": "B2C", "classification": "Consument", "since": None, "isSales": True, "isSupplier": False, "_loyal": rnd.random() < 0.28, "_ch": channel}
        accounts.append(rec); b2c_pool[channel].append(rec); return rec
    B2B = ["Woonwinkel Het Anker", "Interieurzaak Van Loon", "Tuincentrum De Groene Vingers", "Cadeauwinkel Klein Geluk", "Meubelhuis Bosman & Zn.", "Conceptstore Noord",
           "Lifestyle Boutique Blend", "Bloemisterij Rozenhof", "Hotelgroep De Meerpaal", "Kantoorinrichting Werkplek B.V.", "Woonboulevard Outlet B.V.", "Decoratiegroothandel Lux",
           "Tuincentrum Zuid B.V.", "Interieuradvies Studio Vorm", "Winkelketen Huis & Haard", "Keukenspeciaalzaak Kookpunt", "Wooncentrum Oost", "Cadeaushop De Verrassing",
           "Deco Store Antwerpen bvba", "Interieur Gent bv", "Wohnideen Münster GmbH", "Gartenwelt Rhein GmbH", "Hotel De Zilveren Maan", "Vakantiepark Duinzicht B.V.",
           "Projectinrichting Zorg & Wonen", "Kringloop Plus Stichting", "Makelaardij Styling Thuis", "Eventbureau Feestelijk", "Bed & Breakfast De Hoeve", "Studentenhuisvesting Campus B.V.",
           "Yogastudio Balans", "Restaurant Het Groene Blad", "Kapsalon Knip & Zo", "Kinderdagverblijf De Vlinder", "Sportclub Hercules", "Boekhandel De Letter",
           "Bouwmarkt Doe-Het-Zelf Plus", "Tuinarchitect Groenendaal", "Interieurbouw De Timmerman", "Woningcorporatie Goed Wonen", "Zorginstelling De Linde", "Bloemenhuis Fleur",
           "Ambachtelijke Bakkerij Korst", "Brouwerij De Molen", "Camping Zonnehoek"]
    b2b = []
    for i, n in enumerate(B2B):
        c = pick(CHANNEL_COUNTRY["B2B"]); code_seq[0] += 1
        rec = {"id": guid(), "code": str(1001 + i), "name": n, "city": rnd.choice(CITY[c]), "country": c, "countryName": CNAME[c], "kind": "B2B", "classification": "Zakelijk",
               "since": iso(datetime.date(2022 + i % 3, 1 + i % 12, 1 + i % 27)), "isSales": True, "isSupplier": False, "_tier": rnd.choice([0.10, 0.15, 0.15, 0.20, 0.25]), "_freq": rnd.choice([0.3, 0.6, 1.0, 1.6, 2.5])}
        accounts.append(rec); b2b.append(rec)
    next(b for b in b2b if b["name"] == "Woonboulevard Outlet B.V.")["_tier"] = 0.42        # afgesproken outletkorting, te hoog voor de dunne marges
    next(b for b in b2b if b["name"] == "Woonboulevard Outlet B.V.")["_freq"] = 6.0

    def season(m, s):
        base = {1: .85, 2: .82, 3: .95, 4: 1.0, 5: 1.05, 6: 1.0, 7: .9, 8: .85, 9: 1.0, 10: 1.1, 11: 1.35, 12: 1.3}[m]
        if s == "S": base *= {1: .3, 2: .4, 3: .9, 4: 1.5, 5: 1.8, 6: 1.7, 7: 1.4, 8: 1.1, 9: .7, 10: .4, 11: .3, 12: .3}[m]
        if s == "W": base *= {1: 1.2, 2: 1.1, 3: .9, 4: .8, 5: .7, 6: .6, 7: .6, 8: .7, 9: 1.0, 10: 1.3, 11: 1.5, 12: 1.4}[m]
        if s == "Q4": base *= {1: .3, 2: .2, 3: .2, 4: .2, 5: .2, 6: .2, 7: .2, 8: .3, 9: .6, 10: 1.6, 11: 3.0, 12: 2.4}[m]
        if s == "P": base *= {1: .2, 2: .6, 3: 2.5, 4: 1.8, 5: .3, 6: .2, 7: .2, 8: .2, 9: .2, 10: .2, 11: .2, 12: .2}[m]
        return base
    def promo(d, channel):
        if channel != "Webshop":
            return 0.0
        if d.month == 1 and d.day <= 20: return rnd.choice([0.1, 0.15, 0.2])
        if d.month == 7: return rnd.choice([0.0, 0.1, 0.15])
        if d.month == 11 and 24 <= d.day <= 30: return rnd.choice([0.15, 0.2, 0.25])
        return rnd.choice([0.0, 0.0, 0.0, 0.05, 0.1])

    invoices = []; lines = []; receivables = []; cogs = []
    inv_seq = 26700000
    weights = [i["_pop"] for i in sellable]
    d = datetime.date(2025, 1, 1)
    while d <= SNAP:
        growth = 1.0 + 0.16 * ((d - datetime.date(2025, 1, 1)).days / 365)
        dow = {0: 1.15, 1: 1.05, 2: 1.0, 3: 1.0, 4: .95, 5: .75, 6: 1.1}[d.weekday()]
        n_orders = int(rnd.gauss(10 * season(d.month, "N") * growth * dow, 2.5))
        for _ in range(max(0, n_orders)):
            channel = pick(CHANNEL_SHARE)
            if channel == "B2B":
                cust = rnd.choices(b2b, weights=[b["_freq"] for b in b2b])[0]
            else:
                pool = [c for c in b2c_pool[channel] if c["_loyal"]]
                cust = rnd.choice(pool) if pool and rnd.random() < 0.38 else new_consumer(channel)
            country = cust["country"]; b2b_ = cust["kind"] == "B2B"
            # btw en omzetrekening
            if country == "NL":
                vat, pct, gl = "2", 0.21, "8000"
            elif country in OSS_RATE and not b2b_:
                vat, pct, gl = "OSS-" + country, OSS_RATE[country], "8050"
            elif country in OSS_RATE:
                vat, pct, gl = "7", 0.0, "8100"
            else:
                vat, pct, gl = "6", 0.0, "8110"
            n_lines = rnd.randint(2, 5) if b2b_ else rnd.choices([1, 2, 3, 4, 5], weights=[42, 30, 16, 8, 4])[0]
            disc = cust["_tier"] if b2b_ else (promo(d, channel) if channel == "Webshop" else (0.03 if channel == "bol.com" else -0.05))
            inv_seq += 1; nr = inv_seq
            chosen = set(); inv_lines = []
            if channel == "bol.com" and PRICE_ERROR[0] <= d <= PRICE_ERROR[1] and rnd.random() < 0.45:
                n_lines += 1
            for li in range(n_lines):
                it = rnd.choices(sellable, weights=weights)[0]
                if b2b_ and cust["name"] == "Woonboulevard Outlet B.V." and rnd.random() < 0.5:
                    it = ITEM[rnd.choice(("TEX-503", "KEU-401", "TUI-305", "VER-110", "TEX-509", "DEC-209"))]   # de outlet koopt vooral de trage, dunne artikelen
                if channel == "bol.com" and PRICE_ERROR[0] <= d <= PRICE_ERROR[1] and li == 0 and rnd.random() < 0.45:
                    it = ITEM["DEC-204"]
                if it["code"] in chosen or season(d.month, it["_seas"]) < 0.25 and rnd.random() < 0.8:
                    continue
                chosen.add(it["code"])
                qty = (rnd.choice([1, 2, 3, 4, 6]) if b2b_ else rnd.choices([1, 1, 1, 2, 3], weights=[70, 15, 5, 8, 2])[0])
                if it["group"] == "TUI" and it["code"] in ("TUI-301", "TUI-308"): qty = 1 if not b2b_ else rnd.choice([1, 2])
                lp = it["listPrice"] or it["costStd"] * 2.6
                price = r2(lp * (1 - line_disc(it, d, channel, disc)) * price_factor(it, d, channel) * rnd.uniform(1 - it["_noise"], 1.0))
                inv_lines.append((it, qty, price))
            if not inv_lines:
                continue
            sub = sum(q * p for _, q, p in inv_lines)
            if not b2b_ and channel == "Webshop" and sub < 50:
                inv_lines.append((ITEM["SRV-901"], 1, 4.95))
            if not b2b_ and channel == "Webshop" and rnd.random() < 0.06:
                inv_lines.append((ITEM["SRV-902"], 1, 2.95))
            amount = r2(sum(q * p for _, q, p in inv_lines))
            age = (SNAP - d).days
            unprocessed = age <= 5 and rnd.random() < 0.5
            paycond = "Op rekening 30 dagen" if b2b_ else {"Webshop": rnd.choice(["iDEAL", "iDEAL", "iDEAL", "Creditcard", "PayPal", "Klarna"]), "bol.com": "bol.com", "Amazon": "Amazon Pay"}[channel]
            due = d + datetime.timedelta(days=30 if b2b_ else 0)
            inv = {"nr": nr, "date": iso(d), "due": iso(due), "cust": cust["code"], "status": 20 if unprocessed else 50, "type": 8020,
                   "amount": amount, "total": r2(amount * (1 + pct)), "channel": channel, "yourRef": {"Webshop": "#", "bol.com": "BOL-", "Amazon": "AMZ-", "B2B": "PO-"}[channel] + str(100000 + nr % 100000),
                   "payCond": paycond, "processed": not unprocessed}
            invoices.append(inv)
            if cust["kind"] == "B2C" and cust["since"] is None:
                cust["since"] = iso(d)
            if not unprocessed:
                for it, q, p in inv_lines:
                    lines.append([nr, iso(d), cust["code"], it["code"], float(q), r2(q * p), vat, pct, gl if it["group"] != "SRV" else ("8000" if country == "NL" else gl), channel, "70", "S"])
                if b2b_:
                    p_open = 0.9 if age <= 30 else (0.35 if age <= 60 else (0.08 if age <= 120 else 0.01))
                    if rnd.random() < p_open:
                        receivables.append({"inv": nr, "cust": cust["code"], "open": r2(amount * (1 + pct)), "due": iso(due)})
                elif rnd.random() < 0.01:
                    receivables.append({"inv": nr, "cust": cust["code"], "open": r2(amount * (1 + pct)), "due": iso(due)})
                # retour / creditnota
                for it, q, p in inv_lines:
                    if it["group"] == "SRV":
                        continue
                    pr = it["_ret"] * 0.75 * (0.35 if b2b_ else 1.0) * (1.3 if channel == "Amazon" else 1.0)
                    if rnd.random() < pr:
                        cd = d + datetime.timedelta(days=rnd.randint(4, 28))
                        if cd > SNAP:
                            continue
                        inv_seq += 1; cnr = inv_seq
                        cq = q if rnd.random() < 0.8 else max(1, q // 2)
                        camount = r2(-cq * p)
                        invoices.append({"nr": cnr, "date": iso(cd), "due": iso(cd), "cust": cust["code"], "status": 50, "type": 8021,
                                         "amount": camount, "total": r2(camount * (1 + pct)), "channel": channel, "yourRef": inv["yourRef"], "desc": "Retour: " + rnd.choice(["beschadigd", "niet naar wens", "verkeerde maat", "dubbel besteld", "te laat geleverd"]),
                                         "payCond": paycond, "processed": True, "refInv": nr})
                        lines.append([cnr, iso(cd), cust["code"], it["code"], -float(cq), camount, vat, pct, gl, channel, "70", "C"])
        d += datetime.timedelta(days=1)
    # overige opbrengsten en kostprijs per maand (inkoopwaarde geboekt op type 111)
    m = datetime.date(2025, 1, 1)
    while m <= SNAP:
        mk = iso(m)[:7]
        if m.month in (3, 6, 9, 12):
            lines.append([None, iso(m + datetime.timedelta(days=27)), None, None, 0.0, r2(rnd.uniform(300, 1200)), None, 0.0, "8900", "Overige omzet", "20", "O"])
        computed = sum(-l[LINE_COLS.index("qty")] * 0 + l[LINE_COLS.index("qty")] * (ITEM[l[LINE_COLS.index("item")]]["costAvg"] or ITEM[l[LINE_COLS.index("item")]]["costStd"]) for l in lines if l[LINE_COLS.index("item")] and l[LINE_COLS.index("date")][:7] == mk)
        factor = 1.28 if mk == "2026-07" else rnd.uniform(0.94, 1.08)      # juli 2026: inkoopfactuur dubbel geboekt
        cogs.append([iso(m + datetime.timedelta(days=14)), None, r2(computed * factor), "60"])
        y, mo = m.year, m.month + 1
        if mo > 12: y, mo = y + 1, 1
        m = datetime.date(y, mo, 1)
    invoices.sort(key=lambda i: (i["date"], i["nr"]))
    for it in items:
        for k in ("_seas", "_pop", "_ret", "_noise"): it.pop(k, None)
    for c in accounts:
        for k in ("_loyal", "_ch", "_tier", "_freq"): c.pop(k, None)
    rules = [{"field": "salesChannel", "match": ".+", "channel": "{value}"}, {"field": "yourRef", "match": "^BOL-", "channel": "bol.com"}, {"field": "yourRef", "match": "^AMZ-", "channel": "Amazon"},
             {"field": "customerKind", "match": "B2B", "channel": "B2B"}, {"field": "*", "match": ".*", "channel": "Webshop"}]
    vat_codes = [{"code": "2", "desc": "Verkopen hoog tarief 21%", "pct": 0.21}, {"code": "7", "desc": "ICP leveringen binnen de EU", "pct": 0.0}, {"code": "6", "desc": "Export buiten de EU", "pct": 0.0}]
    vat_codes += [{"code": "OSS-" + c, "desc": "OSS afstandsverkopen " + c + " " + str(round(r * 100)) + "%", "pct": r} for c, r in OSS_RATE.items()]
    data = finalize({"groups": groups, "items": items, "accounts": accounts, "invoices": invoices, "lines": lines, "cogs": cogs, "receivables": receivables, "vatCodes": vat_codes},
                    {"title": "E-commerce Cockpit", "division": a.division, "divisionName": "Bloom & Berg Living (demo)", "generated": a.snapshot, "source": "fictieve demo-administratie (geen Exact-koppeling)", "currentYear": SNAP.year, "homeCountry": "NL"},
                    {"demo": "Dit is een demonstratie met een verzonnen webwinkel. Alle namen, artikelen en bedragen zijn fictief; de opbouw en berekeningen zijn identiek aan een cockpit op een echte Exact Online-administratie."}, rules)
    os.makedirs(os.path.dirname(os.path.abspath(a.out)), exist_ok=True)
    write_json(data, a.out)
    c = data["controls"]
    print("geschreven:", a.out, os.path.getsize(a.out), "bytes")
    print(f"facturen {c['invoices']['count']} (creditnota's {c['invoices']['creditNotes']}) · regels {c['lines']['count']} · omzet {c['revenueByYear']} · credit {c['creditByYear']} · klanten {c['accounts']} · kanalen {c['channels']}")

if __name__ == "__main__":
    main()
