#!/usr/bin/env python3
"""Fixture voor de Intercompany Cockpit: fictieve 'De Voorbeeld Groep' met vier administraties.

Gebruik: python3 scripts/make_fixture.py <werkmap> [--asof JJJJ-MM-DD]

Schrijft <werkmap>/dashboard_calls.json (lijst 'calls': elke aanroep van de Exact Online-koppeling met params en
response in precies de vorm die de connector teruggeeft: CamelCase voor read_operation-data, snake_case voor
analyze_data-rijen, met _response_id, data_completeness en results.rows) en <werkmap>/admins.json (demo).
Peildatum is standaard vandaag; alle boekingen en de twaalf bewust ingebouwde verschillen liggen relatief
aan die datum. Deterministisch per peildatum; nooit als klantdata gebruiken.
"""
import json, uuid, random, calendar, os, sys
from datetime import date, timedelta
from decimal import Decimal, ROUND_HALF_UP

ARGS = [a for a in sys.argv[1:] if not a.startswith('--')]
WORK = ARGS[0] if ARGS else '.'
ASOF = date.today()
if '--asof' in sys.argv:
    ASOF = date.fromisoformat(sys.argv[sys.argv.index('--asof') + 1])
START = date(ASOF.year - 1, 1, 1)
NS = uuid.UUID('4b0e6b2a-3d0f-4c7e-9a4e-6c1f2e7d8a10')
rnd = random.Random(20260922)

def gid(*parts):
    return str(uuid.uuid5(NS, '|'.join(str(p) for p in parts)))

def money(x):
    return float(Decimal(str(x)).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP))

def iso(d):
    return d.strftime('%Y-%m-%dT00:00:00.000+00:00')

def isod(d):
    return d.strftime('%Y-%m-%dT00:00:00')

def month_end(y, m):
    return date(y, m, calendar.monthrange(y, m)[1])

def add_months(y, m, k):
    m2 = m - 1 + k
    return y + m2 // 12, m2 % 12 + 1

MAANDEN = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december']

# ankers voor de bewust ingebouwde verschillen, relatief aan de peildatum
M0 = (ASOF.year, ASOF.month)                      # lopende maand
M1 = add_months(*M0, -1)                          # vorige maand
M2 = add_months(*M0, -2)
M5 = add_months(*M0, -5)
bread_days = (7, 14, 21, 28)
D1_DATE = max([date(*M0, d) for d in bread_days if date(*M0, d) <= ASOF], default=None) or date(*M1, 21)
D4_DATE = date(*M2, 7)
D6_DATE = date(*M1, 14)
D9_DATE = date(*M1, 20)
D10_DATE = date(*M1, 28)
D10_SETTLE = date(*M0, 5) if date(*M0, 5) <= ASOF else ASOF
D5_PAY = ASOF - timedelta(days=2)
D11_DATE = month_end(*M5)
qfirst = [(ASOF.year, m) for m in (1, 4, 7, 10) if date(ASOF.year, m, 5) <= ASOF]
D7_MONTH = qfirst[-1] if qfirst else (ASOF.year - 1, 10)
qends = [(y, m) for y in (ASOF.year - 1, ASOF.year) for m in (3, 6, 9, 12) if month_end(y, m) <= ASOF]
D8_QUARTER = qends[-1]
D3_MONTH = M0 if date(*M0, 1) <= ASOF else M1
D2_MONTH = M1

# ---------------------------------------------------------------- groep
DIVS = [
    dict(code=5100001, hid=100, name='De Voorbeeld Holding B.V.', short='Holding', vat='NL000100001B01', kvk='00010001', main=True, relcode=101),
    dict(code=5100002, hid=110, name='Bakkerij De Voorbeeld B.V.', short='Bakkerij', vat='NL000100002B01', kvk='00010002', main=False, relcode=102),
    dict(code=5100003, hid=120, name='De Voorbeeld Logistiek B.V.', short='Logistiek', vat='NL000100003B01', kvk='00010003', main=False, relcode=103),
    dict(code=5100004, hid=130, name='De Voorbeeld Retail B.V.', short='Retail', vat='NL000100004B01', kvk='00010004', main=False, relcode=104),
]
BY = {d['short']: d for d in DIVS}
HOL, BAK, LOG, RET = 'Holding', 'Bakkerij', 'Logistiek', 'Retail'

def rel_id(owner, other):
    return gid('rel', BY[owner]['code'], BY[other]['code'])

def rel_code(other):
    return str(BY[other]['relcode']).rjust(18)

