---
name: btw-aangifte
description: >
  Deze skill moet gebruikt worden wanneer de gebruiker een btw-aangifte in Exact Online wil
  controleren of voorbereiden, als antwoord in de chat of als interactief dashboard (BTW-aangifte
  Dashboard): aangifte-opbouw per rubriek 1a tot en met 5c, rondrekening van grondslag maal tarief,
  aansluiting van de btw-rekeningen op het grootboek, afdracht van het vorige tijdvak, nagekomen
  boekingen en suppletie, opgaaf ICP met controle van btw-nummers via VIES, verlegde btw,
  EU-afstandsverkopen en OSS-drempel, regels zonder btw-code en niet-aftrekbare voorbelasting.
  Ook bij een losse vraag als "check mijn btw" of "klopt mijn aangifte". Alleen lezen: de skill
  boekt niets en dient geen aangifte in. Triggers: 'btw aangifte', 'btw controle', 'btw dashboard',
  'btw aansluiting', 'omzetbelasting', 'kwartaalaangifte', 'maandaangifte', 'btw verschil',
  'suppletie', 'ICP opgave', 'opgaaf ICP', 'VIES', 'voorbelasting', 'verlegde btw',
  'btw rondrekening', 'vat return'.
---

# BTW-aangifte

Controle en voorbereiding van de Nederlandse btw-aangifte uit Exact Online, in twee vormen. Kies de
kleinste die de vraag beantwoordt:

| De gebruiker wil | Route |
|---|---|
| Een btw-positie, een aansluiting met de aangifte, een kort controlerapport | **Antwoord in de chat**: volg `references/antwoord-in-chat.md` |
| Een dashboard met alle controles, om in te klikken en af te vinken | **Dashboard bouwen**: de stappen hieronder |

Is het niet duidelijk, geef dan eerst het antwoord in de chat en bied het dashboard aan. Deze skill leest
alleen: hij boekt niets, corrigeert niets en dient geen aangifte of opgaaf ICP in.

## Wat je nodig hebt

- **Analyse** (`analyze_data`) voor het dashboard: bij Trial en Analytics, en alleen als analyse voor de
  gekozen administratie aanstaat. Zonder analyse kan het dashboard niet; de chatroute werkt dan wel, via
  `Financial/ReportingBalance`.
- **Code-uitvoering** (`python3`, geen extra pakketten). Zonder code-uitvoering geef je de uitkomst in de
  chat; bouw de pagina nooit met de hand na en tel geen regels zelf op.
- **VIES-controle** (`company_verify_vat`) is optioneel. Zonder die tool toetst het dashboard alleen het
  formaat van btw-nummers en zegt dat erbij.

## Stap 0: administratie, abonnement en tijdvak

1. Roep `get_started` aan. Zijn er meer administraties, laat de gebruiker kiezen. Stuur daarna bij
   **elke** aanroep het nummer mee in `division`, en bij `analyze_data` ook `"ignore_context": true`.
2. Controleer de analyse: Essentials heeft die niet. Staat analyse alleen voor deze administratie uit
   (`ADMINISTRATION_TIER_RESTRICTED`, of `analytics: false` in `get_divisions`), stel dan geen upgrade
   voor: de eigenaar zet het per administratie aan. Neem in beide gevallen de chatroute.
3. Spreek het tijdvak af: kwartaal- of maandaangifte, en welk tijdvak. Standaard is het laatst afgesloten
   kwartaal. Het dashboard rekent het gekozen tijdvak en de drie ervoor door.

## Stap 1: data ophalen

Maak een werkmap met `admins.json` en een map `data/`:

```json
[{"prefix": "a", "name": "<naam administratie>", "division": <nummer>}]
```

`prefix` is een korte naam zonder spaties; elke administratie krijgt een eigen prefix. Draait de
administratie niet op start.exactonline.nl, voeg dan `"base_url": "https://start.exactonline.<land>"` toe
voor de doorklik naar Exact.

