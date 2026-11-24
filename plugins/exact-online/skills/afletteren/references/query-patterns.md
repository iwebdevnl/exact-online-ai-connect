# Query Patronen voor Afletteren

Aanvulling op SKILL.md. De discovery-, scan- en MatchSets-queries staan daar; dit bestand bevat
alleen wat er niet in staat: de losse BankEntryLines-lookup en de analyze_data-varianten. Stuur bij
elke aanroep `division` mee.

## BankEntryLines opzoeken per entrynummer

Handig wanneer je van één bankboeking de losse regels nodig hebt.

**Tool: `read_operation`**

```json
{
  "service": "Financialtransaction",
  "entity": "BankEntryLines",
  "division": 123456,
  "filters": {"EntryNumber": "{entrynummer}"},
  "select": "ID,EntryNumber,Date,Description,AmountDC,GLAccountCode,AccountName"
}
```

Let op: met `line_type: "TransactionLine"` heb je het ID uit `Financialtransaction/TransactionLines`
nodig, niet het `BankEntryLine`-ID. Ze zijn in de praktijk vaak gelijk, maar reken daar niet op.
`AmountDC` op een `BankEntryLine` is het bedrag vanuit de bank: een ontvangst is positief, terwijl
dezelfde regel in `TransactionLines` op de debiteurenrekening negatief staat. `TransactionLines`
met alleen een `EntryNumber`-filter geeft ook de regels op de bankrekening zelf terug; filter op de
grootboekrekening die je wilt afletteren.

## analyze_data-varianten

`analyze_data` is beschikbaar op Trial en Analytics, niet op Essentials, en alleen als analyse
voor de gekozen administratie aanstaat. Krijg je `ADMINISTRATION_TIER_RESTRICTED`, een melding dat
de tabel niet gesynchroniseerd is of een sync-waarschuwing, val dan terug op de
`read_operation`-queries uit SKILL.md met paginatie. `Read/ReceivablesList` en `Read/PayablesList`
staan niet in de analyse-database: de lijst van ongekoppeld geld komt altijd uit `read_operation`.
De queries hieronder zijn dus een versneller voor de scan, geen vervanging. Voordelen boven
`read_operation`: OR-condities in één query, JOINs voor cross-referencing, en veel sneller op
grote datasets. De DSL gaat altijd onder een `query`-wrapper. Ondersteunde aggregaties: SUM,
COUNT, AVG, MIN, MAX, COUNT_DISTINCT.

Stuur bij elke `analyze_data`-aanroep `"ignore_context": true` mee (naast `division` en `query`).
Heb je eerder in het gesprek een relatie opgezocht, dan filtert de analyse anders stil op die ene
relatie en krijg je een leeg of te klein resultaat; het antwoord meldt dat in `context_applied`.

Drie dingen om te weten:

- De analysegegevens lopen achter op de administratie: het antwoord noemt in `data_as_of` tot
  wanneer ze zijn bijgewerkt. Wat net is geboekt of afgeletterd staat er nog niet in, dus de
  controle na het afletteren doe je altijd met `read_operation`.
- De kolommen in het antwoord staan in kleine letters met onderstrepingstekens (`entry_number`,
  `amount_dc`, `invoice_number`), ook al vraag je ze in de Exact-schrijfwijze op.
- `OffsetID` is ook hier geen afletterstatus: een afgeletterde factuurregel heeft net als een open
  factuurregel een lege `OffsetID`. Welke facturen openstaan lees je uit `Cashflow/Receivables` of
  `Cashflow/Payments`, niet uit `Financial/TransactionLines`.

### Query: Openstaande verkoopfacturen

**Tool: `analyze_data`**

```json
{
  "division": 123456,
  "query": {
    "table": "Cashflow/Receivables",
    "filters": [
      {"column": "Status", "operator": "IN", "values": [20, 30, 40]}
    ],
    "select": ["AccountName", "AmountDC", "InvoiceNumber", "EntryNumber", "DueDate", "Status"],
    "orderBy": [{"column": "DueDate", "direction": "ASC"}],
    "limit": 1000
  }
}
```

Status 40 is een factuur in een lopende incasso- of betaalopdracht: nog open, dus hij hoort erbij;
status 50 is afgeletterd. Voor crediteuren: tabel `Cashflow/Payments`. Let op het teken: in `Cashflow/Receivables` staat
een open verkoopfactuur met een negatieve `AmountDC` (in `Read/ReceivablesList` is `Amount` dan
positief), in `Cashflow/Payments` staat een open inkoopfactuur positief. Gebruik deze tabellen om
kandidaten te vinden en neem bedragen voor een voorstel uit de open-postenlijst en de
transactieregels. Zonder `limit` krijg je hooguit 100 rijen; het antwoord meldt in `limit_warning`
dat het een steekproef is.

### Query: Betalingen zonder inkoopfactuur

**Tool: `analyze_data`**

```json
{
  "division": 123456,
  "query": {
    "table": "Financial/TransactionLines",
    "filters": [
      {"column": "JournalCode", "operator": "=", "value": "{bankdagboek}"},
      {"column": "GLAccountCode", "operator": "=", "value": "{crediteurenCode}"},
      {"column": "FinancialYear", "operator": "=", "value": "{jaar}"},
      {"column": "AmountDC", "operator": ">", "value": 0},
      {"column": "InvoiceNumber", "operator": "IS NULL"}
    ],
    "select": ["Date", "AccountName", "AmountDC", "Description", "EntryNumber", "InvoiceNumber"],
    "orderBy": [{"column": "Date", "direction": "DESC"}]
  }
}
```

Een bankregel op crediteuren of debiteuren krijgt bij het afletteren het nummer van de factuur in
`InvoiceNumber`. Een gevuld nummer betekent dus "gekoppeld aan een factuur". Een leeg nummer is
alleen een kandidaat: de regel kan ook tegen een andere post zonder factuurnummer zijn weggeboekt.
Leg de uitkomst daarom altijd naast `Read/PayablesList` of `Read/ReceivablesList` met
`{"InvoiceNumber": 0}`.

### Query: Tussenrekeningregels

**Tool: `analyze_data`**

```json
{
  "division": 123456,
  "query": {
    "table": "Financial/TransactionLines",
    "filters": [
      {"column": "JournalCode", "operator": "=", "value": "{bankdagboek}"},
      {"column": "GLAccountCode", "operator": "=", "value": "{tussenrekeningCode}"},
      {"column": "FinancialYear", "operator": "=", "value": "{jaar}"}
    ],
    "select": ["EntryNumber", "Date", "Description", "AmountDC", "GLAccountCode"],
    "orderBy": [{"column": "Date", "direction": "DESC"}]
  }
}
```

Meerdere rekeningen of dagboeken in één query kan met de `IN`-operator en `values` als lijst,
bijvoorbeeld `{"column": "GLAccountCode", "operator": "IN", "values": ["{code1}", "{code2}"]}`.

### Query: Samenvatting per GLAccount

**Tool: `analyze_data`**

```json
{
  "division": 123456,
  "query": {
    "table": "Financial/TransactionLines",
    "filters": [
      {"column": "JournalCode", "operator": "=", "value": "{bankdagboek}"},
      {"column": "FinancialYear", "operator": "=", "value": "{jaar}"}
    ],
    "select": ["GLAccountCode"],
    "aggregations": [
      {"function": "SUM", "column": "AmountDC", "alias": "TotaalBedrag"},
      {"function": "COUNT", "column": "ID", "alias": "AantalRegels"}
    ],
    "groupBy": ["GLAccountCode"],
    "orderBy": [{"column": "AantalRegels", "direction": "DESC"}]
  }
}
```