COMMON = [
    ('1100', 'Bank', 12, 'B', 'D', 'BLimBanRba'),
    ('1300', 'Debiteuren', 20, 'B', 'D', 'BVorDebHad'),
    ('1520', 'Te vorderen btw', 24, 'B', 'D', 'BVorVbkTvo'),
    ('1600', 'Crediteuren', 22, 'B', 'C', 'BSchCreHac'),
    ('1800', 'Af te dragen btw', 24, 'B', 'C', 'BSchBepBtw'),
]
GL = {
    HOL: COMMON + [
        ('0800', 'Lening u/g Bakkerij De Voorbeeld B.V.', 32, 'B', 'D', 'BFvaVogVog'),
        ('1410', 'Rekening-courant Bakkerij De Voorbeeld B.V.', 90, 'B', 'D', 'BVorVogVog'),
        ('1420', 'Rekening-courant De Voorbeeld Logistiek B.V.', 90, 'B', 'D', 'BVorVogVog'),
        ('1430', 'Rekening-courant De Voorbeeld Retail B.V.', 90, 'B', 'D', 'BVorVogVog'),
        ('8100', 'Managementfee groepsmaatschappijen', 110, 'W', 'C', 'WOmzNopOlh'),
        ('8200', 'Doorbelaste kosten groepsmaatschappijen', 110, 'W', 'C', 'WOmzNopOlh'),
        ('9100', 'Rentebaten groepsmaatschappijen', 160, 'W', 'C', 'WFbeRfaRgm'),
    ],
    BAK: COMMON + [
        ('0700', 'Lening o/g De Voorbeeld Holding B.V.', 55, 'B', 'C', 'BLasSagSag'),
        ('1410', 'Rekening-courant De Voorbeeld Holding B.V.', 90, 'B', 'C', 'BSchSagSag'),
        ('1420', 'Rekening-courant De Voorbeeld Logistiek B.V.', 90, 'B', 'C', 'BSchSagSag'),
        ('1430', 'Rekening-courant De Voorbeeld Retail B.V.', 90, 'B', 'D', 'BVorVogVog'),
        ('4600', 'Transportkosten groepsmaatschappijen', 120, 'W', 'D', 'WBedVkkTra'),
        ('4900', 'Managementfee', 121, 'W', 'D', 'WBedAlkMfe'),
        ('4950', 'Doorbelaste kosten groep', 121, 'W', 'D', 'WBedAlkDkg'),
        ('8000', 'Omzet groepsmaatschappijen', 110, 'W', 'C', 'WOmzNopOlh'),
        ('9200', 'Rentelasten groepsmaatschappijen', 120, 'W', 'D', 'WFbeRlsRgm'),
    ],
    LOG: COMMON + [
        ('1410', 'Rekening-courant De Voorbeeld Holding B.V.', 90, 'B', 'C', 'BSchSagSag'),
        ('1420', 'Rekening-courant Bakkerij De Voorbeeld B.V.', 90, 'B', 'D', 'BVorVogVog'),
        ('1430', 'Rekening-courant De Voorbeeld Retail B.V.', 90, 'B', 'D', 'BVorVogVog'),
        ('4900', 'Managementfee', 121, 'W', 'D', 'WBedAlkMfe'),
        ('8000', 'Omzet transport groepsmaatschappijen', 110, 'W', 'C', 'WOmzNopOlh'),
    ],
    RET: COMMON + [
        ('1410', 'Rekening-courant De Voorbeeld Holding B.V.', 90, 'B', 'C', 'BSchSagSag'),
        ('1420', 'Rekening-courant Bakkerij De Voorbeeld B.V.', 90, 'B', 'C', 'BSchSagSag'),
        ('1430', 'Rekening-courant De Voorbeeld Logistiek B.V.', 90, 'B', 'C', 'BSchSagSag'),
        ('4600', 'Transportkosten groepsmaatschappijen', 120, 'W', 'D', 'WBedVkkTra'),
        ('4900', 'Managementfee', 121, 'W', 'D', 'WBedAlkMfe'),
        ('4950', 'Doorbelaste kosten groep', 121, 'W', 'D', 'WBedAlkDkg'),
        ('7000', 'Inkoopwaarde brood groepsmaatschappijen', 111, 'W', 'D', 'WKprKvpKvp'),
    ],
}
GLMAP = {d: {g[0]: g for g in GL[d]} for d in GL}
RC_FOR = {
    HOL: {BAK: '1410', LOG: '1420', RET: '1430'},
    BAK: {HOL: '1410', LOG: '1420', RET: '1430'},
    LOG: {HOL: '1410', BAK: '1420', RET: '1430'},
    RET: {HOL: '1410', BAK: '1420', LOG: '1430'},
}
TYPE_DESC = {12: 'Bank', 20: 'Accounts receivable', 22: 'Accounts payable', 24: 'VAT', 32: 'Other assets', 55: 'Long term debt',
             90: 'General', 110: 'Revenue', 111: 'Cost of goods', 120: 'Other costs', 121: 'Sales, general administrative expenses', 160: 'Interest income'}
RGS_DESC = {
    'BFvaVogVog': 'Vorderingen op groepsmaatschappijen (langlopend)', 'BLasSagSag': 'Schulden aan groepsmaatschappijen (langlopend)',
    'BVorVogVog': 'Vorderingen op groepsmaatschappijen', 'BSchSagSag': 'Schulden aan groepsmaatschappijen',
    'BLimBanRba': 'Rekening-courant bank', 'BVorDebHad': 'Handelsdebiteuren nominaal', 'BVorVbkTvo': 'Terug te vorderen omzetbelasting',
    'BSchCreHac': 'Handelscrediteuren nominaal', 'BSchBepBtw': 'Te betalen omzetbelasting', 'WOmzNopOlh': 'Netto-omzet uit leveringen en diensten',
    'WFbeRfaRgm': 'Rentebaten groepsmaatschappijen', 'WBedVkkTra': 'Transportkosten', 'WBedAlkMfe': 'Managementvergoedingen',
    'WBedAlkDkg': 'Doorberekende kosten', 'WKprKvpKvp': 'Kostprijs van de omzet', 'WFbeRlsRgm': 'Rentelasten groepsmaatschappijen',
}
JOURNALS = {'70': 'Verkoop', '60': 'Inkoop', '20': 'Bank', '90': 'Memoriaal'}

# ---------------------------------------------------------------- grootboek-simulatie
class Ledger:
    def __init__(self, short):
        self.short = short
        self.lines = []; self.sales = []; self.purch = []; self.recv = {}; self.pay = {}; self.seq = {}

    def next_no(self, journal, d):
        key = (journal, d.year)
        self.seq[key] = self.seq.get(key, 0) + 1
        yy = d.year % 100
        pref = {'70': '1' if self.short == BAK else ('3' if self.short == LOG else '7'), '60': '6', '20': '2', '90': '9'}[journal]
        return int(f"{yy}{pref}0{self.seq[key]:04d}")

    def line(self, d, entry, gl, amount, account=None, desc='', ltype=20, journal='70', invoice_number=None, your_ref=None, period=None, status=50):
        g = GLMAP[self.short][gl]
        self.lines.append(dict(
            date=d, financial_year=d.year, financial_period=period if period is not None else d.month, entry_number=entry,
            invoice_number=invoice_number, your_ref=your_ref, description=desc, gl_account_code=gl,
            gl_account_description=g[1], account=(rel_id(self.short, account) if account else None),
            account_code=(rel_code(account) if account else None), account_name=(BY[account]['name'] if account else None),
            amount_dc=money(amount), currency='EUR', type=ltype, journal_code=journal, journal_description=JOURNALS[journal], status=status))

    def balance(self, gl, upto):
        return money(sum(l['amount_dc'] for l in self.lines if l['gl_account_code'] == gl and l['date'] <= upto))


