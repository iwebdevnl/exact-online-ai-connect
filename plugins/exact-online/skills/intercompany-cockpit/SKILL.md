---
name: intercompany-cockpit
description: >
  Deze skill moet gebruikt worden wanneer de gebruiker de onderlinge verhoudingen tussen meerdere
  Exact Online-administraties van één groep wil aansluiten, als interactief dashboard
  (Intercompany Cockpit): rekening-courant, groepsleningen en open facturen per paar tegenover de
  spiegel bij de tegenpartij, factuurspiegel, omzet bij de verkoper tegenover kosten bij de koper,
  betalingen onderweg, eliminaties voor de consolidatie en een werklijst met acties. Triggers:
  'intercompany', 'intercompany dashboard', 'aansluiting groepsmaatschappijen', 'rekening-courant
  sluit niet', 'RC-verhouding aansluiten', 'intercompany matching', 'onderlinge posities',
  'consolidatie eliminaties', 'verschil tussen de bv's'. Alleen lezen; vraagt analyse voor elke
  groepsadministratie. Cijfers van één administratie horen bij management-cockpit, openstaande
  klanten bij debiteuren-cockpit.
---

# Intercompany Cockpit

Aansluiting tussen groepsmaatschappijen in Exact Online: wie heeft wat van wie, sluit de rekening-courant,
staat de omzet van de ene administratie als kosten in de andere, welke facturen hebben geen spiegel en wat
blijft er bij de consolidatie over. Elk verschil wordt herleid tot boekingen aan één van beide zijden, met een
aanbevolen actie. De cockpit is een momentopname met ingebedde gegevens; hij haalt zelf niets op en boekt niets.

| De gebruiker wil | Route |
|---|---|
| Weten of één verhouding sluit, of één verschil verklaren | Haal de gegevens van dat ene paar op (stap 1), draai stap 2 en geef de uitkomst in de chat |
| Een dashboard, cockpit of overzicht van de hele groep | Alle stappen hieronder |

## Wat je nodig hebt

- **Minstens twee administraties** van dezelfde groep waar de gebruiker toegang toe heeft. Met één
  administratie valt er niets te spiegelen; zeg dat en stop.
- **Analyse** (`analyze_data`) voor **elke** groepsadministratie: bij Trial en Analytics, en alleen als analyse
  voor die administratie aanstaat. Staat ze voor één administratie uit, dan kan de cockpit de paren met die
  administratie niet beoordelen; hij toont ze als "Niet gecontroleerd".
- **Code-uitvoering** (`python3`, geen extra pakketten). `node` is nodig voor de controle in stap 2; zonder
  `node` bouw je wel, maar noem je in de chat geen cijfers die je niet hebt kunnen narekenen. Bouw de pagina
  nooit met de hand na.

## Vaste afspraken

- **Peildatum = vandaag.** Posities (rekening-courant, leningen, open posten) zijn per peildatum; omzet en
  kosten, factuurspiegel en RC-verloop volgen de gekozen periode (standaard het lopende boekjaar).
- **Classificeren op velden, nooit op vaste grootboeknummers.** Groepsmaatschappijen via het btw-nummer van
  een andere administratie, de naam of relatietype D; RC- en leningrekeningen via RGS (BVorVog, BSchSag,
  BFvaVog, BLasSag) en anders de omschrijving; omzet via grootboektype 110, 140, 160 of creditzijde;
  debiteuren type 20, crediteuren type 22.
- **Niet opgehaald is niet nul.** Een mislukte aanroep bewaar je als foutantwoord; een leeg resultaat als
  lege lijst. Wat ontbreekt toont de cockpit als "Niet gecontroleerd". Verzin of schat nooit een cijfer.
- **Beide zijden nodig.** Een paar kan alleen sluiten als van beide administraties de gegevens er zijn.
- Echte gegevens horen in de werkmap van de gebruiker, nooit in de bestanden van deze skill.

## Stap 0: scope en beschikbaarheid

1. Roep `get_started` en `list_administrations` aan. Vraag welke administraties samen de groep vormen als dat
   niet uit de vraag blijkt.
2. Controleer per administratie de analyse (`analytics: true` in `list_administrations` of `get_divisions`).
   Bij Essentials is er geen analyse. Staat analyse alleen voor een administratie uit
   (`ADMINISTRATION_TIER_RESTRICTED`), stel dan geen upgrade voor: de eigenaar zet het per administratie aan.
   Meld vooraf welke paren daardoor niet te beoordelen zijn.
