#!/usr/bin/env python3
"""Zet ruwe Exact AI Connect-uitvoer om naar de invoerbestanden van de Debiteurenbeheer Cockpit.

Leest <werkmap>/raw/<prefix>_<naam>.json en schrijft <werkmap>/data/<prefix>_*.json. Elk ruw bestand mag zijn:
  - de JSON Lines-download van analyze_data (export: true, format: "json"; snake_case),
  - de complete respons van analyze_data ({"results": {"rows": [...]}}) of van read_operation ({"data": [...]}),
  - of een losse lijst met records (CamelCase of snake_case).
Sleutels worden naar snake_case gebracht, __metadata-velden verdwijnen, codes met voorloopspaties worden getrimd.

Ruwe bestanden (alleen recv is verplicht, de rest verrijkt het dashboard):
  <p>_recv.json               Cashflow/Receivables, alle statussen                    -> data/<p>_recv.json
  <p>_accounts.json           CRM/Accounts (IsSales)                                   -> data/<p>_accounts.json
  <p>_contacts.json           CRM/Contacts                                             -> data/<p>_contacts.json
  <p>_rev_rel.json            omzet (GLAccount type 110) per boekjaar per relatie      -> data/<p>_rev_rel.json
  <p>_revenue_month.json      omzet per boekjaar/periode                               -> meta.revenue_month
  <p>_ar_gl_period.json       saldo debiteurenrekeningen (type 20) per periode         -> meta.ar_gl_period
  <p>_payment_conditions.json Cashflow/PaymentConditions                               -> meta.payment_conditions
  <p>_overview.json           Read/OutstandingInvoicesOverview                         -> meta.exact_overview
  <p>_receivables_list.json   Read/ReceivablesList met InvoiceNumber 0                 -> data/<p>_unmatched.json
  <p>_aging.json              Read/AgingReceivablesList                                -> data/<p>_exact_aging_list.json

Elk bestand mag ook in delen: <p>_recv-1.json, <p>_recv-2.json; dubbele id's vallen weg.

Gebruik: python3 exact_raw_to_data.py <werkmap>
"""
import glob, json, os, re, sys, datetime as dt

WORK = sys.argv[1] if len(sys.argv) > 1 else '.'
ROW_LIMIT = 10000  # analyze_data kapt stil af op deze grens

def snake(k):
    k = re.sub(r'(?<=[a-z0-9])([A-Z])', r'_\1', k)
    k = re.sub(r'(?<=[A-Z])([A-Z][a-z])', r'_\1', k)
    return k.lower()

def norm_row(r):
    out = {}
    for k, v in r.items():
        if k == '__metadata':
            continue
        if isinstance(v, str):
            v2 = v.strip()
            if k in ('AccountCode', 'account_code', 'Code', 'code') or v2 != v and re.fullmatch(r'\s*[\w-]+\s*', v or ''):
                v = v2
        out[snake(k)] = v
    return out

def load_raw(path):
    """Geeft een lijst met records terug, ongeacht de vorm van het ruwe bestand."""
    if not os.path.exists(path):
        return None
    txt = open(path, encoding='utf-8').read().strip()
    if not txt:
        return []
    try:
        obj = json.loads(txt)
    except json.JSONDecodeError:
        obj = [json.loads(l) for l in txt.splitlines() if l.strip()]
    if isinstance(obj, dict):
        if isinstance(obj.get('results'), dict) and isinstance(obj['results'].get('rows'), list):
            obj = obj['results']['rows']
        elif isinstance(obj.get('data'), list):
            obj = obj['data']
        elif isinstance(obj.get('records'), list):
            obj = obj['records']
        elif isinstance(obj.get('rows'), list):
            obj = obj['rows']
        else:
            obj = [obj]
    return [norm_row(r) for r in obj if isinstance(r, dict)]

def fnum(x):
    try:
        return float(x) if x not in (None, '') else 0.0
    except Exception:
        return 0.0