L = {s: Ledger(s) for s in BY}

def vat(excl, rate):
    return money(Decimal(str(excl)) * Decimal(str(rate)))

def sales_invoice(seller, buyer, d, excl, rate, desc, rev_gl, cost_gl, book_at_buyer=True, buyer_period=None,
                  buyer_excl=None, buyer_vat_split=True, credit=False, buyer_duplicate=False):
    S = L[seller]
    btw = vat(excl, rate); incl = money(excl + btw)
    inv = S.next_no('70', d); due = d + timedelta(days=30)
    S.line(d, inv, '1300', incl, buyer, desc, 20, '70', invoice_number=inv)
    S.line(d, inv, rev_gl, -excl, buyer, desc, 20, '70', invoice_number=inv)
    if btw:
        S.line(d, inv, '1800', -btw, buyer, desc, 20, '70', invoice_number=inv)
    S.sales.append(dict(invoice_id=gid('si', seller, inv), invoice_number=inv, invoice_date=d, due_date=due, invoice_to=rel_id(seller, buyer),
                        invoice_to_name=BY[buyer]['name'], description=desc, amount_dc=incl, vat_amount_dc=btw, type=(8021 if credit else 8020), entry_number=inv))
    S.recv[inv] = dict(inv=inv, date=d, due=due, amount=incl, account=buyer, desc=desc, settled=None)
    if book_at_buyer:
        book_purchase(buyer, seller, d, excl if buyer_excl is None else buyer_excl, rate, desc, cost_gl, inv, buyer_period, buyer_vat_split, credit)
        if buyer_duplicate:
            book_purchase(buyer, seller, d + timedelta(days=2), excl, rate, desc, cost_gl, inv, buyer_period, buyer_vat_split, credit)
    return inv, incl

def book_purchase(buyer, seller, d, excl, rate, desc, cost_gl, your_ref, period=None, vat_split=True, credit=False):
    B = L[buyer]
    btw = vat(excl, rate) if vat_split else 0.0
    incl = money(excl + vat(excl, rate)); cost = excl if vat_split else incl
    fin_period = period or d.month
    fin_year = d.year if period is None else (d.year if period >= d.month else d.year + 1)
    pe = B.next_no('60', d); due = d + timedelta(days=30)
    B.line(d, pe, '1600', -incl, seller, desc, 30, '60', your_ref=str(your_ref), period=fin_period)
    B.line(d, pe, cost_gl, cost, seller, desc, 30, '60', your_ref=str(your_ref), period=fin_period)
    if btw:
        B.line(d, pe, '1520', btw, seller, desc, 30, '60', your_ref=str(your_ref), period=fin_period)
    B.purch.append(dict(id=gid('pi', buyer, pe), entry_number=pe, invoice_date=d, due_date=due, supplier=rel_id(buyer, seller), supplier_name=BY[seller]['name'],
                        your_ref=str(your_ref), description=desc, amount_dc=incl, vat_amount=btw, type=(8034 if credit else 8033), financial_year=fin_year,
                        financial_period=fin_period, modified=d + timedelta(days=2)))
    B.pay[pe] = dict(pe=pe, your_ref=str(your_ref), date=d, due=due, amount=incl, account=seller, desc=desc, settled=None)
    return pe

def pay_by_bank(buyer, seller, d, invoices, seller_books=True):
    B, S = L[buyer], L[seller]
    total = money(sum(a for _, a in invoices))
    be = B.next_no('20', d)
    for inv, amt in invoices:
        pe = next((k for k, v in B.pay.items() if v['your_ref'] == str(inv) and v['settled'] is None), None)
        B.line(d, be, '1600', amt, seller, f"Betaling factuur {inv}", 40, '20', your_ref=str(inv))
        if pe is not None:
            B.pay[pe]['settled'] = d
    B.line(d, be, '1100', -total, None, f"Betaling {BY[seller]['name']} {len(invoices)} facturen", 40, '20')
    if seller_books:
        se = S.next_no('20', d)
        S.line(d, se, '1100', total, None, f"Ontvangst {BY[buyer]['name']} {len(invoices)} facturen", 40, '20')
        for inv, amt in invoices:
            S.line(d, se, '1300', -amt, buyer, f"Ontvangst factuur {inv}", 40, '20', invoice_number=inv)
            if inv in S.recv:
                S.recv[inv]['settled'] = d

def settle_via_rc(buyer, seller, d, invoices, buyer_books=True, seller_books=True, buyer_amount_override=None):
    B, S = L[buyer], L[seller]
    if buyer_books:
        me = B.next_no('90', d); rc = RC_FOR[buyer][seller]
        for inv, amt in invoices:
            amt_b = buyer_amount_override.get(inv, amt) if buyer_amount_override else amt
            pe = next((k for k, v in B.pay.items() if v['your_ref'] == str(inv) and v['settled'] is None), None)
            B.line(d, me, '1600', amt_b, seller, f"Verrekening RC factuur {inv}", 90, '90', your_ref=str(inv))
            B.line(d, me, rc, -amt_b, seller, f"Verrekening RC factuur {inv}", 90, '90', your_ref=str(inv))
            if pe is not None:
                B.pay[pe]['settled'] = d
    if seller_books:
        me = S.next_no('90', d); rc = RC_FOR[seller][buyer]
        for inv, amt in invoices:
            S.line(d, me, '1300', -amt, buyer, f"Verrekening RC factuur {inv}", 90, '90', invoice_number=inv)
            S.line(d, me, rc, amt, buyer, f"Verrekening RC factuur {inv}", 90, '90', invoice_number=inv)
            if inv in S.recv:
                S.recv[inv]['settled'] = d

