# Terugval zonder analyse

Gebruik dit bestand als `analyze_data` niet beschikbaar is:

- het abonnement is Essentials (alleen REST en rapportage-endpoints), of
- analyse staat voor deze administratie uit (`select_division` toont
  `analytics_info.status: disabled`, of `analyze_data` antwoordt met
  `ADMINISTRATION_TIER_RESTRICTED`). Het abonnement heeft dan al analyse; alleen deze
  administratie staat uit. Stel dus geen upgrade voor, maar noem dat de eigenaar het per
  administratie kan aanzetten in het klantpaneel (Administraties), of
- de analyse-database heeft voor deze administratie nog geen data (net gekoppeld;
  `analyze_data` antwoordt met `SYNC_IN_PROGRESS`). Dat is tijdelijk en geen beperking
  van het abonnement; zeg dat erbij.

## Eerlijk vooraf: wat niet kan

Zeg dit in één of twee zinnen tegen de gebruiker voordat je verder gaat:

- Het **interactieve dashboard** (bewegingsmatrix per rekeningtype per maand,
  kasstroom per activiteit, directe en indirecte methode, waterval,
  werkkapitaaltrend, vergelijking met vorig jaar per maand, scenario's op de
  genormaliseerde run-rate) kan niet. Daarvoor zijn alle boekingsregels per maand
  nodig, en die zijn via REST alleen te krijgen met honderden pagina's van 60
  regels. Dat is te traag, botst met het callbudget van Exact (60 aanroepen per minuut
  per administratie) en is foutgevoelig om op te tellen.
- Een liquiditeitsverloop over voorbije maanden en een kasstroomoverzicht per
  activiteit kan dus ook niet; daarvoor is de skill `cashflow-analyse` evenmin een
  uitweg, want die gebruikt dezelfde analyse.

## Wat wel kan: een korte-termijnprognose in de chat

Een liquiditeitsprognose voor de komende weken op basis van de banksaldi van nu en de
openstaande posten op vervaldatum. Dat is vaak precies de vraag ("halen we de
salarisrun", "hoe ziet de komende maand eruit").

### 1. Liquide rekeningen

```json
read_operation: { "division": <id>, "service": "Financial", "entity": "GLAccounts",
  "select": "Code,Description,Type,TypeDescription",
  "filters": {"Type": [10, 12, 14, 16]} }
```

### 2. Huidige stand per liquide rekening

`Financial/ReportingBalance` bevat **mutaties per periode**, geen saldi, en de
beginbalans van het boekjaar zit er niet in. De som over het lopende boekjaar is dus
alleen de mutatie van dit jaar. Het saldo is de beginbalans plus die mutaties.

Beginbalans van het lopende boekjaar:

```json
read_operation: { "division": <id>, "service": "Openingbalance", "entity": "CurrentYear/AfterEntry",
  "select": "GLAccountCode,GLAccountDescription,Amount,BalanceSide,ReportingYear",
  "filters": {"GLAccountCode": ["<code1 uit stap 1>", "<code2 uit stap 1>"]} }
```

Geen rij voor een rekening betekent beginbalans 0 (bijvoorbeeld in het eerste
boekjaar van de administratie).

Mutaties van het lopende boekjaar:

```json
read_operation: { "division": <id>, "service": "Financial", "entity": "ReportingBalance",
  "select": "GLAccountCode,ReportingPeriod,Amount",
  "filters": {"ReportingYear": <J>, "GLAccountCode": ["<code1 uit stap 1>", "<code2 uit stap 1>"]} }
```

Een lijst codes in het filter mag; er komt een rij per rekening, periode en
boekingssoort, dus volg `next_page.page_token` tot `has_more` op `false` staat. Tel per
rekening op in code: saldo = `Amount` uit de beginbalans plus de som van `Amount` uit
de mutaties. Zonder
code-uitvoering en met meer dan een handvol regels: geef de regels per rekening en
vraag de gebruiker de banksaldi te bevestigen, in plaats van zelf veel bedragen op te
tellen. Vraag hoe dan ook of de stand klopt met de werkelijke bankstand van vandaag
(niet verwerkte afschriften ontbreken hier).

### 3. Openstaande debiteuren en crediteuren

```json
read_operation: { "division": <id>, "service": "Bulk", "entity": "Cashflow/Receivables",
  "select": "AccountName,AmountDC,DueDate,InvoiceNumber,InvoiceDate,Status",
  "filters": {"Status": [20, 30, 40]} }
```

Idem `Cashflow/Payments` voor crediteuren. `select` is verplicht; er komen tot 1000
posten per pagina, volg `next_page.page_token` zolang `has_more` op `true` staat.
Debiteurenbedragen zijn negatief; een post met het omgekeerde teken is een creditnota
of vooruitbetaling en trek je af van de ontvangsten. Voor een snelle ouderdomsverdeling is er ook
`read_operation` op service `Read`, entity `AgingReceivablesList` (en
`AgingPayablesList`).

### 4. Vaste lasten als indicatie

```json
read_operation: { "division": <id>, "service": "Read", "entity": "ProfitLossOverview" }
```

Gebruik `CostsCurrentYear` gedeeld door het aantal verstreken periodes
(`CurrentPeriod`) als indicatie van de maandelijkse kosten die niet als crediteur
openstaan (loon, huur, afschrijving is geen kas: benoem dat). Noem deze cijfers
voorlopig als de periode nog open is.

### 5. De prognose

Maak per week (standaard 13 weken, of wat de gebruiker vraagt):

| Week | Beginsaldo | Ontvangsten (debiteuren op vervaldatum) | Betalingen (crediteuren op vervaldatum) | Indicatie vaste lasten | Eindsaldo |

- Al vervallen posten: zet ze in een aparte regel "achterstallig" in week 1, en zeg dat
  het een aanname is dat die nu binnenkomen of betaald worden.
- Toon het laagste eindsaldo en de week waarin dat valt.
- Zeg expliciet wat er niet in zit: nieuwe verkopen en inkopen, btw-afdracht,
  aflossingen, belastingen. Vraag of de gebruiker bedragen wil toevoegen (bijvoorbeeld
  de btw-aangifte of een aflossing); neem die dan als eigen regel op.

Heeft de omgeving code-uitvoering, dan reken je de weektabel in code uit; anders alleen
bij kleine aantallen posten, en anders per maand in plaats van per week.

### Budget (optioneel)

`Budget/Budgets` is REST en werkt ook zonder analyse (zie `data-ophalen.md`, stap 7).
Zonder realisatie per maand kun je het budget alleen tonen, niet vergelijken; zeg dat.
