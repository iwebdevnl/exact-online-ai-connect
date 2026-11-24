#!/usr/bin/env python3
"""Bouw het liquiditeitsdashboard uit een gevuld datamodel (JSON).

Gebruik:
    python3 build_dashboard.py invoer.json uitvoer.html [--title "..."] [--maker "..."]

Het script valideert de data hard (per maand som nul, aansluiting grootboekdetail,
open-posten-totalen) en weigert te bouwen bij afwijkingen: liever geen dashboard
dan een dashboard met cijfers die niet kloppen. Draai voor het volledige
controleprotocol (inclusief vergelijking met servertotalen) eerst validate_data.py.

Vereist datamodel: zie references/data-ophalen.md in de skill.
"""
import argparse, json, pathlib, sys
from collections import defaultdict

HERE = pathlib.Path(__file__).resolve().parent
ASSETS = HERE.parent / 'assets'

ALIASES = {'Mutatie', 'Maand'}

def _snake(k):
    """Kolomnaam naar snake_case: 'GLAccountCode' -> 'gl_account_code', 't1.Type' -> 'type'."""
    import re
    k = re.sub(r'^t[0-9][._]', '', k)
    k = re.sub(r'([A-Z]+)([A-Z][a-z])', r'\1_\2', k)
    k = re.sub(r'([a-z0-9])([A-Z])', r'\1_\2', k)
    return k.lower()

def normalize_rows(rows):
    """Accepteer zowel CamelCase (zoals analyze_data ze kan teruggeven) als snake_case."""
    out = []
    for r in rows or []:
        out.append({(k if k in ALIASES else _snake(k)): v for k, v in r.items()})
    return out

OPEN_VELDEN = {'account_name': 'naam', 'amount_dc': 'bedrag', 'due_date': 'vervaldatum',
               'invoice_date': 'factuurdatum', 'invoice_number': 'factuurnr'}

def normalize_open(rows):
    """Open posten: accepteer ook de veldnamen van de koppeling (AccountName/account_name, ...) en
    kort datums in tot JJJJ-MM-DD (de koppeling levert '2026-06-30T00:00:00.000Z')."""
    out = []
    for r in rows or []:
        x = {}
        for k, v in r.items():
            if k.startswith('__'):
                continue
            x[OPEN_VELDEN.get(_snake(k), k)] = v
        for veld in ('vervaldatum', 'factuurdatum'):
            if isinstance(x.get(veld), str):
                x[veld] = x[veld][:10]
        out.append(x)
    return out

def normalize_division(d):
    for veld in ('matrix', 'tech', 'gl'):
        if veld in d:
            d[veld] = normalize_rows(d[veld])
    if isinstance(d.get('open'), dict):
        for veld in ('debiteuren', 'crediteuren'):
            d['open'][veld] = normalize_open(d['open'].get(veld))
    # een leeg servertotaal (geen open posten) komt als null terug: behandel als 0
    c = d.get('controls') or {}
    for veld in ('receivables_total', 'payables_total', 'receivables_count', 'payables_count'):
        if veld in c and c[veld] is None:
            c[veld] = 0

def fail(msg):
    print(f"FOUT: {msg}", file=sys.stderr)
    sys.exit(1)

def month_key(r):
    return r['Maand'][:7]

