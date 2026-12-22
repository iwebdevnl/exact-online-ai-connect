#!/usr/bin/env python3
"""Fixture voor de Debiteurenbeheer Cockpit: een fictieve groothandel met bewust geplaatste bevindingen.

Schrijft admins.json en data/vb_*.json in de werkmap, in hetzelfde formaat als de exports uit
Exact AI Connect, zodat analyse.py en build_dashboard.py er ongewijzigd op draaien.
Deterministisch (vaste seed). Nooit als klantdata gebruiken.

Gebruik: python3 scripts/make_fixture.py <werkmap> [--asof JJJJ-MM-DD]
"""
import json, sys, os, random, uuid, datetime as dt

WORK = sys.argv[1] if len(sys.argv) > 1 else '.'
ASOF = dt.date.fromisoformat(sys.argv[sys.argv.index('--asof') + 1]) if '--asof' in sys.argv else dt.date.today()
R = random.Random(2026)
NS = uuid.UUID('6f7f2a52-8b3e-4a3c-9c1e-0d5b2b8f1a11')
PREFIX = 'vb'
ADMIN = {'prefix': PREFIX, 'name': 'De Voorbeeld Groothandel B.V.', 'division': 'demo', 'demo': True, 'title': 'Debiteurenbeheer Cockpit Demo'}
VAT = 1.21
D = lambda n: ASOF - dt.timedelta(days=n)

def gid(*parts):
    return str(uuid.uuid5(NS, '|'.join(str(p) for p in parts)))

def r2(x):
    return round(x + 0.0, 2)

