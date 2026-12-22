#!/usr/bin/env python3
"""Bouwt de cockpit-HTML uit een gevuld datablok en de geteste template.

Gebruik:
    python3 build_dashboard.py data.json out/ [--title "E-commerce Cockpit"] [--logo pad/naar/logo.png]

Levert twee bestanden in de uitvoermap:
  <basename>.html              versie zonder documentskelet, om als artifact te publiceren (de
                               omgeving voegt zelf doctype, head en body toe)
  <Titel>-standalone.html      compleet HTML-document om te versturen of zelf te hosten

De template (assets/template.html) bevat de placeholders __DATA__, __LOGO__, __TITLE__, __DESCRIPTION__ en
__TABS__ (de tabbalk wordt door de cockpit zelf opgebouwd en blijft in de template leeg).
Bouw altijd via dit script; schrijf de HTML nooit zelf uit, dan vervallen de garanties van de geteste template.
"""
import argparse, base64, json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REQUIRED = ["meta", "controls", "lineCols", "groups", "items", "accounts", "invoices", "lines"]
# per skill: assets/cockpit.json met {"title": ..., "basename": ..., "description": ...} als standaardwaarden
COCKPIT = {}
_cj = os.path.join(ROOT, "assets", "cockpit.json")
if os.path.exists(_cj):
    COCKPIT = json.load(open(_cj, encoding="utf-8"))

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("data"); ap.add_argument("outdir", nargs="?", default="out")
    ap.add_argument("--title", help="Titel in tabblad en merkbalk (standaard: meta.title uit het datablok)")
    ap.add_argument("--description", help="Meta-omschrijving van de pagina (standaard afgeleid van de titel)")
    ap.add_argument("--doc-title", help="Titel van het document als die moet afwijken van de titel in de merkbalk (bijv. 'E-commerce Cockpit demo')")
    ap.add_argument("--logo", help="Optioneel: eigen PNG/SVG voor de merkbalk, liefst wit op transparant")
    ap.add_argument("--template", default=os.path.join(ROOT, "assets", "template.html"))
    ap.add_argument("--basename", help="Bestandsnaam zonder extensie voor de versie zonder documentskelet (standaard: titel in kleine letters)")
    a = ap.parse_args()

    data = json.loads(open(a.data, encoding="utf-8").read())
    for key in REQUIRED:
        if key not in data:
            sys.exit(f"FOUT: datablok mist '{key}'; draai eerst build_data.py of make_fixture.py")
    title = a.title or COCKPIT.get("title") or data["meta"].get("title") or "Cockpit"
    data["meta"]["title"] = title
    desc = a.description or (title + " voor " + (data["meta"].get("divisionName") or "Exact Online") + ": " + (COCKPIT.get("description") or "cijfers uit de verkoopfacturen") + ", stand " + str(data["meta"].get("generated")) + ".")
    payload = json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")

    logo = ""
    if a.logo:
        mime = "image/svg+xml" if a.logo.lower().endswith(".svg") else "image/png"
        logo = ('<img src="data:' + mime + ";base64," + base64.b64encode(open(a.logo, "rb").read()).decode()
                + '" alt=""><div class="rule"></div>')

    tpl = open(a.template, encoding="utf-8").read()
    body = (tpl.replace("<title>__TITLE__</title>", "<title>" + (a.doc_title or title) + "</title>", 1)
               .replace("__DATA__", payload).replace("__LOGO__", logo).replace("__TITLE__", title)
               .replace("__DESCRIPTION__", desc.replace('"', "&quot;")).replace("__TABS__", ""))
    leftover = re.findall(r"__[A-Z_]+__", body)
    if leftover:
        sys.exit("FOUT: placeholder niet vervangen: " + ", ".join(sorted(set(leftover))))

    os.makedirs(a.outdir, exist_ok=True)
    basename = a.basename or COCKPIT.get("basename") or re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-")
    art = os.path.join(a.outdir, basename + ".html")
    with open(art, "w", encoding="utf-8") as fh:
        fh.write(body)
    head, rest = body.split('<div class="brandbar">', 1)
    standalone = ('<!DOCTYPE html>\n<html lang="nl">\n<head>\n<meta charset="utf-8">\n'
                  '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n'
                  + head + '</head>\n<body>\n<div class="brandbar">' + rest + '</body>\n</html>\n')
    sa = os.path.join(a.outdir, re.sub(r"[^A-Za-z0-9]+", "-", title).strip("-") + "-standalone.html")
    with open(sa, "w", encoding="utf-8") as fh:
        fh.write(standalone)
    print("pagina    :", art, os.path.getsize(art), "bytes")
    print("standalone:", sa, os.path.getsize(sa), "bytes")
    if os.path.getsize(art) > 15_000_000:
        print("LET OP: bestand nadert 16 MB, de grens voor een gepubliceerde pagina; haal minder boekjaren op")

if __name__ == "__main__":
    main()
