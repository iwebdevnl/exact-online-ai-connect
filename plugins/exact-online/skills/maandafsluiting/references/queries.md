# Data ophalen voor de analyseroute

Per administratie één set bestanden in `<werkmap>/data/`, met de `prefix` uit
`admins.json`. `analyse.py` leest JSON-arrays, JSON Lines of een object met `rows`, en
accepteert kolomnamen in CamelCase (zoals de tool-respons) en in snake_case (zoals een
export). Je hoeft dus niets om te zetten: schrijf de rijen letterlijk weg.

Afspraken voor elke aanroep:

- `division` altijd expliciet meesturen. Bij `analyze_data` staat de query in het veld
  `query`: `{"division": <id>, "query": { ... }}`. Hieronder staat alleen de query.
- `<J>` is het jaar van de te sluiten maand, `<J-1>` het jaar ervoor.
- Gebruik alleen resultaten met `success: true`. Faalt een aanroep, schrijf dan geen
  bestand; de bijbehorende controle wordt "Niet te controleren" en jij meldt welke data
  ontbreekt.
- Grote sets (meer dan 10.000 rijen, of als de respons te groot wordt): voeg
  `"export": true, "format": "json"` toe en download het bestand uit de link (kort
  geldig). Dat vraagt een code-omgeving met internettoegang. Zonder internet: splits de
  query (bijvoorbeeld per periode) en voeg de bestanden samen.
- Controleer met Q0 vooraf hoeveel regels er zijn, zodat je weet of een export nodig is.

## Q0 (alleen controle, geen bestand)

```json
{"table":"Financial/TransactionLines","groupBy":["FinancialYear","FinancialPeriod"],
 "aggregations":[{"function":"COUNT","column":"ID","alias":"n"}],
 "filters":[{"column":"FinancialYear","operator":">=","value":<J-1>}],"limit":100}
```

Staat de te sluiten maand op 0 regels terwijl eerdere maanden gevuld zijn: meld dat de
maand nog niet geboekt of nog niet gesynchroniseerd is (de analyse kan tot 24 uur
achterlopen) en overleg voordat je verdergaat.

## glaccounts

```json
{"table":"Financial/GLAccounts","select":["ID","Code","Description","Type","TypeDescription","BalanceType","BalanceSide"],"limit":2000}
```

## gl_period

```json
{"table":"Financial/TransactionLines","select":["FinancialYear","FinancialPeriod","GLAccountCode","Type"],
 "groupBy":["FinancialYear","FinancialPeriod","GLAccountCode","Type"],
 "aggregations":[{"function":"SUM","column":"AmountDC","alias":"amt"},{"function":"COUNT","column":"ID","alias":"n"}],
 "filters":[{"column":"FinancialYear","operator":">=","value":<J-1>}],"limit":10000}
```

Ook de periodes ná de te sluiten maand horen erin (die worden van het cumulatief
afgetrokken). Daarom geen bovengrens op het jaar.

## gl_total (cumulatief per rekening, alle jaren)

```json
{"table":"Financial/TransactionLines","select":["GLAccountCode"],"groupBy":["GLAccountCode"],
 "aggregations":[{"function":"SUM","column":"AmountDC","alias":"amt"},{"function":"COUNT","column":"ID","alias":"n"}],"limit":5000}
```

## lines (boekingsregels van het jaar, voor de opvallende boekingen)

```json
{"table":"Financial/TransactionLines",
 "select":["Date","FinancialYear","FinancialPeriod","GLAccountCode","AmountDC","Description","Account","AccountName","EntryNumber","JournalCode","Type","InvoiceNumber"],
 "filters":[{"column":"FinancialYear","operator":"=","value":<J>}],"limit":10000}
```

Komt het aantal regels van `<J>` uit Q0 boven de 10.000, gebruik dan altijd de export:
een afgekapte set geeft verkeerde gemiddelden en spreiding.

## rev_rel (omzet per relatie per maand)

```json
{"table":"Financial/TransactionLines",
 "select":["t0.FinancialYear","t0.FinancialPeriod","t0.Account","t0.AccountCode","t0.AccountName"],
 "joins":[{"table":"Financial/GLAccounts","on":{"leftColumn":"GLAccountCode","rightColumn":"Code"},"type":"INNER"}],
 "filters":[{"column":"t1.Type","operator":"=","value":110},{"column":"t0.FinancialYear","operator":">=","value":<J-1>},{"column":"t0.Type","operator":"!=","value":310}],
 "groupBy":["t0.FinancialYear","t0.FinancialPeriod","t0.Account","t0.AccountCode","t0.AccountName"],
 "aggregations":[{"function":"SUM","column":"t0.AmountDC","alias":"amt","sign":-1},{"function":"COUNT","column":"t0.ID","alias":"n"}],"limit":10000}
```

