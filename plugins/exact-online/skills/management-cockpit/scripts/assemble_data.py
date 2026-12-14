#!/usr/bin/env python3
"""Zet losse, letterlijk opgeslagen tool-resultaten om naar één datamodel (data.json) voor build_cockpit.py.

Gebruik:
    python assemble_data.py <map-met-resultaten> data.json --stand 2026-09-22 --division 1234567 --name "Naam B.V."

Verwachte bestanden in de map (elk het ongewijzigde JSON-antwoord van de connector, of een JSON-export van analyze_data;
gesplitst ophalen mag: glMatrix-1.json, glMatrix-2.json, …):
    glMatrix.json            analyze_data  grootboekmatrix per maand (t0.Type != 310)
    closing310.json          analyze_data  jaarafsluitingsregels (t0.Type = 310)         — mag ontbreken
    glOpening.json           analyze_data  beginstand vóór het eerste jaar                 — mag ontbreken
    revenueByCustomer.json   analyze_data  omzet per relatie per maand
    itemMargin.json          analyze_data  omzet, kostprijs en aantal per artikel per maand
    costCenterPL.json        analyze_data  W&V per kostenplaats/kostendrager/rekeningtype per maand
    budgets.json             read_operation Budget/Budgets (bij paginering: budgets-1.json, budgets-2.json, …)
    receivables.json         read_operation Bulk Cashflow/Receivables (paginering: receivables-1.json, …)
    payables.json            read_operation Bulk Cashflow/Payments
    administrations.json     list_administrations                                          — mag ontbreken

Grote tool-resultaten slaat de omgeving zelf al als bestand op (het pad staat in de melding); kopieer dat bestand
onder de juiste naam naar de map. Kleine resultaten schrijf je letterlijk weg. Nooit inkorten of samenvatten.
"""
import argparse, glob, json, os, pathlib, sys

KEYS = ['glMatrix', 'closing310', 'glOpening', 'revenueByCustomer', 'itemMargin', 'costCenterPL', 'budgets', 'receivables', 'payables', 'administrations']


def wrap(rows):
    """Kale rijen (export) in dezelfde vorm als een gewoon analyze_data-antwoord."""
    return {'success': True, 'results': {'rows': rows, 'total_rows': len(rows)}}


def load(path):
    """Leest een antwoord van de connector, een JSON-export (één object per regel) of een kale lijst."""
    with open(path, encoding='utf-8') as fh:
        txt = fh.read().strip()
    try:
        doc = json.loads(txt)
    except json.JSONDecodeError:
        lines = [l for l in txt.splitlines() if l.strip()]
        try:
            return wrap([json.loads(l) for l in lines])
        except json.JSONDecodeError:
            pass
        # sommige tool-resultaten zijn in een tekstblok verpakt; probeer het eerste JSON-object te vinden
        start = txt.find('{')
        if start < 0:
            sys.exit(f"FOUT: {path} bevat geen JSON")
        try:
            return json.loads(txt[start:txt.rfind('}') + 1])
        except json.JSONDecodeError as e:
            sys.exit(f"FOUT: {path} is geen geldige JSON ({e}); sla het antwoord letterlijk en volledig op")
    if isinstance(doc, list):
        return wrap(doc)
    if isinstance(doc, dict) and doc.get('error_code') == 'EXPORT_EMPTY':
        return wrap([])
    if isinstance(doc, dict) and not any(k in doc for k in ('success', 'results', 'data', 'administrations')):
        return wrap([doc])   # export met precies één rij
    return doc


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('map')
    ap.add_argument('uitvoer')
    ap.add_argument('--stand', required=True, help='datum van de momentopname, JJJJ-MM-DD')
    ap.add_argument('--division', required=True, type=int, help='administratiecode (division) in Exact Online')
    ap.add_argument('--name', required=True, help='naam van de administratie')
    args = ap.parse_args()
    d = pathlib.Path(args.map)
    responses, ontbreekt = {}, []
    for key in KEYS:
        single = d / f'{key}.json'
        pages = sorted(glob.glob(str(d / f'{key}-*.json')), key=lambda p: int(pathlib.Path(p).stem.split('-')[-1]))
        if single.exists() and pages:
            pages = [str(single)] + pages
        if single.exists() and not pages:
            responses[key] = load(single)
        elif pages:
            responses[key] = [load(p) for p in pages]
        else:
            if key == 'glMatrix':
                print('FOUT: glMatrix.json ontbreekt', file=sys.stderr); sys.exit(1)
            responses[key] = {'success': True, 'results': {'rows': [], 'total_rows': 0}} if key in ('closing310', 'glOpening', 'revenueByCustomer', 'itemMargin', 'costCenterPL') \
                else ({'administrations': []} if key == 'administrations' else {'success': True, 'data': [], 'result_count': 0})
            if key != 'administrations':
                ontbreekt.append(key)
                print(f"[LET OP] {key} ontbreekt; de cockpit meldt dat dit niet is opgehaald")
    data = {
        'meta': {'fixture': False, 'ontbreekt': ontbreekt, 'stand': args.stand, 'valuta': 'EUR', 'division': args.division, 'name': args.name,
                 'omschrijving': f'Momentopname uit Exact Online van {args.stand}'},
        'responses': responses,
    }
    with open(args.uitvoer, 'w', encoding='utf-8') as fh:
        json.dump(data, fh, ensure_ascii=False, separators=(',', ':'))
    print(f"OK: {args.uitvoer} geschreven ({os.path.getsize(args.uitvoer):,} bytes). Draai nu validate_data.py.")


if __name__ == '__main__':
    main()
