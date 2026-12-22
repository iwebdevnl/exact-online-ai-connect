#!/usr/bin/env python3
"""Zet de letterlijk bewaarde antwoorden van de Exact Online-koppeling uit <werkmap>/raw/ om naar <werkmap>/dashboard_calls.json.

Gebruik: python3 scripts/assemble_calls.py <werkmap>

Bestandsnamen in raw/ (zie references/queries.md voor de bijbehorende aanroepen):
  administrations.json            list_administrations
  divisions.json                  read_operation Hrm/Divisions (vanuit één administratie)
  <divisie>_accounts.json         read_operation Crm/Accounts (groepsrelaties)
  <divisie>_glaccounts.json       read_operation Financial/GLAccounts
  <divisie>_rgs.json              read_operation Financial/GLAccountClassificationMappings
  <divisie>_recv.json             read_operation Bulk Cashflow/Receivables (status 20, 30 en 40, groepsrelaties)
  <divisie>_pay.json              read_operation Bulk Cashflow/Payments (status 20, 30 en 40, groepsrelaties)
  <divisie>_rb.json               analyze_data Financial/ReportingBalance (RC- en leningrekeningen per periode)
  <divisie>_wv.json               analyze_data Financial/TransactionLines geaggregeerd (W&V op groepsrelaties)
  <divisie>_lines.json | .jsonl   analyze_data Financial/TransactionLines detailregels lopend boekjaar (of export)
  <divisie>_sales.json | .jsonl   analyze_data SalesInvoice/SalesInvoices aan groepsrelaties
  <divisie>_purch.json | .jsonl   analyze_data Purchase/PurchaseInvoices van groepsrelaties
Elk bestand mag de complete respons zijn, een kale lijst met records of rijen, of JSON Lines uit een export.
Een bestand met meerdere pagina's (lijst van responses) wordt samengevoegd. admins.json levert titel, groepsnaam, peildatum
en optioneel base_url (de Exact-omgeving voor de koppelingen, standaard https://start.exactonline.nl).

Drie dingen gaan hier bewust niet stil voorbij:
  * een antwoord met success false (bijvoorbeeld analyse uit voor die administratie) telt als niet opgehaald;
  * een verwacht bestand dat ontbreekt telt als niet opgehaald, niet als nul. Heeft een administratie echt niets
    (geen groepsrelaties, dus geen open posten of facturen op te vragen), bewaar dan een lege lijst: []
  * een analyse-antwoord van precies 10.000 rijen, of een leespagina waar nog een vervolgpagina op volgt, is afgekapt.
    Het script stopt dan met een foutmelding; haal de rest op (export of page_token) en draai opnieuw.
"""
import sys, os, json, glob, re
from datetime import date

WORK = sys.argv[1] if len(sys.argv) > 1 else '.'
RAW = os.path.join(WORK, 'raw')
admins = {}
try:
    admins = json.load(open(os.path.join(WORK, 'admins.json'), encoding='utf-8'))
except Exception:
    pass

READ = {
    'accounts': ('Crm', 'Accounts', 'Relaties'), 'glaccounts': ('Financial', 'GLAccounts', 'Grootboekrekeningen'),
    'rgs': ('Financial', 'GLAccountClassificationMappings', 'RGS-classificatie'), 'recv': ('Bulk', 'Cashflow/Receivables', 'Openstaande debiteuren'),
    'pay': ('Bulk', 'Cashflow/Payments', 'Openstaande crediteuren'),
}
ANALYZE = {
    'rb': ('Financial/ReportingBalance', True), 'wv': ('Financial/TransactionLines', True), 'lines': ('Financial/TransactionLines', False),
    'sales': ('SalesInvoice/SalesInvoices', False), 'purch': ('Purchase/PurchaseInvoices', False),
}

def load(path):
    txt = open(path, encoding='utf-8').read().strip()
    if path.endswith('.jsonl'):
        return [json.loads(l) for l in txt.splitlines() if l.strip()]
    try:
        return json.loads(txt)
    except json.JSONDecodeError:
        return [json.loads(l) for l in txt.splitlines() if l.strip()]

def rows_of(obj, kind):
    """Haalt records (read) of rijen (analyze) uit een respons, kale lijst of lijst van responses."""
    if isinstance(obj, list):
        if obj and isinstance(obj[0], dict) and ('success' in obj[0] or 'results' in obj[0] or 'data' in obj[0]):
            out = []
            for o in obj: out += rows_of(o, kind)
            return out
        return obj
    if isinstance(obj, dict):
        if kind == 'read':
            return obj.get('data', [])
        return (obj.get('results') or {}).get('rows', [])
    return []

calls = []
failures = []
truncated = []
ROW_CAP = 10000
EXPECTED = ['accounts', 'glaccounts', 'recv', 'pay', 'rb', 'wv', 'lines', 'sales', 'purch']  # rgs is optioneel

def responses_of(obj):
    if isinstance(obj, dict): return [obj]
    if isinstance(obj, list) and obj and isinstance(obj[0], dict) and ('success' in obj[0] or 'results' in obj[0] or 'data' in obj[0]): return obj
    return []