def sweep_rc(payer, receiver, d):
    P, R = L[payer], L[receiver]
    rc_p = RC_FOR[payer][receiver]
    bal = P.balance(rc_p, d - timedelta(days=1))
    if bal >= -0.005:
        return
    amt = money(-bal)
    be = P.next_no('20', d)
    P.line(d, be, rc_p, amt, receiver, f"Afwikkeling rekening-courant {BY[receiver]['name']}", 40, '20')
    P.line(d, be, '1100', -amt, None, f"Afwikkeling RC {BY[receiver]['short']}", 40, '20')
    re_ = R.next_no('20', d)
    R.line(d, re_, '1100', amt, None, f"Afwikkeling RC {BY[payer]['short']}", 40, '20')
    R.line(d, re_, RC_FOR[receiver][payer], -amt, payer, f"Afwikkeling rekening-courant {BY[payer]['name']}", 40, '20')

# ---------------------------------------------------------------- opening: lening Holding -> Bakkerij
LOAN0 = 250000.0
L[HOL].line(START, L[HOL].next_no('90', START), '0800', LOAN0, BAK, 'Beginbalans lening u/g Bakkerij De Voorbeeld B.V.', 10, '90', period=0)
L[BAK].line(START, L[BAK].next_no('90', START), '0700', -LOAN0, HOL, 'Beginbalans lening o/g De Voorbeeld Holding B.V.', 10, '90', period=0)

FEES = {BAK: 12500.0, LOG: 6000.0, RET: 8500.0}
RECHARGE = {BAK: 3000.0, RET: 2200.0}
loan_balance = LOAN0
FINDINGS = []

