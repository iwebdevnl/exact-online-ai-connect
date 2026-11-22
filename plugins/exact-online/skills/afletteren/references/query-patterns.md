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
nodig, niet het `BankEntryLine`-ID. Ze kunnen toevallig gelijk zijn, maar daar mag je niet op
rekenen. Gebruik je een `BankEntryLine`-ID, geef dan ook `line_type: "BankEntryLine"` mee.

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

`OffsetID` kan ook hier niet op leegheid worden gefilterd. Selecteer het veld en filter
client-side, net als bij `read_operation`.

### Query: Onafgeletterde verkoopfacturen

**Tool: `analyze_data`**

```json
{
  "division": 123456,
  "query": {
    "table": "Financial/TransactionLines",
    "filters": [
      {"column": "JournalCode", "operator": "=", "value": "{verkoopdagboek}"},
      {"column": "GLAccountCode", "operator": "=", "value": "{debiteurenCode}"},
      {"column": "FinancialYear", "operator": "=", "value": "{jaar}"}
    ],
    "select": ["EntryNumber", "Date", "Description", "AmountDC", "OffsetID", "AccountName"],
    "orderBy": [{"column": "Date", "direction": "DESC"}]
  }
}
```

Filter de resultaten client-side op een lege `OffsetID`.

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
      {"column": "AmountDC", "operator": ">", "value": 0}
    ],
    "select": ["Date", "AccountName", "AmountDC", "Description", "EntryNumber", "InvoiceNumber"],
    "orderBy": [{"column": "Date", "direction": "DESC"}]
  }
}
```

Filter de resultaten client-side op een lege `InvoiceNumber`.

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

**Let op**: De `IN`-operator in analyze_data kan falen (wordt `1=0`). Gebruik aparte queries per GLAccountCode.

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