def check_complete(path, obj, key):
    """Afkapping herkennen: 10.000 rijen bij analyse, of een leespagina met een vervolg."""
    name = os.path.basename(path)
    if key in ANALYZE:
        if path.endswith('.jsonl'): return  # export: geen rijengrens
        resps = responses_of(obj)
        if resps:
            for r in resps:
                res = r.get('results') or {}
                n = len(res.get('rows') or [])
                if n >= ROW_CAP or res.get('truncated') or (isinstance(res.get('total_rows'), int) and res['total_rows'] > n):
                    truncated.append(f'{name}: {n} rijen, de grens van {ROW_CAP} is geraakt; vraag dezelfde query op met export: true, format: "json" en bewaar het bestand als .jsonl')
        elif isinstance(obj, list) and len(obj) >= ROW_CAP:
            truncated.append(f'{name}: {len(obj)} rijen in een kale lijst; bewaar een export als .jsonl zodat vaststaat dat hij volledig is')
    elif key in READ:
        resps = responses_of(obj)
        if resps:
            last = resps[-1]; dc = last.get('data_completeness') or {}
            if dc.get('has_more') or (last.get('next_page') or {}).get('page_token'):
                truncated.append(f"{name}: er is een vervolgpagina ({dc.get('reason') or 'page_token aanwezig'}); haal die op met page_token en bewaar alle pagina's als lijst")

def failed_call(div, key, error):
    if key in READ:
        svc, ent, _ = READ[key]; return dict(tool='read_operation', params=dict(service=svc, entity=ent, division=div), response=dict(success=False, error=error))
    table, agg = ANALYZE[key]; q = dict(table=table)
    if agg: q['aggregations'] = [dict(function='SUM', column='Amount' if key == 'rb' else 'AmountDC')]
    return dict(tool='analyze_data', params=dict(division=div, query=q), response=dict(success=False, error=error))

seen = {}
p = os.path.join(RAW, 'administrations.json')
if os.path.exists(p):
    r = load(p); calls.append(dict(tool='list_administrations', params={}, response=r if isinstance(r, dict) else dict(administrations=r)))
p = os.path.join(RAW, 'divisions.json')
if os.path.exists(p):
    r = load(p); data = rows_of(r, 'read')
    div0 = (r.get('administration') or {}).get('division') if isinstance(r, dict) else None
    calls.append(dict(tool='read_operation', params=dict(service='Hrm', entity='Divisions', division=div0), response=dict(success=True, data=data, result_count=len(data), entity='Divisions', service='Hrm')))
for path in sorted(glob.glob(os.path.join(RAW, '*_*.json*'))):
    m = re.match(r'(\d+)_([a-z]+)\.jsonl?$', os.path.basename(path))
    if not m: continue
    div, key = int(m.group(1)), m.group(2)
    if key not in READ and key not in ANALYZE:
        print(f'overgeslagen (onbekende sleutel): {path}'); continue
    r = load(path)
    seen.setdefault(div, set()).add(key)
    bad = next((x for x in responses_of(r) if x.get('success') is False), None)
    if bad is not None:
        err = bad.get('error') or bad.get('message') or bad.get('error_code') or 'aanroep mislukt'
        if isinstance(err, dict): err = err.get('message') or err.get('code') or json.dumps(err, ensure_ascii=False)
        failures.append((div, key, err)); calls.append(failed_call(div, key, str(err))); continue
    check_complete(path, r, key)
    if key in READ:
        svc, ent, nl = READ[key]; data = rows_of(r, 'read')
        calls.append(dict(tool='read_operation', params=dict(service=svc, entity=ent, division=div), response=dict(success=True, data=data, result_count=len(data), entity=ent, service=svc, entity_dutch=nl, administration=dict(division=div))))
    elif key in ANALYZE:
        table, agg = ANALYZE[key]; rows = rows_of(r, 'analyze')
        q = dict(table=table)
        if agg: q['aggregations'] = [dict(function='SUM', column='Amount' if key == 'rb' else 'AmountDC', alias='Saldo' if key == 'rb' else 'Bedrag')]
        calls.append(dict(tool='analyze_data', params=dict(division=div, query=q), response=dict(success=True, division=div, table=table, results=dict(rows=rows, total_rows=len(rows)))))

for div in sorted(seen):
    for key in EXPECTED:
        if key not in seen[div]:
            failures.append((div, key, 'bestand ontbreekt')); calls.append(failed_call(div, key, 'niet opgehaald (bestand ontbreekt)'))

if truncated:
    print('AFGEKAPT: deze bestanden zijn niet volledig. De cockpit zou ontbrekende regels als verschil of als nul tonen.', file=sys.stderr)
    for t in truncated: print('  ' + t, file=sys.stderr)
    sys.exit(2)

meta = dict(fixture=bool(admins.get('demo')), title=admins.get('title') or 'Intercompany Cockpit', group=admins.get('group') or 'Groep',
            asof=admins.get('asof') or date.today().isoformat(), generated=date.today().isoformat(),
            base_url=admins.get('base_url') or 'https://start.exactonline.nl')
out_path = os.path.join(WORK, 'dashboard_calls.json')
json.dump(dict(meta=meta, calls=calls), open(out_path, 'w', encoding='utf-8'), ensure_ascii=False, default=str)
print(f'geschreven: {out_path} ({len(calls)} aanroepen)')
for c in calls:
    p_ = c['params']; n = len(c['response'].get('data', [])) if c['tool'] == 'read_operation' else len(((c['response'].get('results') or {}).get('rows', []))) if c['tool'] == 'analyze_data' else len(c['response'].get('administrations', []))
    print(f"  {str(p_.get('division') or ''):8s} {c['tool']:20s} {p_.get('entity') or (p_.get('query') or {}).get('table') or 'administraties':40s} {n:6d}")
if failures:
    print('Niet opgehaald (deze onderdelen toont de cockpit als niet gecontroleerd, niet als nul):')
    for f in failures: print('  ', f)