Volg `references/queries.md`; daar staat elke query letterlijk. Bewaar elk antwoord **ongewijzigd** als
`data/<prefix>_<naam>.json`: `lines`, `glaccounts` en `vatcodes` zijn verplicht, `accounts`, `gl_total`,
`vies` en `division` vullen aan. Vat niets samen.

Let op de bovengrens: `analyze_data` geeft per aanroep hooguit 10.000 rijen en meldt niet dat er meer
waren. Staat `row_count_estimate` op 10.000, splits dan per boekjaar of periode en bewaar de delen als
`<prefix>_lines-1.json`, `<prefix>_lines-2.json`. Een leeg antwoord bewaar je als leeg bestand; een bestand
dat ontbreekt telt als "niet opgehaald" en dat is iets anders dan nul.

## Stap 2: analyseren en valideren (verplicht)

```bash
python3 ${CLAUDE_SKILL_DIR}/scripts/analyse.py <werkmap> --tijdvak 2026Q3
```

Het tijdvak schrijf je als `JJJJQn` of `JJJJMn`; zonder `--tijdvak` is het het laatst afgesloten kwartaal.
Het script schrijft `<werkmap>/dashboard_data.json` en print per tijdvak rubriek 5a, 5b en 5c en de
bevindingen. Bij `FOUT` is er niets geschreven: herstel de data (meestal een deel van precies 10.000 rijen
of een verplicht bestand dat ontbreekt). `LET OP` blokkeert niet, maar noem het in de overdracht.

**Controle tegen Exact.** Doe de drie stappen onder "Verificatie tegen Exact" in `references/queries.md`:
5a en 5b tegen de telling per `VATType`, de mutatie per btw-rekening tegen `Financial/ReportingBalance`,
en de rubrieken tegen het BTW-aangifteoverzicht in Exact. De eerste twee horen op de cent te kloppen. Zoek
een verschil uit voor je verdergaat.

**Rubriekindeling nalopen.** Het dashboard toont per btw-code in welke rubriek hij valt. Die indeling is
afgeleid uit tarief, EU-listing, verlegging en de omschrijving van de code. Klopt een code niet met de
inrichting in Exact, leg de juiste rubriek dan vast in `<werkmap>/vatmap.json` en draai opnieuw:

```json
{"<code>": {"rubriek_verkoop": "3b", "rubriek_inkoop": "4b", "dienst": true}}
```

## Stap 3: bouwen

```bash
python3 ${CLAUDE_SKILL_DIR}/scripts/build_dashboard.py <werkmap> --out btw-dashboard.html
```

Voeg `--standalone` toe voor een los HTML-bestand. Het script weigert te bouwen als een tijdvak ontbreekt
of als de pagina iets van buiten zou laden. Uitproberen zonder Exact kan met een fictieve bakkerij:

```bash
python3 ${CLAUDE_SKILL_DIR}/scripts/make_fixture.py <map>
python3 ${CLAUDE_SKILL_DIR}/scripts/analyse.py <map> --tijdvak 2026Q3 --peildatum 2026-10-10
python3 ${CLAUDE_SKILL_DIR}/scripts/build_dashboard.py <map> --standalone
```

## Stap 4: controleren en overdragen

Publiceer `btw-dashboard.html` als artifact, of lever het bestand. Open de pagina, wissel een keer van
tijdvak en klap een controle open. Vat daarna in de chat samen:

- verschuldigd (5a), voorbelasting (5b) en het saldo (5c), met de uiterste datum van aangifte;
- de controles op Actie en Aandacht, elk in een zin met het bedrag;
- wat uit eerdere tijdvakken openstaat: niet afgeboekte afdracht, nagekomen boekingen, suppletie;
- of een opgaaf ICP nodig is en voor welk bedrag;
- wat niet is opgehaald en dus niet is beoordeeld, en de uitkomst van de controle tegen Exact.

