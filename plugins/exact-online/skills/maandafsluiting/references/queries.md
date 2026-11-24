# Data ophalen voor de analyseroute

Per administratie één set bestanden in `<werkmap>/data/`, met de `prefix` uit
`admins.json`. `analyse.py` leest JSON-arrays, JSON Lines en de volledige tool-respons
(`results.rows` van `analyze_data`, `data` van `read_operation`), en accepteert
kolomnamen in snake_case (analyse-rijen en exports) en in CamelCase (REST-records). Je
hoeft dus niets om te zetten: schrijf de respons of de rijen letterlijk weg. Slaat de
omgeving een grote respons zelf op als bestand, kopieer dan dat bestand.

Afspraken voor elke aanroep:

- `division` altijd expliciet meesturen. Bij `analyze_data` staat de query in het veld
  `query`: `{"division": <id>, "query": { ... }}`. Hieronder staat alleen de query.
- `<J>` is het jaar van de te sluiten maand, `<J-1>` het jaar ervoor.
- Gebruik alleen resultaten met `success: true`. Faalt een aanroep, schrijf dan geen
  bestand; de bijbehorende controle wordt "Niet te controleren" en jij meldt welke data
  ontbreekt.
- `analyze_data` kapt stil af op `limit`: de respons zegt niet dat er meer is. Krijg je
  precies het aantal rijen van `limit` terug (10.000, bij `gl_total` 5.000), dan is de set
  onvolledig. `analyse.py` waarschuwt daarvoor en zet de controles die van dat bestand
  afhangen op "Niet te controleren".
- Grote sets (meer dan 10.000 rijen, of als de respons te groot wordt): voeg
  `"export": true, "format": "json"` toe **en laat `limit` uit de query weg** (met
  `limit` erin kapt ook de export daarop af; zonder `limit` krijg je alles). Download het
  bestand uit `export.download_url` (30 minuten geldig, JSON Lines); `row_count_estimate`
  in de respons hoort bij het aantal uit Q0 te passen. Dat vraagt een code-omgeving met
  internettoegang. Levert de query niets op, dan geeft de export `EXPORT_EMPTY`: schrijf
  dan een leeg bestand (`[]`).
- Lukt de export niet (`EXPORT_FAILED`) of is er geen internet: splits de query zo dat
  elk deel onder de 10.000 rijen blijft (per boekjaar, per periode) en voeg de bestanden
  samen. Lukt dat voor `lines` niet, sla dat bestand dan over: de controle "Opvallende
  boekingen" wordt "Niet te controleren" en dat meld je.
- Meldt `analyze_data` voor één tabel `SYNC_IN_PROGRESS`, dan is die tabel nog niet
  gesynchroniseerd; dat zegt niets over het abonnement. Voor `recv` en `pay` is er de
  REST-variant hieronder.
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
afgetrokken). Daarom geen bovengrens op het jaar. `Type` is hier het boekingstype van de
regel (20/21 verkoop, 30/31 inkoop, 40 bank en kas, 50 btw-aangifte, 70 afschrijving,
90 memoriaal, 310 jaarafsluiting); het script gebruikt het om de jaarafsluiting uit te
sluiten en de btw-aangifteboeking apart te houden.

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

Een administratie met veel klanten komt hier boven de 10.000 rijen (meer dan ongeveer
400 klanten met omzet per maand). Gebruik dan de export zonder `limit`, of draai de
query per boekjaar (`t0.FinancialYear` = `<J-1>` en daarna = `<J>`) en voeg de rijen
samen. Hetzelfde geldt voor `cost_rel`.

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
 "filters":[{"column":"Status","operator":"IN","values": [20, 30, 40]}],"limit":10000}
