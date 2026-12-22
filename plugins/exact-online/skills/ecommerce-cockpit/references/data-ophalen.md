# Data ophalen uit Exact Online

Alle sets gaan via `analyze_data`; geef bij elke aanroep `division` mee (het administratienummer uit
`get_started`). Er zijn geen orders, leveringen of voorraadposities
nodig: de cockpits rekenen op de factuurregels zoals die in het grootboek staan.

**Vier regels die stelselmatig misgaan:**

1. `"ignore_context": true` en `division` op élke aanroep. Zonder `ignore_context` filtert de koppeling
   stil op een eerder opgezochte klant of artikel en krijg je een fractie terug, zonder foutmelding.
   Zonder `division` kan een parallel gesprek je naar een andere administratie sturen.
2. Haal de sets op met `"export": true, "format": "json"` en **zonder `limit`**. Het antwoord geeft een
   `download_url` (30 minuten geldig) en een `row_count_estimate`; de rijen komen niet in je context.
   Download met `curl -sS -L -o exports/<naam>.json "<download_url>"`. Het bestand is NDJSON (één object
   per regel); `build_data.py` leest dat, en ook een gewone JSON-array of een opgeslagen tool-antwoord.
   Kolommen die in álle rijen leeg zijn ontbreken in de export; dat is normaal. Een lege uitkomst geeft
   `EXPORT_EMPTY`: sla dan een leeg bestand op (`[]`), zodat de pagina "opgehaald, niets gevonden" toont.
3. **De grens van 10.000 rijen.** Met een `limit` (of zonder export) kapt een antwoord stil af op
   10.000 rijen: geen foutmelding, wel een onvolledig bestand. Zet daarom geen `limit` in een export
   en leg `row_count_estimate` naast de telling uit de omvangstoets. `build_data.py` weigert een bestand
   van precies 10.000 rijen. Lukt een export niet in één keer, splits dan per boekjaar of nummerbereik
   en sla de delen op als `<naam>-1.json`, `<naam>-2.json`; het script voegt ze samen en slaat dubbele
   rijen over.
4. Verwissel de bestandsnamen niet, en laat een bestand weg als je het niet hebt opgehaald. Een
   ontbrekend bestand toont de pagina als "niet opgehaald"; dat is iets anders dan nul.

Vooraf: `list_available_tables(division)` en controleer dat `Financial/TransactionLines`,
`Financial/GLAccounts` en `Logistics/Items` op `idle` staan. Ontbreekt een aanbevolen tabel, laat
het bestand dan weg; de pagina meldt het onderdeel als niet opgehaald.

## Stap A: welke rekeningen zijn omzet en kostprijs (verplicht)

### exports/glAccounts.json

```json
{"table":"Financial/GLAccounts",
 "filters":[{"column":"BalanceType","operator":"=","value":"W"},{"column":"Type","operator":"IN","values":[110,111]}],
 "select":["Code","Description","Type"],"orderBy":[{"column":"Code","direction":"ASC"}]}
```

`Type` is platform-breed gelijk: 110 omzet, 111 kostprijs verkopen. Grootboeknummers verschillen per
administratie en staan nergens in de template. Noteer de lijst met codes; die heb je in stap B nodig.

## Stap B: factuurregels op grootboekniveau (verplicht)

### exports/glLines.json

```json
{"table":"Financial/TransactionLines",
 "filters":[{"column":"GLAccountCode","operator":"IN","values":["8000","8010","8100","8110","8900","7000"]},
            {"column":"Type","operator":"!=","value":310}],
 "select":["ID","EntryID","EntryNumber","Type","Date","FinancialYear","FinancialPeriod","InvoiceNumber","OrderNumber","Description",
           "AccountCode","AccountName","ItemCode","ItemDescription","Quantity","AmountDC","AmountVATBaseFC","VATCode","VATCodeDescription",
           "VATPercentage","VATType","GLAccountCode","GLAccountDescription","JournalCode","JournalDescription","YourRef","LineNumber","Status"],
 "orderBy":[{"column":"Date","direction":"ASC"}]}
```

Vul bij `values` alle codes uit stap A in (omzet én kostprijs). Een JOIN met `Financial/GLAccounts`
geeft in de export-modus `EXPORT_FAILED` zodra je losse regels selecteert (met aggregaties werkt hij wel);
daarom de twee stappen. `Type != 310`
sluit de jaarafsluiting uit, die anders elk afgesloten boekjaar op nul zet.

