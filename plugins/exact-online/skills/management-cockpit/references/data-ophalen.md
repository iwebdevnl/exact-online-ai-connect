# Data ophalen: de negen datasets en het datamodel

De cockpit rekent op negen datasets uit Exact Online AI Connect. In de live-modus haalt de pagina ze
zelf op (de queries staan letterlijk in `assets/app.js`, functie `analyzeQuery`, en in `loadLive`);
voor een momentopname voer jij dezelfde aanroepen uit en schrijf je elk antwoord **ongewijzigd** weg.
Nooit samenvatten, afronden of handmatig optellen: `validate_data.py` controleert de aansluiting
tussen de datasets per maand en vangt zo elke vergeten pagina of overgenomen rij af.

**Grote antwoorden.** Geef `analyze_data` de extra parameters `"export": true, "format": "json"`. Je krijgt
een downloadlink (30 minuten geldig); haal hem op met `curl -sL -o data/<naam>.json "<download_url>"`.
`assemble_data.py` leest dat bestand (één JSON-object per regel) direct. Levert een export
`EXPORT_EMPTY`, dan zijn er geen rijen: sla dat antwoord op onder de juiste naam. Een bestand dat
ontbreekt, meldt de cockpit als "niet opgehaald".

Geef bij elke `analyze_data`- en `read_operation`-aanroep expliciet `division` mee, en zet
`ignore_context: true` zodat eerder opgezochte relaties geen stil filter worden.

## Het datamodel (invoer voor build_cockpit.py)

```json
{
  "meta": { "fixture": false, "stand": "2026-09-22", "valuta": "EUR", "division": 1234567, "name": "Voorbeeld B.V." },
  "responses": {
    "administrations":   { "administrations": [ { "code": "1234567", "name": "Voorbeeld B.V.", "is_current": true, "analytics": true, "is_active": true } ] },
    "glMatrix":          { "success": true, "results": { "rows": [ { "code": "8000", "description": "Omzet", "type": 110, "balance_type": "W", "Mutatie": -36000.0, "Maand": "2025-01-01" } ] } },
    "closing310":        { "success": true, "results": { "rows": [] } },
    "glOpening":         { "success": true, "results": { "rows": [ { "code": "1100", "description": "Bank", "type": 12, "balance_type": "B", "Beginstand": 48000.0 } ] } },
    "revenueByCustomer": { "success": true, "results": { "rows": [ { "Omzet": 4200.0, "Maand": "2025-01-01", "account": "guid", "account_code": "                 1", "account_name": "Klant B.V." } ] } },
    "itemMargin":        { "success": true, "results": { "rows": [ { "item_group_code": "BROOD", "item_group_description": "Brood", "Omzet": 900.0, "Kostprijs": 240.0, "Aantal": 228, "Maand": "2025-01-01", "item_code": "BR-001", "item_description": "Volkorenbrood" } ] } },
    "costCenterPL":      { "success": true, "results": { "rows": [ { "type": 110, "Mutatie": -18400.0, "Maand": "2026-01-01", "cost_center": "KP1", "cost_center_description": "Vestiging", "cost_unit": null, "cost_unit_description": null } ] } },
    "budgets":           { "success": true, "data": [ { "AmountDC": -40000.0, "BudgetScenarioCode": "B26", "BudgetScenarioDescription": "Budget 2026", "GLAccountCode": "8000", "GLAccountDescription": "Omzet", "ReportingPeriod": 1, "ReportingYear": 2026, "Costcenter": null, "ItemCode": null } ] },
    "receivables":       { "success": true, "data": [ { "Account": "guid", "AccountCode": "                 1", "AccountName": "Klant B.V.", "AmountDC": -3800.0, "InvoiceDate": "2026-08-10T00:00:00.000Z", "DueDate": "2026-09-09T00:00:00.000Z", "InvoiceNumber": 26700246, "Status": 20, "Description": "Levering week 33" } ] },
    "payables":          { "success": true, "data": [ { "AccountName": "Leverancier", "AmountDC": 2400.0, "InvoiceDate": "2026-08-05T00:00:00.000Z", "DueDate": "2026-09-04T00:00:00.000Z", "InvoiceNumber": 26600083, "Status": 20 } ] }
  }
}
```

