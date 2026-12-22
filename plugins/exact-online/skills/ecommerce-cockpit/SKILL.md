---
name: ecommerce-cockpit
description: >
  Deze skill moet gebruikt worden bij vragen om een webshop- of marktplaatsdashboard op Exact Online
  (E-commerce Cockpit): omzet en orders per maand en week uit de verkoopfacturen, verkoopkanalen
  (webshop, bol.com, Amazon, B2B), nieuwe en terugkerende klanten, RFM-segmenten, cohorten, sluimerende
  klanten, bestverkochte artikelen, retouren, omzet per land, EU-afstandsverkopen tegen de OSS-drempel
  en een btw-controle per land. Werkt ook zonder verkooporders of voorraad in Exact. Triggers:
  'e-commerce cockpit', 'webshopdashboard', 'omzet per kanaal', 'bol.com en Amazon omzet', 'RFM',
  'cohorten', 'terugkerende klanten', 'retourpercentage', 'OSS-drempel', 'btw per land'. Marge,
  korting en prijsrealisatie horen bij prijs-marge-cockpit; verkooporders, inkoop, voorraad en
  werkkapitaal bij handelscockpit; winst-en-verlies, balans en budget bij management-cockpit.
---

# E-commerce Cockpit

Een interactief dashboard voor een webwinkel of marktplaatsverkoper op Exact Online, gebouwd uit de
verkoopregels in het grootboek. Zes tabs: Overzicht, Kanalen, Klanten, Artikelen, Retouren, Landen & btw.
Klikken op een kanaal, klant of artikel opent een detail. Deze skill leest alleen; hij boekt niets.

Dezelfde gegevens voeden de `prijs-marge-cockpit`. Wil de gebruiker beide, haal dan één keer op en bouw
twee keer.

## Wat je nodig hebt

- **Analyse** (`analyze_data`): bij Trial en Analytics, en alleen als analyse voor de gekozen
  administratie aanstaat. Zonder analyse kan deze cockpit niet. Zeg dat, en geef wat wel kan: omzet,
  kosten en resultaat via `Read/ProfitLossOverview` (zie de skill `management-cockpit`).
- **Code-uitvoering** (`python3`, geen extra pakketten) en `curl` voor de downloads. Zonder code-uitvoering
  bouw je de pagina niet met de hand na; geef dan losse cijfers in de chat.
- Verkooporders, leveringen en voorraad zijn **niet** nodig: de factuurregels staan in het grootboek.

## Stap 0: administratie en beschikbaarheid

1. Roep `get_started` aan. Zijn er meer administraties, laat de gebruiker kiezen. Stuur daarna bij
   **elke** aanroep het nummer mee in `division`, en bij `analyze_data` ook `"ignore_context": true`.
2. Controleer de analyse: Essentials heeft die niet. Staat analyse alleen voor deze administratie uit
   (`ADMINISTRATION_TIER_RESTRICTED`, of `analytics: false` in `get_divisions`), stel dan geen upgrade
   voor: de eigenaar zet het per administratie aan.
3. Controleer met `list_available_tables` dat `Financial/TransactionLines`, `Financial/GLAccounts` en
   `Logistics/Items` er zijn en op `idle` staan. Staat een tabel op `syncing`, wacht dan of meld dat de
   cijfers onvolledig kunnen zijn.
4. Vraag alleen door waar het echt open is: bijzondere kanalen (een dagboek per marktplaats, een
   verzameldebiteur voor de webshop). Bouw bij twijfel met de standaardregels; de voettekst laat zien
   wat er herkend is.

## Stap 1: data ophalen

Volg `references/data-ophalen.md` letterlijk; daar staat elke query. In het kort:

- Eerst de omzet- en kostprijsrekeningen (rekeningtype 110 en 111), dan de boekingsregels op die
  rekeningen. Een JOIN met losse regels werkt in de export niet.
- Exporteer met `"export": true, "format": "json"` en **zonder `limit`**. Met een `limit` kapt het
  antwoord stil af op 10.000 rijen.
- Sla elk bestand ongewijzigd op in `exports/` onder de naam uit de referentie. Vat niets samen en tel
  niets zelf op. Een leeg antwoord sla je op als leeg bestand; een bestand dat ontbreekt toont de pagina
  als "niet opgehaald", en dat is iets anders dan nul.
- Sluit af met de omvangstoets (`exports/controls_server.json`) en `Read/ProfitLossOverview`.

## Stap 2: datablok bouwen en valideren (verplicht)