Schrijf "stand per [datum]". De cijfers en relatienamen staan in de pagina: deel hem alleen met wie ze mag
zien. De aangifte zelf dient de gebruiker in bij de Belastingdienst of vanuit Exact.

## Rekenkeuzes die vastliggen

- **Opbouw uit de boekingsregels**, op `VATType`: `V` en `X` grondslag verkoop, `A` en `Z` btw verkoop, `I`
  grondslag inkoop, `O` voorbelasting, `P` verlegde btw die je afdraagt. `S` (geen btw) telt niet mee.
- **Tekens**: verkoop en af te dragen btw staan credit en tellen als min het bedrag; inkoop en voorbelasting
  staan debet. Creditnota's gaan er vanzelf af. 5a is de btw van 1a, 1b, 1c, 1d, 2a, 4a en 4b; 5c is 5a min 5b.
- **Tijdvak op boekingsperiode** (`FinancialYear`, `FinancialPeriod`). Een factuurdatum in een ander
  tijdvak is een aparte bevinding.
- **Btw-rekeningen op rekeningtype 24**, nooit op grootboeknummer. Rubrieken uit de eigenschappen van de
  btw-code, nooit uit het codenummer.
- **Verlegde btw** telt twee keer: af te dragen in 2a, 4a of 4b en als voorbelasting in 5b.
- **Jaarafsluiting (boekingstype 310)** raakt de aangifte niet: btw-rekeningen zijn balansrekeningen, en de
  controles op omzet en kosten kijken alleen naar verkoop-, inkoop- en bankboekingen.
- **Positie op de aangiftedatum**: voor de afdracht van het vorige tijdvak tellen alleen regels die voor de
  uiterste aangiftedatum zijn ingevoerd (`Created`); wat daarna kwam is een nagekomen boeking.
- **Drempels**: suppletie boven € 1.000 per tijdvak, opgaaf ICP per maand boven € 50.000 aan leveringen van
  goederen per kwartaal, afstandsverkopen € 10.000 per kalenderjaar, BUA € 227 per persoon per jaar.

## Bekende beperkingen

- De analyse kan tot 24 uur achterlopen op Exact; boekingen van vandaag staan er mogelijk niet in.
- Alleen de Nederlandse aangifte. Btw die in andere landen wordt afgedragen (OSS, buitenlandse
  registratie) hoort er niet in; staan zulke codes in de administratie, zet ze dan in `vatmap.json` met
  `"rubriek_verkoop": null`.
- De rubriekindeling is afgeleid. Het BTW-aangifteoverzicht in Exact blijft de eindcontrole.
- Of een eerdere aangifte is ingediend, leest het dashboard af aan de aangifteboeking (boekingstype 50) en
  aan betalingen op de btw-rekeningen, niet bij de Belastingdienst.
- Horeca en representatie herkent het dashboard aan trefwoorden in rekening en omschrijving: een signaal
  om na te lopen, geen oordeel. Privégebruik auto, pro rata, margeregeling en KOR rekent het niet uit.
- Het land bij afstandsverkopen en ICP is dat van de relatie, niet het afleveradres.
- Geen consolidatie of fiscale eenheid: elke administratie krijgt een eigen tabblad.

## Bestanden

| Bestand | Rol |
|---|---|
| `references/antwoord-in-chat.md` | Controle zonder dashboard, ook zonder analyse, met het rapportformaat |
| `references/queries.md` | De queries voor het dashboard, de verificatie tegen Exact en de vorm van de data |
| `scripts/analyse.py` | Rekent de aangifte-opbouw en de veertien controles per tijdvak uit |
| `scripts/build_dashboard.py` | Bouwt de pagina en weigert bij onvolledige data |
| `scripts/make_fixture.py` | Fictieve administratie om zonder Exact te testen |
| `assets/template.html` | De pagina zelf, zonder externe bestanden |