3. Maak een werkmap (bijvoorbeeld `intercompany/`) met `admins.json`:
   `{"title": "Intercompany Cockpit", "group": "<naam groep>", "asof": "JJJJ-MM-DD",
   "administrations": [{"division": <nummer>, "name": "<naam>"}]}`. Werkt de groep in een andere
   Exact-omgeving dan Nederland, voeg dan `"base_url": "https://start.exactonline.be"` (of `.de`, `.co.uk`)
   toe; daarmee kloppen de koppelingen naar de relatiekaart.
4. Vraag naar de materialiteitsdrempel als de gebruiker die noemt (standaard € 1; in de cockpit instelbaar).

## Stap 1: data ophalen (alleen lezen)

Volg `references/queries.md`; daar staat elke aanroep letterlijk. Stuur bij **elke** aanroep `division` mee en
`"ignore_context": true`. Bewaar elk antwoord **ongewijzigd** in `<werkmap>/raw/`. Vat niets samen en tel
niets zelf op.

| Bestand in `raw/` | Tool | Inhoud |
|---|---|---|
| `administrations.json` | list_administrations | alle administraties met code en naam |
| `divisions.json` | read_operation | `Hrm/Divisions`: valuta, land, btw-nummer |
| `<div>_accounts.json` | read_operation | `Crm/Accounts` op de btw-nummers van de andere administraties, plus type D |
| `<div>_glaccounts.json` | read_operation | `Financial/GLAccounts` met type, balanstype en -zijde |
| `<div>_rgs.json` (optioneel) | read_operation | `Financial/GLAccountClassificationMappings`, RGS-schema |
| `<div>_rb.json` | analyze_data | `Financial/ReportingBalance` per periode voor RC- en leningrekeningen, vorig en dit jaar |
| `<div>_wv.json` | analyze_data | resultaatregels op groepsrelaties per boekjaar, periode, grootboek en relatie (zonder jaarafsluiting, `Type != 310`) |
| `<div>_lines.json` | analyze_data | detailregels lopend boekjaar op groepsrelaties en op RC-rekeningen |
| `<div>_recv.json` | read_operation | `Bulk/Cashflow/Receivables`, status 20, 30 en 40, groepsrelaties |
| `<div>_pay.json` | read_operation | `Bulk/Cashflow/Payments`, status 20, 30 en 40, groepsrelaties |
| `<div>_sales.json` | analyze_data | `SalesInvoice/SalesInvoices` aan groepsrelaties, vanaf vorig jaar |
| `<div>_purch.json` | analyze_data | `Purchase/PurchaseInvoices` van groepsrelaties, vanaf vorig jaar |

Volgorde: eerst administrations en divisions, dan per administratie accounts (de relatie-GUID's daaruit zijn
het filter voor wv, lines, recv, pay, sales en purch) en glaccounts plus rgs (de RC-codes daaruit zijn het
filter voor rb en lines).

Drie dingen die stil fout gaan als je ze overslaat:

- **Afkapping.** `analyze_data` geeft hooguit 10.000 rijen en meldt de afkapping niet. Precies 10.000 rijen:
  vraag dezelfde query op met `export: true, format: "json"` en bewaar de download als `.jsonl`. Bulk-reads
  geven 1.000 records per pagina; haal elke `next_page.page_token` op en bewaar alle pagina's als lijst.
- **Status 40.** Open posten zijn status 20, 30 en 40 (40 zit in een incasso- of betaalopdracht en is nog niet
  afgeletterd). Alleen 50 is afgeletterd.
- **Geen groepsrelaties gevonden.** Dan valt er voor die administratie niets op te vragen op relatie. Bewaar een
  lege lijst (`[]`) onder de betreffende bestandsnamen en meld het: zonder relatie telt die administratie niet
  mee in de paren.

## Stap 2: samenvoegen en controleren

```bash
python3 ${CLAUDE_SKILL_DIR}/scripts/assemble_calls.py <werkmap>
node ${CLAUDE_SKILL_DIR}/scripts/check.js <werkmap> --thr 1
```

`assemble_calls.py` schrijft `dashboard_calls.json`, meldt per bestand het aantal records en wat niet is
opgehaald, en **stopt met een foutmelding** bij een afgekapt bestand. Herstel dan de data en draai opnieuw.
Leg de aantallen naast wat de tool meldde (`total_available`).

`check.js` draait dezelfde adapter en rekenkern als de cockpit, zonder browser. Het print per paar de positie,
de spiegel, het verschil en de verklaring, per richting omzet tegenover kosten, alle bevindingen en de
kerncijfers, en schrijft `<werkmap>/summary.json`. Gebruik die uitvoer voor de samenvatting in de chat.

