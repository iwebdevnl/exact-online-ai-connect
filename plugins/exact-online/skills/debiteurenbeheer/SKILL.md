---
name: debiteurenbeheer
description: >
  Deze skill moet gebruikt worden wanneer de gebruiker openstaande debiteuren wil opvolgen,
  betaalgedrag wil analyseren of herinneringen wil voorbereiden in Exact Online:
  ouderdomsanalyse, escalatie bij langdurig openstaande posten en concept-herinneringsmails.

  Triggers: 'debiteurenbeheer', 'openstaande facturen opvolgen', 'betalingsherinneringen',
  'wie moet nog betalen', 'achterstallige facturen', 'ouderdomsanalyse', 'wanbetalers',
  'betaalgedrag', 'DSO', 'welke klanten betalen te laat'.
  Alleen lezen en voorbereiden: de skill boekt niets. Ontvangen betalingen koppelen aan facturen
  (afletteren) hoort bij de skill afletteren; een vooruitkijkende liquiditeitsprognose bij
  liquiditeitsprognose.
---

# Debiteurenbeheer

Proactief debiteurenbeheer: analyseer betaalgedrag, identificeer risico's, en bereid
herinneringsacties voor. Het doel is niet alleen zien wie te laat betaalt, maar ook
waarom en wat je eraan kunt doen.

## Waarom proactief debiteurenbeheer

Veel ondernemers kijken pas naar debiteuren als het geld opraakt. Door structureel te
monitoren verbeter je de cashflow, verlaag je het afschrijvingsrisico, en versterk je de
klantrelatie (een vriendelijke herinnering is beter dan een boze brief na 90 dagen).

## Analyse Workflow

### Stap 0: Administratie kiezen

Roep `get_started` aan. Heeft de gebruiker meer dan één administratie, laat hem dan kiezen
(`get_divisions` of `list_administrations`). Stuur daarna bij elke `read_operation` en
`analyze_data` het administratienummer expliciet mee in `division` (een getal), ook als je het
eerder al gebruikte. Lees in de respons ook het abonnement af: stap 4 vereist Trial of Analytics.

### Stap 1: Totaaloverzicht ophalen

Start met een quick-scan via OutstandingInvoicesOverview voor de totalen:

**Tool: `read_operation`** (deze tool doet alleen GET en heeft geen `operation`-parameter)

```json
{
  "service": "Read",
  "entity": "OutstandingInvoicesOverview",
  "division": {division}
}
```

Dit geeft in één call:
- **OutstandingReceivableInvoiceCount/Amount**: Totaal aantal en bedrag openstaande facturen
- **OverdueReceivableInvoiceCount/Amount**: Waarvan verlopen (voorbij vervaldatum)
- **OutstandingPayableInvoiceCount/Amount**: Openstaande crediteuren (ter referentie)
- **OverduePayableInvoiceCount/Amount**: Waarvan verlopen crediteuren

Het bedrag is een saldo: facturen min creditnota's en min ontvangsten die nog niet aan een factuur
zijn gekoppeld. Het is gelijk aan de som van `Amount` in `Read/ReceivablesList` (stap 3). Het
aantal telt alle open posten, dus ook creditnota's en ongekoppelde ontvangsten, niet alleen
facturen.

### Stap 2: Ouderdomsanalyse per klant

Haal de ouderdomsanalyse op per klant:

**Tool: `read_operation`**

```json
{
  "service": "Read",
  "entity": "AgingReceivablesList",
  "division": {division}
}
```

**BELANGRIJK**: Gebruik `AgingReceivablesList` (NIET `AgingReceivablesListByAgeGroup`, dat
endpoint retourneert altijd "Bad Request - Error in query syntax").

Dit geeft per klant een uitsplitsing naar:
- **AgeGroup1** (≤ 30 dagen): AgeGroup1Amount
- **AgeGroup2** (31-60 dagen): AgeGroup2Amount
- **AgeGroup3** (61-90 dagen): AgeGroup3Amount
- **AgeGroup4** (> 90 dagen): AgeGroup4Amount
- **TotalAmount**: Totaal openstaand per klant
- **AccountCode/AccountName**: Klantidentificatie (`AccountCode` is rechts uitgelijnd met
  spaties: trim hem voor je vergelijkt)
