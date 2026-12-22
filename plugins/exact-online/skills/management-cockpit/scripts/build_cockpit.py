#!/usr/bin/env python3
"""Bouw de Management Cockpit uit een datamodel (fixture of momentopname) naar één HTML-bestand.

Gebruik:
    python build_cockpit.py data.json uitvoer.html [opties]

Opties:
    --title "Management Cockpit"   titel in merkbalk en browsertab
    --maker "Naam kantoor"         naam in de voettekst (leeg = geen)
    --logo pad/naar/logo.png       klein PNG/SVG-logo voor de merkbalk (licht/wit werkt het best)
    --standalone                   volledig HTML-document (doctype/head/body) om zelf te hosten;
                                   zonder deze vlag: artifact-versie zonder skelet (de Artifact-tool voegt het skelet toe)
    --no-live                      geen Demo/Live-schakelaar (bijvoorbeeld voor een publieke demo)
    --division 1234567             administratiecode die de live-modus standaard opent
    --auto-live                    schakel bij openen direct naar live (vereist de mcp-capability in het artifact)
    --server "..."                 weergavenaam van de connector in claude.ai (standaard: Exact Online AI Connect, by iWebDevelopment)

Het script voert dezelfde harde controles uit als validate_data.py (maandbalans, aansluitingen)
en weigert te bouwen bij afwijkingen: liever geen cockpit dan een cockpit met verkeerde cijfers.
"""
import argparse, base64, json, pathlib, sys

HERE = pathlib.Path(__file__).resolve().parent
ASSETS = HERE.parent / 'assets'
sys.path.insert(0, str(HERE))
from validate_data import validate  # noqa: E402


def fail(msg):
    print(f"FOUT: {msg}", file=sys.stderr)
    sys.exit(1)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('invoer')
    ap.add_argument('uitvoer')
    ap.add_argument('--title', default='Management Cockpit')
    ap.add_argument('--maker', default='')
    ap.add_argument('--logo', default='')
    ap.add_argument('--standalone', action='store_true')
    ap.add_argument('--no-live', action='store_true')
    ap.add_argument('--division', default='')
    ap.add_argument('--auto-live', action='store_true')
    ap.add_argument('--server', default='Exact Online AI Connect, by iWebDevelopment')
    args = ap.parse_args()

    data = json.load(open(args.invoer, encoding='utf-8'))
    if 'meta' not in data or 'responses' not in data:
        fail("datamodel mist 'meta' of 'responses' (zie references/data-ophalen.md)")
    if 'stand' not in data['meta']:
        fail("meta.stand ontbreekt (JJJJ-MM-DD)")
    ok, problems = validate(data, verbose=False)
    if not ok:
        for p in problems:
            print(f"FOUT: {p}", file=sys.stderr)
        fail("data komt niet door het controleprotocol; herstel eerst (zie validate_data.py)")

    config = {
        'standalone': args.standalone,
        'server': args.server,
        'maker': args.maker,
        'title': args.title,
        'defaultDivision': int(args.division) if args.division else None,
        'autoLive': bool(args.auto_live),
    }
    logo_html = ''
    if args.logo:
        p = pathlib.Path(args.logo)
        if not p.exists():
            fail(f"logo niet gevonden: {p}")
        mime = 'image/svg+xml' if p.suffix.lower() == '.svg' else f"image/{p.suffix.lstrip('.').lower() or 'png'}"
        uri = f"data:{mime};base64," + base64.b64encode(p.read_bytes()).decode()
        logo_html = f'<img class="logo" src="{uri}" alt=""><div class="rule"></div>'

    srcseg = '' if args.no_live else (
        '<div class="srcseg" id="srcseg" role="group" aria-label="Databron">'
        '<button type="button" data-src="demo" aria-pressed="true">' + ('Demo' if data['meta'].get('fixture') else 'Momentopname') + '</button>'
        '<button type="button" data-src="live" aria-pressed="false" disabled title="Live-koppeling wordt gecontroleerd…">Live</button>'
        '</div>')
    read = lambda name: (ASSETS / name).read_text(encoding='utf-8')
    fixture_js = json.dumps(data, ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/')
    html = read('template.html')
    html = html.replace('__TITLE__', args.title).replace('__CSS__', read('styles.css')).replace('__SRCSEG__', srcseg)
    html = html.replace('<div class="left">\n      <div>', '<div class="left">\n      ' + logo_html + '<div>', 1)
    html = html.replace('__CONFIG__', json.dumps(config)).replace('__FIXTURE__', fixture_js)
    html = html.replace('__CHARTS__', read('charts.js')).replace('__MODEL__', read('model.js')).replace('__APP__', read('app.js'))
    if args.standalone:
        head, rest = html.split('<header', 1)
        html = ('<!doctype html>\n<html lang="nl">\n<head>\n<meta charset="utf-8">\n'
                '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n'
                '<meta name="robots" content="noindex">\n' + head + '</head>\n<body>\n<header' + rest + '\n</body>\n</html>\n')
    out = pathlib.Path(args.uitvoer)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(html, encoding='utf-8')
    soort = 'zelfstandig HTML-document' if args.standalone else 'artifact-versie (zonder skelet)'
    print(f"OK: {out} geschreven ({len(html):,} bytes, {soort}, {'zonder' if args.no_live else 'met'} live-schakelaar).")


if __name__ == '__main__':
    main()