# ---------------------------------------------------------------------------
# Debiteuren. prof: goed | gemiddeld | slecht | verslechterend | nieuw
# size: S | M | L (factuurvolume). terms: betaaltermijn in dagen. method: B (overschrijving) | I (incasso)
# ---------------------------------------------------------------------------
CUSTOMERS = [
    dict(code='1001', name='Bouwmarkt Van Dijk B.V.', city='Zwolle', pc='8011 AB', addr='Industrieweg 14', prof='slecht', size='M', terms=30, email='administratie@bouwmarktvandijk.nl', phone='038 421 88 20', contact=('Peter', 'van Dijk', 'M', 'Eigenaar'), credit=15000, since='2022-03-14'),
    dict(code='1002', name='Installatiebedrijf Koopmans', city='Apeldoorn', pc='7311 KL', addr='Kanaalstraat 88', prof='gemiddeld', size='M', terms=30, email='info@koopmans-installatie.nl', phone='055 522 19 40', contact=('Henk', 'Koopmans', 'M', 'Directeur'), credit=0, since='2021-09-01'),
    dict(code='1003', name='Hotel De Zwaan', city='Deventer', pc='7411 EK', addr='Brink 5', prof='goed', size='M', terms=14, method='I', email='finance@hoteldezwaan.nl', phone='0570 61 22 33', contact=('Marloes', 'Bakker', 'V', 'Financieel medewerker'), credit=15000, since='2019-06-20'),
    dict(code='1004', name='Grand Café Central', city='Nijmegen', pc='6511 AA', addr='Grote Markt 21', prof='verslechterend', size='M', terms=14, email='eigenaar@grandcafecentral.nl', phone='024 322 45 67', contact=('Sander', 'Vermeer', 'M', 'Eigenaar'), credit=0, since='2020-02-11'),
    dict(code='1005', name='Supermarkt Jansen VOF', city='Arnhem', pc='6811 GH', addr='Steenstraat 102', prof='goed', size='XL', terms=30, email='inkoop@supermarktjansen.nl', phone='026 443 11 99', contact=('Ilse', 'Jansen', 'V', 'Inkoper'), credit=60000, since='2018-01-08'),
    dict(code='1006', name='Catering Smaakvol', city='Utrecht', pc='3511 CD', addr='Oudegracht 240', prof='gemiddeld', size='S', terms=14, email='', phone='030 231 77 80', contact=('Fatima', 'el Amrani', 'V', 'Bedrijfsleider'), credit=0, since='2023-05-02'),
    dict(code='1007', name='Restaurant Bella Vista', city='Amersfoort', pc='3811 LP', addr='Hof 12', prof='slecht', size='S', terms=30, email='bellavista@voorbeeldmail.nl', phone='033 461 23 45', contact=('Giovanni', 'Rossi', 'M', 'Eigenaar'), credit=0, since='2022-11-15', blocked=True),
    dict(code='1008', name='Zorggroep Oostwaard', city='Enschede', pc='7511 JD', addr='Ziekenhuislaan 1', prof='goed', size='L', terms=60, email='crediteuren@zorggroepoostwaard.nl', phone='053 487 20 00', contact=('Dennis', 'Hofman', 'M', 'Crediteurenadministratie'), credit=0, since='2020-10-01'),
    dict(code='1009', name='Gemeente Voorbeeldstad', city='Voorbeeldstad', pc='1234 AB', addr='Stadhuisplein 1', prof='traag', size='L', terms=30, email='facturen@voorbeeldstad.nl', phone='0800 123 45 67', contact=('Anouk', 'de Wit', 'V', 'Team Financiën'), credit=0, since='2017-04-03'),
    dict(code='1010', name='Lunchroom Het Hoekje', city='Zutphen', pc='7201 HK', addr='Houtmarkt 3', prof='gemiddeld', size='S', terms=14, email='hethoekje@voorbeeldmail.nl', phone='0575 51 66 12', contact=('Wendy', 'Smit', 'V', 'Eigenaar'), credit=0, since='2024-02-19'),
    dict(code='1011', name='Sportcentrum Fit & Fun', city='Almere', pc='1315 AJ', addr='Sportlaan 40', prof='goed', size='M', terms=30, email='administratie@fitenfun.nl', phone='036 534 88 00', contact=('Rob', 'Mulder', 'M', 'Manager'), credit=0, since='2021-01-12'),
    dict(code='1012', name='Bakkerij Brood & Zo', city='Ede', pc='6711 AX', addr='Grotestraat 55', prof='goed', size='S', terms=14, method='I', email='info@broodenzo.nl', phone='0318 61 44 21', contact=('Kees', 'Visser', 'M', 'Eigenaar'), credit=0, since='2019-09-09'),
    dict(code='1013', name='Evenementenbureau Feest!', city='Hilversum', pc='1211 AA', addr='Koninginneweg 77', prof='slecht', size='M', terms=30, email='administratie@feest-events.nl', phone='035 621 09 10', contact=('Daan', 'Prins', 'M', 'Oprichter'), credit=10000, since='2023-08-22'),
    dict(code='1014', name='Kinderopvang De Vlinder', city='Amsterdam', pc='1071 AA', addr='Vondelstraat 18', prof='goed', size='S', terms=14, method='I', email='administratie@kdvdevlinder.nl', phone='020 662 33 44', contact=('Sanne', 'Bos', 'V', 'Locatiemanager'), credit=0, since='2022-01-10'),
    dict(code='1015', name='Tuincentrum Groenrijk', city='Haarlem', pc='2011 AB', addr='Zijlweg 300', prof='gemiddeld', size='L', terms=30, email='inkoop@groenrijk-haarlem.nl', phone='023 531 20 20', contact=('Bram', 'Tuinstra', 'M', 'Inkoop'), credit=30000, since='2019-03-01', season='spring'),
    dict(code='1016', name='Schildersbedrijf Kleur', city='Leiden', pc='2311 EZ', addr='Haarlemmerstraat 210', prof='nieuw', size='S', terms=30, email='info@schildersbedrijfkleur.nl', phone='071 512 90 90', contact=('Tom', 'Verhoeven', 'M', 'Eigenaar'), credit=0, since='2026-07-01'),
    dict(code='1017', name='Autobedrijf Peters', city='Tilburg', pc='5011 AA', addr='Ringbaan Oost 120', prof='goed', size='M', terms=30, email='boekhouding@autopeters.nl', phone='013 535 77 88', contact=('Linda', 'Peters', 'V', 'Boekhouding'), credit=0, since='2020-06-15'),
    dict(code='1018', name='Fysiotherapie Beweeg', city='Breda', pc='4811 XT', addr='Ginnekenweg 90', prof='goed', size='S', terms=14, email='praktijk@fysiobeweeg.nl', phone='076 521 30 30', contact=('Eva', 'Willems', 'V', 'Praktijkhouder'), credit=0, since='2021-11-30'),
    dict(code='1019', name='Boekhandel Letterlijk', city='Groningen', pc='9711 LG', addr='Herestraat 44', prof='gemiddeld', size='S', terms=30, email='', phone='050 313 22 11', contact=('Joris', 'Dijkstra', 'M', 'Eigenaar'), credit=0, since='2022-04-04'),
    dict(code='1020', name='Camping De Duinen', city='Den Helder', pc='1781 AB', addr='Duinweg 5', prof='gemiddeld', size='M', terms=30, email='receptie@campingdeduinen.nl', phone='0223 61 55 55', contact=('Nienke', 'Boer', 'V', 'Eigenaar'), credit=0, since='2021-05-05', season='summer'),
    dict(code='1021', name='IT-Partners Noord B.V.', city='Assen', pc='9401 AA', addr='Stationsplein 8', prof='goed', size='L', terms=45, email='ap@itpartnersnoord.nl', phone='0592 31 00 00', contact=('Maarten', 'Kuipers', 'M', 'Controller'), credit=40000, since='2020-09-01'),
    dict(code='1022', name='J. de Vries', city='Deventer', pc='7412 CS', addr='Molenstraat 9', prof='nieuw', size='S', terms=14, email='j.devries@voorbeeldmail.nl', phone='06 12 34 56 78', contact=('Johan', 'de Vries', 'M', ''), credit=0, since='2026-06-12', consumer=True),
    dict(code='1023', name='Stichting Buurthuis De Ontmoeting', city='Zaandam', pc='1506 AA', addr='Gedempte Gracht 30', prof='traag', size='S', terms=30, email='penningmeester@buurthuisdeontmoeting.nl', phone='075 616 40 40', contact=('Greet', 'Hendriks', 'V', 'Penningmeester'), credit=0, since='2020-12-01'),
    dict(code='1024', name='Drukkerij Snel', city='Eindhoven', pc='5611 AA', addr='Emmasingel 33', prof='goed', size='M', terms=30, email='administratie@drukkerijsnel.nl', phone='040 244 55 66', contact=('Pieter', 'Snel', 'M', 'Directeur'), credit=0, since='2019-02-14'),
    dict(code='1025', name='Wijnhandel Bacchus', city='Maastricht', pc='6211 AB', addr='Wolfstraat 12', prof='slecht', size='M', terms=30, email='info@wijnhandelbacchus.nl', phone='043 321 56 56', contact=('Roger', 'Meertens', 'M', 'Eigenaar'), credit=20000, since='2021-07-07'),
    dict(code='1026', name='Kapsalon Knip', city='Venlo', pc='5911 AA', addr='Vleesstraat 60', prof='goed', size='S', terms=14, email='kapsalonknip@voorbeeldmail.nl', phone='077 351 22 22', contact=('Chantal', 'Peeters', 'V', 'Eigenaar'), credit=0, since='2023-03-03'),
]
SIZE_RANGE = {'S': (280, 1400), 'M': (900, 4800), 'L': (2400, 9500), 'XL': (5000, 14000)}
SIZE_N = {'S': (0, 1), 'M': (1, 2), 'L': (1, 3), 'XL': (2, 3)}
DESCR = ['Levering week {w}', 'Bestelling {n}', 'Maandlevering {m}', 'Order {n}', 'Nalevering week {w}', 'Seizoensorder', 'Weekbestelling']
MONTHS_NL = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december']