```bash
python3 ${CLAUDE_SKILL_DIR}/scripts/build_data.py --exports exports/ --division <nummer> \
  --name "Naam administratie" --snapshot JJJJ-MM-DD --out data.json
python3 ${CLAUDE_SKILL_DIR}/scripts/validate_data.py data.json --server exports/controls_server.json
```

Opties: `--rules channels.json` (eigen kanaalregels), `--home-country NL`, `--oss-threshold 10000`,
`--maker "Naam bedrijf"`. `--snapshot` is de dag van ophalen.

Bij `[FOUT]`: herstel de data en valideer opnieuw; bouw nooit op data die hier niet doorheen komt.
`build_data.py` weigert een bestand van precies 10.000 rijen: haal het opnieuw op zonder `limit`, of
splits in `naam-1.json`, `naam-2.json`. `[LET OP]` blokkeert niet, maar noem die punten in de overdracht.

Leg de netto-omzet van het lopende jaar naast `RevenueCurrentYear` uit `Read/ProfitLossOverview`. Bij een
boekjaar gelijk aan het kalenderjaar horen ze gelijk te zijn. Zoek een verschil uit voor je verdergaat.

## Stap 3: bouwen

```bash
python3 ${CLAUDE_SKILL_DIR}/scripts/build_dashboard.py data.json out/
```

Levert `out/ecommerce-cockpit.html` (om als artifact te publiceren) en
`out/E-commerce-Cockpit-standalone.html` (los bestand). Schrijf de pagina nooit zelf uit. Een eigen logo
kan met `--logo`, een andere titel met `--title`.

Uitproberen zonder Exact: `python3 ${CLAUDE_SKILL_DIR}/scripts/make_fixture.py voorbeeld-data.json`
maakt een fictieve webwinkel; valideer en bouw die op dezelfde manier.

## Stap 4: controleren en overdragen

Open de pagina, loop de zes tabs langs en vergelijk de tegels met de kerncijfers die
`validate_data.py` print. Vat daarna in een paar zinnen samen: de netto-omzet en het verloop, hoe de
kanalen zich verhouden, wat de klantenbasis doet, de retouren en wat de btw-controle oplevert. Noem de
`[LET OP]`-punten en wat niet is opgehaald. Schrijf "stand per [datum]". De cijfers staan in de pagina:
deel hem alleen met wie ze mag zien.

## Rekenkeuzes die vastliggen

- **Omzet uit het grootboek**, op rekeningtype 110, nooit op grootboeknummer en niet uit de
  factuurtabel: die mist handmatige correcties. De jaarafsluiting (boekingstype 310) telt niet mee.
- **Twee omzetbegrippen.** Netto-omzet uit facturen (verkoopregels min creditnota's) is de hoofdmaat.
  Boekingen op een omzetrekening zonder factuurnummer staan apart als "omzet zonder factuur" en horen
  bij geen kanaal. Samen is het het grootboektotaal.
- **Retouren zijn creditnota's.** Een negatieve regel op een gewone factuur (korting, verrekening)
  verlaagt de omzet maar is geen retour.
- **Onverwerkte facturen** staan nog niet in het grootboek en worden apart geteld.
- **Kanalen en B2B/B2C zijn herkenningsregels**, geen vastgelegde feiten; de regels staan in de voettekst.
- **Marge is indicatief**: aantal maal de kostprijs van de artikelkaart. Zonder kostprijs: onbekend.
- **Open posten zijn status 20, 30 en 40.**
- **De btw-controle is een vraag, geen oordeel**; verwijs naar de boekhouder.

Alle definities staan in `references/kengetallen.md`.

## Bekende beperkingen

- De analyse kan tot 24 uur achterlopen op Exact.
- De pagina rekent per kalenderjaar van de boekdatum. Bij een gebroken boekjaar wijkt dat af van de W&V.
- Omzet op een niet-ingedeelde rekening (type 90) telt niet mee.
- Eén administratie per pagina. Bezoekers, conversie en advertentiekosten staan niet in Exact.

## Bestanden

| Bestand | Rol |
|---|---|
| `references/data-ophalen.md` | Alle queries, de 10.000-rijengrens, de omvangstoets en de kanaalregels |
| `references/kengetallen.md` | Definitie van elk cijfer en elke kaart |
| `references/datamodel.md` | Structuur van `data.json` |
| `references/stijl.md` | Kleuren, logo en naam aanpassen |
| `scripts/` | Bouwen van het datablok, valideren, de pagina bouwen en een fictieve dataset maken |
| `assets/` | De pagina zelf |