Loop voor je bouwt na:

- **Bronnen.** Per administratie hoort "aansluiting saldi ok" te staan: het saldo van elke RC-rekening volgens
  ReportingBalance is dan gelijk aan de som van de detailregels van dat jaar. Wijkt het af, dan zijn de
  detailregels onvolledig of loopt de analyse achter.
- **Herkenning.** Staan alle groepsrelaties gekoppeld (bijvoorbeeld "3/3") en heeft elke RC-rekening een
  tegenpartij? Een RC-rekening zonder tegenpartij telt niet mee en levert een melding; vraag de gebruiker welke
  maatschappij erbij hoort als de omschrijving het niet zegt.
- **Status unknown.** Dat paar is niet gecontroleerd omdat gegevens ontbreken. Noem het zo, niet als sluitend.

## Stap 3: bouwen

```bash
python3 ${CLAUDE_SKILL_DIR}/scripts/build_dashboard.py <werkmap> --standalone
```

Dat schrijft `<werkmap>/intercompany_cockpit_standalone.html`: één los bestand zonder externe bronnen, met de
gegevens ingebed. Zonder `--standalone` krijg je een fragment zonder `<html>` en `<body>`, voor omgevingen die
zelf de pagina eromheen zetten. De titel komt uit `admins.json`. Het script weigert te schrijven als er een
plaatshouder over is of als het sjabloon iets van buiten zou laden.

Wat erin zit: filterbalk (periode, paar, drempel, alleen verschillen, zoeken), acht kerncijfers,
aandachtspunten, groepsmatrix, aansluiting per paar, omzet tegenover kosten per maand, RC-verloop,
factuurspiegel, open posten met ouderdom, eliminaties, werklijst met afvinken en notities (per browser) en een
bronnenblok. Licht en donker volgen het systeem.

## Stap 4: overdragen

Open het bestand als dat kan en kijk of de kerncijfers gelijk zijn aan de uitvoer van `check.js`. Vat dan samen:

- hoeveel paren sluiten, het groepsverschil en per niet-sluitend paar het verschil met de belangrijkste oorzaak;
- omzet tegenover kosten over de periode met het onverklaarde deel;
- het aantal facturen zonder spiegel en de drie grootste bevindingen met bedrag en actie;
- **wat niet gecontroleerd is** en waarom (analyse uit, aanroep mislukt, geen detailregels);
- de peildatum, en dat de analyse tot een dag kan achterlopen op Exact.

Geen ongevraagde vervolgacties; de cockpit corrigeert niets.

## Uitproberen zonder Exact

```bash
python3 ${CLAUDE_SKILL_DIR}/scripts/make_fixture.py <werkmap> --asof JJJJ-MM-DD
node ${CLAUDE_SKILL_DIR}/scripts/check.js <werkmap>
python3 ${CLAUDE_SKILL_DIR}/scripts/build_dashboard.py <werkmap> --standalone
```

De fixture is de fictieve "De Voorbeeld Groep" (holding, bakkerij, logistiek, retail) met twaalf bewust
ingebouwde verschillen: ontbrekende inkoopfactuur, periodeverschil, tikfout in de managementfee, dubbele
boeking, betaling onderweg, verkeerde tegenpartij, btw niet gesplitst, eenzijdige renteboeking, niet-verwerkte
creditnota, afwikkeling via RC aan één zijde, post ouder dan 90 dagen en een relatie die niet als type D staat.
Holding en logistiek sluiten als controlegroep. De antwoorden hebben de vorm en de tekens van echte antwoorden.
De cockpit toont dan de chip "Fictieve demogegevens". Gebruik de fixture nooit als klantdata.

## Rekenkeuzes die vastliggen