y, m = START.year, START.month
while (y, m) <= M0:
    mname = f"{MAANDEN[m-1]} {y}"
    last = month_end(y, m)
    ny, nm = add_months(y, m, 1)
    py, pm = add_months(y, m, -1)

    # --- Holding: managementfee op de 1e, doorbelasting per kwartaal op de 5e, verrekend via RC op de 15e
    d1, d15 = date(y, m, 1), date(y, m, 15)
    if d1 <= ASOF:
        fee_invs = {}
        for sub, fee in FEES.items():
            if (y, m) == D3_MONTH and sub == RET:
                inv, incl = sales_invoice(HOL, sub, d1, fee, 0.21, f"Managementfee {mname}", '8100', '4900', buyer_excl=8050.0)
                fee_invs[sub] = [(inv, incl, {inv: money(8050.0 * 1.21)})]
                FINDINGS.append(dict(code='D3', type='amount', omschrijving=f"Managementfee {mname}: Holding factureert 8.500 excl, Retail boekt 8.050 excl"))
            else:
                inv, incl = sales_invoice(HOL, sub, d1, fee, 0.21, f"Managementfee {mname}", '8100', '4900')
                fee_invs[sub] = [(inv, incl, None)]
        if m in (1, 4, 7, 10) and date(y, m, 5) <= ASOF:
            d5 = date(y, m, 5); q = (m - 1) // 3 + 1
            for sub, amt in RECHARGE.items():
                if (y, m) == D7_MONTH and sub == BAK:
                    inv, incl = sales_invoice(HOL, sub, d5, amt, 0.21, f"Doorbelasting verzekeringen en ICT Q{q} {y}", '8200', '4950', buyer_vat_split=False)
                    FINDINGS.append(dict(code='D7', type='vat_not_split', omschrijving=f"Doorbelasting Q{q} {y}: Bakkerij boekt 3.630 incl. btw als kosten, Holding 3.000 omzet"))
                else:
                    inv, incl = sales_invoice(HOL, sub, d5, amt, 0.21, f"Doorbelasting verzekeringen en ICT Q{q} {y}", '8200', '4950')
                fee_invs[sub].append((inv, incl, None))
        if d15 <= ASOF:
            for sub, items in fee_invs.items():
                override = {}
                for _, _, o in items:
                    if o: override.update(o)
                settle_via_rc(sub, HOL, d15, [(i, a) for i, a, _ in items], buyer_amount_override=override or None)

    # --- Bakkerij -> Retail: broodleveringen, weekfacturen, 9% btw
    for day in bread_days:
        d = date(y, m, day)
        if d > ASOF:
            break
        excl = money(rnd.uniform(9000, 13500)); week = d.isocalendar()[1]; desc = f"Broodleveringen week {week}"
        if d == D1_DATE:
            inv, incl = sales_invoice(BAK, RET, d, excl, 0.09, desc, '8000', '7000', book_at_buyer=False)
            FINDINGS.append(dict(code='D1', type='missing_buyer', omschrijving=f"Verkoopfactuur Bakkerij {d:%d-%m-%Y} ontbreekt als inkoopfactuur bij Retail"))
        elif d == D4_DATE:
            inv, incl = sales_invoice(BAK, RET, d, excl, 0.09, desc, '8000', '7000', buyer_duplicate=True)
            FINDINGS.append(dict(code='D4', type='duplicate', omschrijving=f"Inkoopfactuur bij Retail dubbel geboekt ({d:%d-%m} en {d + timedelta(days=2):%d-%m-%Y})"))
        else:
            sales_invoice(BAK, RET, d, excl, 0.09, desc, '8000', '7000')
    if (y, m) == M1:
        inv, incl = sales_invoice(BAK, RET, D9_DATE, -1980.0, 0.09, f"Creditnota retour brood week {D9_DATE.isocalendar()[1]}", '8000', '7000', book_at_buyer=False, credit=True)
        FINDINGS.append(dict(code='D9', type='credit_missing', omschrijving=f"Creditnota Bakkerij {D9_DATE:%d-%m-%Y} niet verwerkt bij Retail"))
    # betaling van de broodfacturen van vorige maand per bank
    prev_invs = [(k, v['amount']) for k, v in L[BAK].recv.items() if v['account'] == RET and v['settled'] is None and (v['date'].year, v['date'].month) == (py, pm)]
    if (y, m) == M0:
        d10 = next((k for k, a in prev_invs if L[BAK].recv[k]['date'] == D10_DATE), None)
        if d10:
            settle_via_rc(RET, BAK, D10_SETTLE, [(d10, L[BAK].recv[d10]['amount'])], seller_books=False)
            prev_invs = [(k, a) for k, a in prev_invs if k != d10]
            FINDINGS.append(dict(code='D10', type='settled_rc_oneside', omschrijving=f"Factuur {D10_DATE:%d-%m-%Y} door Retail via RC verrekend, bij Bakkerij nog open op debiteuren"))
        prev_invs = [(k, a) for k, a in prev_invs if a > 0 and L[BAK].recv[k]['date'] != D1_DATE]
        if prev_invs:
            pay_by_bank(RET, BAK, D5_PAY, prev_invs, seller_books=False)
            FINDINGS.append(dict(code='D5', type='in_transit', omschrijving=f"Batchbetaling Retail {D5_PAY:%d-%m-%Y} nog niet geboekt bij Bakkerij (geld onderweg)", aantal=len(prev_invs)))
    elif date(y, m, 25) <= ASOF and prev_invs:
        pay_by_bank(RET, BAK, date(y, m, 25), [(k, a) for k, a in prev_invs if a > 0])

    # --- Logistiek -> Bakkerij en Retail: maandfactuur op de laatste dag, 21% btw, verrekening via RC op de 25e van de volgende maand
    if last <= ASOF:
        sales_invoice(LOG, BAK, last, money(9500 + rnd.uniform(-600, 600)), 0.21, f"Transport en distributie {mname}", '8000', '4600')
        excl_r = money(14000 + rnd.uniform(-900, 900))
        if (y, m) == D2_MONTH:
            inv, incl = sales_invoice(LOG, RET, last, excl_r, 0.21, f"Transport en distributie {mname}", '8000', '4600', buyer_period=nm)
            FINDINGS.append(dict(code='D2', type='period', omschrijving=f"Transportfactuur Logistiek {last:%d-%m-%Y} bij Retail in periode {nm} geboekt"))
        else:
            sales_invoice(LOG, RET, last, excl_r, 0.21, f"Transport en distributie {mname}", '8000', '4600')
    if (y, m) == M5:
        inv, incl = sales_invoice(LOG, BAK, D11_DATE, 2750.0, 0.21, 'Extra ritten', '8000', '4600')
        L[LOG].recv[inv]['dispute'] = True
        FINDINGS.append(dict(code='D11', type='aged', omschrijving=f"Betwiste factuur Logistiek {D11_DATE:%d-%m-%Y} staat aan beide kanten langer dan 90 dagen open"))
    if (y, m) == M1:
        inv, incl = sales_invoice(LOG, BAK, D6_DATE, 2300.0, 0.21, 'Spoedtransport Zwolle', '8000', '4600', book_at_buyer=False)
        book_purchase(RET, LOG, D6_DATE, 2300.0, 0.21, 'Spoedtransport Zwolle', '4600', inv)
        L[LOG].recv[inv]['dispute'] = True
        FINDINGS.append(dict(code='D6', type='wrong_party', omschrijving=f"Spoedtransport {D6_DATE:%d-%m-%Y} gefactureerd aan Bakkerij, inkoopfactuur geboekt bij Retail"))
    if date(y, m, 25) <= ASOF:
        for sub in (BAK, RET):
            invs = [(k, v['amount']) for k, v in L[LOG].recv.items() if v['account'] == sub and v['settled'] is None
                    and (v['date'].year, v['date'].month) == (py, pm) and not v.get('dispute')]
            if invs:
                settle_via_rc(sub, LOG, date(y, m, 25), invs)

    # --- kwartaal: rente en aflossing lening, RC-afwikkelingen per bank
    if m in (3, 6, 9, 12) and last <= ASOF:
        interest = money(loan_balance * 0.03 / 4); q = (m - 1) // 3 + 1
        me = L[HOL].next_no('90', last)
        L[HOL].line(last, me, '1410', interest, BAK, f"Rente lening u/g Q{q} {y}", 90, '90')
        L[HOL].line(last, me, '9100', -interest, BAK, f"Rente lening u/g Q{q} {y}", 90, '90')
        if (y, m) == D8_QUARTER:
            FINDINGS.append(dict(code='D8', type='rc_onesided', omschrijving=f"Rente Q{q} {y} door Holding op RC geboekt, bij Bakkerij nog niet verwerkt"))
        else:
            mb = L[BAK].next_no('90', last)
            L[BAK].line(last, mb, '9200', interest, HOL, f"Rente lening o/g Q{q} {y}", 90, '90')
            L[BAK].line(last, mb, '1410', -interest, HOL, f"Rente lening o/g Q{q} {y}", 90, '90')
        rep = 12500.0
        bb = L[BAK].next_no('20', last)
        L[BAK].line(last, bb, '0700', rep, HOL, f"Aflossing lening o/g Q{q} {y}", 40, '20')
        L[BAK].line(last, bb, '1100', -rep, None, f"Aflossing lening Holding Q{q} {y}", 40, '20')
        hb = L[HOL].next_no('20', last)
        L[HOL].line(last, hb, '1100', rep, None, f"Aflossing lening Bakkerij Q{q} {y}", 40, '20')
        L[HOL].line(last, hb, '0800', -rep, BAK, f"Aflossing lening u/g Q{q} {y}", 40, '20')
        loan_balance = money(loan_balance - rep)
    if m in (1, 4, 7, 10):
        if date(y, m, 5) <= ASOF:
            for sub in (BAK, RET):
                sweep_rc(sub, LOG, date(y, m, 5))
        if date(y, m, 20) <= ASOF:
            for sub in (BAK, LOG, RET):
                sweep_rc(sub, HOL, date(y, m, 20))
    y, m = ny, nm

FINDINGS.append(dict(code='D12', type='config_reltype', omschrijving='Relatie De Voorbeeld Logistiek B.V. staat bij Retail als type A in plaats van D (divisie)'))

# ---------------------------------------------------------------- response-shapes
_rid = [1790200000000]
def rid(prefix):
    _rid[0] += 1234
    return f"{prefix}_{_rid[0]}_{uuid.uuid5(NS, str(_rid[0])).hex[:6]}"