Afspraken die uit de echte responses komen en waar de adapters (`assets/model.js`) op rekenen:

- `analyze_data` geeft groepeerkolommen in **snake_case** terug (`code`, `balance_type`, `account_name`,
  `item_group_code`, `cost_center`, …) en aggregaties onder hun **alias** (`Mutatie`, `Omzet`, `Kostprijs`,
  `Aantal`, `Beginstand`). `Maand` is `JJJJ-MM-01`. De adapters accepteren ook CamelCase, maar de vorm
  hierboven is wat de connector levert.
- `read_operation` geeft `data` (lijst records met `__metadata`), `result_count`, `data_completeness`
  en bij meer pagina's `next_page.page_token`. Meerdere pagina's neem je op als **lijst** van
  responses onder dezelfde sleutel (de adapters plakken ze aaneen).
- Tekens volgen Exact: debet positief, credit negatief. Omzet staat dus negatief in het grootboek,
  open debiteuren zijn negatief in `Cashflow/Receivables`, open crediteuren positief in `Cashflow/Payments`.
- `AccountCode` is opgevuld met spaties tot 18 tekens; kostenplaatscodes in analytics niet.
- Omzet zonder relatie (kas/pin, PSP-uitbetalingen) komt terug met `account: null`; de cockpit toont die
  als "Winkelverkoop / zonder relatie". Omzet zonder artikel als "Zonder artikel".
- Datums in `read_operation` zijn ISO met tijd (`2026-10-23T00:00:00.000Z`).

## Jaren kiezen

De cockpit vergelijkt met vorig jaar en toont de laatste twaalf maanden, dus haal het lopende
boekjaar en de twee jaren ervoor op: `years = [J-2, J-1, J]`. Filter op `t0.FinancialYear`: dat
snoeit partities en is volgens de connector veel goedkoper dan een datumfilter (de datumkolom is tekst).

## 1. Grootboekmatrix per maand (kern van W&V én balans)

```json
{ "table": "Financial/TransactionLines",
  "joins": [{ "table": "Financial/GLAccounts", "type": "INNER",
              "on": { "leftColumn": "GLAccountCode", "rightColumn": "Code" },
              "select": ["Code", "Description", "Type", "BalanceType"] }],
  "filters": [{ "column": "t0.FinancialYear", "operator": "IN", "values": [2024, 2025, 2026] },
              { "column": "t0.Type", "operator": "!=", "value": 310 }],
  "dateGroupBy": [{ "column": "Date", "grain": "month", "alias": "Maand" }],
  "aggregations": [{ "function": "SUM", "column": "AmountDC", "alias": "Mutatie" }],
  "groupBy": ["t1.Code", "t1.Description", "t1.Type", "t1.BalanceType"],
  "limit": 10000 }
```

`t0.Type` is het **boekingstype**; 310 is de jaarafsluiting die alle W&V-rekeningen van een afgesloten
jaar tegenboekt. Die laat je hier weg, anders staat een afgesloten jaar op nul. Openingsbalansboekingen
(type 10) blijven er juist in: de balans is de cumulatieve som van deze matrix. Gebruik **`grain: "month"`**,
niet `part: MONTH` (die voegt januari 2025 en januari 2026 samen). Verwacht je meer dan 10.000 rijen
(veel rekeningen × 36 maanden), splits dan per boekjaar en sla op als `glMatrix-2025.json`,
`glMatrix-2026.json`. `analyze_data` kapt stil af op 10.000 rijen; `validate_data.py` weigert een vol antwoord.
Dat geldt voor elke `analyze_data`-dataset hieronder.

## 2. Jaarafsluitingsregels (alleen voor de balans)

Dezelfde query met `{ "column": "t0.Type", "operator": "=", "value": 310 }`. Geen rijen is normaal
(jaar nog niet afgesloten). De cockpit telt ze mee in de balansstanden (winstreserve) en houdt ze
buiten de W&V.

## 3. Beginstand vóór het eerste jaar

