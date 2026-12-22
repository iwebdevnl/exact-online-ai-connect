# Stijl en kleuren aanpassen

De pagina is één zelfstandig HTML-bestand zonder externe lettertypen, scripts of verzoeken. Alle kleuren
staan als CSS-variabelen bovenaan `assets/template.html`, apart voor de lichte en de donkere weergave.

- **Merkbalk**: `--brand` (achtergrond) en `--accent` (de lijn eronder). Verander ze samen en controleer
  dat witte tekst op `--brand` leesbaar blijft.
- **Logo**: standaard staat er geen logo. Een eigen logo (PNG of SVG, liefst wit op transparant) geef je
  mee met `build_dashboard.py --logo pad/naar/logo.png`; het wordt in het bestand ingesloten.
- **Naam in de voettekst**: `build_data.py --maker "Naam bedrijf"`. Zonder die optie staat er geen naam.
- **Reekskleuren**: `--s1` tot en met `--s7`, op volgorde van gebruik. Ze zijn op contrast en
  onderscheidbaarheid getoetst in beide weergaven; vervang een reeks als geheel en nooit één kleur los.
  Enkelvoudige staven gebruiken `--mark`, de restcategorie `--other`.
- **Statuskleuren**: `--good`, `--warn`, `--bad`. Alleen voor status, en altijd met een tekstlabel
  ernaast, zodat de betekenis niet van kleur alleen afhangt.

Pas de berekeningen in de template niet aan; die zijn getest tegen de validatie.