Omzetregels staan credit (negatief); `build_data.py` keert het teken om. Regels met een
`InvoiceNumber` zijn factuurregels (verkoopfactuur of creditnota); regels zonder factuurnummer op een
omzetrekening (bank, memoriaal) worden "Overige omzet" en staan buiten de kanaal- en klantanalyses.
Regels op kostprijsrekeningen worden de geboekte kostprijs voor de aansluiting in de Prijs & Marge
Cockpit.

Een webshop met veel orders levert snel tienduizenden regels. Zonder `limit` komt de export in één
keer; wordt het bestand te groot (meer dan 100 MB) of de pagina te zwaar (boven 16 MB), haal dan per
boekjaar op met een extra filter `{"column":"FinancialYear","operator":"=","value":2026}` en sla de
delen op als `glLines-1.json`, `glLines-2.json`. Beperk desnoods tot de laatste 24 maanden.

Rekeningen van type 90 (niet ingedeeld) tellen niet mee. Staat er in de administratie omzet op zo'n
rekening, dan mist die hier; de vergelijking met `Read/ProfitLossOverview` in de omvangstoets laat dat zien.

## Stap C: stamgegevens (verplicht: items; sterk aanbevolen: de rest)

### exports/items.json

```json
{"table":"Logistics/Items",
 "select":["ID","Code","Description","SearchCode","ItemGroup","ItemGroupCode","ItemGroupDescription","Unit","UnitDescription",
           "CostPriceStandard","CostPriceNew","AverageCost","CostPriceCurrency","IsStockItem","IsSalesItem","IsWebshopItem",
           "GLRevenueCode","GLRevenueDescription","StartDate","EndDate","Created","Modified"],
 "orderBy":[{"column":"Code","direction":"ASC"}]}
```

`StandardSalesPrice` bestaat niet in deze tabel; vraag hem niet op, dan faalt de hele query. De
kostprijs voor de marge is `AverageCost`, anders `CostPriceStandard`. Bij een Facturen-abonnement is
`AverageCost` meestal leeg en telt alleen de standaardkostprijs op de artikelkaart.

### exports/salesPrices.json: lijstprijzen

```json
{"table":"Logistics/SalesItemPrices",
 "select":["ID","ItemCode","ItemDescription","Account","AccountName","Price","Currency","Quantity","Unit","UnitDescription","NumberOfItemsPerUnit","StartDate","EndDate"],
 "orderBy":[{"column":"ItemCode","direction":"ASC"}]}
```

De lijstprijs is de prijs zonder `Account` (algemene verkoopprijs) met de laatste `StartDate`.
Klantspecifieke prijzen worden overgeslagen; de korting die de cockpit toont is dus altijd ten
opzichte van de algemene lijstprijs.

### exports/itemGroups.json

```json
{"table":"Logistics/ItemGroups","select":["ID","Code","Description","IsDefault"]}
```

### exports/accounts.json

```json
{"table":"CRM/Accounts",
 "select":["ID","Code","Name","VATNumber","ClassificationDescription","IsSales","IsSupplier","IsPurchase","Status","Country","CountryName",
           "City","CustomerSince","Blocked","CreditLineSales","PaymentConditionSalesDescription","PaymentConditionPurchaseDescription"],
 "orderBy":[{"column":"Code","direction":"ASC"}]}
```

`VATNumber` en `ClassificationDescription` bepalen zakelijk (B2B) of consument (B2C): een btw-nummer
of een classificatie met "zakelijk", "dealer", "groothandel" is B2B; "particulier" of "consument"
is B2C; anders beslist de naamvorm (B.V., GmbH, holding en dergelijke). `Country` bepaalt de
btw-controle en de EU-afstandsverkopen. Relatiecodes komen met voorloopspaties; `trim()` regelt het.

### exports/salesInvoices.json: factuurkoppen (kanaal, betaalwijze, onverwerkt)

```json
{"table":"SalesInvoice/SalesInvoices",
 "select":["InvoiceID","InvoiceNumber","InvoiceDate","DueDate","OrderNumber","OrderDate","InvoiceTo","InvoiceToName","OrderedByName",
           "Status","StatusDescription","Type","TypeDescription","AmountDC","AmountFCExclVat","VATAmountDC","Currency",
           "PaymentConditionDescription","Description","SalespersonFullName","SalesChannelDescription","YourRef","LineNumber"],
 "orderBy":[{"column":"InvoiceDate","direction":"ASC"}]}
```

Alleen kopregels (`LineNumber 0`) worden gebruikt. Status 20 = nog niet verwerkt (staat nog niet in
het grootboek; de cockpit telt ze apart), 50 = verwerkt. Type 8020 factuur, 8021 creditnota.
`SalesChannelDescription` en `YourRef` voeden de kanaalherkenning; zijn ze leeg, dan valt die terug
op dagboek, relatienaam en klanttype. Facturen die alleen in het grootboek staan (bijvoorbeeld
geïmporteerd uit een webshopkoppeling) krijgen een kop uit de grootboekregels.

