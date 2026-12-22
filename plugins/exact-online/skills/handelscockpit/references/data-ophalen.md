# Data ophalen uit Exact Online

Alle analyses gaan via `analyze_data`, één set via `read_operation`; geef bij elke aanroep `division`
mee (het administratienummer uit `get_started`).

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

Vooraf: `list_available_tables(division)` en controleer dat `Financial/Transactionlines`,
`Financial/GLAccounts` en `Logistics/Items` op `idle` staan. Tabellen die ontbreken laat je weg; het
bijbehorende bestand blijft dan weg en de pagina meldt het onderdeel als niet opgehaald. Heeft de
administratie geen verkooporders of voorraad (de tabellen `Salesorder/...` en `Inventory/Stockpositions`
ontbreken), lees dan eerst "Past deze cockpit" in SKILL.md.

## Verplicht

### exports/glRevenue.json: omzet per maand, artikel, relatie en omzetrekening

```json
{"table":"Financial/Transactionlines",
 "joins":[{"table":"Financial/GLAccounts","type":"INNER","on":{"leftColumn":"GLAccountCode","rightColumn":"Code"},"select":["Type"]}],
 "filters":[{"column":"t1.BalanceType","operator":"=","value":"W"},
            {"column":"t1.Type","operator":"=","value":110},
            {"column":"t0.Type","operator":"!=","value":310}],
 "groupBy":["t0.FinancialYear","t0.FinancialPeriod","t0.ItemCode","t0.ItemDescription","t0.AccountCode","t0.AccountName","t0.GLAccountCode","t0.GLAccountDescription","t0.JournalCode"],
 "aggregations":[{"function":"SUM","column":"t0.AmountDC","alias":"Omzet","sign":-1},
                 {"function":"SUM","column":"t0.Quantity","alias":"Aantal"},
                 {"function":"COUNT","column":"t0.ID","alias":"Regels"}]}
```

Omzet staat credit, dus `sign: -1`. Regels zonder artikel (memoriaal, diensten) komen mee met
`item_code` leeg; de pagina toont ze als "Zonder artikel" en telt ze mee in de totale omzet.
Deze query heeft een JOIN met aggregaties; dat werkt in de export-modus. Wordt het bestand te groot,
splits dan per boekjaar (`t0.FinancialYear`) in `glRevenue-1.json`, `glRevenue-2.json`.
Rekeningen van type 90 (niet ingedeeld) tellen niet mee; staat daar omzet op, dan mist die hier en
laat de vergelijking met `Read/ProfitLossOverview` dat zien.

### exports/glCost.json: kostprijs verkopen

Dezelfde query met `t1.Type = 111`, aggregatie-alias `Kostprijs` en **zonder** `sign`.

### exports/items.json: artikelstamgegevens

```json
{"table":"Logistics/Items",
 "select":["ID","Code","Description","SearchCode","ItemGroup","ItemGroupCode","ItemGroupDescription","Unit","UnitDescription",
           "CostPriceStandard","CostPriceNew","AverageCost","CostPriceCurrency","IsStockItem","IsSalesItem","IsPurchaseItem",
           "IsWebshopItem","IsPackageItem","Stock","GLStockCode","GLStockDescription","GLRevenueCode","GLRevenueDescription",
           "GLCostsCode","GLCostsDescription","Barcode","StartDate","EndDate","Created","Modified"],
 "orderBy":[{"column":"Code","direction":"ASC"}]}
```

`StandardSalesPrice` bestaat niet in deze tabel; vraag hem niet op, dan faalt de hele query.
`ID` is het GUID voor de deeplink naar de artikelkaart.

## Sterk aanbevolen (de pagina is er zonder deze sets grotendeels leeg)

### exports/salesOrderHeaders.json

```json
{"table":"Salesorder/Salesorderheaders",
 "select":["OrderID","OrderNumber","OrderDate","DeliveryDate","OrderedBy","OrderedByName","InvoiceTo","InvoiceToName","DeliverToName",
           "Status","StatusDescription","DeliveryStatus","DeliveryStatusDescription","InvoiceStatus","InvoiceStatusDescription",
           "ApprovalStatusDescription","AmountDC","AmountFCExclVat","AmountDiscountExclVat","VATAmount","Currency","WarehouseCode",
           "WarehouseDescription","SalespersonFullName","SalesChannelDescription","ShippingMethodDescription",
           "PaymentConditionDescription","Description","YourRef","Created","Modified"],
 "orderBy":[{"column":"OrderNumber","direction":"ASC"}]}
```