def read_response(short, service, entity, data, entity_dutch=None):
    ps = 1000 if service == 'Bulk' else 60
    return dict(success=True, _response_id=rid('exec'), administration=dict(division=BY[short]['code'], name=BY[short]['name']),
                operation='GET', entity=entity, entity_dutch=entity_dutch or entity, service=service, data=data, result_count=len(data),
                data_completeness=dict(status='complete', records_returned=len(data), page_size=ps, pages_fetched=max(1, -(-len(data) // ps)), has_more=False, total_available=len(data)))

def analyze_response(short, table, rows):
    return dict(success=True, _response_id=rid('analytics'), division=BY[short]['code'], table=table, physical_table='sync_' + table.lower().replace('/', '_'),
                period='all time', results=dict(rows=rows, total_rows=len(rows), schema=[]), total_matching_records=len(rows), query_info=dict(bytes_processed=len(json.dumps(rows, default=str))))

calls = []
calls.append(dict(tool='list_administrations', params={}, response=dict(
    administrations=[dict(nr=i + 1, account_id=gid('acct', d['code']), provider='exact_online', code=str(d['code']), name=d['name'], country='NL ', cluster_url=None, is_active=True, is_current=(i == 0), analytics=True) for i, d in enumerate(DIVS)],
    total=len(DIVS), active_account_id=gid('acct', DIVS[0]['code']))))
calls.append(dict(tool='read_operation', params=dict(service='Hrm', entity='Divisions', division=BY[HOL]['code'], select='Code,HID,Description,Currency,Country,VATNumber,Main,Customer,CustomerName,Status,StartDate'),
                  response=read_response(HOL, 'Hrm', 'Divisions', [dict(__metadata=dict(uri=f"https://start.exactonline.nl/api/v1/{BY[HOL]['code']}/hrm/Divisions({d['code']})", type='Exact.Web.Api.Models.Division'),
                      Code=d['code'], HID=d['hid'], Description=d['name'], Currency='EUR', Country='NL', VATNumber=d['vat'], Main=d['main'], Customer=gid('customer', 'groep'), CustomerName='De Voorbeeld Groep', Status=0, StartDate=isod(date(2019, 1, 1))) for d in DIVS], 'Administraties')))

for short in BY:
    d = BY[short]; div = d['code']; others = [o for o in BY if o != short]
    accounts = [dict(__metadata=dict(uri=f"https://start.exactonline.nl/api/v1/{div}/crm/Accounts(guid'{rel_id(short, o)}')", type='Exact.Web.Api.Models.Account'),
                     ID=rel_id(short, o), Code=rel_code(o), Name=BY[o]['name'], Type=('A' if (short == RET and o == LOG) else 'D'), Status='C', IsSales=True, IsSupplier=True,
                     VATNumber=BY[o]['vat'], ChamberOfCommerce=BY[o]['kvk'], Country='NL', City='Eindhoven', GLAR=gid('gl', div, '1300'), GLAP=gid('gl', div, '1600'), Division=div, Blocked=False) for o in others]
    calls.append(dict(tool='read_operation', params=dict(service='Crm', entity='Accounts', division=div, filters=dict(VATNumber=[BY[o]['vat'] for o in others]),
                      select='ID,Code,Name,Type,Status,IsSales,IsSupplier,VATNumber,ChamberOfCommerce,Country,City,GLAR,GLAP,Blocked', ignore_context=True), response=read_response(short, 'Crm', 'Accounts', accounts, 'Relaties')))
    gls = [dict(__metadata=dict(uri=f"https://start.exactonline.nl/api/v1/{div}/financial/GLAccounts(guid'{gid('gl', div, g[0])}')", type='Exact.Web.Api.Models.GLAccount'),
                ID=gid('gl', div, g[0]), Code=g[0], Description=g[1], Type=g[2], TypeDescription=TYPE_DESC[g[2]], BalanceType=g[3], BalanceSide=g[4], Matching=g[0] in ('1410', '1420', '1430'), IsBlocked=False, Division=div) for g in GL[short]]
    calls.append(dict(tool='read_operation', params=dict(service='Financial', entity='GLAccounts', division=div, filters=dict(IsBlocked=False), select='ID,Code,Description,Type,TypeDescription,BalanceType,BalanceSide,Matching,IsBlocked', ignore_context=True),
                      response=read_response(short, 'Financial', 'GLAccounts', gls, 'Grootboekrekeningen')))
    maps = [dict(__metadata=dict(uri=f"https://start.exactonline.nl/api/v1/{div}/financial/GLAccountClassificationMappings(guid'{gid('map', div, g[0])}')", type='Exact.Web.Api.Models.GLTaxonomyMapping'),
                 ID=gid('map', div, g[0]), Classification=gid('rgs', g[5]), ClassificationCode=g[5], ClassificationDescription=RGS_DESC[g[5]], Division=div, GLAccount=gid('gl', div, g[0]), GLAccountCode=g[0], GLAccountDescription=g[1],
                 GLSchemeCode='RGS versie 3.5', GLSchemeDescription='Referentie GrootboekSchema versie 3.5', GLSchemeID=gid('scheme', 'rgs35')) for g in GL[short]]
    calls.append(dict(tool='read_operation', params=dict(service='Financial', entity='GLAccountClassificationMappings', division=div, filters=dict(GLSchemeCode='RGS versie 3.5'), ignore_context=True),
                      response=read_response(short, 'Financial', 'GLAccountClassificationMappings', maps)))
    led = L[short]
    ic_accounts = {rel_id(short, o) for o in others}
    rc_codes = [c for c, g in GLMAP[short].items() if g[5][:6] in ('BVorVo', 'BSchSa', 'BFvaVo', 'BLasSa')]
    agg = {}
    for l in led.lines:
        if l['gl_account_code'] in rc_codes:
            k = (l['gl_account_code'], l['financial_year'], l['financial_period']); a = agg.setdefault(k, dict(debit=0.0, credit=0.0, n=0))
            if l['amount_dc'] >= 0: a['debit'] += l['amount_dc']
            else: a['credit'] += -l['amount_dc']
            a['n'] += 1
    rb_rows = [dict(gl_account_code=c, gl_account_description=GLMAP[short][c][1], reporting_year=yy, reporting_period=pp, Saldo=money(a['debit'] - a['credit']), Debet=money(a['debit']), Credit=money(a['credit']), Aantal=a['n']) for (c, yy, pp), a in sorted(agg.items())]
    calls.append(dict(tool='analyze_data', params=dict(division=div, ignore_context=True, query=dict(table='Financial/ReportingBalance',
        filters=[dict(column='ReportingYear', operator='IN', values=[START.year, ASOF.year]), dict(column='GLAccountCode', operator='IN', values=rc_codes)],
        aggregations=[dict(function='SUM', column='Amount', alias='Saldo'), dict(function='SUM', column='AmountDebit', alias='Debet'), dict(function='SUM', column='AmountCredit', alias='Credit'), dict(function='SUM', column='Count', alias='Aantal')],
        groupBy=['GLAccountCode', 'GLAccountDescription', 'ReportingYear', 'ReportingPeriod'], orderBy=[dict(column='ReportingYear', direction='ASC'), dict(column='ReportingPeriod', direction='ASC')], limit=10000)),
        response=analyze_response(short, 'Financial/ReportingBalance', rb_rows)))
    aggw = {}
    for l in led.lines:
        g = GLMAP[short][l['gl_account_code']]
        if g[3] == 'W' and l['account'] in ic_accounts:
            k = (l['financial_year'], l['financial_period'], l['gl_account_code'], l['account']); a = aggw.setdefault(k, dict(sum=0.0, n=0, name=l['account_name'], desc=g[1]))
            a['sum'] += l['amount_dc']; a['n'] += 1
    wv_rows = [dict(financial_year=yy, financial_period=pp, gl_account_code=c, gl_account_description=a['desc'], account=acc, account_name=a['name'], Bedrag=money(a['sum']), Aantal=a['n']) for (yy, pp, c, acc), a in sorted(aggw.items())]
    calls.append(dict(tool='analyze_data', params=dict(division=div, ignore_context=True, query=dict(table='Financial/TransactionLines', joins=[dict(table='Financial/GLAccounts', type='INNER', on=dict(leftColumn='GLAccountCode', rightColumn='Code'))],
        filters=[dict(column='t1.BalanceType', operator='=', value='W'), dict(column='t0.Account', operator='IN', values=sorted(ic_accounts)), dict(column='t0.Type', operator='!=', value=310)],
        aggregations=[dict(function='SUM', column='t0.AmountDC', alias='Bedrag'), dict(function='COUNT', column='t0.ID', alias='Aantal')],
        groupBy=['t0.FinancialYear', 't0.FinancialPeriod', 't0.GLAccountCode', 't0.GLAccountDescription', 't0.Account', 't0.AccountName'], limit=10000)),
        response=analyze_response(short, 'Financial/TransactionLines', wv_rows)))
    det = [dict(id=gid('line', short, n), date=iso(l['date']), financial_year=l['financial_year'], financial_period=l['financial_period'], entry_number=l['entry_number'], invoice_number=l['invoice_number'], your_ref=l['your_ref'], description=l['description'],
                gl_account_code=l['gl_account_code'], gl_account_description=l['gl_account_description'], account=l['account'], account_code=l['account_code'], account_name=l['account_name'], amount_dc=l['amount_dc'], currency='EUR',
                type=l['type'], journal_code=l['journal_code'], journal_description=l['journal_description'], status=l['status'])
           for n, l in enumerate(sorted(led.lines, key=lambda l: (l['date'], l['entry_number']))) if l['financial_year'] == ASOF.year and (l['account'] in ic_accounts or l['gl_account_code'] in rc_codes)]
    calls.append(dict(tool='analyze_data', params=dict(division=div, ignore_context=True, query=dict(table='Financial/TransactionLines',
        select=['ID', 'Date', 'FinancialYear', 'FinancialPeriod', 'EntryNumber', 'InvoiceNumber', 'YourRef', 'Description', 'GLAccountCode', 'GLAccountDescription', 'Account', 'AccountCode', 'AccountName', 'AmountDC', 'Currency', 'Type', 'JournalCode', 'JournalDescription', 'Status'],
        filters=[dict(column='FinancialYear', operator='=', value=ASOF.year)], orderBy=[dict(column='Date', direction='ASC')], limit=10000)),
        note='Live: filter op Account IN groepsrelaties OR GLAccountCode IN RC-rekeningen; hier al toegepast.', response=analyze_response(short, 'Financial/TransactionLines', det)))
    recv = [dict(__metadata=dict(uri=f"https://start.exactonline.nl/api/v1/{div}/bulk/Cashflow/Receivables(guid'{gid('recv', div, inv)}')", type='Exact.Web.Api.Models.Cashflow.Receivable'),
                 ID=gid('recv', div, inv), Account=rel_id(short, r['account']), AccountCode=rel_code(r['account']), AccountName=BY[r['account']]['name'], AmountDC=-r['amount'], AmountFC=-r['amount'], Currency='EUR', Description=r['desc'],
                 DueDate=isod(r['due']), InvoiceDate=isod(r['date']), InvoiceNumber=inv, YourRef=None, Status=(40 if k % 5 == 4 else 20), TransactionAmountDC=r['amount'], GLAccountCode='1300', GLAccountDescription='Debiteuren', EntryNumber=inv, Journal='70', Division=div)
            for k, (inv, r) in enumerate(sorted(led.recv.items())) if r['settled'] is None or r['settled'] > ASOF]
    calls.append(dict(tool='read_operation', params=dict(service='Bulk', entity='Cashflow/Receivables', division=div, filters=dict(Status=[20, 30, 40], Account=sorted(ic_accounts)),
                      select='ID,Account,AccountCode,AccountName,AmountDC,AmountFC,Currency,Description,DueDate,InvoiceDate,InvoiceNumber,YourRef,Status,TransactionAmountDC,GLAccountCode,GLAccountDescription,EntryNumber,Journal', ignore_context=True),
                      response=read_response(short, 'Bulk', 'Cashflow/Receivables', recv, 'Openstaande debiteuren')))
    pay = [dict(__metadata=dict(uri=f"https://start.exactonline.nl/api/v1/{div}/bulk/Cashflow/Payments(guid'{gid('pay', div, pe)}')", type='Exact.Web.Api.Models.Cashflow.Payment'),
                ID=gid('pay', div, pe), Account=rel_id(short, p['account']), AccountCode=rel_code(p['account']), AccountName=BY[p['account']]['name'], AmountDC=p['amount'], AmountFC=p['amount'], Currency='EUR', Description=p['desc'],
                DueDate=isod(p['due']), InvoiceDate=isod(p['date']), InvoiceNumber=pe, YourRef=p['your_ref'], Status=(40 if k % 4 == 3 else 20), TransactionAmountDC=-p['amount'], GLAccountCode='1600', GLAccountDescription='Crediteuren', EntryNumber=pe, Journal='60', PaymentMethod='B', Division=div)
           for k, (pe, p) in enumerate(sorted(led.pay.items())) if p['settled'] is None or p['settled'] > ASOF]
    calls.append(dict(tool='read_operation', params=dict(service='Bulk', entity='Cashflow/Payments', division=div, filters=dict(Status=[20, 30, 40], Account=sorted(ic_accounts)),
                      select='ID,Account,AccountCode,AccountName,AmountDC,AmountFC,Currency,Description,DueDate,InvoiceDate,InvoiceNumber,YourRef,Status,TransactionAmountDC,GLAccountCode,GLAccountDescription,EntryNumber,Journal,PaymentMethod', ignore_context=True),
                      response=read_response(short, 'Bulk', 'Cashflow/Payments', pay, 'Openstaande crediteuren')))
    si = [dict(invoice_id=s['invoice_id'], invoice_number=s['invoice_number'], invoice_date=iso(s['invoice_date']), due_date=iso(s['due_date']), invoice_to=s['invoice_to'], invoice_to_name=s['invoice_to_name'], order_number=None, your_ref=None,
               description=s['description'], amount_dc=s['amount_dc'], vat_amount_dc=s['vat_amount_dc'], currency='EUR', status=50, status_description='Verwerkt', type=s['type'], journal='70', entry_number=s['entry_number'])
          for s in sorted(led.sales, key=lambda s: (s['invoice_date'], s['invoice_number']))]
    calls.append(dict(tool='analyze_data', params=dict(division=div, ignore_context=True, query=dict(table='SalesInvoice/SalesInvoices',
        select=['InvoiceID', 'InvoiceNumber', 'InvoiceDate', 'DueDate', 'InvoiceTo', 'InvoiceToName', 'OrderNumber', 'YourRef', 'Description', 'AmountDC', 'VATAmountDC', 'Currency', 'Status', 'StatusDescription', 'Type', 'Journal', 'EntryNumber'],
        filters=[dict(column='InvoiceTo', operator='IN', values=sorted(ic_accounts)), dict(column='InvoiceDate', operator='>=', value=START.isoformat())], orderBy=[dict(column='InvoiceDate', direction='ASC')], limit=10000)),
        response=analyze_response(short, 'SalesInvoice/SalesInvoices', si)))
    pi = [dict(id=p['id'], entry_number=p['entry_number'], invoice_date=iso(p['invoice_date']), due_date=iso(p['due_date']), supplier=p['supplier'], supplier_name=p['supplier_name'], your_ref=p['your_ref'], description=p['description'],
               amount=p['amount_dc'], vat_amount=p['vat_amount'], currency='EUR', status=50, type=p['type'], journal='60', financial_year=p['financial_year'], financial_period=p['financial_period'], modified=iso(p['modified']))
          for p in sorted(led.purch, key=lambda p: (p['invoice_date'], p['entry_number']))]
    calls.append(dict(tool='analyze_data', params=dict(division=div, ignore_context=True, query=dict(table='Purchase/PurchaseInvoices',
        select=['ID', 'EntryNumber', 'InvoiceDate', 'DueDate', 'Supplier', 'Description', 'YourRef', 'Amount', 'VATAmount', 'Currency', 'Status', 'Type', 'Journal', 'FinancialYear', 'FinancialPeriod', 'Modified'],
        joins=[dict(table='CRM/Accounts', type='LEFT', on=dict(leftColumn='Supplier', rightColumn='ID'), select=['Name'])],
        filters=[dict(column='t0.Supplier', operator='IN', values=sorted(ic_accounts)), dict(column='t0.InvoiceDate', operator='>=', value=START.isoformat())], orderBy=[dict(column='t0.InvoiceDate', direction='ASC')], limit=10000)),
        response=analyze_response(short, 'Purchase/PurchaseInvoices', pi)))

os.makedirs(WORK, exist_ok=True)
fixture = dict(meta=dict(fixture=True, title='Intercompany Cockpit Demo', group='De Voorbeeld Groep', asof=ASOF.isoformat(), generated=ASOF.isoformat(),
                         note='Fictieve demogegevens, deterministisch gegenereerd. Nooit klantdata.', findings=FINDINGS), calls=calls)
out = json.dumps(fixture, ensure_ascii=False, default=str)
open(os.path.join(WORK, 'dashboard_calls.json'), 'w', encoding='utf-8').write(out)
json.dump(dict(demo=True, title='Intercompany Cockpit Demo', group='De Voorbeeld Groep', asof=ASOF.isoformat(), source='exact',
               administrations=[dict(division=d['code'], name=d['name']) for d in DIVS]), open(os.path.join(WORK, 'admins.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(f"fixture: {os.path.join(WORK, 'dashboard_calls.json')} ({len(out)/1024:.0f} kB, {len(calls)} aanroepen, peildatum {ASOF.isoformat()})")
for s in BY:
    led = L[s]
    print(f"  {s:10s} regels {len(led.lines):5d}  verkoop {len(led.sales):3d}  inkoop {len(led.purch):3d}  open deb {sum(1 for r in led.recv.values() if r['settled'] is None):3d}  open cred {sum(1 for p in led.pay.values() if p['settled'] is None):3d}")
print('Ingebouwde verschillen:')
for f in FINDINGS:
    print(' ', f['code'], f['type'].ljust(20), f['omschrijving'])
