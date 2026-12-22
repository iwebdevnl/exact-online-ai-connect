---
name: prijs-marge-cockpit
description: >
  Deze skill moet gebruikt worden bij vragen om een dashboard over prijzen en marge per artikel op
  Exact Online (Prijs & Marge Cockpit): brutomarge per artikel, artikelgroep, klant en kanaal,
  artikelen met een negatieve of dalende marge, gerealiseerde prijs tegenover de lijstprijs, korting
  per klant en klanttype, prijsspreiding, mandjesanalyse (wat samen wordt gekocht, orderwaarde) en
  het margeverloop met prijs-, volume- en mixeffect. Werkt op de verkoopfacturen, ook zonder
  verkooporders of voorraad. Triggers: 'prijs en marge cockpit', 'marge per artikel',
  'prijsrealisatie', 'korting per klant', 'onder lijstprijs verkocht', 'mandjesanalyse',
  'margeverloop', 'prijs-volume-mix'. Kanalen, klantgedrag, retouren en btw per land horen bij
  ecommerce-cockpit; inkoop, voorraad en werkkapitaal bij handelscockpit; de totale brutomarge in de
  winst-en-verliesrekening bij management-cockpit.
---

# Prijs & Marge Cockpit

Een interactief dashboard over wat er per artikel verdiend wordt en tegen welke prijs er verkocht is,
gebouwd uit de verkoopregels in het grootboek. Vier tabs: Marge, Prijzen & korting, Mandjes, Verloop.
Klikken op een artikel, klant of kanaal opent een detail. Deze skill leest alleen; hij boekt niets.

De cockpit gebruikt precies dezelfde gegevens als de `ecommerce-cockpit`. Zijn die al opgehaald, sla stap
1 dan over en bouw op dezelfde `exports/`.

## Wat je nodig hebt

- **Analyse** (`analyze_data`): bij Trial en Analytics, en alleen als analyse voor de gekozen
  administratie aanstaat. Zonder analyse kan deze cockpit niet. Zeg dat, en geef wat wel kan: omzet,
  kosten en resultaat via `Read/ProfitLossOverview` (zie de skill `management-cockpit`).
- **Code-uitvoering** (`python3`, geen extra pakketten) en `curl` voor de downloads. Zonder code-uitvoering
  bouw je de pagina niet met de hand na; geef dan losse cijfers in de chat.
- **Kostprijzen en lijstprijzen in Exact.** Marge leunt op de kostprijs van de artikelkaart, korting op
  de algemene verkoopprijs. Ontbreken die, dan toont de cockpit "onbekend" en geen nul. Zeg dat vooraf
  als het om veel artikelen gaat.

## Stap 0: administratie en beschikbaarheid

1. Roep `get_started` aan. Zijn er meer administraties, laat de gebruiker kiezen. Stuur daarna bij
   **elke** aanroep het nummer mee in `division`, en bij `analyze_data` ook `"ignore_context": true`.
2. Controleer de analyse: Essentials heeft die niet. Staat analyse alleen voor deze administratie uit
   (`ADMINISTRATION_TIER_RESTRICTED`, of `analytics: false` in `get_divisions`), stel dan geen upgrade
   voor: de eigenaar zet het per administratie aan.
3. Controleer met `list_available_tables` dat `Financial/TransactionLines`, `Financial/GLAccounts` en
   `Logistics/Items` er zijn en op `idle` staan. `Logistics/SalesItemPrices` levert de lijstprijzen;
   zonder die tabel blijft de tab Prijzen & korting grotendeels leeg.

## Stap 1: data ophalen

Volg `references/data-ophalen.md` letterlijk; daar staat elke query. In het kort:

- Eerst de omzet- en kostprijsrekeningen (rekeningtype 110 en 111), dan de boekingsregels op die
  rekeningen. Een JOIN met losse regels werkt in de export niet.
- Exporteer met `"export": true, "format": "json"` en **zonder `limit`**. Met een `limit` kapt het
  antwoord stil af op 10.000 rijen; bij prijslijsten en artikelen gebeurt dat snel.
- Sla elk bestand ongewijzigd op in `exports/` onder de naam uit de referentie. Vat niets samen en tel
  niets zelf op. Een bestand dat ontbreekt toont de pagina als "niet opgehaald"; dat is iets anders
  dan nul.