```json
{ "table": "Financial/TransactionLines",
  "joins": [{ "table": "Financial/GLAccounts", "type": "INNER",
              "on": { "leftColumn": "GLAccountCode", "rightColumn": "Code" },
              "select": ["Code", "Description", "Type", "BalanceType"] }],
  "filters": [{ "column": "t0.FinancialYear", "operator": "<", "value": 2024 }],
  "aggregations": [{ "function": "SUM", "column": "AmountDC", "alias": "Beginstand" }],
  "groupBy": ["t1.Code", "t1.Description", "t1.Type", "t1.BalanceType"],
  "limit": 10000 }
```

Geen rijen = administratie begint binnen de gekozen jaren. Alleen de balansrekeningen worden gebruikt.

## 4. Omzet per relatie per maand

```json
{ "table": "Financial/TransactionLines",
  "joins": [{ "table": "Financial/GLAccounts", "type": "INNER", "on": { "leftColumn": "GLAccountCode", "rightColumn": "Code" } }],
  "filters": [{ "column": "t1.BalanceType", "operator": "=", "value": "W" },
              { "column": "t1.Type", "operator": "=", "value": 110 },
              { "column": "t0.Type", "operator": "!=", "value": 310 },
              { "column": "t0.FinancialYear", "operator": "IN", "values": [2024, 2025, 2026] }],
  "dateGroupBy": [{ "column": "Date", "grain": "month", "alias": "Maand" }],
  "aggregations": [{ "function": "SUM", "column": "AmountDC", "alias": "Omzet", "sign": -1 }],
  "groupBy": ["Account", "AccountCode", "AccountName"],
  "limit": 10000 }
```

## 5. Omzet, kostprijs en aantal per artikel per maand

```json
{ "table": "Financial/TransactionLines",
  "joins": [{ "table": "Financial/GLAccounts", "type": "INNER", "on": { "leftColumn": "GLAccountCode", "rightColumn": "Code" } },
            { "table": "Logistics/Items", "type": "LEFT", "on": { "leftColumn": "Item", "rightColumn": "ID" },
              "select": ["ItemGroupCode", "ItemGroupDescription"] }],
  "filters": [{ "column": "t1.BalanceType", "operator": "=", "value": "W" },
              { "column": "t1.Type", "operator": "IN", "values": [110, 111] },
              { "column": "t0.Type", "operator": "!=", "value": 310 },
              { "column": "t0.FinancialYear", "operator": "IN", "values": [2024, 2025, 2026] }],
  "dateGroupBy": [{ "column": "Date", "grain": "month", "alias": "Maand" }],
  "aggregations": [
    { "function": "SUM", "column": "AmountDC", "alias": "Omzet", "sign": -1, "where": [{ "column": "t1.Type", "operator": "=", "value": 110 }] },
    { "function": "SUM", "column": "AmountDC", "alias": "Kostprijs", "where": [{ "column": "t1.Type", "operator": "=", "value": 111 }] },
    { "function": "SUM", "column": "Quantity", "alias": "Aantal", "sign": -1, "where": [{ "column": "t1.Type", "operator": "=", "value": 110 }] }],
  "groupBy": ["ItemCode", "ItemDescription", "t2.ItemGroupCode", "t2.ItemGroupDescription"],
  "limit": 10000 }
```

Kostprijs komt uit het grootboek (rekeningtype 111), niet uit `CostPriceStandard` van het artikel: dat
laatste is een standaard-VVP die vaak niet wordt onderhouden. Kostprijsregels zonder artikel
(verpakking, voorraadverschillen) landen onder "Zonder artikel", zodat het totaal blijft aansluiten.

## 6. W&V per kostenplaats en kostendrager

```json
{ "table": "Financial/TransactionLines",
  "joins": [{ "table": "Financial/GLAccounts", "type": "INNER", "on": { "leftColumn": "GLAccountCode", "rightColumn": "Code" }, "select": ["Type"] }],
  "filters": [{ "column": "t1.BalanceType", "operator": "=", "value": "W" },
              { "column": "t0.Type", "operator": "!=", "value": 310 },
              { "column": "t0.FinancialYear", "operator": "IN", "values": [2024, 2025, 2026] }],
  "dateGroupBy": [{ "column": "Date", "grain": "month", "alias": "Maand" }],
  "aggregations": [{ "function": "SUM", "column": "AmountDC", "alias": "Mutatie" }],
  "groupBy": ["CostCenter", "CostCenterDescription", "CostUnit", "CostUnitDescription", "t1.Type"],
  "limit": 10000 }
```

