#!/usr/bin/env python3
"""Controleprotocol op het datamodel (fixture of momentopname), vóór het bouwen.

Gebruik:
    python validate_data.py data.json

Controleert:
1. Elke response is geslaagd (success: true) en heeft de verwachte vorm (analyze_data: results.rows; read_operation: data,
   eventueel als lijst van pagina's).
2. Dubbel boekhouden: de grootboekmatrix sommeert per maand naar nul (elke boeking is in evenwicht); idem de
   jaarafsluitingsregels. Wijkt een maand af, dan is de synchronisatie onvolledig of een pagina vergeten.
3. Aansluitingen tussen de datasets: omzet per klant, omzet en kostprijs per artikel en de W&V per kostenplaats
   sommeren per maand exact op de matrix. Zo valt elke vergeten pagina of verkeerd overgenomen rij op.
4. Open posten: som van de openstaande debiteuren tegenover het grootboeksaldo van de debiteurenrekeningen (type 20/21)
   op de stand-datum. Een verschil is geen fout (niet-afgeletterde ontvangsten staan niet in Cashflow/Receivables),
   maar wordt gemeld.
5. Budget: tekenconventie, aantal scenario's, periodes buiten 1–12.
6. Rekeningtypen buiten de standaardlijst (gaan zichtbaar naar 'Niet geclassificeerd').
7. Kerncijfers ter referentie: omzet en resultaat per boekjaar, liquide middelen op de stand.

Exit-code 0 = alles OK; 1 = afwijkingen (niet bouwen, eerst herstellen).
"""
import json, sys
from collections import defaultdict

KNOWN = {10, 12, 14, 16, 20, 21, 22, 24, 25, 26, 27, 29, 30, 32, 35, 40, 45, 50, 52, 55, 60, 90, 100,
         110, 111, 120, 121, 122, 123, 125, 126, 130, 140, 150, 160, 300, 301, 302}
TOL = 0.05  # afronding; bedragen in het grootboek zijn op de cent


def rows_of(resp):
    if resp is None:
        return []
    if isinstance(resp, list):
        out = []
        for p in resp:
            out += rows_of(p)
        return out
    if isinstance(resp, dict):
        if 'results' in resp and isinstance(resp['results'], dict):
            return resp['results'].get('rows', []) or []
        if 'data' in resp:
            return resp.get('data', []) or []
    return []


def check_success(resp, name, problems):
    if resp is None:
        return
    if isinstance(resp, list):
        for p in resp:
            check_success(p, name, problems)
        return
    if isinstance(resp, dict) and resp.get('success') is False:
        problems.append(f"{name}: response heeft success=false ({resp.get('error') or resp.get('message')})")


