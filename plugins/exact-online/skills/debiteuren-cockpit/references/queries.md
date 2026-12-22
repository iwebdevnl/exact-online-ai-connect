# Exact AI Connect: aanroepen voor de Debiteurenbeheer Cockpit

Vervang `<division>` door het
administratienummer (het `Code`-veld uit `get_started`, een getal van zeven cijfers) en `<p>` door de prefix uit
`admins.json`. Kolomnamen in `analyze_data` zijn CamelCase; in het antwoord en in de export komen ze als
snake_case terug. `scripts/exact_raw_to_data.py` accepteert beide en ook de complete tool-respons, dus een
antwoord kan letterlijk naar `raw/<p>_<naam>.json`.

Grote resultaten: schrijft de omgeving een te groot tool-antwoord zelf naar een bestand, kopieer dat bestand
dan naar `raw/`. Bij `export: true, format: "json"` komt er een downloadlink
(30 minuten geldig): `curl -sL -o raw/<p>_recv.json "<download_url>"`. Kleine antwoorden schrijf je met de
Write-tool weg, letterlijk en compleet.

## 1. Facturen, open en afgeletterd: `raw/<p>_recv.json` (verplicht)

```json
{"division": <division>, "export": true, "format": "json", "ignore_context": true,
 "query": {"table": "Cashflow/Receivables",
  "select": ["ID", "Account", "AccountCode", "AccountName", "AccountCountry", "AmountDC", "Currency", "Description",
             "DueDate", "InvoiceDate", "InvoiceNumber", "EntryNumber", "EntryID", "Journal", "JournalDescription",
             "Status", "TransactionAmountDC", "TransactionType", "TransactionIsReversal", "EndDate", "PaymentDays",
             "PaymentMethod", "GLAccountCode", "IsFullyPaid", "LastPaymentDate"],
  "limit": 10000}}
```

Geen statusfilter. Status 20 en 30 zijn open, **40 is verwerkt in een incasso-opdracht maar nog niet
ontvangen en dus nog open**, 50 is afgeletterd. Juist die laatste historie bepaalt het betaalgedrag.
`amount_dc` is voor een open factuur negatief (te ontvangen), `transaction_amount_dc` is het oorspronkelijke
factuurbedrag, `end_date` de afletterdatum, `transaction_type` 20 een verkoopfactuur (memoriaalposten hebben 90
en tellen niet mee als betaalgedrag).

`analyze_data` kapt stil af op 10.000 regels; `exact_raw_to_data.py` weigert een vol bestand. Splits dan:
`<p>_recv-1.json` met filter `Status IN [20, 30, 40]`, en `<p>_recv-2.json`, `-3.json`, ... met `Status = 50` en
per bestand een bereik op `InvoiceDate` (`>=` begindatum, `<` volgende begindatum). Twee jaar historie is genoeg.

## 2. Relaties: `raw/<p>_accounts.json`

```json
{"division": <division>, "export": true, "format": "json", "ignore_context": true,
 "query": {"table": "CRM/Accounts",
  "select": ["ID", "Code", "Name", "Email", "Phone", "City", "Country", "Postcode", "AddressLine1", "CreditLineSales",
             "PaymentConditionSales", "PaymentConditionSalesDescription", "Language", "Status", "IsSales", "IsSupplier",
             "Remarks", "VATNumber", "Website", "MainContact", "Blocked", "StartDate", "CustomerSince", "ClassificationDescription"],
  "filters": [{"column": "IsSales", "operator": "=", "value": true}], "limit": 10000}}
```

## 3. Contactpersonen: `raw/<p>_contacts.json`

```json
{"division": <division>, "export": true, "format": "json", "ignore_context": true,
 "query": {"table": "CRM/Contacts",
  "select": ["ID", "Account", "FirstName", "LastName", "FullName", "Email", "Phone", "Mobile", "JobTitleDescription",
             "IsMainContact", "Language", "Gender"], "limit": 10000}}
```

De export laat kolommen weg die overal leeg zijn (bijvoorbeeld `phone`); de scripts rekenen daarmee.
`gender` is M, V of O; met M of V en een achternaam wordt de aanhef "Geachte heer/mevrouw <achternaam>".

## 4. Omzet per relatie per boekjaar: `raw/<p>_rev_rel.json`

```json
{"division": <division>, "ignore_context": true,
 "query": {"table": "Financial/TransactionLines",
  "joins": [{"table": "Financial/GLAccounts", "type": "INNER", "on": {"leftColumn": "GLAccountCode", "rightColumn": "Code"}}],
  "aggregations": [{"function": "SUM", "column": "t0.AmountDC", "alias": "omzet", "sign": -1}, {"function": "COUNT", "column": "t0.ID", "alias": "n"}],
  "filters": [{"column": "t1.BalanceType", "operator": "=", "value": "W"}, {"column": "t1.Type", "operator": "=", "value": 110},
              {"column": "t0.Type", "operator": "!=", "value": 310}, {"column": "t0.FinancialYear", "operator": ">=", "value": <vorig jaar>}],
  "groupBy": ["t0.FinancialYear", "t0.Account", "t0.AccountCode", "t0.AccountName"],
  "orderBy": [{"column": "omzet", "direction": "DESC"}], "limit": 5000}}
```