- **CurrencyCode**: Valuta (typisch EUR)

De ouderdomsgroepen tellen vanaf de **factuurdatum**, niet vanaf de vervaldatum. Een factuur van
20 dagen oud met een betaaltermijn van 14 dagen staat dus in AgeGroup1 en is toch al verlopen.
Voor "dagen over de vervaldatum" (de escalatietabel hieronder) gebruik je `DueDate` uit stap 3.

**Let op, dit endpoint heeft 0 filterbare velden**: sorteren en filteren doe je zelf op de
output. Belangrijker nog: een pagina telt 60 records en één aanroep zonder `top` haalt zelf
hooguit drie pagina's op, dus **maximaal 180 klanten per aanroep**. Zijn er meer, dan staat er een
`next_page.page_token` in het antwoord en noemt `data_completeness.total_available` het totaal.
Herhaal de aanroep met alleen `service`, `entity`, `division` en die `page_token` tot er geen
`next_page` meer terugkomt, en controleer dat het aantal opgehaalde rijen gelijk is aan
`total_available`. Let alleen op `next_page`: op de laatste pagina kan `data_completeness` nog
`has_more: true` melden terwijl er geen vervolg meer is. De rijen komen op klant-ID terug, niet op
bedrag, dus een top-5 uit een deel van de lijst is geen top-5.

- **Totalen**: `AgingOverview` (hieronder) geeft de bedragen per ouderdomsgroep in 5 rijen en is
  dus altijd compleet, alleen zonder klantdetail. Gebruik die cijfers voor het totaalbeeld en als
  controle: de som van `TotalAmount` over alle pagina's moet erop uitkomen.
- **Detail per post**: `Read/ReceivablesList` (stap 3) per klant opgeteld geeft hetzelfde bedrag
  als `TotalAmount` van die klant.

Zeg tegen de gebruiker dat het klantoverzicht is afgekapt zolang je de paginatie niet hebt
afgemaakt.

Voor een compact totaaloverzicht per ouderdomsgroep (zonder klantdetail), gebruik:

**Tool: `read_operation`**

```json
{
  "service": "Read",
  "entity": "AgingOverview",
  "division": {division}
}
```

Dit geeft 5 rijen: Totaal + 4 ouderdomsgroepen, met zowel AmountReceivable als AmountPayable.

### Stap 3: Detail openstaande posten

Voor klanten met significante openstaande bedragen, haal de individuele facturen op:

**Via Cashflow/Receivables (aanbevolen)**:

**Tool: `read_operation`**

```json
{
  "service": "Bulk",
  "entity": "Cashflow/Receivables",
  "division": {division},
  "filters": { "Status": [20, 30, 40] },
  "select": "AccountName,AccountCode,AmountDC,DueDate,InvoiceNumber,InvoiceDate,Description,Currency,Status,PaymentMethod"
}
```

**Status.** 20 is open, 30 is geselecteerd voor incasso of betaling, 40 is verwerkt: de factuur zit
al in een incasso-opdracht (`PaymentMethod` `I`) maar is nog niet afgeletterd, en staat dus nog
gewoon open in de boeken. Met alleen `[20, 30]` mis je in een administratie die met incasso werkt
een groot deel van de open facturen en sluit het totaal niet aan op stap 1 en 2. Neem 40 dus mee
in het totaal en toon die posten apart als "loopt via incasso": daar stuur je geen herinnering voor.
Status 50 is afgeletterd en doet niet mee.

**Paginatie op Bulk-endpoints**: Bulk-endpoints eisen een `select`, leveren tot 1000 records per
pagina en accepteren geen `skip`. Ze pagineren met een cursor: neem `next_page.page_token` uit de
response over als `page_token` in de volgende call en herhaal tot er geen `next_page` meer
terugkomt. Zo krijg je een compleet debiteurenoverzicht.

**Let op AmountDC teken**: in Cashflow/Receivables staat een open verkoopfactuur met een
**negatief** `AmountDC` en een open creditnota met een **positief** `AmountDC`. Vermenigvuldig
dus met -1 voor het te ontvangen bedrag. Gebruik geen ABS(): dan tel je creditnota's bij de
vordering op in plaats van ze eraf te halen.