| Onderdeel | Regel |
|---|---|
| Groepsmaatschappij | Relatie met het btw-nummer van een andere administratie, anders gelijke naam, anders type D met de korte naam in de relatienaam. Een ander type dan D geeft een melding over de inrichting. |
| RC en lening | Grootboek met RGS BVorVog of BSchSag (kortlopend), BFvaVog of BLasSag (langlopend); anders de omschrijving. Tegenpartij: de meest voorkomende groepsrelatie op de boekingen, anders de naam in de omschrijving. Saldo per maandeinde = ReportingBalance cumulatief (periode 0 is de beginbalans). |
| Positie | Positie van A op B = RC + lening + open verkoopfacturen aan B min open inkoopfacturen van B, volgens de boeken van A. Spiegel = positie van B op A met omgekeerd teken. Verschil = de som, uitgesplitst naar RC, lening en beide factuurrichtingen. |
| Tekens open posten | Receivables: open factuur negatief, creditnota positief; de cockpit draait dat om. Payments: factuur positief, creditnota negatief; blijft staan. Een creditnota verlaagt dus aan beide zijden de positie. Nergens een absolute waarde. |
| Status paar | Sluit (alle onderdelen binnen de drempel), netto sluitend (som nul, onderdelen niet), verschil verklaard (alleen meldingen), verschil (met fouten), niet gecontroleerd (saldi, open posten, relaties of grootboek van een zijde ontbreken). |
| Factuurspiegel | Verkoopfactuur aan een groepsrelatie (ook creditnota's, type 8021 en 8024) op factuurnummer gekoppeld aan de inkoopfactuur bij de koper via Uw referentie; daarna bedrag incl. btw en boekperiode. Zonder tegenhanger: zoeken bij de andere maatschappijen (verkeerde tegenpartij). |
| Omzet tegenover kosten | Per verkoper en koper per maand, zonder jaarafsluiting (`Type != 310`). Verschil herleid op referentie, dan gelijk bedrag, dan btw-verhouding (kosten = omzet × 1,21 of 1,09: btw niet gesplitst). |
| Open posten | Open verkoopfactuur naast de open inkoopfactuur bij de koper. Ontbreekt die: bankbetaling tot 7 dagen oud = betaling onderweg, ouder = betaald maar niet ontvangen; memoriaal met RC-regel = afwikkeling via RC aan één zijde. Beide open en meer dan 90 dagen na vervaldatum = langdurig open. |
| Concepten | Een verkoopfactuur zonder factuurnummer is een concept en staat niet in de boeken. De cockpit eist er geen spiegel voor en meldt ze apart per koper. |
| Facturen buiten de factuurmodule | Een verkoop- of inkoopboeking die direct in het dagboek is ingevoerd staat niet in SalesInvoices of PurchaseInvoices. De cockpit vult aan uit de detailregels (type 20/21 op debiteuren, 30/31 op crediteuren, met een groepsrelatie). |
| Zonder referentie | Vulde de koper geen Uw referentie in, dan koppelt de cockpit op gelijk bedrag incl. btw en de dichtstbijzijnde factuurdatum (hooguit 31 dagen); de spiegel toont dan "op bedrag". |
| Detailregels | Twee queries (op relatie en op RC-rekening) in één bestand; een regel die in beide zit telt één keer, op `ID`. |
| Koppeling op relatie | Altijd op `Account` (GUID). `AccountCode` komt met voorloopspaties terug en is geen sleutel. |

## Bekende beperkingen

- Momentopname: verversen is de stappen opnieuw draaien. De cockpit heeft geen live-modus.
- Detailregels zijn van het lopende boekjaar; oudere verschillen zijn alleen op saldoniveau herleidbaar en
  worden als "verschil van vóór de detailperiode" gemeld.
- Eén valuta per groep; een administratie in een andere valuta geeft een melding, geen omrekening.
- Geld dat is ontvangen of betaald maar nog niet aan een factuur is gekoppeld staat niet in Cashflow/Receivables
  en Payments. Voor de spiegel is dat geen probleem zolang het op de RC of de bank is geboekt; een
  vooruitbetaling op debiteuren zonder factuur ziet de cockpit niet als open post.
- Bij een paar dat niet gecontroleerd is rekent de cockpit het ontbrekende deel als leeg. De bedragen en
  bevindingen van dat paar zijn dan onvolledig; lees ze niet als verschil.
- Exact herkent intercompany zelf alleen via relatietype D. De cockpit koppelt ook op btw-nummer en naam; een
  relatie zonder btw-nummer, met een afwijkende naam en een ander type telt niet als groepsmaatschappij.
- Afgevinkte punten en notities staan per browser.

## Bestanden

| Pad | Doel |
|---|---|
| `references/queries.md` | Elke aanroep letterlijk, met de regels voor volledigheid, status en tekens |
| `scripts/assemble_calls.py` | Zet `raw/` om naar `dashboard_calls.json`; weigert afgekapte bestanden |
| `scripts/check.js` | Rekenkern zonder browser; kerncijfers voor de chat en `summary.json` |
| `scripts/build_dashboard.py` | Bouwt de pagina uit `assets/parts/` en de gegevens |
| `scripts/make_fixture.py` | Fictieve groep om uit te proberen |
| `assets/parts/` | Stijl, opmaak, adapter, rekenkern, grafieken en weergave van de cockpit |