Rijen zonder `account` (omzet zonder relatie, bijvoorbeeld memoriaal) laat het script weg.

## 5. Omzet per maand (grootboek): `raw/<p>_revenue_month.json`

Zelfde query als 4, maar `"groupBy": ["t0.FinancialYear", "t0.FinancialPeriod"]` en
`"orderBy": [{"column": "t0.FinancialYear", "direction": "ASC"}, {"column": "t0.FinancialPeriod", "direction": "ASC"}]`, limit 100.
Dient als referentie-DSO (stippellijn) naast de DSO op gefactureerde bedragen.

## 6. Saldo debiteurenrekeningen per periode: `raw/<p>_ar_gl_period.json`

```json
{"division": <division>, "ignore_context": true,
 "query": {"table": "Financial/TransactionLines",
  "joins": [{"table": "Financial/GLAccounts", "type": "INNER", "on": {"leftColumn": "GLAccountCode", "rightColumn": "Code"}}],
  "aggregations": [{"function": "SUM", "column": "t0.AmountDC", "alias": "saldo"}, {"function": "COUNT", "column": "t0.ID", "alias": "n"}],
  "filters": [{"column": "t1.Type", "operator": "=", "value": 20}, {"column": "t0.Type", "operator": "!=", "value": 310},
              {"column": "t0.FinancialYear", "operator": ">=", "value": <vorig jaar>}],
  "groupBy": ["t0.FinancialYear", "t0.FinancialPeriod", "t0.GLAccountCode"],
  "orderBy": [{"column": "t0.FinancialYear", "direction": "ASC"}, {"column": "t0.FinancialPeriod", "direction": "ASC"}], "limit": 200}}
```

Type 20 is het rekeningtype "debiteuren" in Exact (geen vast grootboeknummer). Informatief; het dashboard
sluit aan op de ouderdomslijst (punt 9), niet op dit saldo.

## 7. Betaalcondities: `raw/<p>_payment_conditions.json`

```json
{"division": <division>, "ignore_context": true,
 "query": {"table": "Cashflow/PaymentConditions", "select": ["Code", "Description", "PaymentDays", "PaymentMethod"], "limit": 200}}
```

Geen `Type`-kolom opvragen, die bestaat niet in de analyse-tabel.

## 8. Ontvangsten zonder factuur: `raw/<p>_receivables_list.json` (read_operation)

```json
{"division": <division>, "service": "Read", "entity": "ReceivablesList", "ignore_context": true,
 "filters": {"InvoiceNumber": 0},
 "select": "HID,AccountId,AccountCode,AccountName,Amount,CurrencyCode,Description,DueDate,EntryNumber,InvoiceDate,InvoiceNumber,JournalCode,JournalDescription"}
```

Zonder `top` bladert de tool zelf door (3 pagina's van 60) en geeft een `page_token` voor de rest; voeg
de pagina's samen tot één `data`-lijst. Deze lijst staat niet in de analyse-database; zonder dit bestand
meldt het dashboard dat de aflettering niet is gecontroleerd. `Amount` is negatief voor
een ontvangst en positief voor een losse vordering, meestal een gestorneerde incasso; de cockpit houdt die twee apart.

## 9. Aansluiting per relatie: `raw/<p>_aging.json` (read_operation)

```json
{"division": <division>, "service": "Read", "entity": "AgingReceivablesList", "ignore_context": true,
 "select": "AccountId,AccountCode,AccountName,AgeGroup1Amount,AgeGroup2Amount,AgeGroup3Amount,AgeGroup4Amount,TotalAmount"}
```

`TotalAmount` per relatie is het saldo na verrekening van ontvangsten zonder factuur; de cockpit
controleert of open facturen min die ontvangsten hierop uitkomt. De ouderdomsgroepen van Exact gaan uit
van de factuurdatum, de cockpit van de vervaldatum, dus die groepen worden niet vergeleken.

## 10. Overzicht openstaande posten: `raw/<p>_overview.json` (read_operation)

```json
{"division": <division>, "service": "Read", "entity": "OutstandingInvoicesOverview", "ignore_context": true}
```

Eén record per valuta met aantallen en bedragen open en vervallen (debiteuren en crediteuren).

## Deeplinks in het dashboard

Relatiekaart: `<base_url>/docs/CRMAccountCard.aspx?_Division_=<division>&AccountID=%7B<GUID>%7D`.
`base_url` staat in `admins.json` (standaard `https://start.exactonline.nl`; België `.be`, Duitsland `.de`). Alleen wanneer `division` daar een getal is; vereist een actieve Exact-sessie op dezelfde administratie.

## Publiceren met Gmail-koppeling (optioneel)

Capability bij het publiceren: `{"mcp": {"servers": [{"server": "Gmail", "tools": ["create_draft"]}]}}`.
De pagina zet een concept klaar en verstuurt nooit. Zonder deze declaratie blijven kopiëren en mailto over. Een
artifact met deze declaratie is alleen binnen de eigen organisatie te delen.