**Datumformaat**: `DueDate` en `InvoiceDate` komen als ISO-datum terug, bijvoorbeeld
`2026-12-07T00:00:00.000Z`. Dagen over de vervaldatum is de peildatum min `DueDate`.

**Via ReceivablesList (alternatief)**:

**Tool: `read_operation`**

```json
{
  "service": "Read",
  "entity": "ReceivablesList",
  "division": {division}
}
```

Dit geeft individuele openstaande regels met Amount, DueDate, JournalCode,
JournalDescription, InvoiceNumber, InvoiceDate, AccountName, Description, AmountInTransit.
Handig voor het identificeren van welk dagboek/bankrekening de post bevat. Ook hier geldt:
hooguit 180 rijen per aanroep, blader verder met `page_token`.

**Let op het teken**: in ReceivablesList is het andersom dan in Cashflow/Receivables. Een open
factuur heeft een **positief** `Amount`, een creditnota en een ongekoppelde ontvangst een negatief.

**Aansluiting.** De som van `Amount` in ReceivablesList is het bedrag uit stap 1. Zonder de regels
met `InvoiceNumber = 0` is hij gelijk aan min de som van `AmountDC` in Cashflow/Receivables over
status 20, 30 en 40. Klopt dat niet, dan mis je een pagina of een status.

**Ontvangen geld zonder factuur.** Een regel met `InvoiceNumber = 0` in ReceivablesList is een
ontvangst die nog niet aan een factuur is gekoppeld. Die staat niet in Cashflow/Receivables.
Meld zulke regels apart ("ontvangen, nog niet afgeletterd") in plaats van de klant een
herinnering te sturen voor een factuur die mogelijk al betaald is, en verwijs voor het koppelen
naar de skill afletteren. Filter er gericht op met `filters: { "InvoiceNumber": 0 }`.

### Stap 4: Omzetvolume per klant (via analyze_data)

Deze query meet **hoeveel omzet er per klant is geboekt**, niet hoe snel er is betaald. Er zit
geen betaaldatum in, dus je kunt er geen betaaltermijn of betaalgedrag per klant uit afleiden. Gebruik hem als volume-context bij de ouderdomsanalyse:
€ 300 openstaand bij een klant met € 400.000 omzet is een ander gesprek dan € 300 bij een klant
met € 900 omzet.

Check eerst of analyze_data gesynchroniseerd is via `list_available_tables`. Stuur
`"ignore_context": true` mee: heb je eerder in het gesprek een klant opgezocht, dan filtert
`analyze_data` anders stil op die ene klant (het antwoord meldt dat in `context_applied`).

**Tool: `analyze_data`** (bestaat alleen op Trial en Analytics, niet op Essentials, en kan per
administratie uitstaan). Vul `<jaar>` met het boekjaar dat je analyseert, gebruik geen vast
jaartal.

```json
{
  "division": {division},
  "ignore_context": true,
  "query": {
    "table": "Financial/TransactionLines",
    "joins": [{
      "table": "Financial/GLAccounts", "type": "INNER",
      "on": { "leftColumn": "GLAccountCode", "rightColumn": "Code" }
    }],
    "select": ["AccountName"],
    "aggregations": [
      { "function": "SUM", "column": "AmountDC", "alias": "Omzet", "sign": -1 },
      { "function": "COUNT_DISTINCT", "column": "EntryNumber", "alias": "Aantal_Boekingen" }
    ],
    "groupBy": ["AccountName"],
    "filters": [
      { "column": "t1.BalanceType", "operator": "=", "value": "W" },
      { "column": "t1.Type", "operator": "=", "value": 110 },
      { "column": "FinancialYear", "operator": "=", "value": <jaar> }
    ],
    "orderBy": [{ "column": "Omzet", "direction": "DESC" }]
  }
}
```

Filter op de omzetrekeningen (`t1.Type = 110`), niet op de boekingssoort `Type = 20`: een
verkoopboeking bevat ook de debiteuren- en btw-regel, en die salderen de som naar bijna nul.
De som over alle klanten sluit aan op `RevenueCurrentYear` uit `Read/ProfitLossOverview`.
`Aantal_Boekingen` telt alle boekstukken met een omzetregel, ook memoriaalboekingen die omzet
over perioden spreiden; het is dus geen aantal facturen. De kolommen komen in kleine letters
terug (`account_name`).