def delay_for(c, idx, total):
    p = c['prof']
    if c.get('method') == 'I':
        return R.choice([0, 0, 1, 0])
    if p == 'goed':
        return R.choice([-6, -4, -3, -2, -1, 0, 0, 1, 2])
    if p == 'gemiddeld':
        return R.choice([-4, -2, -1, 0, 2, 5, 8, 12, 17])
    if p == 'traag':
        return R.choice([2, 4, 5, 6, 7, 9, 11])
    if p == 'slecht':
        return R.choice([20, 23, 26, 28, 31, 34, 38])
    if p == 'verslechterend':
        return R.choice([-2, 0, 1, 3, 5]) if idx < total - 6 else R.choice([22, 28, 35])
    return 0

def amount_for(c, month):
    lo, hi = SIZE_RANGE[c['size']]
    a = R.uniform(lo, hi)
    if c.get('season') == 'spring':
        a *= 1.8 if month in (3, 4, 5) else (0.5 if month in (10, 11, 12, 1) else 1.0)
    if c.get('season') == 'summer':
        a *= 1.6 if month in (5, 6, 7, 8) else (0.3 if month in (11, 12, 1, 2) else 0.9)
    return r2(round(a / 10) * 10 + R.choice([0, 0, 0.5, 0.25, 0.8]) * 10)

def months_range(start, end):
    y, m = start.year, start.month
    while (y, m) <= (end.year, end.month):
        yield y, m
        m += 1
        if m > 12:
            m = 1; y += 1

