#!/usr/bin/env python3
"""Debiteurenbeheer Cockpit - analyse.

Leest admins.json en data/<prefix>_*.json (exports uit Exact AI Connect) en schrijft
dashboard_data.json voor de template. Werkt generiek: geen vaste grootboeknummers,
classificatie op velden van Cashflow/Receivables (Status, DueDate, EndDate) en CRM.

Gebruik: python3 scripts/analyse.py <werkmap> [--asof JJJJ-MM-DD]
"""
import json, sys, os, statistics, collections, datetime as dt

WORK = sys.argv[1] if len(sys.argv) > 1 else '.'
ASOF = None
if '--asof' in sys.argv:
    ASOF = dt.date.fromisoformat(sys.argv[sys.argv.index('--asof') + 1])
TODAY = ASOF or dt.date.today()
DAY = dt.timedelta(days=1)

# ---------- helpers ----------
def fnum(x):
    try:
        return float(x) if x not in (None, '') else 0.0
    except Exception:
        return 0.0

def pdate(s):
    if not s:
        return None
    try:
        return dt.date.fromisoformat(str(s)[:10])
    except Exception:
        return None

def load_jsonl(path):
    if not os.path.exists(path):
        return []
    txt = open(path, encoding='utf-8').read().strip()
    if not txt:
        return []
    if txt[0] == '[':
        return json.loads(txt)
    out = []
    for line in txt.splitlines():
        line = line.strip()
        if line:
            out.append(json.loads(line))
    return out

def load_json(path, default):
    if not os.path.exists(path):
        return default
    return json.load(open(path, encoding='utf-8'))

def r2(x):
    return round(x + 0.0, 2)

def month_end(y, m):
    if m == 12:
        return dt.date(y, 12, 31)
    return dt.date(y, m + 1, 1) - DAY

def month_label(y, m):
    return ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'][m - 1] + ' ' + str(y)[2:]

def median(xs):
    return statistics.median(xs) if xs else None

def bucket_of(days_over):
    if days_over <= 0:
        return 0
    if days_over <= 30:
        return 1
    if days_over <= 60:
        return 2
    if days_over <= 90:
        return 3
    return 4

BUCKET_LABELS = ['Niet vervallen', '1 tot 30 dagen', '31 tot 60 dagen', '61 tot 90 dagen', 'Meer dan 90 dagen']

def stage_of(max_over):
    if max_over <= 0:
        return {'n': 0, 'key': 'wacht', 'label': 'Nog niet vervallen', 'short': 'Afwachten'}
    if max_over <= 14:
        return {'n': 1, 'key': 'h1', 'label': 'Eerste herinnering', 'short': '1e herinnering'}
    if max_over <= 30:
        return {'n': 2, 'key': 'h2', 'label': 'Tweede herinnering', 'short': '2e herinnering'}
    if max_over <= 60:
        return {'n': 3, 'key': 'aanm', 'label': 'Aanmaning', 'short': 'Aanmaning'}
    if max_over <= 90:
        return {'n': 4, 'key': 'ingebr', 'label': 'Ingebrekestelling', 'short': 'Ingebrekestelling'}
    return {'n': 5, 'key': 'incasso', 'label': 'Overdracht incasso', 'short': 'Incasso'}

# ---------- juridische parameters (NL) ----------
LEGAL = {
    'handelsrente': [  # art. 6:119a BW, per halfjaar
        {'from': '2024-01-01', 'pct': 12.5}, {'from': '2024-07-01', 'pct': 12.25},
        {'from': '2025-01-01', 'pct': 11.15}, {'from': '2025-07-01', 'pct': 10.15}, {'from': '2026-07-01', 'pct': 10.4},
    ],
    'wettelijke_rente': [  # art. 6:119 BW (consumenten)
        {'from': '2024-01-01', 'pct': 7.0}, {'from': '2025-01-01', 'pct': 6.0}, {'from': '2026-01-01', 'pct': 4.0},
    ],
    'staffel': [  # Besluit vergoeding voor buitengerechtelijke incassokosten
        {'tot': 2500, 'pct': 15}, {'tot': 5000, 'pct': 10}, {'tot': 10000, 'pct': 5}, {'tot': 200000, 'pct': 1}, {'tot': None, 'pct': 0.5},
    ],
    'staffel_min': 40, 'staffel_max': 6775,
    'wik_zin': 'binnen veertien dagen vanaf de dag nadat deze brief bij u is bezorgd',
    'betaaltermijn_grootbedrijf_max': 30,
    'toelichting': 'Rentepercentages en staffel zoals bekend op de peildatum; controleer bij gebruik in een formele brief altijd het actuele tarief op rijksoverheid.nl.',
}

# Cashflow/Receivables, Status: 20 en 30 = open, 40 = verwerkt in een incasso-opdracht maar nog niet ontvangen
# (dus nog open), 50 = afgeletterd. Alleen 50 telt als betaald.
OPEN = (20, 30, 40)
COLLECTING = 40
PAID = 50