**Betaalgedrag per klant is met deze bronnen niet te berekenen.** Daarvoor heb je per factuur
zowel de factuurdatum als de betaaldatum nodig, en die combinatie zit niet in
AgingReceivablesList, Cashflow/Receivables of de omzetregels in TransactionLines. Benader het in plaats
daarvan met de ouderdomsanalyse uit stap 2: het bedrag per klant in AgeGroup3 en AgeGroup4 is de
bruikbaarste indicator van structureel laat betalen die zonder betaaldatums beschikbaar is.
Beloof de gebruiker geen betaaltermijn in dagen per klant.

**Let op**: Bij status `syncing` op analyze_data, of de fout `SYNC_IN_PROGRESS` (de
analyse-omgeving wordt nog ingericht), val terug op de REST API endpoints
(AgingReceivablesList + Cashflow/Receivables) die altijd actueel zijn. Op Essentials, of als
analyse voor deze administratie uitstaat, werkt `analyze_data` niet: zeg dat dan expliciet.
Omzet per klant is dan niet volledig te maken; voor de totale omzet gebruik je
`Read/ProfitLossOverview` (select `CurrentYear,CurrentPeriod,RevenueCurrentPeriod,RevenueCurrentYear`).
Dat endpoint kent alleen de lopende periode en het lopende jaar (en dezelfde twee van vorig jaar),
geen reeks per maand.

### Stap 5: DSO berekenen (overall, niet per klant)

Days Sales Outstanding (DSO) = (Openstaande debiteuren / Omzet over periode) × Aantal dagen in
de periode. Bereken dit **overall**. Een DSO per klant is met deze bronnen niet te maken: het
openstaande bedrag per klant is een momentopname zonder toerekening aan een periode, dus de
teller en de noemer zouden over verschillende dingen gaan en het getal zou betekenisloos zijn.

Gebruik de OutstandingInvoicesOverview (Stap 1) voor het totale openstaande bedrag, en
analyze_data (stap 4 zonder groepering per klant) of `Read/ProfitLossOverview` voor de omzet over
de periode. Zonder analyse en voor een andere periode dan de lopende: haal de omzetrekeningen op
(`Financial/GLAccounts`, filter `Type` 110, select `Code`) en lees `Financial/ReportingBalance`
met filter op `ReportingYear`, `ReportingPeriod` en die lijst van `GLAccountCode`. Dat geeft
meerdere rijen per rekening en periode (per kostenplaats en kostendrager): tel `Amount` op en keer
het teken om, omzet staat credit. Een stijgende DSO is een waarschuwingssignaal, dus bereken hem
over meerdere opeenvolgende periodes en vergelijk.

## Escalatie-workflow

Hanteer een gelaagde benadering afhankelijk van de ouderdom. Reken met de dagen over de
vervaldatum (`DueDate` uit stap 3), niet met de ouderdomsgroepen uit stap 2, en sla posten met
status 40 (lopende incasso) en klanten met een ongekoppelde ontvangst over tot dat is uitgezocht:

| Ouderdom | Actie | Toon |
|----------|-------|------|
| 1-14 dagen over vervaldatum | Vriendelijke herinnering | "Ter herinnering..." |
| 15-30 dagen | Tweede herinnering | "Wij verzoeken u vriendelijk..." |
| 31-60 dagen | Formele aanmaning | "Ondanks eerdere herinneringen..." |
| 61-90 dagen | Laatste waarschuwing | "Bij uitblijven van betaling..." |
| >90 dagen | Escalatie naar incasso | Adviseer externe incasso of juridische stappen |

### Concept-herinneringsmail genereren

Bij het genereren van herinneringsmails, neem altijd op:
- Factuurnummer(s) en bedrag(en)
- Originele factuurdatum en vervaldatum
- Totaal openstaand bedrag
- Bankgegevens voor betaling
- Contactgegevens voor vragen

Pas de toon aan op basis van de ouderdomscategorie en de klantrelatie.

## Rapportage

### Debiteurenrapport genereren

