#!/usr/bin/env python3
"""Voegt de templatedelen en de aanroepen (dashboard_calls.json) samen tot één bestand.

Gebruik: python3 scripts/build_dashboard.py <werkmap> [uitvoerbestand] [--standalone]
Zonder --standalone heeft het resultaat bewust geen <html>/<head>/<body>, voor omgevingen die zelf de pagina eromheen zetten.
Met --standalone komt er een compleet, zelfstandig te hosten HTML-document uit (eigen head, favicon, lang="nl").
De titel komt uit admins.json (veld title), anders "Intercompany Cockpit".
"""
import sys, os, json, glob, re

ARGS = [a for a in sys.argv[1:] if not a.startswith('--')]
STANDALONE = '--standalone' in sys.argv
WORK = ARGS[0] if ARGS else '.'
OUT = ARGS[1] if len(ARGS) > 1 else os.path.join(WORK, 'intercompany_cockpit' + ('_standalone' if STANDALONE else '') + '.html')
HERE = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.path.join(os.path.dirname(HERE), 'assets')

parts = sorted(glob.glob(os.path.join(ASSETS, 'parts', '*')))
head = open(parts[0], encoding='utf-8').read()
body = ''.join(open(p, encoding='utf-8').read() for p in parts[1:])
calls_path = os.path.join(WORK, 'dashboard_calls.json')
if not os.path.exists(calls_path):
    sys.exit(f'niet gevonden: {calls_path} (draai eerst make_fixture.py of assemble_calls.py)')
data = open(calls_path, encoding='utf-8').read().replace('</', '<\\/')
out = (head + body).replace('/*DATA*/', data)
title = None
try:
    admins = json.load(open(os.path.join(WORK, 'admins.json'), encoding='utf-8'))
    title = admins.get('title') if isinstance(admins, dict) else None
except Exception:
    pass
if title:
    out = out.replace('<title>Intercompany Cockpit</title>', f'<title>{title}</title>', 1)
if STANDALONE:
    favicon = ("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='6' fill='%2340687b'/%3E"
               "%3Crect x='6' y='17' width='5' height='9' rx='1' fill='%23fff'/%3E%3Crect x='13.5' y='11' width='5' height='15' rx='1' fill='%23fbae3e'/%3E"
               "%3Crect x='21' y='6' width='5' height='20' rx='1' fill='%23fff'/%3E%3C/svg%3E")
    cut = out.index('</style>') + len('</style>')
    desc = 'Intercompany Cockpit op Exact Online: aansluiting tussen groepsmaatschappijen, rekening-courant, factuurspiegel, omzet tegenover kosten, open posten en eliminaties voor de consolidatie.'
    out = ('<!doctype html>\n<html lang="nl">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">\n'
           f'<meta name="description" content="{desc}">\n<meta name="theme-color" content="#40687b">\n<link rel="icon" href="{favicon}">\n'
           + out[:cut] + '\n</head>\n<body>\n' + out[cut:] + '\n</body>\n</html>\n')
# bouwcontrole: geen plaatshouder over en niets dat de pagina van buiten laadt (koppelingen naar Exact in de data mogen)
shell = (head + body)
problems = []
if '/*DATA*/' in out: problems.append('plaatshouder /*DATA*/ is niet gevuld')
for m in re.finditer(r'<(?:link|script|img|iframe)[^>]+(?:href|src)=["\'](https?:)?//[^"\']+', shell): problems.append('externe bron in het sjabloon: ' + m.group(0)[:80])
if re.search(r'@import|url\(\s*["\']?https?:', shell): problems.append('externe stylesheet of font in het sjabloon')
if problems:
    sys.exit('bouw afgebroken: ' + '; '.join(problems))
open(OUT, 'w', encoding='utf-8').write(out)
print(f'geschreven: {OUT} ({len(out)/1024:.0f} kB, {len(parts)} delen)')