```

Idem met `Cashflow/Payments` voor `pay`. Hetzelfde kan via `read_operation`
(service `Bulk`, entity `Cashflow/Receivables`, zelfde velden in `select`, filter
`{"Status": [20, 30, 40]}`, paginering met `page_token`); dat is actueler en de enige weg
als de analyse-tabel nog niet gesynchroniseerd is. In beide bronnen is een openstaande
verkoopfactuur negatief en een openstaande inkoopfactuur positief; een creditnota heeft
het omgekeerde teken. Het script rekent daarmee, dus keer zelf geen tekens om.

## Via read_operation

Alle met `division`. Een aanroep zonder `top` haalt zelf tot drie pagina's op (180
records) en geeft daarna `next_page.page_token`; herhaal met alleen `division`, `service`,
`entity` en `page_token` tot `data_completeness.has_more` false is, en voeg de pagina's
samen in één bestand.

| Bestand | Aanroep |
|---|---|
| `<p>_bankentries.json` | service `Financialtransaction`, entity `BankEntries`, select `EntryNumber,FinancialYear,FinancialPeriod,JournalCode,JournalDescription,OpeningBalanceFC,ClosingBalanceFC,Currency,Status`, filter `FinancialYear` = `<J>` (en `<J-1>` als er in `<J>` weinig afschriften zijn). |
| `<p>_journals.json` | service `Financial`, entity `Journals`, select `Code,Description,Type,GLAccountCode,BankAccountIBAN,Currency`. Alleen dagboeken met een `GLAccountCode` van type 10, 12, 14 of 16 doen mee; het script filtert zelf. |
| `<p>_assets.json` | service `Assets`, entity `Assets`, select `ID,Code,Description,AssetGroupDescription,InvestmentAmountDC,InvestmentDate,StartDate,PrimaryMethodDescription,DepreciatedAmount,DepreciatedPeriods,ResidualValue,Status`. Het script haalt de afschrijvingsduur uit de methode-omschrijving ("60 maanden", "Lineaire afschrijving - 24 maanden", "5 jaar lineair"); lukt dat niet, dan wordt dat activum niet getoetst en staat dat in de toelichting. Alleen activa met `Status` 1 (actief) tellen mee. Boekt de administratie de afschrijving via het memoriaal, dan is `DepreciatedAmount` voor elk activum 0; het script vergelijkt dan alleen de verwachte maandafschrijving met wat er op type 122 is geboekt. Geen activa: leeg bestand (`[]`). |
| `<p>_journalstatus.json` | service `Read`, entity `JournalStatusList`, select `Journal,JournalDescription,Period,Year,Status,StatusDescription`, filters `{"Year": <J>, "Period": {"$lte": <P>}}` (`<P>` = de te sluiten maand). Eén rij per dagboek per periode, dus al snel meer dan 180: blader door. `Status` 0 is "Open", 1 is "Afgesloten". |
| `<p>_pnl.json` | service `Read`, entity `ProfitLossOverview`. Eén record met het lopende jaar en de lopende periode (dus niet de te sluiten maand), ter referentie voor het jaartotaal. |

## Verificatie na de analyse

`read_operation` op service `Financial`, entity `ReportingBalance`, filters
`{"ReportingYear": <J>, "ReportingPeriod": <P>, "BalanceType": "W"}`, select
`GLAccountCode,GLAccountDescription,Amount,BalanceType,Type`. Eén rekening kan meerdere
rijen hebben (per boekingstype en kostenplaats): tel ze op. Koppel de codes aan het type
uit `glaccounts`. De som van `Amount` over type 110 (maal -1) hoort gelijk te zijn aan
de KPI omzet uit `dashboard_data.json`; de som over alle andere rijen aan de KPI kosten.
Kosten zijn hier alle resultatenrekeningen behalve omzet, ook die van het type 90
(General): zo sluiten omzet min kosten aan op het resultaat van
`Read/ProfitLossOverview`. Meld het resultaat in de chat.

## Vorm van dashboard_data.json (kern)

```
{ generated, close_year, close_period, close_label, hist_label, hist_months[3], close_month,
  admins: [ { name, division, base_url, gl_count, pnl,
              kpi: {omzet, kosten, resultaat, d_omzet, d_kosten, yoy, liquide, n_err, n_warn, n_ok, n_na, n_lines_close},
              checks: [ {id, cat, status (err|warn|ok|na), title, detail, rows, ...extra velden per controle} ] } ] }
```

Grootboekverwijzing: `{code, desc, id, pfrom, pto, year}`. Relatie: `{id, name, code}`.
