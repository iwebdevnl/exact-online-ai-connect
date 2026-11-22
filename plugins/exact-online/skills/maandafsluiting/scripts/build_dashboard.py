#!/usr/bin/env python3
"""Bouwt maandafsluiting.html uit assets/template.html en <werkmap>/dashboard_data.json.

Gebruik: python3 build_dashboard.py <werkmap>
Output:  <werkmap>/maandafsluiting.html (publiceren als artifact; het bestand heeft bewust geen
         <html>/<head>/<body>, de artifact-omgeving voegt die zelf toe)

Er wordt geen logo of andere afbeelding geladen; de merkbalk toont de titel.
"""
import json, os, sys

WORK = sys.argv[1] if len(sys.argv) > 1 else os.getcwd()
HERE = os.path.dirname(os.path.abspath(__file__))
with open(os.path.join(HERE, "..", "assets", "template.html"), encoding="utf-8") as fh:
    tpl = fh.read()
with open(os.path.join(WORK, "dashboard_data.json"), encoding="utf-8") as fh:
    data = json.dumps(json.load(fh), ensure_ascii=False).replace("</", "<\\/")
html = tpl.replace("/*DATA*/", data)
out = os.path.join(WORK, "maandafsluiting.html")
with open(out, "w", encoding="utf-8") as fh:
    fh.write(html)
print(f"OK -> {out} ({len(html)//1024} KB)")