Regels zonder kostenplaats komen terug met `cost_center: null` en verschijnen als "Geen kostenplaats";
de som per kostenplaats sluit zo altijd aan op de W&V.

## 7. Budgetten

```json
read_operation: { "service": "Budget", "entity": "Budgets",
  "select": "GLAccountCode,GLAccountDescription,ReportingYear,ReportingPeriod,AmountDC,BudgetScenarioCode,BudgetScenarioDescription,Costcenter,Costunit,ItemCode",
  "filters": { "ReportingYear": [2024, 2025, 2026] }, "division": <code>, "ignore_context": true }
```

Laat `top` weg en volg `next_page.page_token` (herhaal met `service`, `entity`, `division` en
`page_token`) tot `has_more` false is. Leeg is normaal: het budgetblok toont dan een nette lege staat
en de prognose werkt zonder budget. Het endpoint is alleen-lezen. Budgetten per kostenplaats of
artikel (velden gevuld) worden overgeslagen; de cockpit rekent op het administratiebrede budget.
De tekenconventie (omzet als credit of als positief getal) bepaalt de cockpit zelf uit de omzetregels.

## 8 en 9. Openstaande debiteuren en crediteuren

```json
read_operation: { "service": "Bulk", "entity": "Cashflow/Receivables",
  "select": "Account,AccountCode,AccountName,AmountDC,InvoiceDate,DueDate,InvoiceNumber,Status,Description",
  "filters": { "Status": [20, 30, 40] }, "division": <code>, "ignore_context": true }
```

Idem `Cashflow/Payments` (crediteuren heten in de API "Payments"). Bulk-endpoints leveren 1000 per
pagina en pagineren met `page_token`, niet met `skip`. Status 40 is verwerkt in
een incasso- of betaalopdracht maar nog niet afgeletterd, en staat dus nog open; 50 is afgeletterd.
Dit zijn de openstaande **facturen**; ontvangen
geld dat nog niet aan een factuur is gekoppeld staat er niet in (dat zou via `Read/ReceivablesList`
met `InvoiceNumber = 0` gaan). Daarom kan de som afwijken van het grootboeksaldo debiteuren; de
validatie meldt dat verschil zonder te blokkeren.

## 10. Administraties

`list_administrations` (zonder parameters) geeft `administrations` met `code`, `name`, `is_current`
en `analytics`. De live-modus gebruikt dit voor de administratiekeuze; voor een momentopname is het
optioneel.

## Bekende eigenaardigheden

| Verwachting | Werkelijkheid | Oplossing |
|---|---|---|
| Datumfilter is prima | Datumkolom is tekst; duur en snoeit niet | Filter op `t0.FinancialYear` |
| `part: MONTH` groepeert per maand | Voegt dezelfde maand van verschillende jaren samen | `grain: "month"` |
| Kolomnamen komen terug zoals gevraagd | Groepeerkolommen in snake_case, aliassen letterlijk | Adapters vangen beide op |
| Alle boekingen tellen voor de W&V | Type 310 zet afgesloten jaren op nul | `t0.Type != 310` voor W&V, 310 apart voor de balans |
| Toekomstige boekingen bestaan niet | Vooruit geboekte rente of abonnementen kunnen in latere maanden staan | Cockpit negeert maanden na de stand-datum |
| Analytics is actueel | Synchronisatie kan tot 24 uur achterlopen | Benoem het; bij lege recente maanden overleggen |
| `Type` in analytics is een getal | Filters op `t1.Type` met `IN` kunnen een cast-fout geven | De queries hier gebruiken `=`/`IN` op t1.Type zoals getest; bij een fout: filter weglaten en client-side bucketen |
| Budgetbedragen positief | Meestal grootboekteken (omzet negatief), soms absoluut | Cockpit detecteert de conventie op de omzetregels |
| `top` geeft alle records | Met `top` één pagina zonder `page_token` | `top` weglaten en pagineren |