- Sluit af met de omvangstoets (`exports/controls_server.json`) en `Read/ProfitLossOverview`.

## Stap 2: datablok bouwen en valideren (verplicht)

```bash
python3 ${CLAUDE_SKILL_DIR}/scripts/build_data.py --exports exports/ --division <nummer> \
  --name "Naam administratie" --snapshot JJJJ-MM-DD --out data.json
python3 ${CLAUDE_SKILL_DIR}/scripts/validate_data.py data.json --server exports/controls_server.json
```

Bij `[FOUT]`: herstel de data en valideer opnieuw; bouw nooit op data die hier niet doorheen komt.
`build_data.py` weigert een bestand van precies 10.000 rijen: haal het opnieuw op zonder `limit`, of
splits in `naam-1.json`, `naam-2.json`. `[LET OP]` blokkeert niet, maar noem die punten in de overdracht.

Leg de netto-omzet van het lopende jaar naast `RevenueCurrentYear` uit `Read/ProfitLossOverview`, en de
geboekte kostprijs (`controls.cogs`) naast de indicatieve kostprijs in de kerncijfers. Een groot verschil
tussen die twee betekent dat de kostprijzen op de artikelkaarten niet kloppen of ontbreken; noem dat.

## Stap 3: bouwen

```bash
python3 ${CLAUDE_SKILL_DIR}/scripts/build_dashboard.py data.json out/
```

Levert `out/prijs-marge-cockpit.html` (om als artifact te publiceren) en
`out/Prijs-Marge-Cockpit-standalone.html` (los bestand). Schrijf de pagina nooit zelf uit. Een eigen logo
kan met `--logo`, een andere titel met `--title`.

Uitproberen zonder Exact: `python3 ${CLAUDE_SKILL_DIR}/scripts/make_fixture.py voorbeeld-data.json`
maakt een fictieve webwinkel; valideer en bouw die op dezelfde manier.

## Stap 4: controleren en overdragen

Open de pagina, loop de vier tabs langs en vergelijk de tegels met de kerncijfers die
`validate_data.py` print. Vat daarna samen: de brutomarge en voor welk deel van de omzet de kostprijs
bekend is, de artikelen en klanten met de laagste marge, hoeveel er onder de lijstprijs is verkocht, en
wat het verloop verklaart (prijs, volume of mix). Noem de `[LET OP]`-punten en wat niet is opgehaald.
Schrijf "stand per [datum]" en noem de marge indicatief.

## Rekenkeuzes die vastliggen

- **Omzet uit het grootboek**, op rekeningtype 110, nooit op grootboeknummer. De jaarafsluiting
  (boekingstype 310) telt niet mee.
- **Marge is indicatief**: verkocht aantal maal de kostprijs van de artikelkaart (gemiddelde kostprijs,
  anders de standaardkostprijs). De geboekte kostprijs (rekeningtype 111) staat ernaast als aansluiting,
  niet als marge per artikel.
- **Zonder kostprijs geen marge.** Die omzet staat apart als "kostprijs onbekend" en telt niet als 100%.
- **Korting is ten opzichte van de algemene lijstprijs**; klantspecifieke prijsafspraken tellen als korting.
- **Dienst- en kostenregels** zonder artikel (verzendkosten) tellen mee in de omzet, niet in de
  artikelanalyses.
- **Creditnota's** verlagen omzet en aantal van het artikel.

Alle definities staan in `references/kengetallen.md`.

## Bekende beperkingen

- De analyse kan tot 24 uur achterlopen op Exact.
- De kostprijs is die van nu, niet die op het moment van verkoop.
- De pagina rekent per kalenderjaar van de boekdatum. Bij een gebroken boekjaar wijkt dat af van de W&V.
- Omzet op een niet-ingedeelde rekening (type 90) telt niet mee.

## Bestanden

| Bestand | Rol |
|---|---|
| `references/data-ophalen.md` | Alle queries, de 10.000-rijengrens en de omvangstoets |
| `references/kengetallen.md` | Definitie van elk cijfer en elke kaart |
| `references/datamodel.md` | Structuur van `data.json` |
| `references/stijl.md` | Kleuren, logo en naam aanpassen |
| `scripts/` | Bouwen van het datablok, valideren, de pagina bouwen en een fictieve dataset maken |
| `assets/` | De pagina zelf |