### exports/receivables.json: openstaande posten (optioneel)

Open is status 20, 30 én 40; status 40 zit in een incasso-opdracht maar is nog niet ontvangen.

```json
{"table":"Cashflow/Receivables",
 "filters":[{"column":"Status","operator":"IN","values":[20,30,40]}],
 "select":["ID","AccountCode","AccountName","InvoiceNumber","InvoiceDate","DueDate","AmountDC","Status","Description","PaymentConditionDescription",
           "PaymentDays","Currency","EntryNumber","YourRef","OrderNumber","GLAccountCode","Journal","EntryDate"],
 "orderBy":[{"column":"DueDate","direction":"ASC"}]}
```

Het openstaande bedrag staat negatief; `build_data.py` maakt het positief. Openstaande creditnota's
(nog terug te betalen) komen zo als negatieve posten mee en worden in de Retouren-tab getoond.

## Stap D: omvangstoets (verplicht)

Tel aan de bron wat je geëxporteerd hebt en zet de uitkomst letterlijk in `exports/controls_server.json`.
`validate_data.py --server` vergelijkt het datablok ermee; dit is de enige onafhankelijke controle.

```json
{"table":"Financial/TransactionLines",
 "joins":[{"table":"Financial/GLAccounts","type":"INNER","on":{"leftColumn":"GLAccountCode","rightColumn":"Code"}}],
 "filters":[{"column":"t1.BalanceType","operator":"=","value":"W"},{"column":"t1.Type","operator":"=","value":110},{"column":"t0.Type","operator":"!=","value":310}],
 "aggregations":[{"function":"SUM","column":"AmountDC","alias":"Omzet","sign":-1},{"function":"COUNT","column":"ID","alias":"Regels"}],
 "dateGroupBy":[{"column":"Date","part":"YEAR","alias":"Jaar"}],"orderBy":[{"column":"Jaar","direction":"ASC"}]}
```

Dezelfde query met `t1.Type = 111` en zonder `sign` geeft de geboekte kostprijs. Tel daarnaast
`Logistics/Items` (COUNT ID), `CRM/Accounts` (COUNT ID) en `Cashflow/Receivables` met status 20, 30 en 40
(SUM AmountDC, sign -1). Schrijf:

```json
{"lines": {"count": 1200, "amount": 250000.00},
 "revenueByYear": {"2025": 100000.00, "2026": 150000.00},
 "cogs": {"amount": 90000.00},
 "items": {"count": 60}, "accounts": {"count": 400}, "receivables": {"open": 12500.00}}
```

`lines.count` en `lines.amount` gaan over de omzetregels (type 110) over alle jaren; `cogs.amount`
over type 111. Laat een sleutel weg als je die telling niet hebt gedaan; de validator slaat hem dan over.
De omzet per jaar is hier per kalenderjaar van de boekdatum (zoals de pagina rekent), niet per boekjaar.

**Tegen Exact.** Haal ook `Read/ProfitLossOverview` op (`read_operation`, service `Read`) en leg
`RevenueCurrentYear` naast `revenueByYear` van het lopende jaar. Bij een boekjaar gelijk aan het
kalenderjaar horen ze gelijk te zijn; een verschil komt meestal door boekingen na de laatste
synchronisatie of door omzet op een niet-ingedeelde rekening.

## Kanaalregels aanpassen

Standaard herkent `build_data.py` kanalen in deze volgorde: `SalesChannelDescription` op de factuur,
dagboeknaam met "bol" of "amazon", relatienaam met "bol.com" of "amazon", referentie die met BOL- of
AMZ- begint, klanttype B2B, en anders "Webshop". Legt de administratie kanalen anders vast (bijvoorbeeld
een dagboek per marktplaats, of een verzameldebiteur "Shopify"), geef dan een eigen `channels.json`
mee met `--rules`:

```json
[{"field":"journal","match":"^Verkoop bol","channel":"bol.com"},
 {"field":"customerName","match":"^Shopify","channel":"Webshop"},
 {"field":"customerKind","match":"B2B","channel":"B2B"},
 {"field":"*","match":".*","channel":"Webshop"}]
```

Velden: `salesChannel`, `journal`, `customerName`, `classification`, `yourRef`, `customerKind`;
`match` is een reguliere expressie zonder hoofdlettergevoeligheid; de eerste regel die past wint;
`{value}` in `channel` neemt de gevonden waarde over. De regels staan in de voettekst van de cockpit,
zodat de lezer ziet hoe kanalen zijn toegekend.