def convert(adm):
    p = adm['prefix']
    def R(name):
        """<p>_<naam>.json, of gesplitst als <p>_<naam>-1.json, <p>_<naam>-2.json, ..."""
        base = os.path.join(WORK, 'raw', f'{p}_{name}')
        parts = ([base + '.json'] if os.path.exists(base + '.json') else []) + sorted(glob.glob(glob.escape(base) + '-*.json'))
        if not parts:
            return None
        out, seen = [], set()
        for part in parts:
            rows = load_raw(part)
            if len(rows) >= ROW_LIMIT and len(rows) % ROW_LIMIT == 0:
                raise SystemExit(f"{part} bevat precies {len(rows)} rijen en is vrijwel zeker afgekapt; splits de aanroep (zie references/queries.md)")
            for r in rows:
                key = r.get('id') or r.get('hid')
                if key and key in seen:
                    continue
                if key:
                    seen.add(key)
                out.append(r)
        return out
    D = lambda name: os.path.join(WORK, 'data', f'{p}_{name}.json')
    os.makedirs(os.path.join(WORK, 'data'), exist_ok=True)
    def dump_lines(name, rows):
        with open(D(name), 'w', encoding='utf-8') as fh:
            for r in rows:
                fh.write(json.dumps(r, ensure_ascii=False) + '\n')
    report = []

    recv = R('recv')
    if recv is None:
        raise SystemExit(f"raw/{p}_recv.json ontbreekt (Cashflow/Receivables is verplicht)")
    dump_lines('recv', recv); report.append(f"recv {len(recv)}")

    for name in ('accounts', 'contacts'):
        rows = R(name)
        if rows is not None:
            dump_lines(name, rows); report.append(f"{name} {len(rows)}")

    rev = R('rev_rel')
    if rev is not None:
        rows = [r for r in rev if r.get('account')]
        dump_lines('rev_rel', rows); report.append(f"rev_rel {len(rows)} (zonder relatie: {len(rev) - len(rows)})")

    rl = R('receivables_list')
    if rl is not None:
        rows = [{'hid': r.get('hid'), 'description': r.get('description') or '', 'date': (r.get('invoice_date') or r.get('due_date') or '')[:10],
                 'amount': fnum(r.get('amount')), 'account': r.get('account_id') or r.get('account'), 'account_code': (r.get('account_code') or '').strip(),
                 'account_name': r.get('account_name') or '', 'journal': r.get('journal_code') or r.get('journal'), 'journal_description': r.get('journal_description') or '',
                 'entry_number': r.get('entry_number')} for r in rl if int(fnum(r.get('invoice_number'))) == 0]
        dump_lines('unmatched', rows); report.append(f"unmatched {len(rows)}")

    ag = R('aging')
    if ag is not None:
        rows = [{'code': (r.get('account_code') or '').strip(), 'name': r.get('account_name') or '', 'total': fnum(r.get('total_amount')),
                 'g1': fnum(r.get('age_group1_amount')), 'g2': fnum(r.get('age_group2_amount')), 'g3': fnum(r.get('age_group3_amount')), 'g4': fnum(r.get('age_group4_amount'))} for r in ag]
        dump_lines('exact_aging_list', rows); report.append(f"exact_aging_list {len(rows)}")

    meta = {'division': adm.get('division'), 'name': adm.get('name'), 'fetched_at': dt.datetime.now().isoformat(timespec='minutes')}
    rm = R('revenue_month')
    if rm is not None:
        meta['revenue_month'] = [{'year': int(fnum(r.get('financial_year'))), 'period': int(fnum(r.get('financial_period'))), 'omzet': fnum(r.get('omzet')), 'n': int(fnum(r.get('n')))} for r in rm]
    ar = R('ar_gl_period')
    if ar is not None:
        meta['ar_gl_period'] = [{'year': int(fnum(r.get('financial_year'))), 'period': int(fnum(r.get('financial_period'))), 'gl': r.get('gl_account_code'), 'saldo': fnum(r.get('saldo')), 'n': int(fnum(r.get('n')))} for r in ar]
    pc = R('payment_conditions')
    if pc is not None:
        meta['payment_conditions'] = [{'code': (r.get('code') or '').strip(), 'description': r.get('description') or '', 'payment_days': int(fnum(r.get('payment_days'))), 'payment_method': r.get('payment_method') or ''} for r in pc]
    ov = R('overview')
    if ov:
        o = next((r for r in ov if (r.get('currency_code') or 'EUR') == 'EUR'), ov[0])
        meta['exact_overview'] = {'outstanding_receivable_count': int(fnum(o.get('outstanding_receivable_invoice_count'))), 'outstanding_receivable_amount': round(fnum(o.get('outstanding_receivable_invoice_amount')), 2),
                                  'overdue_receivable_count': int(fnum(o.get('overdue_receivable_invoice_count'))), 'overdue_receivable_amount': round(fnum(o.get('overdue_receivable_invoice_amount')), 2)}
    json.dump(meta, open(D('meta'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    report.append('meta: ' + ', '.join(k for k in ('revenue_month', 'ar_gl_period', 'payment_conditions', 'exact_overview') if k in meta))
    print(f"{adm['name']}: " + '; '.join(report))

def main():
    admins = json.load(open(os.path.join(WORK, 'admins.json'), encoding='utf-8'))
    for adm in admins:
        convert(adm)

if __name__ == '__main__':
    main()