# ---------- hoofdroutine per administratie ----------
def analyse_admin(adm):
    p = adm['prefix']
    D = lambda name: os.path.join(WORK, 'data', f'{p}_{name}.json')
    recv = load_jsonl(D('recv'))
    accounts = load_jsonl(D('accounts'))
    contacts = load_jsonl(D('contacts'))
    rev_rel = load_jsonl(D('rev_rel'))
    loose = load_jsonl(D('unmatched'))
    unmatched_checked = os.path.exists(D('unmatched'))
    # regels zonder factuurnummer: negatief = ontvangen geld dat nog niet is gekoppeld, positief = losse vordering
    # (meestal een gestorneerde incasso of een correctieboeking); die moet de klant juist nog betalen
    unmatched = [u for u in loose if fnum(u.get('amount')) < 0]
    claims = [u for u in loose if fnum(u.get('amount')) > 0]
    meta = load_json(D('meta'), {})
    exact_aging = load_jsonl(D('exact_aging_list'))
    warnings = []

    acc_by_id = {a['id']: a for a in accounts}
    con_by_acc = collections.defaultdict(list)
    for c in contacts:
        con_by_acc[c.get('account')].append(c)

    # normaliseer receivables
    inv = []   # facturen (open en betaald)
    for r in recv:
        amt_open = -fnum(r.get('amount_dc'))          # open bedrag (positief = te ontvangen)
        orig = fnum(r.get('transaction_amount_dc'))    # oorspronkelijk factuurbedrag
        if orig == 0 and amt_open != 0:
            orig = amt_open
        status = int(r.get('status') or 0)
        d_inv, d_due, d_end = pdate(r.get('invoice_date')), pdate(r.get('due_date')), pdate(r.get('end_date'))
        if not d_inv:
            continue
        if not d_due:
            d_due = d_inv
        rec = {
            'id': r.get('id'), 'account': r.get('account'), 'name': (r.get('account_name') or 'Onbekend').strip(),
            'code': (r.get('account_code') or '').strip(), 'number': r.get('invoice_number'), 'entry': r.get('entry_number'),
            'date': d_inv, 'due': d_due, 'end': d_end, 'status': status, 'open': amt_open, 'orig': orig,
            'desc': (r.get('description') or '').strip(), 'pdays': int(r.get('payment_days') or 0), 'method': r.get('payment_method') or 'B',
            'journal': r.get('journal'), 'currency': r.get('currency') or 'EUR', 'reversal': bool(r.get('transaction_is_reversal')),
            'ttype': r.get('transaction_type'),
        }
        inv.append(rec)

    open_inv = [i for i in inv if i['status'] in OPEN and abs(i['open']) > 0.004]
    open_ids = {id(i) for i in open_inv}
    paid_inv = [i for i in inv if i['status'] == PAID and i['end'] and i['orig'] > 0 and i['ttype'] in (20, None)]

    # massale afletterdagen (opschoning) herkennen: een dag met >= 25 facturen en >= 40% van alle
    # afgeletterde facturen, of mediane vertraging > 45 dagen op zo'n dag. Die dagen tellen niet als betaalgedrag.
    by_end = collections.defaultdict(list)
    for i in paid_inv:
        by_end[i['end']].append(i)
    bulk_days = set()
    for d, lst in by_end.items():
        share = len(lst) / max(1, len(paid_inv))
        med_late = median([(i['end'] - i['due']).days for i in lst]) or 0
        if len(lst) >= 25 and (share >= 0.4 or med_late > 45):
            bulk_days.add(d)
    behav_inv = [i for i in paid_inv if i['end'] not in bulk_days]
    bulk_note = None
    if bulk_days:
        n_bulk = sum(len(by_end[d]) for d in bulk_days)
        bulk_note = {
            'days': [d.isoformat() for d in sorted(bulk_days)], 'n': n_bulk,
            'text': f"{n_bulk} facturen zijn op {', '.join(d.strftime('%d-%m-%Y') for d in sorted(bulk_days))} in één keer afgeletterd (opschoning of massale bankmatch). Die dag telt niet mee in het betaalgedrag; de facturen tellen wel mee in gefactureerd en ontvangen.",
        }

    # ---------- per factuur: ouderdom ----------
    for i in open_inv:
        i['days_over'] = (TODAY - i['due']).days
        i['age'] = (TODAY - i['date']).days
        i['credit'] = i['open'] < 0
        i['collecting'] = i['status'] == COLLECTING and not i['credit']   # loopt al via incasso: niet aanmanen
        i['bucket'] = 0 if i['credit'] else bucket_of(i['days_over'])
    for i in paid_inv:
        i['days_late'] = (i['end'] - i['due']).days
        i['ttp'] = (i['end'] - i['date']).days

    # ---------- portfolio betaalgedrag ----------
    port_late = [i['days_late'] for i in behav_inv]
    port_median_late = median(port_late) if len(port_late) >= 3 else 0
    port_ontime = (sum(1 for x in port_late if x <= 0) / len(port_late) * 100) if port_late else None
    late_only = [x for x in port_late if x > 0]
    port_dbt = (sum(late_only) / len(late_only)) if late_only else 0

    # ---------- per debiteur ----------
    cust = {}
    def get_c(acc_id, name, code):
        if acc_id not in cust:
            a = acc_by_id.get(acc_id, {})
            cons = con_by_acc.get(acc_id, [])
            main = next((c for c in cons if c.get('is_main_contact')), cons[0] if cons else None)
            email = (a.get('email') or '').strip() or ((main or {}).get('email') or '').strip()
            cust[acc_id] = {
                'id': acc_id, 'code': (a.get('code') or code or '').strip(), 'name': (a.get('name') or name).strip(),
                'email': email, 'email_source': 'relatie' if (a.get('email') or '').strip() else ('contactpersoon' if email else ''),
                'phone': (a.get('phone') or '').strip() or ((main or {}).get('phone') or (main or {}).get('mobile') or ''),
                'city': (a.get('city') or '').strip(), 'country': (a.get('country') or '').strip(),
                'address': ', '.join(x for x in [(a.get('address_line1') or '').strip(), ' '.join(y for y in [(a.get('postcode') or '').strip(), (a.get('city') or '').strip()] if y)] if x),
                'vat': (a.get('vat_number') or '').strip(), 'website': (a.get('website') or '').strip(),
                'blocked': bool(a.get('blocked')), 'credit_limit': fnum(a.get('credit_line_sales')),
                'payment_condition': (a.get('payment_condition_sales_description') or a.get('payment_condition_sales') or '').strip(),
                'language': (a.get('language') or '').strip(), 'customer_since': (a.get('customer_since') or a.get('start_date') or '')[:10],
                'remarks': (a.get('remarks') or '').strip(),
                'contact': ({'name': (main.get('full_name') or ' '.join(x for x in [main.get('first_name'), main.get('last_name')] if x)).strip(),
                             'first': (main.get('first_name') or '').strip(), 'last': (main.get('last_name') or '').strip(), 'email': (main.get('email') or '').strip(),
                             'phone': (main.get('phone') or main.get('mobile') or '').strip(), 'job': (main.get('job_title_description') or '').strip(),
                             'gender': main.get('gender') or ''} if main else None),
                'invoices': [], 'history': [], 'receipts': [], 'claims': [],
            }
        return cust[acc_id]

    for i in open_inv:
        get_c(i['account'], i['name'], i['code'])['invoices'].append(i)
    for i in paid_inv:
        get_c(i['account'], i['name'], i['code'])['history'].append(i)
    for u in unmatched:
        c = get_c(u.get('account'), u.get('account_name') or 'Onbekend', u.get('account_code') or '')
        c['receipts'].append({'date': (u.get('date') or '')[:10], 'amount': r2(-fnum(u.get('amount'))), 'description': u.get('description') or '',
                              'entry': u.get('entry_number'), 'journal': u.get('journal_description') or u.get('journal') or ''})

    for u in claims:
        c = get_c(u.get('account'), u.get('account_name') or 'Onbekend', u.get('account_code') or '')
        c['claims'].append({'date': (u.get('date') or '')[:10], 'amount': r2(fnum(u.get('amount'))), 'description': u.get('description') or '',
                            'entry': u.get('entry_number'), 'journal': u.get('journal_description') or u.get('journal') or ''})

    # omzet per relatie (uit grootboek, type 110)
    rev_by_acc = collections.defaultdict(lambda: collections.defaultdict(float))
    for r in rev_rel:
        y = int(r.get('financial_year') or 0)
        rev_by_acc[r.get('account')][y] += fnum(r.get('omzet'))
    rev_total_by_year = collections.defaultdict(float)
    for acc_id, ys in rev_by_acc.items():
        for y, v in ys.items():
            rev_total_by_year[y] += v

    # betaalprofiel per debiteur
    def profile_for(c):
        hist = [h for h in c['history'] if h['end'] not in bulk_days]
        n = len(hist)
        lates = [h['days_late'] for h in hist]
        cur_max_over = max([i['days_over'] for i in c['invoices'] if i['open'] > 0 and not i['collecting']] or [0])
        if n == 0:
            key, label, conf = 'onbekend', 'Geen betaalhistorie', 'geen'
            med_late = None; pct_late = None; med_ttp = None; trend = None
        else:
            med_late = median(lates)
            pct_late = sum(1 for x in lates if x > 0) / n * 100
            med_ttp = median([h['ttp'] for h in hist])
            if med_late <= 3 and pct_late < 34:
                key, label = 'goed', 'Betaalt op tijd'
            elif med_late > 15 or (pct_late > 66 and med_late > 7):
                key, label = 'slecht', 'Betaalt structureel laat'
            else:
                key, label = 'gemiddeld', 'Betaalt wisselend'
            conf = 'hoog' if n >= 6 else ('redelijk' if n >= 3 else 'laag')
            # trend: laatste 3 vs eerdere
            hs = sorted(hist, key=lambda h: h['end'])
            trend = None
            if n >= 4:
                recent = statistics.mean([h['days_late'] for h in hs[-3:]])
                earlier = statistics.mean([h['days_late'] for h in hs[:-3]])
                trend = 'verslechtert' if recent - earlier >= 7 else ('verbetert' if earlier - recent >= 7 else 'stabiel')
        # huidig gedrag telt mee: met posten > 30 dagen vervallen ben je nooit 'goed'
        if key == 'goed' and cur_max_over > 30:
            key, label = 'gemiddeld', 'Betaalt wisselend (nu vervallen posten)'
        if key == 'onbekend' and cur_max_over > 60:
            key, label = 'slecht', 'Geen historie, wel langdurig vervallen'
        return {'key': key, 'label': label, 'n_paid': n, 'median_late': med_late, 'pct_late': r2(pct_late) if pct_late is not None else None,
                'median_ttp': med_ttp, 'trend': trend, 'conf': conf, 'avg_late': (r2(statistics.mean(lates)) if lates else None)}

    def predict(inv_rec, prof):
        """Voorspelde betaaldatum: vervaldatum + mediane overschrijding van de klant (of portefeuille)."""
        if inv_rec['collecting']:
            return max(inv_rec['due'], TODAY) + dt.timedelta(days=3), 'incasso', 'normaal'
        use_cust = prof['median_late'] is not None and prof['n_paid'] >= 2
        base_late = prof['median_late'] if use_cust else port_median_late
        base_late = max(0, base_late or 0)
        basis = 'klant' if use_cust else 'portefeuille'
        certainty = 'normaal'
        if base_late > 60:
            # structureel zeer laat: geen betrouwbare datum te geven
            if inv_rec['days_over'] > 0:
                return None, 'structureel laat', 'onzeker'
            base_late = 60; certainty = 'laag'
        pred = inv_rec['due'] + dt.timedelta(days=int(round(base_late)))
        if pred < TODAY:  # al over de voorspelling heen
            over = (TODAY - pred).days
            if inv_rec['days_over'] > 60:
                pred = None; certainty = 'onzeker'; basis = 'vervallen'
            else:
                pred = TODAY + dt.timedelta(days=min(21, 7 + over // 7 * 7)); certainty = 'vertraagd'; basis = 'opvolging'
        return pred, basis, certainty

    customers = []
    for acc_id, c in cust.items():
        c['profile'] = profile_for(c)
        invs = sorted(c['invoices'], key=lambda i: i['due'])
        buckets = [0.0] * 5
        for i in invs:
            buckets[i['bucket']] += i['open']
        c['open'] = r2(sum(i['open'] for i in invs))
        c['overdue'] = r2(sum(i['open'] for i in invs if i['days_over'] > 0 and i['open'] > 0))
        c['not_due'] = r2(c['open'] - c['overdue'])
        c['in_collection'] = r2(sum(i['open'] for i in invs if i['collecting']))
        # chase = vervallen en niet al onderweg via incasso; alleen dit deel stuurt fase, prioriteit en herinneringen
        c['chase'] = r2(sum(i['open'] for i in invs if i['days_over'] > 0 and i['open'] > 0 and not i['collecting']))
        c['buckets'] = [r2(b) for b in buckets]
        c['max_over'] = max([i['days_over'] for i in invs if i['open'] > 0 and not i['collecting']] or [0])
        c['n_open'] = len(invs)
        c['n_overdue'] = sum(1 for i in invs if i['days_over'] > 0 and i['open'] > 0)
        wsum = sum(i['open'] * i['days_over'] for i in invs if i['days_over'] > 0 and i['open'] > 0)
        c['weighted_age'] = r2(wsum / c['overdue']) if c['overdue'] else 0
        c['stage'] = stage_of(c['max_over'])
        c['receipts_total'] = r2(sum(x['amount'] for x in c['receipts']))
        c['claims_total'] = r2(sum(x['amount'] for x in c['claims']))
        c['net_exact'] = r2(c['open'] - c['receipts_total'] + c['claims_total'])
        c['revenue_ytd'] = r2(rev_by_acc.get(acc_id, {}).get(TODAY.year, 0.0))
        c['revenue_prev'] = r2(rev_by_acc.get(acc_id, {}).get(TODAY.year - 1, 0.0))
        c['revenue_share'] = r2(c['revenue_ytd'] / rev_total_by_year[TODAY.year] * 100) if rev_total_by_year.get(TODAY.year) else 0
        c['last_invoice_date'] = max([i['date'] for i in invs + c['history']] or [None])
        c['last_payment_date'] = max([h['end'] for h in c['history']] or [None])
        c['credit_used_pct'] = r2(c['open'] / c['credit_limit'] * 100) if c['credit_limit'] else None
        # voorspelling per factuur
        exp30 = 0.0
        for i in invs:
            if i['credit']:
                i['pred'] = None; i['pred_basis'] = 'creditnota'; i['pred_cert'] = 'credit'
                continue
            pred, basis, cert = predict(i, c['profile'])
            i['pred'] = pred; i['pred_basis'] = basis; i['pred_cert'] = cert
            if pred and pred <= TODAY + dt.timedelta(days=30):
                exp30 += i['open']
        c['expected_30'] = r2(exp30)
        # patroon: betaaldag van de maand / weekdag (alleen echte betalingen)
        hist = [h for h in c['history'] if h['end'] not in bulk_days]
        dows = collections.Counter(h['end'].weekday() for h in hist)
        c['pattern'] = {'dow': [dows.get(k, 0) for k in range(7)], 'n': len(hist),
                        'dom_median': median([h['end'].day for h in hist]) if len(hist) >= 3 else None}
        # prioriteit: vervallen bedrag x ouderdom x risico
        pf = {'slecht': 1.3, 'gemiddeld': 1.0, 'goed': 0.8, 'onbekend': 1.0}[c['profile']['key']]
        prio = c['chase'] * (1 + c['max_over'] / 30.0) * pf
        if c['blocked']:
            prio *= 1.1
        due_soon = sum(i['open'] for i in invs if 0 >= i['days_over'] >= -7 and not i['collecting'])
        prio += due_soon * 0.2
        c['priority'] = r2(prio)
        # volgende actie (voorstel)
        st = c['stage']
        if c['receipts_total'] > 0 and c['chase'] > 0 and c['receipts_total'] >= c['chase'] * 0.9:
            c['next_action'] = 'Eerst afletteren: er staat ontvangen geld zonder factuur'
        elif c['claims_total'] > 0:
            c['next_action'] = f"Storno of losse vordering van {eur(c['claims_total'])}: zoek de reden uit en spreek een nieuwe betaling af"
        elif st['n'] == 0:
            soon = [i for i in invs if -7 <= i['days_over'] <= 0 and i['open'] > 0 and not i['collecting']]
            c['next_action'] = f"Vervalt binnen een week: {len(soon)} factuur{'en' if len(soon) != 1 else ''}, klaarzetten voor herinnering" if soon else ('Loopt via een incasso-opdracht: wacht de incasso af, geen herinnering sturen' if c['in_collection'] > 0 else 'Geen actie nodig')
        elif st['n'] == 1:
            c['next_action'] = 'Vriendelijke herinnering sturen' + (' (geen e-mailadres bekend, bel of check adres)' if not c['email'] else '')
        elif st['n'] == 2:
            c['next_action'] = 'Tweede herinnering sturen en beltaak plannen'
        elif st['n'] == 3:
            c['next_action'] = 'Aanmaning met termijn en rente-aanzegging, telefonisch contact'
        elif st['n'] == 4:
            c['next_action'] = 'Ingebrekestelling versturen, incassotraject voorbereiden'
        else:
            c['next_action'] = 'Overdragen aan incasso of betalingsregeling treffen'
        customers.append(c)

    customers.sort(key=lambda c: (-c['priority'], -c['open']))
    for rank, c in enumerate(customers, 1):
        c['rank'] = rank

    # ---------- totalen ----------
    open_total = r2(sum(i['open'] for i in open_inv))
    overdue_inv = [i for i in open_inv if i['days_over'] > 0 and i['open'] > 0]
    overdue_total = r2(sum(i['open'] for i in overdue_inv))
    not_due_total = r2(open_total - overdue_total)
    buckets_total = [0.0] * 5
    bucket_counts = [0] * 5
    for i in open_inv:
        buckets_total[i['bucket']] += i['open']; bucket_counts[i['bucket']] += 1
    aging = [{'key': k, 'label': BUCKET_LABELS[k], 'amount': r2(buckets_total[k]), 'count': bucket_counts[k],
              'pct': r2(buckets_total[k] / open_total * 100) if open_total else 0} for k in range(5)]
    wsum = sum(i['open'] * i['days_over'] for i in overdue_inv)
    weighted_age = r2(wsum / overdue_total) if overdue_total else 0

    # gefactureerd per maand (bruto, uit receivables) en ontvangen per maand (op afletterdatum)
    inv_month = collections.defaultdict(float); inv_cnt = collections.Counter()
    rec_month = collections.defaultdict(float)
    rec_bulk_month = collections.defaultdict(float)
    open_from_month = collections.defaultdict(float)
    for i in inv:
        if i['orig'] > 0 and i['ttype'] in (20, None):
            k = (i['date'].year, i['date'].month)
            inv_month[k] += i['orig']; inv_cnt[k] += 1
            if id(i) in open_ids:
                open_from_month[k] += i['open']
    for i in paid_inv:
        k = (i['end'].year, i['end'].month)
        rec_month[k] += i['orig']
        if i['end'] in bulk_days:
            rec_bulk_month[k] += i['orig']
    for i in open_inv:  # deelbetalingen op open facturen
        if i['orig'] > i['open'] + 0.01:
            rec_month[(i['date'].year, i['date'].month)] += (i['orig'] - i['open'])

    # omzet per maand uit grootboek (meta) als referentie
    revenue_month = {(int(r['year']), int(r['period'])): fnum(r['omzet']) for r in meta.get('revenue_month', [])}

    # maandreeks: 13 maanden t/m huidige maand
    months = []
    y, m = TODAY.year, TODAY.month
    for k in range(12, -1, -1):
        mm = m - k; yy = y
        while mm <= 0:
            mm += 12; yy -= 1
        months.append((yy, mm))

    def ar_at(date_end):
        """Bruto openstaande facturen per datum: factuurdatum <= datum en (open of afgeletterd na datum)."""
        tot = 0.0
        for i in inv:
            if i['orig'] <= 0 or i['ttype'] not in (20, None) or i['date'] > date_end:
                continue
            if i['status'] in OPEN:
                tot += i['open'] if date_end >= TODAY else i['orig']
            elif i['end'] and i['end'] > date_end:
                tot += i['orig']
        return tot

    def trailing(dct, yy, mm, n=3):
        tot = 0.0; days = 0
        for k in range(n):
            m2 = mm - k; y2 = yy
            while m2 <= 0:
                m2 += 12; y2 -= 1
            tot += dct.get((y2, m2), 0.0)
            days += month_end(y2, m2).day
        return tot, days

    first_inv_date = min([i['date'] for i in inv] or [TODAY])

    def countback(ar, ref_date, sales_by_month):
        """DSO volgens de countback-methode: tel terug door de gefactureerde maanden tot het saldo op is."""
        if ar <= 0:
            return 0.0
        rest = ar; days = 0.0; yy, mm = ref_date.year, ref_date.month
        for k in range(24):
            me = month_end(yy, mm)
            d_in_month = ref_date.day if (yy, mm) == (ref_date.year, ref_date.month) else me.day
            sales = sales_by_month.get((yy, mm), 0.0)
            if sales <= 0:
                days += d_in_month
            elif rest > sales:
                days += d_in_month; rest -= sales
            else:
                days += rest / sales * d_in_month; rest = 0
                break
            mm -= 1
            if mm == 0:
                mm = 12; yy -= 1
            if dt.date(yy, mm, 1) < first_inv_date.replace(day=1):
                break
        return r2(days)

    def bulk_open_at(date_end):
        """Bedrag aan later massaal afgeletterde facturen dat op deze datum nog open stond (vertekent het saldo)."""
        return sum(i['orig'] for i in paid_inv if i['end'] in bulk_days and i['date'] <= date_end < i['end'])

    from_date = pdate(adm.get('from_date'))
    dso_trend = []
    for (yy, mm) in months:
        me = month_end(yy, mm)
        if me < first_inv_date or (from_date and me < from_date):
            continue
        ref = min(me, TODAY)
        ar = ar_at(ref)
        ar_bulk = bulk_open_at(ref)
        dso = countback(ar, ref, inv_month)
        dso_rev = countback(ar, ref, revenue_month) if revenue_month else None
        few_months = (ref - first_inv_date).days < 60
        dso_trend.append({'year': yy, 'month': mm, 'label': month_label(yy, mm), 'ar': r2(ar), 'ar_bulk': r2(ar_bulk),
                          'dso': dso, 'dso_rev': dso_rev, 'distorted': bool(ar_bulk > ar * 0.25) or few_months, 'partial': me > TODAY})
    dso_now = countback(open_total, TODAY, inv_month)
    bpdso = countback(not_due_total, TODAY, inv_month)
    add = r2(dso_now - bpdso) if (dso_now is not None and bpdso is not None) else None
    dso_rev_now = countback(open_total, TODAY, revenue_month) if revenue_month else None
    prev = [x for x in dso_trend if not x['partial'] and (x['year'], x['month']) != (TODAY.year, TODAY.month)]
    dso_prev = prev[-1]['dso'] if prev else None
    dso_prev_distorted = prev[-1]['distorted'] if prev else False
    sales3_now, days3_now = 0.0, 0
    for k in range(1, 4):
        m2 = TODAY.month - k; y2 = TODAY.year
        while m2 <= 0:
            m2 += 12; y2 -= 1
        sales3_now += inv_month.get((y2, m2), 0.0); days3_now += month_end(y2, m2).day

    # CEI dit jaar: (begin AR + gefactureerd - eind AR totaal) / (begin AR + gefactureerd - eind AR niet vervallen)
    y0 = dt.date(TODAY.year, 1, 1) - DAY
    begin_ar = ar_at(y0)
    sales_ytd = sum(v for (yy, mm), v in inv_month.items() if yy == TODAY.year)
    cei_num = begin_ar + sales_ytd - open_total
    cei_den = begin_ar + sales_ytd - not_due_total
    cei = r2(cei_num / cei_den * 100) if cei_den > 0 else None

    # cohort-reeks
    cohort = []
    for (yy, mm) in months:
        if from_date and month_end(yy, mm) < from_date:
            continue
        cohort.append({'label': month_label(yy, mm), 'year': yy, 'month': mm,
                       'invoiced': r2(inv_month.get((yy, mm), 0.0)), 'n_invoices': inv_cnt.get((yy, mm), 0),
                       'received': r2(rec_month.get((yy, mm), 0.0)), 'received_bulk': r2(rec_bulk_month.get((yy, mm), 0.0)),
                       'still_open': r2(open_from_month.get((yy, mm), 0.0)),
                       'revenue_gl': r2(revenue_month.get((yy, mm), 0.0))})

    # weekforecast (8 weken vanaf maandag van deze week)
    monday = TODAY - dt.timedelta(days=TODAY.weekday())
    weeks = []
    for w in range(8):
        s = monday + dt.timedelta(days=7 * w); e = s + dt.timedelta(days=6)
        weeks.append({'start': s, 'end': e, 'label': f"wk {s.isocalendar()[1]}", 'sub': f"{s.day}/{s.month}",
                      'on_time': 0.0, 'delayed': 0.0, 'catchup': 0.0, 'n': 0})
    later = {'label': 'later', 'sub': 'na 8 wk', 'on_time': 0.0, 'delayed': 0.0, 'catchup': 0.0, 'n': 0}
    uncertain = {'label': 'onzeker', 'sub': '> 60 dgn vervallen', 'amount': 0.0, 'n': 0}
    exp7 = exp30 = exp60 = 0.0
    for i in open_inv:
        if i['credit']:
            continue
        pred = i['pred']
        if pred is None:
            uncertain['amount'] += i['open']; uncertain['n'] += 1
            continue
        cat = 'on_time' if (i['collecting'] or (i['pred_cert'] == 'normaal' and pred == i['due'])) else ('delayed' if i['pred_cert'] == 'normaal' else 'catchup')
        if pred <= TODAY + dt.timedelta(days=7): exp7 += i['open']
        if pred <= TODAY + dt.timedelta(days=30): exp30 += i['open']
        if pred <= TODAY + dt.timedelta(days=60): exp60 += i['open']
        placed = False
        for wk in weeks:
            if wk['start'] <= pred <= wk['end']:
                wk[cat] += i['open']; wk['n'] += 1; placed = True; break
        if not placed:
            later[cat] += i['open']; later['n'] += 1
    for wk in weeks + [later]:
        for k in ('on_time', 'delayed', 'catchup'):
            wk[k] = r2(wk[k])
        wk.pop('start', None); wk.pop('end', None)
    uncertain['amount'] = r2(uncertain['amount'])

    # concentratie
    by_open = sorted(customers, key=lambda c: -c['open'])
    conc = []
    cum = 0.0
    for c in by_open[:10]:
        if c['open'] <= 0:
            continue
        cum += c['open']
        conc.append({'id': c['id'], 'name': c['name'], 'open': c['open'], 'share': r2(c['open'] / open_total * 100) if open_total else 0,
                     'cum_share': r2(cum / open_total * 100) if open_total else 0})
    other = open_total - cum
    top5_share = r2(sum(c['open'] for c in by_open[:5]) / open_total * 100) if open_total else 0
    top1 = by_open[0] if by_open else None

    # profielverdeling
    prof_dist = {}
    for key in ('goed', 'gemiddeld', 'slecht', 'onbekend'):
        cs = [c for c in customers if c['profile']['key'] == key and c['open'] > 0]
        prof_dist[key] = {'n': len(cs), 'open': r2(sum(c['open'] for c in cs)), 'overdue': r2(sum(c['overdue'] for c in cs))}

    # niet-gekoppelde ontvangsten
    unm_total = r2(sum(-fnum(u.get('amount')) for u in unmatched))
    unm_old = [u for u in unmatched if pdate(u.get('date')) and (TODAY - pdate(u.get('date'))).days > 30]
    claims_total = r2(sum(fnum(u.get('amount')) for u in claims))
    gl_net = r2(open_total - unm_total + claims_total)

    # aansluiting met Exact (AgingReceivablesList per relatie)
    recon = []
    exact_by_code = collections.defaultdict(float)
    for e in exact_aging:
        exact_by_code[str(e.get('code', '')).strip()] += fnum(e.get('total'))
    if exact_aging:
        for c in customers:
            ex = exact_by_code.get(c['code'])
            if ex is None:
                if abs(c['net_exact']) < 0.01:
                    continue
                ex = 0.0   # niet in de ouderdomslijst van Exact, wel in de cockpit: een verschil
            recon.append({'code': c['code'], 'name': c['name'], 'open': c['open'], 'receipts': c['receipts_total'], 'claims': c['claims_total'], 'net': c['net_exact'],
                          'exact': r2(ex) if ex is not None else None, 'diff': r2(c['net_exact'] - ex) if ex is not None else None})
    recon_ok = (all(abs(x['diff'] or 0) < 0.01 for x in recon) and abs(gl_net - sum(exact_by_code.values())) < 0.01) if exact_aging else None

    # ---------- signalen ----------
    signals = []
    def sig(sev, title, detail, action, target=None):
        signals.append({'sev': sev, 'title': title, 'detail': detail, 'action': action, 'target': target})

    if unmatched:
        sig('err', f"{len(unmatched)} ontvangsten zonder gekoppelde factuur ({eur(unm_total)})",
            f"Er is geld binnen dat nog niet aan een factuur is afgeletterd" + (f", waarvan {len(unm_old)} ontvangst{'en' if len(unm_old) != 1 else ''} ouder dan 30 dagen" if unm_old else '') +
            ". De vervallen-cijfers hieronder zijn daardoor mogelijk te hoog en klanten krijgen ten onrechte een herinnering.",
            'Letter deze ontvangsten eerst af (skill afletteren) voordat je herinneringen verstuurt.', {'type': 'card', 'id': 'unmatched'})
    elif not unmatched_checked:
        sig('warn', 'Ontvangsten zonder factuur zijn niet gecontroleerd', 'De lijst ReceivablesList is niet opgehaald. Klanten die al betaald hebben kunnen hier als openstaand staan.',
            'Haal de lijst op voordat je herinneringen verstuurt.', None)
    if claims:
        sig('err', f"{len(claims)} storno{'\'s' if len(claims) != 1 else ''} of losse vordering{'en' if len(claims) != 1 else ''} zonder factuur ({eur(claims_total)})",
            ', '.join(f"{u.get('account_name')} {eur(fnum(u.get('amount')))}" for u in claims[:5]) + ('…' if len(claims) > 5 else '') + '. De oorspronkelijke factuur kan in Exact als betaald staan.',
            'Zoek de reden van de storno uit en spreek een nieuwe betaling af.', {'type': 'customer', 'id': claims[0].get('account')})
    long_over = [c for c in customers if c['max_over'] > 60]
    MAX_SIG = 8   # per soort; de rest komt in één regel, de werklijst toont ze allemaal
    for c in long_over[:MAX_SIG]:
        sig('err', f"{c['name']}: {c['max_over']} dagen over de vervaldatum ({eur(c['chase'])})",
            f"Oudste factuur vervallen op {min(i['due'] for i in c['invoices'] if i['days_over'] > 0 and i['open'] > 0 and not i['collecting']).strftime('%d-%m-%Y')}; fase {c['stage']['label'].lower()}.",
            c['next_action'], {'type': 'customer', 'id': c['id']})
    if len(long_over) > MAX_SIG:
        rest = long_over[MAX_SIG:]
        sig('err', f"Nog {len(rest)} debiteur{'en' if len(rest) != 1 else ''} met posten langer dan 60 dagen vervallen ({eur(sum(c['chase'] for c in rest))})", 'Samen met de debiteuren hierboven; ze staan op prioriteit in de werklijst.', 'Werk de werklijst van boven naar beneden af.', None)
    aanm = [c for c in customers if 30 < c['max_over'] <= 60]
    if aanm:
        sig('warn', f"{len(aanm)} debiteur{'en' if len(aanm) != 1 else ''} in de aanmaningsfase ({eur(sum(c['chase'] for c in aanm))} vervallen)",
            ', '.join(f"{c['name']} ({c['max_over']} dgn)" for c in aanm[:6]) + ('…' if len(aanm) > 6 else ''),
            'Aanmaning versturen met betaaltermijn en aanzegging van rente en incassokosten.', {'type': 'filter', 'id': 'b2'})
    blocked_open = [c for c in customers if c['blocked'] and c['open'] > 0]
    if blocked_open:
        sig('warn', f"{len(blocked_open)} geblokkeerde relatie{'s' if len(blocked_open) != 1 else ''} met openstaande posten ({eur(sum(c['open'] for c in blocked_open))})",
            ', '.join(c['name'] for c in blocked_open[:6]) + ('…' if len(blocked_open) > 6 else ''),
            'Controleer of de blokkade in Exact bewust is en of leveringen zijn gestopt.', {'type': 'filter', 'id': 'blocked'})
    no_mail = [c for c in customers if c['chase'] > 0 and not c['email']]
    if no_mail:
        sig('warn', f"{len(no_mail)} debiteur{'en' if len(no_mail) != 1 else ''} met vervallen posten zonder e-mailadres ({eur(sum(c['chase'] for c in no_mail))})",
            ', '.join(c['name'] for c in no_mail[:6]) + ('…' if len(no_mail) > 6 else ''),
            'Vul het e-mailadres aan op de relatiekaart in Exact, anders kan de herinnering niet automatisch worden verstuurd.', {'type': 'filter', 'id': 'nomail'})
    collecting = [i for i in open_inv if i['collecting']]
    if collecting:
        sig('info', f"{len(collecting)} post{'en' if len(collecting) != 1 else ''} in een lopende incasso-opdracht ({eur(sum(i['open'] for i in collecting))})",
            'Verwerkt in een incasso-opdracht, maar nog niet ontvangen. De posten tellen mee als openstaand en staan niet in de herinneringen.',
            'Wacht de incasso af; wordt hij gestorneerd, dan komt de post terug in de opvolging.', None)
    big_soon = [i for i in open_inv if not i['collecting'] and -7 <= i['days_over'] <= 0 and i['open'] >= max(5000, open_total * 0.05)]
    credit_notes = [i for i in open_inv if i['credit']]
    if credit_notes:
        sig('info', f"{len(credit_notes)} openstaande creditnota{'\'s' if len(credit_notes) > 1 else ''} ({eur(-sum(i['open'] for i in credit_notes))})",
            ', '.join(f"{i['name']} {eur(-i['open'])}" for i in credit_notes[:5]), 'Verreken de creditnota met een openstaande factuur of betaal terug, zodat de positie klopt.', {'type': 'filter', 'id': 'credit'})
    if big_soon:
        sig('info', f"{len(big_soon)} grote factu{'ren vervallen' if len(big_soon) != 1 else 'ur vervalt'} binnen een week ({eur(sum(i['open'] for i in big_soon))})",
            ', '.join(f"{i['name']} {eur(i['open'])} op {i['due'].strftime('%d-%m')}" for i in big_soon[:5]),
            'Stuur een vriendelijk betaalbericht vlak voor de vervaldatum; dat verkort de betaalduur aantoonbaar.', {'type': 'filter', 'id': 'soon'})
    if top5_share >= 40 and len(customers) > 5:
        sig('warn', f"Concentratierisico: top 5 debiteuren is {top5_share:.0f}% van het openstaande saldo",
            f"Grootste debiteur: {top1['name']} met {eur(top1['open'])} ({top1['open'] / open_total * 100:.0f}%)." if top1 else '',
            'Overweeg kredietlimieten en strakkere opvolging voor de grootste debiteuren.', {'type': 'card', 'id': 'conc'})
    if dso_now is not None and dso_prev is not None and not dso_prev_distorted and dso_now - dso_prev >= 5:
        sig('warn', f"DSO stijgt: {dso_now:.0f} dagen tegenover {dso_prev:.0f} vorige maand",
            'Het duurt langer voordat facturen betaald worden.', 'Kijk in de werklijst welke debiteuren de stijging veroorzaken.', {'type': 'card', 'id': 'dso'})
    worsening = [c for c in customers if c['profile'].get('trend') == 'verslechtert']
    for c in worsening[:MAX_SIG]:
        sig('warn', f"{c['name']} betaalt de laatste tijd later dan voorheen",
            f"Mediane overschrijding {c['profile']['median_late']:.0f} dagen over {c['profile']['n_paid']} facturen.", 'Neem contact op voordat de volgende factuur vervalt.', {'type': 'customer', 'id': c['id']})
    long_terms = [i for i in open_inv if i['pdays'] > 30]
    if long_terms:
        sig('info', f"{len(long_terms)} open factu{'ren' if len(long_terms) != 1 else 'ur'} met een betaaltermijn langer dan 30 dagen",
            f"Termijnen tot {max(i['pdays'] for i in long_terms)} dagen. Voor grootbedrijven geldt sinds 2022 wettelijk maximaal 30 dagen richting mkb-leveranciers.",
            'Controleer of deze termijnen bewust zijn afgesproken.', {'type': 'filter', 'id': 'longterm'})
    over_limit = [c for c in customers if c['credit_used_pct'] and c['credit_used_pct'] > 100]
    for c in over_limit[:MAX_SIG]:
        sig('warn', f"{c['name']} zit boven de kredietlimiet ({c['credit_used_pct']:.0f}%)", f"Openstaand {eur(c['open'])} bij een limiet van {eur(c['credit_limit'])}.",
            'Leveringen aanhouden tot betaling of limiet heroverwegen.', {'type': 'customer', 'id': c['id']})
    if bulk_note:
        sig('info', 'Massale aflettering herkend in de historie', bulk_note['text'], 'Geen actie; toelichting bij het betaalgedrag.', {'type': 'card', 'id': 'behaviour'})
    if not customers or open_total == 0:
        sig('ok', 'Geen openstaande debiteuren', '', '', None)
    sev_order = {'err': 0, 'warn': 1, 'info': 2, 'ok': 3}
    signals.sort(key=lambda s: sev_order[s['sev']])

    # ---------- serialiseren ----------
    def ser_inv(i):
        return {'id': i['id'], 'number': i['number'], 'entry': i['entry'], 'date': i['date'].isoformat(), 'due': i['due'].isoformat(),
                'days_over': i['days_over'], 'age': i['age'], 'open': r2(i['open']), 'orig': r2(i['orig']), 'desc': i['desc'],
                'pdays': i['pdays'], 'method': i['method'], 'bucket': i['bucket'], 'credit': bool(i.get('credit')), 'collecting': bool(i.get('collecting')),
                'pred': i['pred'].isoformat() if i['pred'] else None, 'pred_basis': i['pred_basis'], 'pred_cert': i['pred_cert']}
    def ser_hist(h):
        return {'number': h['number'], 'date': h['date'].isoformat(), 'due': h['due'].isoformat(), 'paid': h['end'].isoformat(),
                'days_late': h['days_late'], 'ttp': h['ttp'], 'amount': r2(h['orig']), 'desc': h['desc'], 'bulk': h['end'] in bulk_days}
    out_customers = []
    for c in customers:
        oc = {k: c[k] for k in ('id', 'code', 'name', 'email', 'email_source', 'phone', 'city', 'country', 'address', 'vat', 'website', 'blocked',
                                'credit_limit', 'payment_condition', 'language', 'customer_since', 'remarks', 'contact', 'open', 'overdue', 'not_due',
                                'buckets', 'in_collection', 'chase', 'max_over', 'n_open', 'n_overdue', 'weighted_age', 'stage', 'receipts_total', 'claims_total', 'net_exact', 'revenue_ytd',
                                'revenue_prev', 'revenue_share', 'credit_used_pct', 'expected_30', 'pattern', 'priority', 'next_action', 'rank', 'profile')}
        oc['last_invoice_date'] = c['last_invoice_date'].isoformat() if c['last_invoice_date'] else None
        oc['last_payment_date'] = c['last_payment_date'].isoformat() if c['last_payment_date'] else None
        oc['invoices'] = [ser_inv(i) for i in sorted(c['invoices'], key=lambda i: i['due'])]
        oc['history'] = [ser_hist(h) for h in sorted(c['history'], key=lambda h: h['date'])]
        oc['receipts'] = c['receipts']; oc['claims'] = c['claims']
        oc['exact_url'] = f"{(adm.get('base_url') or 'https://start.exactonline.nl').rstrip('/')}/docs/CRMAccountCard.aspx?_Division_={adm['division']}&AccountID=%7B{c['id']}%7D" if (c['id'] and isinstance(adm['division'], int)) else None
        out_customers.append(oc)

    behaviour_points = [{'date': h['end'].isoformat(), 'days_late': h['days_late'], 'amount': r2(h['orig']), 'name': h['name'], 'number': h['number']} for h in behav_inv]

    return {
        'prefix': p, 'name': adm['name'], 'division': adm['division'], 'demo': bool(adm.get('demo')), 'title': adm.get('title'),
        'from_date': adm.get('from_date'), 
        'kpi': {
            'open_total': open_total, 'open_count': len(open_inv), 'debtor_count': sum(1 for c in customers if c['open'] > 0),
            'overdue_total': overdue_total, 'overdue_count': len(overdue_inv), 'overdue_pct': r2(overdue_total / open_total * 100) if open_total else 0,
            'not_due_total': not_due_total, 'weighted_age': weighted_age,
            'dso': dso_now, 'dso_prev': dso_prev, 'dso_prev_distorted': dso_prev_distorted, 'bpdso': bpdso, 'add': add, 'dso_rev': dso_rev_now,
            'dso_days_basis': days3_now, 'dso_sales3': r2(sales3_now),
            'cei': cei, 'sales_ytd': r2(sales_ytd), 'begin_ar': r2(begin_ar),
            'ontime_pct': r2(port_ontime) if port_ontime is not None else None, 'dbt': r2(port_dbt), 'behav_n': len(behav_inv),
            'port_median_late': port_median_late,
            'expected_7': r2(exp7), 'expected_30': r2(exp30), 'expected_60': r2(exp60), 'uncertain': uncertain['amount'],
            'top5_share': top5_share, 'top1_share': r2(top1['open'] / open_total * 100) if (top1 and open_total) else 0, 'top1_name': top1['name'] if top1 else '',
            'unmatched_total': unm_total, 'unmatched_count': len(unmatched), 'unmatched_old_count': len(unm_old), 'unmatched_checked': unmatched_checked, 'claims_total': claims_total, 'claims_count': len(claims), 'gl_net': gl_net,
            'exact_overview': meta.get('exact_overview') or meta.get('source_overview'),
            'stages': {s: sum(1 for c in customers if c['stage']['key'] == s and c['open'] > 0) for s in ('wacht', 'h1', 'h2', 'aanm', 'ingebr', 'incasso')},
            'no_email_overdue': len(no_mail), 'blocked_open': len(blocked_open),
        },
        'aging': aging, 'dso_trend': dso_trend, 'cohort': cohort, 'forecast': {'weeks': weeks, 'later': later, 'uncertain': uncertain},
        'concentration': {'top': conc, 'other': r2(other), 'other_share': r2(other / open_total * 100) if open_total else 0},
        'profile_dist': prof_dist, 'signals': signals, 'customers': out_customers,
        'unmatched': sorted([{'date': (u.get('date') or '')[:10], 'amount': r2(-fnum(u.get('amount'))), 'name': u.get('account_name'), 'account': u.get('account'),
                              'description': u.get('description') or '', 'entry': u.get('entry_number'), 'journal': u.get('journal_description') or ''} for u in unmatched],
                            key=lambda x: (x['date'], x['name'] or '')),
        'reconciliation': {'rows': recon, 'ok': recon_ok, 'exact_total': r2(sum(exact_by_code.values())) if exact_aging else None},
        'behaviour_points': behaviour_points, 'bulk_note': bulk_note, 'warnings': warnings,
    }

def eur(x):
    s = f"{abs(x):,.2f}".replace(',', 'X').replace('.', ',').replace('X', '.')
    return ('-' if x < 0 else '') + '€ ' + s

def main():
    admins = load_json(os.path.join(WORK, 'admins.json'), [])
    out = {'asof': TODAY.isoformat(), 'generated': dt.datetime.now().isoformat(timespec='minutes'), 'legal': LEGAL, 'admins': []}
    for adm in admins:
        res = analyse_admin(adm)
        out['admins'].append(res)
        k = res['kpi']
        print(f"== {adm['name']} ({adm['division']}) peildatum {TODAY}")
        print(f"   open {eur(k['open_total'])} in {k['open_count']} facturen bij {k['debtor_count']} debiteuren; vervallen {eur(k['overdue_total'])} ({k['overdue_pct']}%) in {k['overdue_count']} facturen")
        print(f"   DSO {k['dso']} (vorige {k['dso_prev']}), BPDSO {k['bpdso']}, ADD {k['add']}, CEI {k['cei']}%, op tijd {k['ontime_pct']}% (n={k['behav_n']}), DBT {k['dbt']}")
        print(f"   verwacht 7/30/60: {eur(k['expected_7'])} / {eur(k['expected_30'])} / {eur(k['expected_60'])}; onzeker {eur(k['uncertain'])}")
        print(f"   niet-gekoppelde ontvangsten {eur(k['unmatched_total'])} ({k['unmatched_count']}){'' if k['unmatched_checked'] else ' NIET GECONTROLEERD'}, losse vorderingen {eur(k['claims_total'])} ({k['claims_count']}), netto grootboek {eur(k['gl_net'])}")
        print(f"   aansluiting Exact: {res['reconciliation']['ok']} (totaal Exact {res['reconciliation']['exact_total']})")
        print(f"   signalen: {[(s['sev'], s['title']) for s in res['signals']]}")
        for c in res['customers'][:8]:
            print(f"   #{c['rank']} {c['name']}: open {eur(c['open'])} vervallen {eur(c['overdue'])} max {c['max_over']}d profiel {c['profile']['key']} ({c['profile']['n_paid']}) fase {c['stage']['short']}")
    json.dump(out, open(os.path.join(WORK, 'dashboard_data.json'), 'w', encoding='utf-8'), ensure_ascii=False, default=str)
    print('geschreven:', os.path.join(WORK, 'dashboard_data.json'))

if __name__ == '__main__':
    main()