### exports/salesOrderLines.json

```json
{"table":"Salesorder/SalesOrderLines",
 "select":["OrderID","OrderNumber","LineNumber","Item","ItemCode","ItemDescription","Quantity","QuantityDelivered","QuantityInvoiced",
           "UnitPrice","NetPrice","AmountDC","CostPriceFC","Margin","Discount","DeliveryDate","DeliveryStatus","InvoiceStatus","UnitCode"],
 "orderBy":[{"column":"OrderNumber","direction":"ASC"},{"column":"LineNumber","direction":"ASC"}]}
```

`AmountDC` staat hier credit (negatief); `build_data.py` keert het om. Moet je splitsen, doe dat op
`OrderNumber`-bereiken (`salesOrderLines-1.json`, `salesOrderLines-2.json`).

### exports/stockPositions.json

```json
{"table":"Inventory/Stockpositions",
 "select":["ID","ItemId","ItemCode","ItemDescription","WarehouseCode","WarehouseDescription","Warehouse","CurrentStock","FreeStock",
           "ReservedStock","PlanningIn","PlanningOut","ProjectedStock","ReorderPoint","UnitCode","UnitDescription"],
 "orderBy":[{"column":"ItemCode","direction":"ASC"}]}
```

De kolom heet `CurrentStock`, niet `InStock`. Eén rij per artikel per magazijn.

### exports/salesInvoices.json

```json
{"table":"Salesinvoice/SalesInvoices",
 "select":["InvoiceID","InvoiceNumber","InvoiceDate","DueDate","OrderNumber","OrderDate","InvoiceTo","InvoiceToName","OrderedByName",
           "Status","StatusDescription","Type","TypeDescription","AmountDC","AmountFCExclVat","VATAmountDC","Currency",
           "PaymentConditionDescription","Description","SalespersonFullName","SalesChannelDescription","LineNumber"],
 "orderBy":[{"column":"InvoiceDate","direction":"ASC"}]}
```

Status 20 = open (nog niet verwerkt, dus nog niet in het grootboek), 50 = verwerkt. De pagina
telt de onverwerkte facturen apart. Alleen kopregels (`LineNumber 0`) worden gebruikt.

### exports/receivables.json en exports/payables.json

```json
{"table":"Cashflow/Receivables",
 "filters":[{"column":"Status","operator":"IN","values":[20,30,40]}],
 "select":["ID","AccountCode","AccountName","InvoiceNumber","InvoiceDate","DueDate","AmountDC","TransactionAmountDC","Status","Description",
           "PaymentConditionDescription","PaymentDays","Currency","EntryNumber","YourRef","OrderNumber","GLAccountCode","Journal","LastPaymentDate","EntryDate"],
 "orderBy":[{"column":"DueDate","direction":"ASC"}]}
```

Open is status 20, 30 én 40; status 40 zit in een incasso- of betaalopdracht maar is nog niet
afgewikkeld. Voor `payables.json`: tabel `Cashflow/Payments`, zonder `OrderNumber` en `LastPaymentDate`. In
Receivables staat het openstaande bedrag negatief, in Payments positief; `build_data.py` maakt beide
positief. Let op: ontvangen of betaald geld dat nog niet aan een factuur is gekoppeld staat in geen
van beide (dat is `Read/ReceivablesList` met `InvoiceNumber = 0`); de kaarttekst zegt dat.

### exports/accounts.json

```json
{"table":"Crm/Accounts",
 "select":["ID","Code","Name","City","Country","CountryName","IsSales","IsSupplier","IsPurchase","Status","CustomerSince",
           "PaymentConditionSalesDescription","PaymentConditionPurchaseDescription","PurchaseLeadDays","CreditLineSales",
           "ClassificationDescription","AccountManagerFullName","Blocked"],
 "orderBy":[{"column":"Name","direction":"ASC"}]}
```

Verbindt de relatiecode op grootboekregels met het GUID op orders (deeplink relatiekaart, land).

## Optioneel (verrijkt inkoop, prijzen en leverbetrouwbaarheid)

