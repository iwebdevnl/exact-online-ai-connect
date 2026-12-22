#!/usr/bin/env python3
"""Voegt de templatedelen en de data samen tot één artifact-bestand.

Gebruik: python3 scripts/build_dashboard.py <werkmap> [uitvoerbestand] [--standalone]
Zonder --standalone heeft het resultaat bewust geen <html>/<head>/<body>; de Artifact-tool voegt die toe.
Met --standalone komt er een compleet, zelfstandig te hosten HTML-document uit (eigen head, favicon, lang="nl").
"""
import sys, os, re, json, glob

ARGS = [a for a in sys.argv[1:] if not a.startswith('--')]
STANDALONE = '--standalone' in sys.argv
WORK = ARGS[0] if ARGS else '.'
OUT = ARGS[1] if len(ARGS) > 1 else os.path.join(WORK, 'debiteuren_cockpit' + ('_standalone' if STANDALONE else '') + '.html')
HERE = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.path.join(os.path.dirname(HERE), 'assets')

parts = sorted(glob.glob(os.path.join(ASSETS, 'parts', '*')))
head_tpl = open(parts[0], encoding='utf-8').read()           # 01_head: title, fonts, style
body_tpl = ''.join(open(p, encoding='utf-8').read() for p in parts[1:])
tpl = head_tpl + body_tpl
data = open(os.path.join(WORK, 'dashboard_data.json'), encoding='utf-8').read()
# JSON veilig in een <script>-blok: sluit-tags onschadelijk maken
data = data.replace('</', '<\\/')
out = tpl.replace('/*DATA*/', data)
try:
    admins = json.load(open(os.path.join(WORK, 'admins.json'), encoding='utf-8'))
    title = next((a.get('title') for a in admins if a.get('title')), None)
    if title:
        out = out.replace('<title>Debiteurenbeheer Cockpit</title>', f'<title>{title}</title>', 1)
except Exception:
    pass
if STANDALONE:
    head_len = len(head_tpl)
    # de vervangingen (/*DATA*/, titel) zitten alleen in het body-deel of veranderen de lengte van het head-deel niet
    head_out = out[:head_len] if '/*DATA*/' not in head_tpl else head_tpl
    # titel kan in het head-deel vervangen zijn (andere lengte): opnieuw splitsen op het einde van </style>
    cut = out.index('</style>') + len('</style>')
    head_out, body_out = out[:cut], out[cut:]
    favicon = ("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='6' fill='%2340687b'/%3E"
               "%3Crect x='6' y='17' width='5' height='9' rx='1' fill='%23fff'/%3E%3Crect x='13.5' y='11' width='5' height='15' rx='1' fill='%23fbae3e'/%3E"
               "%3Crect x='21' y='6' width='5' height='20' rx='1' fill='%23fff'/%3E%3C/svg%3E")
    desc = f'Debiteurenbeheer Cockpit op Exact Online: openstaande posten, ouderdom, betaalgedrag, verwachte ontvangsten, werklijst met klantdossiers en herinneringen.'
    out = ('<!doctype html>\n<html lang="nl">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">\n'
           f'<meta name="description" content="{desc}">\n<meta name="theme-color" content="#40687b">\n<link rel="icon" href="{favicon}">\n'
           + head_out + '\n</head>\n<body>\n' + body_out + '\n</body>\n</html>\n')
# bouwcontroles: liever stoppen dan een kapotte of onvolledige pagina opleveren
assert '/*DATA*/' not in out, 'plaatshouder /*DATA*/ niet gevuld'
assert not re.search(r'(?:src|href)="https?://(?!start\.exactonline|mail\.google)', out), 'extern bestand in de pagina'
open(OUT, 'w', encoding='utf-8').write(out)
print(f'geschreven: {OUT} ({len(out)/1024:.0f} kB, {len(parts)} delen)')
