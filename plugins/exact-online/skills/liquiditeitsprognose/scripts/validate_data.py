#!/usr/bin/env python3
"""Volledig controleprotocol op het gevulde datamodel, vóór het bouwen.

Gebruik:
    python validate_data.py invoer.json

Controleert per administratie:
1. Dubbel boekhouden: som van alle mutaties per maand = 0 (matrix en tech apart).
2. Marginalen tegen servertotalen uit `controls` (per rekeningtype, per
   grootboekrekening, open-posten-totalen en -aantallen) ; dit vangt elke
   overname- of transcriptiefout af, want een verschoven of vergeten regel
   breekt altijd een marginaal.
3. Aansluiting grootboekdetail ↔ matrix (W-regels per type per maand).
4. Rekeningtypen buiten de standaardclassificatie (gaan zichtbaar naar de
   restpost, maar meld ze).
5. Kerncijfers ter referentie (saldoverloop, omzet, resultaat per jaar).

Exit-code 0 = alles OK; 1 = afwijkingen (niet bouwen, eerst herstellen).
"""
import json, sys, calendar
from collections import defaultdict

LIQ = {'10', '12', '14', '16'}
KNOWN = {'10','12','14','16','20','21','22','24','25','26','27','29','30','32','35','40','50','52','55','60','65',
         '90','100','110','111','120','121','122','123','125','126','130','140','150','160','300','301','302'}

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

ok = True
def check(name, got, want, tol=0.01):
    global ok
    d = abs(got - want)
    status = 'OK ' if d <= tol else 'FOUT'
    if d > tol: ok = False
    print(f"[{status}] {name}: {got:.2f} vs controle {want:.2f} (verschil {d:.4f})")