### exports/purchaseOrders.json

```json
{"table":"Purchaseorder/PurchaseOrders",
 "select":["PurchaseOrderID","OrderNumber","OrderDate","ReceiptDate","Supplier","SupplierCode","SupplierName","OrderStatus","ReceiptStatus",
           "InvoiceStatus","AmountDC","AmountFC","VATAmount","Currency","WarehouseCode","WarehouseDescription","Description","YourRef",
           "DropShipment","SalesOrderNumber","PaymentConditionDescription","PurchaseAgentFullName","Created","LineNumber"],
 "orderBy":[{"column":"OrderNumber","direction":"ASC"}]}
```

De sync-tabel bevat alleen kopregels (`LineNumber 0`); de regels haal je via REST:

### exports/purchaseOrderLines.json: via read_operation

```
service: "PurchaseOrder", entity: "PurchaseOrderLines", ignore_context: true,
select: "ID,PurchaseOrderID,LineNumber,Item,ItemCode,ItemDescription,Quantity,ReceivedQuantity,InvoicedQuantity,NetPrice,UnitPrice,AmountDC,ReceiptDate,Description,Unit,SupplierItemCode"
```

Zonder `top` pagineert de read zelf door (60 per pagina, 3 pagina's) en geeft een `page_token` voor
de rest; haal alle pagina's op en schrijf de `data`-array(s) samen als JSON-array weg. Bij honderden
open inkooporders: filter op `ReceiptDate` van de laatste twaalf maanden.

### exports/purchaseInvoices.json en exports/purchaseInvoiceLines.json

```json
{"table":"Purchase/PurchaseInvoices",
 "select":["ID","EntryNumber","InvoiceDate","DueDate","Supplier","Amount","VATAmount","Currency","Status","Type","Description","FinancialYear","FinancialPeriod","YourRef"]}
```
```json
{"table":"Purchase/PurchaseInvoiceLines",
 "select":["ID","InvoiceID","LineNumber","Item","Description","Quantity","UnitPrice","NetPrice","Amount","VATAmount","PurchaseOrderLine","Unit"]}
```

`Amount` is inclusief btw; `build_data.py` trekt `VATAmount` eraf. De leveranciersnaam komt via
`accounts.json`.

### exports/goodsDeliveries.json en exports/goodsDeliveryLines.json

```json
{"table":"Salesorder/GoodsDeliveries",
 "select":["EntryID","EntryNumber","DeliveryNumber","DeliveryDate","DeliveryAccountCode","DeliveryAccountName","ShippingMethodDescription","TrackingNumber","WarehouseCode","Description","Created"]}
```
```json
{"table":"Salesorder/GoodsDeliveryLines",
 "select":["ID","EntryID","DeliveryDate","ItemCode","ItemDescription","QuantityOrdered","QuantityDelivered","SalesOrderLineID","SalesOrderNumber","SalesOrderLineNumber","StorageLocationCode","TrackingNumber","Created"]}
```

Leverbetrouwbaarheid = leveringen op of vóór de `DeliveryDate` van de orderregel, gekoppeld op
ordernummer en regelnummer.

### exports/purchasePrices.json en exports/salesPrices.json

```json
{"table":"Logistics/Purchaseitemprices",
 "select":["ID","ItemCode","ItemDescription","Account","AccountName","Price","Currency","Quantity","Unit","UnitDescription","NumberOfItemsPerUnit","StartDate","EndDate"],
 "orderBy":[{"column":"ItemCode","direction":"ASC"}]}
```

Voor `salesPrices.json`: tabel `Logistics/SalesItemPrices`, zelfde kolommen. Alleen prijzen zonder
`Account` gelden als lijstprijs.

### exports/itemGroups.json

```json
{"table":"Logistics/ItemGroups","select":["ID","Code","Description","GLRevenue","GLCosts","GLStock","IsDefault"]}
```

Klein genoeg om zonder export op te halen; schrijf de rijen als JSON-array weg.

## Omvangstoets: exports/controls_server.json

Draai deze tellingen ná de exports. Ze kosten weinig en zijn de enige onafhankelijke controle: de
server telt aan de bron, `build_data.py` telt de geëxporteerde regels, en `validate_data.py`
vergelijkt beide.

```json
{"table":"Salesorder/Salesorderheaders","aggregations":[{"function":"COUNT","column":"OrderID","alias":"aantal"},{"function":"SUM","column":"AmountFCExclVat","alias":"exclVat"}]}
```
```json
{"table":"Financial/Transactionlines",
 "joins":[{"table":"Financial/GLAccounts","type":"INNER","on":{"leftColumn":"GLAccountCode","rightColumn":"Code"},"select":["Type"]}],
 "filters":[{"column":"t1.BalanceType","operator":"=","value":"W"},{"column":"t1.Type","operator":"IN","values":[110,111]},{"column":"t0.Type","operator":"!=","value":310}],
 "groupBy":["t0.FinancialYear","t1.Type"],
 "aggregations":[{"function":"COUNT","column":"t0.ID","alias":"Regels"},{"function":"COUNT_DISTINCT","column":"t0.ItemCode","alias":"Artikelen"},{"function":"SUM","column":"t0.AmountDC","alias":"Bedrag"}],"limit":100}
```
```json
{"table":"Cashflow/Receivables","filters":[{"column":"Status","operator":"IN","values":[20,30,40]}],"aggregations":[{"function":"COUNT","column":"ID","alias":"aantal"},{"function":"SUM","column":"AmountDC","alias":"bedrag"}]}
```
```json
{"table":"Cashflow/Payments","filters":[{"column":"Status","operator":"IN","values":[20,30,40]}],"aggregations":[{"function":"COUNT","column":"ID","alias":"aantal"},{"function":"SUM","column":"AmountDC","alias":"bedrag"}]}
```
```json
{"table":"Inventory/Stockpositions","aggregations":[{"function":"COUNT","column":"ID","alias":"rijen"}]}
```
```json
{"table":"Purchaseorder/PurchaseOrders","aggregations":[{"function":"COUNT","column":"PurchaseOrderID","alias":"aantal"}]}
```
```json
{"table":"Logistics/Items","aggregations":[{"function":"COUNT","column":"ID","alias":"aantal"}]}
```

Schrijf het resultaat zo weg (omzet als positief getal, dus `Bedrag × -1` voor type 110; kostprijs
zoals hij komt; receivables-bedrag als positief getal, dus `× -1`):

```json
{"orders":{"count":120,"amountExclVat":300000.00},
 "glRevenue":{"2025":400000.00,"2026":450000.00},
 "glCost":{"2025":240000.00,"2026":260000.00},
 "receivables":{"count":40,"open":80000.00},
 "payables":{"count":20,"open":50000.00},
 "stock":{"positions":100},
 "purchaseOrders":{"count":10},
 "items":{"count":100}}
```

De omvangstoets vertelt je ook hoeveel boekjaren artikeldata hebben (`Artikelen` per jaar). Staat een
jaar op 0, zeg dat in je overdracht: de artikelanalyses zijn voor dat jaar leeg, de totale omzet niet.

**Tegen Exact.** Haal ook `Read/ProfitLossOverview` op (`read_operation`, service `Read`) en leg
`RevenueCurrentYear` naast `glRevenue` van het lopende boekjaar. Ze horen gelijk te zijn; een verschil
komt meestal door boekingen na de laatste synchronisatie of door omzet op een niet-ingedeelde rekening.

## Extra controle op de kerncijfers (steekproef)

Na het bouwen: kies één top-klant en één top-artikel uit de pagina en vraag ze los op, zoals

```json
{"table":"Financial/Transactionlines",
 "joins":[{"table":"Financial/GLAccounts","type":"INNER","on":{"leftColumn":"GLAccountCode","rightColumn":"Code"},"select":["Type"]}],
 "filters":[{"column":"t1.BalanceType","operator":"=","value":"W"},{"column":"t1.Type","operator":"IN","values":[110,111]},{"column":"t0.Type","operator":"!=","value":310},
            {"column":"t0.FinancialYear","operator":"=","value":2026},{"column":"t0.ItemCode","operator":"=","value":"ART-001"}],
 "groupBy":["t1.Type"],"aggregations":[{"function":"SUM","column":"t0.AmountDC","alias":"Bedrag"},{"function":"SUM","column":"t0.Quantity","alias":"Aantal"}]}
```

De uitkomst moet tot op de euro gelijk zijn aan het artikeldetail in de pagina.