## cost_rel (kosten per relatie per maand)

```json
{"table":"Financial/TransactionLines",
 "select":["t0.FinancialYear","t0.FinancialPeriod","t0.Account","t0.AccountCode","t0.AccountName"],
 "joins":[{"table":"Financial/GLAccounts","on":{"leftColumn":"GLAccountCode","rightColumn":"Code"},"type":"INNER"}],
 "filters":[{"column":"t1.BalanceType","operator":"=","value":"W"},{"column":"t1.Type","operator":"!=","value":110},{"column":"t0.FinancialYear","operator":">=","value":<J-1>},{"column":"t0.Type","operator":"!=","value":310},{"column":"t0.Account","operator":"IS NOT NULL"}],
 "groupBy":["t0.FinancialYear","t0.FinancialPeriod","t0.Account","t0.AccountCode","t0.AccountName"],
 "aggregations":[{"function":"SUM","column":"t0.AmountDC","alias":"amt"},{"function":"COUNT","column":"t0.ID","alias":"n"}],"limit":10000}
```

## recv / pay (openstaande posten)

```json
{"table":"Cashflow/Receivables","select":["Account","AccountCode","AccountName","AmountDC","DueDate","InvoiceDate","InvoiceNumber","Description","Status","EntryNumber"],
 "filters":[{"column":"Status","operator":"IN","values":[20,30]}],"limit":10000}
```

Idem met `Cashflow/Payments` voor `pay`. Hetzelfde kan via `read_operation`
(service `Bulk`, entity `Cashflow/Receivables`, `select` verplicht, paginering met
`page_token`); dat is actueler maar kost meer aanroepen.

## Via read_operation

Alle met `division`, en met `next_page.page_token` tot alles binnen is.

| Bestand | Aanroep |
|---|---|
| `<p>_bankentries.json` | service `Financialtransaction`, entity `BankEntries`, select `EntryNumber,FinancialYear,FinancialPeriod,JournalCode,JournalDescription,OpeningBalanceFC,ClosingBalanceFC,Currency,Status`, filter `FinancialYear` = `<J>` (en `<J-1>` als er in `<J>` weinig afschriften zijn). |
| `<p>_journals.json` | service `Financial`, entity `Journals`, select `Code,Description,Type,GLAccountCode,BankAccountIBAN,Currency`. Alleen dagboeken met een `GLAccountCode` van type 10, 12, 14 of 16 doen mee; het script filtert zelf. |
| `<p>_assets.json` | service `Assets`, entity `Assets`, select `ID,Code,Description,AssetGroupDescription,InvestmentAmountDC,InvestmentDate,StartDate,PrimaryMethodDescription,DepreciatedAmount,DepreciatedPeriods,ResidualValue,Status`. Het script haalt het aantal jaren uit de methode-omschrijving ("5 jaar lineair"); lukt dat niet, dan wordt dat activum niet getoetst. Geen activa: leeg bestand. |
| `<p>_journalstatus.json` | service `Read`, entity `JournalStatusList`, select `Journal,JournalDescription,Period,Year,Status,StatusDescription`, filter `Year` = `<J>`. |
| `<p>_pnl.json` | service `Read`, entity `ProfitLossOverview`. Eén record (voorlopige cijfers, ter referentie). |

## Verificatie na de analyse

`read_operation` op service `Financial`, entity `ReportingBalance`, filters
`ReportingYear` = `<J>` en `ReportingPeriod` = de te sluiten maand, select
`GLAccountCode,GLAccountDescription,Amount,BalanceType`. Koppel de codes aan het type
uit `glaccounts`. De som van `Amount` over type 110 (maal -1) hoort gelijk te zijn aan
de KPI omzet uit `dashboard_data.json`, idem de kosten. Meld het resultaat in de chat.

## Vorm van dashboard_data.json (kern)

```
{ generated, close_year, close_period, close_label, hist_label, hist_months[3], close_month,
  admins: [ { name, division, base_url, gl_count, pnl,
              kpi: {omzet, kosten, resultaat, d_omzet, d_kosten, yoy, liquide, n_err, n_warn, n_ok, n_na, n_lines_close},
              checks: [ {id, cat, status (err|warn|ok|na), title, detail, rows, ...extra velden per controle} ] } ] }
```

Grootboekverwijzing: `{code, desc, id, pfrom, pto, year}`. Relatie: `{id, name, code}`.