def main():
    global ok
    data = json.load(open(sys.argv[1], encoding='utf-8'))
    for d in data['divisions']:
        normalize_division(d)
        naam = d.get('name', '?')
        print(f"\n=== Administratie {naam} ({d.get('code','?')}) ===")
        matrix = d['matrix']; tech = d.get('tech', []); gl = d.get('gl', []); c = d.get('controls') or {}
        months = sorted({r['Maand'][:7] for r in matrix})

        # 1. dubbel boekhouden per maand
        for label, rows in (('matrix', matrix), ('tech', tech)):
            per_month = defaultdict(float)
            for r in rows: per_month[r['Maand'][:7]] += r['Mutatie']
            for m in sorted(per_month):
                s = per_month[m]
                status = 'OK ' if abs(s) <= 0.01 else 'FOUT'
                if abs(s) > 0.01: ok = False
                print(f"[{status}] dubbel boekhouden {label} {m}: som {s:.4f}")

        # 2. marginalen tegen servertotalen
        if c.get('per_type_totals'):
            per_type = defaultdict(float)
            for r in matrix: per_type[str(r['type'])] += r['Mutatie']
            for t, want in c['per_type_totals'].items():
                check(f"type {t}", per_type.get(str(t), 0.0), want)
            extra = set(per_type) - {str(t) for t in c['per_type_totals']}
            if extra:
                print(f"[FOUT] typen in matrix zonder controletotaal: {sorted(extra)}"); ok = False
        else:
            print("[LET OP] geen controls.per_type_totals: haal het servertotaal per type op en neem het op; zonder deze marginaal is een overnamefout niet uit te sluiten"); ok = False
        if c.get('per_gl_totals_w') and gl:
            per_gl = defaultdict(float)
            for r in gl: per_gl[str(r['gl_account_code'])] += r['Mutatie']
            for code, want in c['per_gl_totals_w'].items():
                check(f"grootboek {code}", per_gl.get(str(code), 0.0), want)
            extra = set(per_gl) - {str(k) for k in c['per_gl_totals_w']}
            if extra:
                print(f"[FOUT] rekeningen in gl zonder controletotaal: {sorted(extra)}"); ok = False
        deb = d['open'].get('debiteuren', []); cred = d['open'].get('crediteuren', [])
        if 'receivables_total' in c:
            check("open debiteuren totaal", abs(sum(x['bedrag'] for x in deb)), abs(c['receivables_total']))
        if 'receivables_count' in c:
            check("open debiteuren aantal", len(deb), c['receivables_count'], 0)
        if 'payables_total' in c:
            check("open crediteuren totaal", abs(sum(x['bedrag'] for x in cred)), abs(c['payables_total']))
        if 'payables_count' in c:
            check("open crediteuren aantal", len(cred), c['payables_count'], 0)
        if 'receivables_count' not in c or 'payables_count' not in c:
            print("[LET OP] geen controls.receivables_count / payables_count: zonder het aantal van de server is een gemiste pagina open posten niet uit te sluiten"); ok = False

        # 2b. maanden na de stand-datum (vooruitgeboekte posten) horen niet in de matrix
        stand = (data.get('meta') or {}).get('stand', '')[:7]
        later = [m for m in months if stand and m > stand]
        if later:
            print(f"[FOUT] de matrix bevat maanden na de stand-datum ({later[0]} t/m {later[-1]}): vooruitgeboekte posten. "
                  "Haal matrix, tech, grootboekdetail en controletotalen opnieuw op met het datumfilter uit data-ophalen.md (Date < eerste dag van de volgende maand)"); ok = False

        # 3. gl ↔ matrix (W-cellen)
        if gl:
            mw, gw = defaultdict(float), defaultdict(float)
            for r in matrix:
                if r['balance_type'] == 'W': mw[(str(r['type']), r['Maand'][:7])] += r['Mutatie']
            for r in gl: gw[(str(r['type']), r['Maand'][:7])] += r['Mutatie']
            bad = 0
            for k in set(mw) | set(gw):
                if abs(mw.get(k, 0) - gw.get(k, 0)) > 0.01:
                    print(f"[FOUT] W-aansluiting {k}: matrix {mw.get(k,0):.2f} vs gl {gw.get(k,0):.2f}"); bad += 1; ok = False
            print(f"[{'OK ' if bad==0 else 'FOUT'}] W-aansluiting matrix<->grootboekdetail: {bad} afwijkingen op {len(set(mw)|set(gw))} cellen")

        # 4. onbekende typen
        onbekend = {str(r['type']) for r in matrix} - KNOWN
        if onbekend:
            print(f"[LET OP] typen buiten de standaardlijst: {sorted(onbekend)}; deze komen zichtbaar in de restpost 'Niet geclassificeerd'")
        else:
            print("[OK ] alle typen vallen binnen de standaardclassificatie")

        # 5. kerncijfers
        per_liq = defaultdict(float)
        for r in matrix:
            if str(r['type']) in LIQ: per_liq[r['Maand'][:7]] += r['Mutatie']
        for r in tech:
            if str(r['type']) in LIQ: per_liq[r['Maand'][:7]] += r['Mutatie']
        saldo = d.get('beginsaldo', 0.0)
        print(f"Maanden: {months[0]} t/m {months[-1]} ({len(months)}), beginsaldo {saldo:.2f}")
        for m in months:
            saldo += per_liq.get(m, 0.0)
        print(f"Eindsaldo liquide middelen: {saldo:.2f}")
        jaren = sorted({m[:4] for m in months})
        for j in jaren:
            omzet = -sum(r['Mutatie'] for r in matrix if str(r['type']) == '110' and r['Maand'].startswith(j))
            res = -sum(r['Mutatie'] for r in matrix if r['balance_type'] == 'W' and r['Maand'].startswith(j))
            print(f"{j}: omzet {omzet:.2f}, resultaat {res:.2f}")

    print("\nEINDOORDEEL:", "ALLES OK, bouwen kan" if ok else "AFWIJKINGEN, eerst herstellen, dan opnieuw valideren")
    sys.exit(0 if ok else 1)

if __name__ == '__main__':
    main()