def check_division(d):
    normalize_division(d)
    naam = d.get('name', d.get('code', '?'))
    for veld in ('id', 'code', 'name', 'matrix', 'open'):
        if veld not in d:
            fail(f"administratie {naam}: veld '{veld}' ontbreekt in het datamodel")
    if not d['matrix']:
        fail(f"administratie {naam}: matrix is leeg")
    for r in d['matrix'] + d.get('tech', []) + d.get('gl', []):
        for veld in ('type', 'balance_type', 'Mutatie', 'Maand'):
            if veld not in r:
                fail(f"administratie {naam}: rij mist veld '{veld}': {r}")
    # 1. dubbel boekhouden: som per maand = 0, apart voor matrix en technische boekingen
    for label, rows in (('matrix', d['matrix']), ('tech', d.get('tech', []))):
        per_month = defaultdict(float)
        for r in rows:
            per_month[month_key(r)] += r['Mutatie']
        for m, s in sorted(per_month.items()):
            if abs(s) > 0.01:
                fail(f"administratie {naam}: {label} sommeert niet naar nul in {m} ({s:.2f}). "
                     "De data is onvolledig of verkeerd overgenomen; niet bouwen.")
    # 2. grootboekdetail sluit aan op de matrix (W-regels per type per maand)
    if d.get('gl'):
        mw, gw = defaultdict(float), defaultdict(float)
        for r in d['matrix']:
            if r['balance_type'] == 'W':
                mw[(str(r['type']), month_key(r))] += r['Mutatie']
        for r in d['gl']:
            gw[(str(r['type']), month_key(r))] += r['Mutatie']
        for k in set(mw) | set(gw):
            if abs(mw.get(k, 0) - gw.get(k, 0)) > 0.01:
                fail(f"administratie {naam}: grootboekdetail wijkt af van matrix op type/maand {k}: "
                     f"{gw.get(k,0):.2f} vs {mw.get(k,0):.2f}")
    # 3. open posten: totalen en aantallen berekenen (en tegen controls houden indien aanwezig)
    deb = d['open'].get('debiteuren', [])
    cred = d['open'].get('crediteuren', [])
    # Tekenvast: het gangbare teken van de lijst is "openstaand" (debiteuren komen negatief uit Exact,
    # crediteuren positief). Een post met het omgekeerde teken is een creditnota of vooruitbetaling en
    # telt als aftrek. Per post de absolute waarde nemen zou zo'n post bij de vordering optellen.
    for rows in (deb, cred):
        f = -1.0 if sum(x['bedrag'] for x in rows) < 0 else 1.0
        for x in rows:
            x['open'] = round(f * x['bedrag'], 2)
    d['open']['deb_total'] = round(sum(x['open'] for x in deb), 2)
    d['open']['deb_count'] = len(deb)
    d['open']['cred_total'] = round(sum(x['open'] for x in cred), 2)
    d['open']['cred_count'] = len(cred)
    c = d.get('controls') or {}
    if 'receivables_total' in c and abs(abs(c['receivables_total']) - d['open']['deb_total']) > 0.01:
        fail(f"administratie {naam}: som open debiteuren ({d['open']['deb_total']}) wijkt af van servertotaal ({abs(c['receivables_total'])})")
    if 'payables_total' in c and abs(abs(c['payables_total']) - d['open']['cred_total']) > 0.01:
        fail(f"administratie {naam}: som open crediteuren ({d['open']['cred_total']}) wijkt af van servertotaal ({abs(c['payables_total'])})")
    # 4. beginsaldo aanwezig (0.0 is prima, ontbreken niet)
    if 'beginsaldo' not in d:
        fail(f"administratie {naam}: 'beginsaldo' ontbreekt (0.0 is toegestaan, weglaten niet)")
    d.setdefault('tech', [])
    d.setdefault('gl', [])
    d.setdefault('budget', None)
    d.setdefault('meta', {})

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('invoer')
    ap.add_argument('uitvoer')
    ap.add_argument('--title', default='Liquiditeitsprognose')
    ap.add_argument('--maker', default='')
    args = ap.parse_args()

    data = json.load(open(args.invoer, encoding='utf-8'))
    if 'meta' not in data or 'divisions' not in data or not data['divisions']:
        fail("datamodel mist 'meta' of 'divisions'")
    for veld in ('stand', 'stand_label'):
        if veld not in data['meta']:
            fail(f"meta.{veld} ontbreekt (stand = JJJJ-MM-DD, stand_label = leesbare datum)")
    data['meta'].setdefault('valuta', 'EUR')
    data['meta']['titel'] = args.title
    data['meta']['maker'] = args.maker

    for d in data['divisions']:
        check_division(d)
        # lopende maand: laatste datamaand == maand van de stand-datum
        last = max(month_key(r) for r in d['matrix'])
        if last > data['meta']['stand'][:7]:
            fail(f"administratie {d.get('name', '?')}: de matrix loopt door tot {last}, na de stand-datum "
                 f"({data['meta']['stand']}). Dat zijn vooruitgeboekte posten; ze vertekenen het ankerpunt en de "
                 "run-rate van de scenario's. Haal matrix, tech, grootboekdetail en controletotalen opnieuw op met "
                 "het datumfilter uit references/data-ophalen.md (Date < eerste dag van de volgende maand).")
        d['meta']['partial'] = (last == data['meta']['stand'][:7])

    logo_uri = ''  # geen logo: de merkbalk toont alleen de titel

    template = (ASSETS / 'dashboard-template.html').read_text(encoding='utf-8')
    app = (ASSETS / 'dashboard-app.js').read_text(encoding='utf-8')
    html = template.replace('__TITLE__', args.title)
    html += ("\n<script>\nconst DATA = " + json.dumps(data, ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/')
             + ";\nconst LOGO = " + json.dumps(logo_uri) + ";\n</script>\n<script>\n" + app + "\n</script>\n")

    out = pathlib.Path(args.uitvoer)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(html, encoding='utf-8')
    n_div = len(data['divisions'])
    print(f"OK: {out} geschreven ({len(html):,} bytes, {n_div} administratie(s)). "
          "Alle bouwcontroles geslaagd.")

if __name__ == '__main__':
    main()