def validate(data, verbose=True):
    problems, notes = [], []
    log = (lambda *a: print(*a)) if verbose else (lambda *a: None)
    R = data.get('responses', {})
    stand = data['meta']['stand']
    stand_m = stand[:7]
    for key in ('glMatrix', 'closing310', 'glOpening', 'revenueByCustomer', 'itemMargin', 'costCenterPL', 'budgets', 'receivables', 'payables'):
        if key not in R:
            (problems if key == 'glMatrix' else notes).append(f"dataset '{key}' ontbreekt" + ('' if key == 'glMatrix' else ' (cockpit toont dan een lege staat)'))
        check_success(R.get(key), key, problems)

    # analyze_data kapt stil af op 10.000 rijen: een vol antwoord is dus niet compleet
    for key in ('glMatrix', 'closing310', 'glOpening', 'revenueByCustomer', 'itemMargin', 'costCenterPL'):
        pages = R.get(key) if isinstance(R.get(key), list) else [R.get(key)]
        if any(len(rows_of(p)) >= 10000 for p in pages):
            problems.append(f"{key}: een antwoord bevat 10.000 rijen en is afgekapt; haal de dataset per boekjaar op ({key}-2025.json, {key}-2026.json)")
    for key in ('budgets', 'receivables', 'payables'):
        pages = R.get(key) if isinstance(R.get(key), list) else [R.get(key)]
        last = pages[-1] if pages else None
        if isinstance(last, dict) and (last.get('next_page') or {}).get('page_token'):
            problems.append(f"{key}: de laatste pagina verwijst naar een volgende; haal de rest op met page_token")

    if data['meta'].get('ontbreekt'):
        notes.append('niet opgehaald: ' + ', '.join(data['meta']['ontbreekt']) + '; noem dit in de overdracht (leeg opgehaald is iets anders: sla dan het lege antwoord op)')

    matrix = [r for r in rows_of(R.get('glMatrix')) if r.get('Maand')]
    if not matrix:
        problems.append('glMatrix bevat geen rijen')
        return False, problems
    gl = {}
    per_month = defaultdict(float)
    for r in matrix:
        gl[str(r.get('code')).strip()] = (int(r.get('type') or 0), r.get('balance_type'))
        per_month[r['Maand'][:7]] += float(r.get('Mutatie') or 0)
    months = sorted(per_month)
    log(f"grootboekmatrix: {len(matrix)} rijen, {len(gl)} rekeningen, {months[0]} t/m {months[-1]}")
    for m in months:
        s = per_month[m]
        if abs(s) > TOL:
            problems.append(f"dubbel boekhouden: matrix sommeert niet naar nul in {m} ({s:.2f})")
        else:
            log(f"[OK ] maandbalans {m}: {s:.4f}")
    closing = rows_of(R.get('closing310'))
    pc = defaultdict(float)
    for r in closing:
        pc[r['Maand'][:7]] += float(r.get('Mutatie') or 0)
    for m, s in pc.items():
        if abs(s) > TOL:
            problems.append(f"jaarafsluiting (310) sommeert niet naar nul in {m} ({s:.2f})")
    if closing:
        log(f"[OK ] jaarafsluitingsregels: {len(closing)} rijen in {sorted(pc)}")

    # aansluitingen
    rev = defaultdict(float); cogs = defaultdict(float); w_by_type = defaultdict(float)
    for r in matrix:
        t, bt = gl[str(r.get('code')).strip()]
        m = r['Maand'][:7]
        if t == 110: rev[m] += -float(r['Mutatie'])
        if t == 111: cogs[m] += float(r['Mutatie'])
        if bt == 'W': w_by_type[(m, t)] += float(r['Mutatie'])
    cust = rows_of(R.get('revenueByCustomer'))
    if cust:
        c = defaultdict(float)
        for r in cust: c[r['Maand'][:7]] += float(r.get('Omzet') or 0)
        for m in set(rev) | set(c):
            if abs(rev.get(m, 0) - c.get(m, 0)) > TOL:
                problems.append(f"omzet per klant sluit niet aan op de matrix in {m}: {c.get(m,0):.2f} vs {rev.get(m,0):.2f}")
        log(f"[OK ] omzet per klant sluit aan ({len(cust)} rijen)" if not any('omzet per klant' in p for p in problems) else '')
    items = rows_of(R.get('itemMargin'))
    if items:
        io = defaultdict(float); ik = defaultdict(float)
        for r in items:
            io[r['Maand'][:7]] += float(r.get('Omzet') or 0); ik[r['Maand'][:7]] += float(r.get('Kostprijs') or 0)
        for m in set(rev) | set(io):
            if abs(rev.get(m, 0) - io.get(m, 0)) > TOL:
                problems.append(f"omzet per artikel sluit niet aan in {m}: {io.get(m,0):.2f} vs {rev.get(m,0):.2f}")
        for m in set(cogs) | set(ik):
            if abs(cogs.get(m, 0) - ik.get(m, 0)) > TOL:
                problems.append(f"kostprijs per artikel sluit niet aan in {m}: {ik.get(m,0):.2f} vs {cogs.get(m,0):.2f}")
        log(f"[OK ] artikelmarge sluit aan ({len(items)} rijen)" if not any('artikel' in p for p in problems) else '')
    cc = rows_of(R.get('costCenterPL'))
    if cc:
        agg = defaultdict(float)
        for r in cc: agg[(r['Maand'][:7], int(r.get('type') or 0))] += float(r.get('Mutatie') or 0)
        for k in set(agg) | set(w_by_type):
            if abs(agg.get(k, 0) - w_by_type.get(k, 0)) > TOL:
                problems.append(f"kostenplaatsen sluiten niet aan op de matrix voor maand/type {k}: {agg.get(k,0):.2f} vs {w_by_type.get(k,0):.2f}")
        log(f"[OK ] kostenplaatsen sluiten aan ({len(cc)} rijen)" if not any('kostenplaatsen' in p for p in problems) else '')

    # open posten vs grootboek
    bal = defaultdict(float)
    for r in matrix + closing + rows_of(R.get('glOpening')):
        if r.get('Maand') and r['Maand'][:7] > stand_m:
            continue
        bal[str(r.get('code')).strip()] += float(r.get('Mutatie') or r.get('Beginstand') or 0)
    deb_gl = sum(v for c, v in bal.items() if gl.get(c, (0,))[0] in (20, 21))
    cred_gl = -sum(v for c, v in bal.items() if gl.get(c, (0,))[0] == 22)
    recv = rows_of(R.get('receivables')); pay = rows_of(R.get('payables'))
    recv_sum = sum(-float(r.get('AmountDC') or 0) for r in recv)
    pay_sum = sum(float(r.get('AmountDC') or 0) for r in pay)
    for label, a, b in (('debiteuren', recv_sum, deb_gl), ('crediteuren', pay_sum, cred_gl)):
        if abs(a - b) > 1:
            notes.append(f"open {label} ({a:,.2f}) ≠ grootboeksaldo ({b:,.2f}); verschil {a-b:,.2f} = doorgaans niet-afgeletterde betalingen of posten zonder factuur")
        else:
            log(f"[OK ] open {label} sluiten aan op het grootboek ({a:,.2f})")

    # budget
    bud = rows_of(R.get('budgets'))
    if bud:
        scen = sorted({r.get('BudgetScenarioCode') for r in bud})
        per = {int(r.get('ReportingPeriod') or 0) for r in bud}
        rev_b = [r for r in bud if gl.get(str(r.get('GLAccountCode')).strip(), (0,))[0] == 110]
        neg = sum(1 for r in rev_b if float(r.get('AmountDC') or 0) < 0)
        conv = 'grootboekteken (omzet negatief)' if rev_b and neg >= len(rev_b) / 2 else 'absoluut (omzet positief)'
        log(f"budget: {len(bud)} regels, scenario's {scen}, tekenconventie {conv}")
        if len(scen) > 1: notes.append(f"meerdere budgetscenario's ({', '.join(map(str, scen))}); de cockpit toont het eerste, benoem de keuze")
        if per - set(range(1, 13)): notes.append(f"budgetperiodes buiten 1–12 ({sorted(per - set(range(1,13)))}): periode ≠ maand, overleg voordat je budget toont")
    else:
        notes.append('geen budget in de data; het budgetblok toont een lege staat en de prognose werkt zonder budget')

    unknown = sorted({t for t, bt in gl.values() if t not in KNOWN})
    if unknown:
        notes.append(f"rekeningtypen buiten de standaardlijst: {unknown} (gaan naar 'Niet geclassificeerd')")

    t90 = defaultdict(float)
    for (m, t), v in w_by_type.items():
        if t == 90: t90[m[:4]] += v
    if any(abs(v) > TOL for v in t90.values()):
        notes.append('resultaatrekeningen zonder rekeningtype (Type 90): ' + ', '.join(f'{y} {v:,.2f}' for y, v in sorted(t90.items())) + '; deze staan als "Niet geclassificeerd" in de W&V. Omzet en marge kunnen daardoor te laag zijn: leg de rekeningen aan de gebruiker voor')

    # kerncijfers
    years = sorted({m[:4] for m in months})
    for y in years:
        o = sum(v for m, v in rev.items() if m.startswith(y))
        res = -sum(v for (m, t), v in w_by_type.items() if m.startswith(y))
        log(f"kerncijfers {y}: omzet {o:,.0f} · resultaat {res:,.0f}")
    liq = sum(v for c, v in bal.items() if gl.get(c, (0,))[0] in (10, 12, 14, 16))
    log(f"liquide middelen per {stand_m}: {liq:,.0f} · open debiteuren {recv_sum:,.0f} ({len(recv)}) · open crediteuren {pay_sum:,.0f} ({len(pay)})")
    if months[-1] == stand_m:
        log(f"[LET OP] {stand_m} is de lopende maand: de cockpit markeert die als voorlopig")
    for n in notes:
        log(f"[LET OP] {n}")
    for p in problems:
        log(f"[FOUT] {p}")
    return (not problems), problems


if __name__ == '__main__':
    data = json.load(open(sys.argv[1], encoding='utf-8'))
    ok, problems = validate(data, verbose=True)
    print('\nRESULTAAT:', 'OK, bouwen kan' if ok else f'{len(problems)} afwijking(en); eerst herstellen')
    sys.exit(0 if ok else 1)
