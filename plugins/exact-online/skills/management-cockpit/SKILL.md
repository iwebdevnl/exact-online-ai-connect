---
name: management-cockpit
description: >
  Deze skill moet gebruikt worden bij vragen om stuurinformatie uit Exact Online, als antwoord
  in de chat of als interactief dashboard (Management Cockpit): winst-en-verlies met marge en
  kostenopbouw, balans en werkkapitaal, omzet per klant, klantconcentratie, groeiers en dalers,
  marge per artikelgroep, kostenplaatsen, periodevergelijking en budget tegenover realisatie met
  jaarprognose. Triggers: 'management cockpit', 'managementrapport', 'managementinformatie',
  'stuurinformatie', 'KPI dashboard', 'hoe staan we ervoor', 'omzet per klant', 'top klanten',
  'marge', 'vergelijken met vorig jaar', 'QoQ', 'YoY', 'recurring revenue', 'jaarprognose',
  'budget versus realisatie'. Een kasprognose of kasstroomoverzicht hoort bij
  liquiditeitsprognose; openstaande klanten opvolgen bij debiteuren-cockpit.
---

# Management Cockpit

Stuurinformatie uit Exact Online in twee vormen. Kies de kleinste die de vraag beantwoordt:

| De gebruiker wil | Route |
|---|---|
| Eén cijfer, een top 10, een vergelijking, een kort rapport | **Antwoord in de chat**: volg `references/antwoord-in-chat.md` |
| Een dashboard, cockpit of overzicht om in te klikken | **Cockpit bouwen**: de stappen hieronder |

Is het niet duidelijk, geef dan eerst het antwoord in de chat en bied de cockpit aan. Deze skill leest
alleen; hij boekt niets in Exact.

## Wat je nodig hebt

- **Analyse** (`analyze_data`): bij Trial en Analytics, en alleen als analyse voor de gekozen administratie
  aanstaat. Zonder analyse kan de cockpit niet; geef dan omzet, kosten en resultaat via
  `Read/ProfitLossOverview` (zie `references/antwoord-in-chat.md`, "Beschikbaarheid en abonnement").
- **Code-uitvoering** (`python3`, geen extra pakketten) voor de cockpit. Zonder code-uitvoering geef je
  de cijfers in de chat; bouw de pagina nooit met de hand na.

## Stap 0: administratie en beschikbaarheid

1. Roep `get_started` aan. Zijn er meer administraties, laat de gebruiker kiezen. Stuur daarna bij
   **elke** aanroep het nummer mee in `division`, en bij `analyze_data` ook `"ignore_context": true`.
2. Controleer de analyse: Essentials heeft die niet. Staat analyse alleen voor deze administratie uit
   (`ADMINISTRATION_TIER_RESTRICTED`, of `analytics: false` in `get_divisions`), stel dan geen upgrade voor:
   de eigenaar zet het per administratie aan.
3. Spreek de periode en de titel af als die niet uit de vraag blijken. Standaard: het lopende boekjaar en
   de twee jaren ervoor, stand van vandaag.

## Stap 1: data ophalen

Volg `references/data-ophalen.md`; daar staat elke query letterlijk. Sla elk antwoord **ongewijzigd** op in
een map `data/`: `glMatrix`, `closing310`, `glOpening`, `revenueByCustomer`, `itemMargin`, `costCenterPL`,
`budgets`, `receivables`, `payables`, elk als `.json`. Vat niets samen en tel niets zelf op.

Is een antwoord leeg (geen budget, jaar nog niet afgesloten), sla dan het lege antwoord op. Een bestand dat
ontbreekt, toont de cockpit als "niet opgehaald"; dat is iets anders dan nul.

## Stap 2: samenvoegen en valideren (verplicht)

```bash
python3 ${CLAUDE_SKILL_DIR}/scripts/assemble_data.py data/ data.json --stand JJJJ-MM-DD --division <nummer> --name "Naam administratie"
python3 ${CLAUDE_SKILL_DIR}/scripts/validate_data.py data.json
```

Bij FOUT: herstel de data (meestal een vergeten pagina of een antwoord van precies 10.000 rijen) en
valideer opnieuw. `[LET OP]` blokkeert niet, maar noem die punten in de overdracht.

**Controle tegen Exact.** Haal `Read/ProfitLossOverview` op en leg `RevenueCurrentYear` en
`ResultCurrentYear` naast de kerncijfers die `validate_data.py` print. Ze horen gelijk te zijn. Een verschil
komt meestal door boekingen na de laatste synchronisatie van de analyse; zoek het uit voor je verdergaat.