def main():
    os.makedirs(os.path.join(WORK, 'data'), exist_ok=True)
    start = dt.date(ASOF.year - 1, ASOF.month, 1)  # 20 maanden historie
    start = dt.date(start.year, start.month, 1) - dt.timedelta(days=200)
    start = dt.date(start.year, start.month, 1)
    recv, unmatched, accounts, contacts = [], [], [], []
    rev_rel = {}
    inv_counter = 0
    for c in CUSTOMERS:
        acc_id = gid('acc', c['code'])
        c['id'] = acc_id
        since = dt.date.fromisoformat(c['since'])
        accounts.append({'id': acc_id, 'code': c['code'], 'name': c['name'], 'email': c['email'], 'phone': c['phone'], 'city': c['city'], 'country': 'NL', 'postcode': c['pc'],
                         'address_line1': c['addr'], 'credit_line_sales': c['credit'], 'payment_condition_sales': str(c['terms']), 'payment_condition_sales_description': f"{c['terms']} dagen" if c.get('method') != 'I' else 'Automatische incasso',
                         'language': 'NL', 'status': 'C', 'is_sales': True, 'is_supplier': False, 'remarks': '', 'vat_number': '' if c.get('consumer') else f"NL{R.randint(100000000, 999999999)}B01", 'website': '',
                         'main_contact': gid('con', c['code']), 'blocked': bool(c.get('blocked')), 'start_date': c['since'], 'customer_since': c['since']})
        fn, ln, g, job = c['contact']
        contacts.append({'id': gid('con', c['code']), 'account': acc_id, 'first_name': fn, 'last_name': ln, 'full_name': f'{fn} {ln}', 'email': '' if c.get('consumer') else (c['email'].replace('info@', fn.lower() + '@').replace('administratie@', fn.lower() + '@') if c['email'] else ''),
                         'phone': c['phone'], 'mobile': '', 'is_main_contact': True, 'job_title_description': job, 'language': 'NL', 'gender': g, 'title': ''})
        # reguliere facturen
        plan = []
        for (y, m) in months_range(max(start, dt.date(since.year, since.month, 1)), ASOF):
            lo, hi = SIZE_N[c['size']]
            n = R.randint(lo, hi)
            if c.get('season') == 'summer' and m in (11, 12, 1, 2):
                n = min(n, 1) if R.random() < 0.4 else 0
            if c['prof'] == 'nieuw':
                n = 1 if (y, m) == (ASOF.year, ASOF.month) or (y, m) == ((ASOF - dt.timedelta(days=39)).year, (ASOF - dt.timedelta(days=39)).month) else 0
            for k in range(n):
                day = R.randint(1, 28)
                d = dt.date(y, m, day)
                if d > ASOF or d < since:
                    continue
                plan.append(d)
        plan.sort()
        if c['prof'] == 'nieuw':
            plan = [ASOF - dt.timedelta(days=39)]
        for idx, d in enumerate(plan):
            amt = amount_for(c, d.month)
            due = d + dt.timedelta(days=c['terms'])
            delay = delay_for(c, idx, len(plan))
            paid = due + dt.timedelta(days=delay)
            if c['prof'] == 'nieuw':
                paid = ASOF  # nog niet betaald
            desc = R.choice(DESCR).format(w=d.isocalendar()[1], n=R.randint(1000, 9999), m=MONTHS_NL[d.month - 1])
            recv.append(_inv(c, d, due, amt, desc, paid if paid <= ASOF - dt.timedelta(days=1) else None))
            inv_counter += 1
    # ---------------- bewust geplaatste bevindingen ----------------
    by = {c['code']: c for c in CUSTOMERS}
    def add(code, days_ago, amt, desc, terms=None, paid_days_ago=None, open_amt=None):
        c = by[code]; d = D(days_ago); due = d + dt.timedelta(days=terms if terms is not None else c['terms'])
        rec = _inv(c, d, due, amt, desc, D(paid_days_ago) if paid_days_ago is not None else None)
        if open_amt is not None:
            rec['amount_dc'] = -open_amt
        recv.append(rec)
    # Koopmans: dispuutwaardige factuur, 105 dagen vervallen (incassofase)
    add('1002', 135, 12480.00, 'Project Sportpark Noord, fase 2')
    # Feest!: ingebrekestelling (65 dagen) en aanmaning (40 dagen)
    add('1013', 95, 4250.00, 'Zomerfestival, drank en catering')
    add('1013', 70, 2980.00, 'Bedrijfsfeest Van Aalst')
    # Bella Vista (geblokkeerd): 45 dagen vervallen
    add('1007', 75, 3640.00, 'Levering week 27')
    # Van Dijk: boven kredietlimiet, drie open posten
    add('1001', 55, 7850.00, 'Levering week 30'); add('1001', 42, 6420.00, 'Levering week 32'); add('1001', 12, 5980.00, 'Levering week 36')
    # Central: twee vervallen posten na verslechtering
    add('1004', 26, 2140.00, 'Weekbestelling'); add('1004', 19, 1890.00, 'Weekbestelling')
    # Het Hoekje: vervallen factuur die al betaald blijkt (ontvangst zonder factuur)
    add('1010', 32, 1180.00, 'Maandlevering augustus')
    unmatched.append({'account': by['1010']['id'], 'account_name': by['1010']['name'], 'account_code': '1010', 'date': D(6).isoformat(), 'amount': -1180.00, 'description': 'Ontvangst Lunchroom Het Hoekje', 'entry_number': 26200231, 'journal': '20', 'journal_description': 'Bank EUR'})
    # Fit & Fun: deelbetaling
    add('1011', 40, 8000.00, 'Fitnessapparatuur, levering en montage', open_amt=3000.00)
    # Brood & Zo: creditnota open
    add('1012', 12, -450.00, 'Creditnota retour week 35', terms=0)
    # Camping en IT-Partners: grote facturen die binnen een week vervallen
    add('1020', 25, 9800.00, 'Seizoensorder september')
    add('1021', 39, 14500.00, 'Kwartaallevering Q3')
    # Bacchus: twee vervallen, waarvan één al ontvangen zonder koppeling
    add('1025', 65, 2350.00, 'Levering week 28'); add('1025', 50, 1750.00, 'Levering week 30')
    unmatched.append({'account': by['1025']['id'], 'account_name': by['1025']['name'], 'account_code': '1025', 'date': D(3).isoformat(), 'amount': -1750.00, 'description': 'Wijnhandel Bacchus 2026-0812', 'entry_number': 26200240, 'journal': '20', 'journal_description': 'Bank EUR'})
    # Buurthuis: oude onbekende ontvangst
    unmatched.append({'account': by['1023']['id'], 'account_name': by['1023']['name'], 'account_code': '1023', 'date': D(41).isoformat(), 'amount': -500.00, 'description': 'Stichting Buurthuis bijdrage', 'entry_number': 26200198, 'journal': '20', 'journal_description': 'Bank EUR'})
    # Sportcentrum Fit & Fun: gestorneerde incasso, positief bedrag zonder factuurnummer
    unmatched.append({'account': by['1011']['id'], 'account_name': by['1011']['name'], 'account_code': '1011', 'date': D(9).isoformat(), 'amount': 425.00, 'description': 'Storno incasso', 'entry_number': 26200099, 'journal_description': 'Bank'})
    # Smaakvol en Letterlijk: vervallen zonder e-mailadres
    add('1006', 26, 960.00, 'Catering personeelsdag'); add('1019', 46, 730.00, 'Bestelling 4471')
    # Consument: 20 dagen vervallen
    add('1022', 34, 640.00, 'Tuinset en parasol')
    # Gemeente: grote factuur net vervallen (trage betaler)
    add('1009', 38, 15600.00, 'Raamcontract onderhoud, termijn 3')
    # Zorggroep: lange termijn, niet vervallen
    add('1008', 30, 18400.00, 'Kwartaallevering verpleegartikelen', terms=60)

    # Hotel De Zwaan (automatische incasso): verwerkt in een incasso-opdracht, nog niet ontvangen
    add('1003', 16, 1860.00, 'Maandlevering'); recv[-1]['status'] = 40

    # nummering en ids
    recv.sort(key=lambda r: (r['invoice_date'], r['account_name']))
    for i, r in enumerate(recv):
        y = r['invoice_date'][:4]
        r['invoice_number'] = int(f"{y}{i + 1:05d}")
        r['entry_number'] = r['invoice_number']
        r['id'] = gid('recv', r['invoice_number'])
        r['entry_id'] = r['id']; r['transaction_entry_id'] = gid('trx', r['invoice_number'])
    # omzet per maand en per relatie (excl. btw), afgeleid uit de facturen
    rev_month = {}
    for r in recv:
        d = dt.date.fromisoformat(r['invoice_date'][:10]); ex = r['transaction_amount_dc'] / VAT
        rev_month[(d.year, d.month)] = rev_month.get((d.year, d.month), 0.0) + ex
        rev_rel.setdefault((r['account'], d.year), [r['account_code'], r['account_name'], 0.0])[2] += ex
    open_inv = [r for r in recv if r['status'] in (20, 40)]
    open_total = sum(-r['amount_dc'] for r in open_inv)
    unm_total = sum(-u['amount'] for u in unmatched)
    overdue = [r for r in open_inv if dt.date.fromisoformat(r['due_date'][:10]) < ASOF and -r['amount_dc'] > 0]
    meta = {'division': 'demo', 'name': ADMIN['name'], 'fetched_at': ASOF.isoformat(),
            'revenue_month': [{'year': y, 'period': m, 'omzet': r2(v), 'n': 0} for (y, m), v in sorted(rev_month.items())],
            'ar_gl_period': [], 'payment_conditions': [{'code': '14', 'description': '14 dagen', 'payment_days': 14, 'payment_method': 'B'}, {'code': '30', 'description': '30 dagen', 'payment_days': 30, 'payment_method': 'B'}, {'code': 'IN', 'description': 'Automatische incasso', 'payment_days': 14, 'payment_method': 'I'}],
            'exact_overview': {'outstanding_receivable_count': len(open_inv) + len(unmatched), 'outstanding_receivable_amount': r2(open_total - unm_total),
                               'overdue_receivable_count': len(overdue), 'overdue_receivable_amount': r2(sum(-r['amount_dc'] for r in overdue))}}
    # aansluiting per relatie zoals Exact die zou tonen
    per = {}
    for r in open_inv:
        per.setdefault(r['account_code'], [r['account_name'], 0.0]); per[r['account_code']][1] += -r['amount_dc']
    for u in unmatched:
        per.setdefault(u['account_code'], [u['account_name'], 0.0]); per[u['account_code']][1] += u['amount']
    exact_aging = [{'code': code, 'name': v[0], 'total': r2(v[1]), 'g1': 0, 'g2': 0, 'g3': 0, 'g4': 0} for code, v in per.items()]

    W = lambda name, obj, lines=True: open(os.path.join(WORK, 'data', f'{PREFIX}_{name}.json'), 'w', encoding='utf-8').write('\n'.join(json.dumps(o, ensure_ascii=False) for o in obj) if lines else json.dumps(obj, ensure_ascii=False, indent=1))
    W('recv', recv); W('accounts', accounts); W('contacts', contacts); W('unmatched', unmatched, lines=False); W('exact_aging_list', exact_aging, lines=False); W('meta', meta, lines=False)
    W('rev_rel', [{'financial_year': str(y), 'financial_period': '12', 'account': acc, 'account_code': v[0], 'account_name': v[1], 'omzet': r2(v[2]), 'n': '1'} for (acc, y), v in rev_rel.items()])
    json.dump([ADMIN], open(os.path.join(WORK, 'admins.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print(f"fixture geschreven in {WORK}: {len(recv)} facturen ({len(open_inv)} open, {len(overdue)} vervallen), {len(accounts)} debiteuren, {len(unmatched)} ontvangsten zonder factuur; open {open_total:,.2f}")

def _inv(c, d, due, amt, desc, paid):
    status = 50 if paid else 20
    return {'id': None, 'account': c['id'], 'account_code': c['code'], 'account_name': c['name'], 'account_country': 'NL',
            'amount_dc': 0.0 if paid else -amt, 'amount_fc': 0.0 if paid else -amt, 'currency': 'EUR', 'description': desc,
            'due_date': due.isoformat() + 'T00:00:00.000+00:00', 'invoice_date': d.isoformat() + 'T00:00:00.000+00:00', 'invoice_number': 0, 'entry_number': 0,
            'entry_id': None, 'transaction_entry_id': None, 'journal': '70', 'journal_description': 'Verkoopboek', 'payment_days': (due - d).days,
            'payment_method': c.get('method', 'B'), 'status': status, 'transaction_amount_dc': amt, 'last_payment_date': paid.isoformat() + 'T00:00:00.000+00:00' if paid else None,
            'is_fully_paid': bool(paid), 'end_date': paid.isoformat() + 'T00:00:00.000+00:00' if paid else None, 'end_year': paid.year if paid else None, 'end_period': paid.month if paid else None,
            'entry_date': d.isoformat() + 'T00:00:00.000+00:00', 'source': 16, 'transaction_is_reversal': False, 'transaction_type': 20, 'gl_account_code': '1300'}

if __name__ == '__main__':
    main()
