#!/usr/bin/env python3
"""Bouwt het BTW-aangifte Dashboard uit assets/template.html en <werkmap>/dashboard_data.json.

Gebruik: python3 build_dashboard.py <werkmap> [--out btw-dashboard.html] [--standalone]

Zonder --standalone: de artifact-versie zonder <html>/<head>/<body> (de Artifact-tool voegt het skelet toe).
Met --standalone: een volledig HTML-document om als bestand te openen of zelf te hosten.
Het script weigert te bouwen als de data onvolledig is of als de pagina iets van buiten zou laden.
"""
import json, os, re, sys


def fail(msg):
    print(f"FOUT: {msg}", file=sys.stderr); sys.exit(1)


def main():
    argv = sys.argv[1:]
    out_name = "btw-dashboard.html"
    if "--out" in argv:
        i = argv.index("--out"); out_name = argv[i + 1]; del argv[i:i + 2]
    standalone = "--standalone" in argv
    args = [a for a in argv if not a.startswith("--")]
    if not args: print(__doc__); sys.exit(1)
    work = args[0]
    here = os.path.dirname(os.path.abspath(__file__))
    tpl = open(os.path.join(here, "..", "assets", "template.html"), encoding="utf-8").read()
    data_path = os.path.join(work, "dashboard_data.json")
    if not os.path.exists(data_path): fail(f"{data_path} ontbreekt; draai eerst analyse.py")
    data = json.load(open(data_path, encoding="utf-8"))
    if not data.get("admins") or not data.get("tijdvakken"): fail("dashboard_data.json bevat geen administraties of tijdvakken")
    for a in data["admins"]:
        for t in data["tijdvakken"]:
            if t["key"] not in a.get("tijdvakken", {}): fail(f"{a.get('name')}: tijdvak {t['key']} ontbreekt in de data")
    try:
        blob = json.dumps(data, ensure_ascii=False, allow_nan=False).replace("</", "<\\/")
    except ValueError:
        fail("de data bevat NaN of oneindig; herstel de bron en draai analyse.py opnieuw")
    if tpl.count("/*DATA*/") != 1: fail("de template hoort precies één plaatshouder /*DATA*/ te hebben")
    html = tpl.replace("/*DATA*/", blob)
    shell = tpl.replace("/*DATA*/", "")
    if re.search(r"<link\b|@import|url\(\s*['\"]?https?:|\bsrc\s*=\s*['\"]https?:", shell, re.I):
        fail("de template laadt een extern bestand (font, stylesheet, script of afbeelding); dat mag niet")
    if "/*LOGO*/" in html: fail("er staat nog een plaatshouder in de pagina")
    if standalone:
        head, body = html.split('<div class="bar">', 1)
        html = ('<!doctype html>\n<html lang="nl">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n'
                + head + '</head>\n<body>\n<div class="bar">' + body + "\n</body>\n</html>\n")
    out = out_name if os.path.isabs(out_name) else os.path.join(work, out_name)
    open(out, "w", encoding="utf-8").write(html)
    print(f"OK: {out} ({len(html) // 1024} KB, {len(data['admins'])} administratie(s), {len(data['tijdvakken'])} tijdvakken)")


if __name__ == "__main__":
    main()