**Niet-ingedeelde rekeningen.** Meldt de validatie bedragen op type 90, dan heeft de administratie
resultaatrekeningen zonder type. Daar kan ook omzet op staan. Toon die rekeningen met omschrijving en vraag
wat ze zijn; presenteer omzet en marge tot dan als onvolledig.

## Stap 3: bouwen

```bash
python3 ${CLAUDE_SKILL_DIR}/scripts/build_cockpit.py data.json cockpit.html --title "Management Cockpit" --maker "Naam bedrijf" --no-live
```

Voeg `--standalone` toe voor een los HTML-bestand. Het script valideert opnieuw en weigert bij afwijkingen.
Uitproberen zonder Exact kan met `${CLAUDE_SKILL_DIR}/fixtures/voorbeeld-data.json` (een fictieve bakkerij).

**Live versie (optioneel).** Werkt de gebruiker in claude.ai met de connector, dan kan de pagina zelf
verversen. Laat `--no-live` weg, geef `--division <nummer>` mee en publiceer met deze capability:

```json
{"mcp": {"servers": [{"server": "<naam van de connector>", "tools": ["list_administrations", "analyze_data", "read_operation"]}]}}
```

`<naam van de connector>` is de weergavenaam in claude.ai; geef dezelfde naam mee met `--server "..."`. De
pagina opent met de momentopname en haalt na een klik op Live de actuele cijfers op. Alleen kijkers met
dezelfde connector zien live cijfers.

## Stap 4: controleren en overdragen

Publiceer `cockpit.html` als artifact, of lever het bestand. Open de pagina en loop de vier tabs langs
(Resultaat, Balans en liquiditeit, Commercieel, Budget en forecast). Vat daarna in de chat samen:

- omzet en resultaat tegenover dezelfde periode vorig jaar, en wat de marge deed;
- liquide middelen en DSO;
- opvallende klanten: nieuw, verdwenen, grootste daler, en de concentratie;
- afwijking tegenover budget, of de jaarprognose;
- de `[LET OP]`-punten uit de validatie en wat niet is opgehaald.

Schrijf "stand per [datum]", noem de lopende maand voorlopig en de prognose indicatief. De cijfers staan in
de pagina: deel hem alleen met wie ze mag zien.

## Rekenkeuzes die vastliggen

- **Indeling op rekeningtype** (`GLAccount.Type`), nooit op grootboeknummer. Type 125 is personeel; 126 heet
  in de API "Employment costs" maar bevat huisvesting, kantoor en vervoer, en telt als overige kosten.
- **Jaarafsluiting (boekingstype 310)** telt mee in de balans en niet in de W&V; anders staat een
  afgesloten jaar op nul.
- **Open posten zijn status 20, 30 en 40.** Status 40 zit in een incasso-opdracht maar is nog niet ontvangen.
  Creditnota's gaan ervan af.
- **De lopende maand** zit niet in de standaardperiodes. Ontbreekt een maand in de vergelijking, dan toont
  de cockpit "geen volledige gegevens".
- **DSO op omzet aan relaties**, zodat kasomzet hem niet vertekent.
- **Prognose**: dezelfde maand vorig jaar maal de groeifactor van dit jaar, per categorie.
- **Budget** alleen over maanden die een budget hebben.

De volledige uitleg staat in `references/rekenmodel.md`.

## Bekende beperkingen

- De analyse kan tot 24 uur achterlopen op Exact.
- Eén administratie per momentopname. Een consolidatie over meerdere bv's maakt deze skill niet.
- Een formele jaarrekening maakt deze skill niet; gebruik daarvoor het rapport in Exact of de accountant.
- Het verschil tussen open posten en het grootboeksaldo is meestal ontvangen geld zonder factuur; letter
  dat eerst af in Exact.

## Bestanden

| Bestand | Rol |
|---|---|
| `references/antwoord-in-chat.md` | Aanroepen per vraag voor een antwoord zonder dashboard, en de terugval zonder analyse |
| `references/rapportformat.md`, `references/benchmarks.md` | Sjabloon voor een kort rapport en signaleringsdrempels |
| `references/valkuilen.md` | Tekens, joins, paginering en andere valkuilen; lees dit voor je zelf een query bouwt |
| `references/data-ophalen.md` | De queries voor de cockpit en het datamodel |
| `references/rekenmodel.md` | Indeling, balans, DSO en DPO, prognose en budget |
| `references/stijl-en-huisstijl.md` | Kleuren en logo aanpassen |
| `scripts/` | Samenvoegen, valideren en bouwen |
| `assets/`, `fixtures/` | De pagina zelf en een fictieve administratie |