```
Debiteurenrapport, 16 februari 2026
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Stand per [datum]

Totaal openstaand:                    € 43.213,48
  ≤ 30 dagen:     € 43.659,15  (101%)  ← incl. nog niet vervallen
  31-60 dagen:    €    240,15   (1%)
  61-90 dagen:    €    145,67   (0%)
  > 90 dagen:     €   -831,49  (-2%)   ← creditnota's/tegoeden

Verlopen facturen:  43 stuks  (€ 25.082,09)
DSO (overall):      XX dagen

Top 5 openstaand:
1. Klant A BV         € 2.500,00   (47 dagen over)  → 2e herinnering
2. Klant B NV         € 1.800,00   (12 dagen over)  → 1e herinnering
3. Klant C            €   950,00   (95 dagen over)  → escalatie
4. Klant D BV         €   750,00   (niet vervallen)
5. Klant E            €   600,00   (3 dagen over)   → afwachten

Aanbevelingen:
1. Stuur 2e herinnering naar Klant A BV (€ 2.500, 47 dagen over)
2. Escaleer Klant C naar incassobureau (€ 950, >90 dagen)
3. Onderzoek negatief saldo >90 dagen (€ -831), mogelijke creditnota's
```

Vermeld onder een top-N altijd hoeveel klanten je hebt beoordeeld. Is de lijst gebaseerd op een
onvolledig opgehaalde lijst, zeg dat er dan bij.

## API-gedrag om rekening mee te houden

| Punt | Toelichting |
|------|-------------|
| Gebruik `AgingReceivablesList`, niet `AgingReceivablesListByAgeGroup` | De ByAgeGroup-variant geeft altijd "Bad Request - Error in query syntax" |
| `Cashflow/Receivables` AmountDC: factuur negatief, creditnota positief | Vermenigvuldig met -1, gebruik geen ABS() |
| `ReceivablesList` Amount: factuur positief, creditnota en ongekoppelde ontvangst negatief | Tegengesteld aan Cashflow/Receivables |
| `Cashflow/Receivables` status 40 | Verwerkt in een incasso-opdracht maar nog open: neem mee in het totaal, toon apart |
| Ouderdomsgroepen tellen vanaf de factuurdatum | Voor dagen over de vervaldatum `DueDate` gebruiken |
| Datums komen als ISO-datum (`2026-12-07T00:00:00.000Z`) | Geen omrekening uit milliseconden nodig |
| `read_operation` haalt hooguit 3 pagina's van 60 per aanroep | Geldt ook voor AgingReceivablesList en ReceivablesList. Staat er een `next_page.page_token`, dan is de lijst niet compleet; `total_available` noemt het totaal |
| `analyze_data` neemt een eerder opgezochte klant als filter over | Stuur `ignore_context: true` mee en controleer `context_applied` |
| Bulk-endpoints negeren `skip` en eisen een `select` | Pagineer met `page_token` uit `next_page.page_token` |
| Ontvangst zonder factuur | Staat alleen in ReceivablesList met `InvoiceNumber = 0`, niet in Cashflow/Receivables |
| `division` bij elke aanroep | Altijd expliciet meesturen; de server kan niet zien uit welk gesprek een aanroep komt |
| AgingReceivablesList heeft 0 filterbare velden | Sorteren en filteren doe je zelf op de output |
| analyze_data kan status `syncing` hebben | Check `list_available_tables`, val terug op de REST-endpoints die altijd actueel zijn |
| analyze_data en list_available_tables bestaan niet op Essentials | Alleen op Trial en Analytics. Op Essentials vervalt stap 4 en komt de totale omzet uit ProfitLossOverview |
| Omzet per klant via TransactionLines | JOIN GLAccounts, `t1.Type = 110`; niet filteren op `Type = 20` (boekingssoort, saldeert naar nul). Bevat geen betaaldatum |

## Communicatie

- Gebruik altijd het perspectief van de ondernemer ("uw klanten", niet "accounts")
- Bied aan om concept-herinneringsmails te schrijven
- Bij grote bedragen of lange termijnen: adviseer contact met accountant of jurist
- Bied aan om de bevindingen samen te vatten als takenlijst voor opvolging
- Vermeld altijd dat bedragen "stand per [datum]" zijn, ze kunnen dagelijks wijzigen
- Zeg het expliciet wanneer een overzicht niet compleet is (er stond nog een `next_page`)
- Gebruik € Nederlands formaat (€ 1.234,56)
