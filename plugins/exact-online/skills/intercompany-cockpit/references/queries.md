# Aanroepen voor de Intercompany Cockpit

Alle aanroepen zijn leesacties. Geef bij read_operation en analyze_data altijd `division` en `ignore_context: true`
mee. Bewaar elk antwoord letterlijk in `<werkmap>/raw/` onder de bestandsnaam uit de tabel; `assemble_calls.py`
zet ze om naar `dashboard_calls.json`. Een antwoord mag de complete respons zijn, een kale lijst met records of
rijen, een lijst van meerdere pagina's (responses), of JSON Lines uit een export (`.jsonl`).

## Volledigheid: drie regels

1. **Afkapping.** `analyze_data` geeft hooguit 10.000 rijen en kapt daarna af zonder melding. Krijg je precies
   10.000 rijen, vraag dan dezelfde query op met `export: true, format: "json"` en bewaar de download als
   `.jsonl` (de link is kort geldig). `read_operation` op Bulk geeft 1.000 records per pagina; zolang het
   antwoord `next_page.page_token` bevat, haal je de volgende pagina op en bewaar je alle pagina's als lijst in
   hetzelfde bestand. `assemble_calls.py` stopt met een foutmelding bij een afgekapt bestand.
2. **Niet opgehaald is niet nul.** Mislukt een aanroep (bijvoorbeeld `ADMINISTRATION_TIER_RESTRICTED` omdat
   analyse voor die administratie uitstaat), bewaar dan het foutantwoord onder de gewone bestandsnaam. Een
   bestand dat ontbreekt telt ook als niet opgehaald. De cockpit toont de betrokken paren als "Niet
   gecontroleerd" in plaats van als sluitend.
3. **Echt leeg.** Heeft een administratie geen groepsrelaties, dan valt er niets op te vragen voor open posten,
   facturen, omzet en kosten en detailregels. Bewaar dan een lege lijst (`[]`) onder die bestandsnamen, zodat
   vaststaat dat het leeg is en niet vergeten.

Vervang `<div>` door het administratienummer (de `code` uit list_administrations) en `<relaties>` door de
GUID's van de groepsrelaties uit stap 3.

## Wat Exact wel en niet biedt

- Er is geen intercompany-endpoint en geen grootboektype voor rekening-courant. RC- en leningrekeningen worden
  herkend aan de RGS-classificatie (BVorVog, BSchSag kortlopend; BFvaVog, BLasSag langlopend) en anders aan de
  omschrijving (rekening-courant, groepsmaatschappij, lening u/g of o/g).
- Exact markeert een groepsmaatschappij als relatie van type `D` (divisie). Ontbreekt dat, dan koppelt de
  cockpit op het btw-nummer van de andere administraties (Hrm/Divisions levert die), daarna op naam.
- ReportingBalance geeft per grootboek per periode het saldo (Amount = debet min credit); periode 0 is de
  beginbalans. De cockpit cumuleert dat tot het saldo per maandeinde.
- Financial/TransactionLines is de analyse-tabelnaam. Groeperingskolommen komen in snake_case terug
  (`gl_account_code`, `financial_period`), aliassen van aggregaties zoals opgegeven (`Saldo`, `Bedrag`).
- Cashflow/Receivables en Cashflow/Payments bevatten alleen posten uit facturen. Betaald geld dat nog niet aan
  een factuur is gekoppeld staat er niet in; dat is geen probleem voor de spiegel, wel voor een afletteranalyse.

## 1. Administraties

| Bestand | Aanroep |
|---|---|
| `raw/administrations.json` | `list_administrations()` |
| `raw/divisions.json` | `read_operation(service: "Hrm", entity: "Divisions", division: <hoofdadministratie>, select: "Code,HID,Description,Currency,Country,VATNumber,Main,Customer,CustomerName,Status,StartDate")` |

Hrm/Divisions geeft alleen administraties waar de gebruiker toegang toe heeft. `system/AllDivisions` is het
alternatief zonder die beperking, maar is via de koppeling niet beschikbaar.

## 2. Per administratie: stamgegevens

| Bestand | Aanroep |
|---|---|
| `raw/<div>_accounts.json` | `read_operation(service: "Crm", entity: "Accounts", division: <div>, filters: { VATNumber: [<btw-nummers van de andere administraties>] }, select: "ID,Code,Name,Type,Status,IsSales,IsSupplier,VATNumber,ChamberOfCommerce,Country,City,GLAR,GLAP,Blocked")`. Haal daarnaast `filters: { Type: "D" }` op en voeg beide antwoorden samen in één bestand (lijst van responses) als de btw-nummers niet in Exact staan. |
| `raw/<div>_glaccounts.json` | `read_operation(service: "Financial", entity: "GLAccounts", division: <div>, filters: { IsBlocked: false }, select: "ID,Code,Description,Type,TypeDescription,BalanceType,BalanceSide,Matching,IsBlocked")`; alle pagina's (page_token) |
| `raw/<div>_rgs.json` | `read_operation(service: "Financial", entity: "GLAccountClassificationMappings", division: <div>, filters: { GLSchemeCode: { contains: "RGS" } })`; alle pagina's. Zonder RGS-schema: overslaan, de herkenning valt terug op de omschrijving. |

## 3. Per administratie: saldi en boekingen (analyze_data)

RC-codes = de codes uit stap 2 met RGS BVorVog/BSchSag/BFvaVog/BLasSag of een RC-omschrijving.

| Bestand | Query |
|---|---|
| `raw/<div>_rb.json` | `table: "Financial/ReportingBalance"`, `filters: [{ column: "ReportingYear", operator: "IN", values: [<vorig jaar>, <dit jaar>] }, { column: "GLAccountCode", operator: "IN", values: [<RC-codes>] }]`, `aggregations: [{ function: "SUM", column: "Amount", alias: "Saldo" }, { function: "SUM", column: "AmountDebit", alias: "Debet" }, { function: "SUM", column: "AmountCredit", alias: "Credit" }, { function: "SUM", column: "Count", alias: "Aantal" }]`, `groupBy: ["GLAccountCode", "GLAccountDescription", "ReportingYear", "ReportingPeriod"]`, `limit: 10000` |
| `raw/<div>_wv.json` | `table: "Financial/TransactionLines"`, `joins: [{ table: "Financial/GLAccounts", type: "INNER", on: { leftColumn: "GLAccountCode", rightColumn: "Code" } }]`, `filters: [{ column: "t1.BalanceType", operator: "=", value: "W" }, { column: "t0.Account", operator: "IN", values: [<relaties>] }, { column: "t0.Type", operator: "!=", value: 310 }]`, `aggregations: [{ function: "SUM", column: "t0.AmountDC", alias: "Bedrag" }, { function: "COUNT", column: "t0.ID", alias: "Aantal" }]`, `groupBy: ["t0.FinancialYear", "t0.FinancialPeriod", "t0.GLAccountCode", "t0.GLAccountDescription", "t0.Account", "t0.AccountName"]`, `limit: 10000` |
| `raw/<div>_lines.json` | `table: "Financial/TransactionLines"`, `select: ["ID", "Date", "FinancialYear", "FinancialPeriod", "EntryNumber", "InvoiceNumber", "YourRef", "Description", "GLAccountCode", "GLAccountDescription", "Account", "AccountCode", "AccountName", "AmountDC", "Currency", "Type", "JournalCode", "JournalDescription", "Status"]`, `filters: [{ column: "FinancialYear", operator: "=", value: <dit jaar> }, { column: "Account", operator: "IN", values: [<relaties>] }]`, `limit: 10000`. Doe een tweede query met `{ column: "GLAccountCode", operator: "IN", values: [<RC-codes>] }` in plaats van het relatiefilter en zet beide antwoorden in één bestand (lijst van responses); een regel die in beide antwoorden zit telt de cockpit één keer, op `ID`. Precies 10.000 regels in een antwoord: `export: true, format: "json"` en de download als `raw/<div>_lines.jsonl` bewaren. |
| `raw/<div>_sales.json` | `table: "SalesInvoice/SalesInvoices"`, `select: ["InvoiceID", "InvoiceNumber", "InvoiceDate", "DueDate", "InvoiceTo", "InvoiceToName", "OrderNumber", "YourRef", "Description", "AmountDC", "VATAmountDC", "Currency", "Status", "StatusDescription", "Type", "Journal"]`, `filters: [{ column: "InvoiceTo", operator: "IN", values: [<relaties>] }, { column: "InvoiceDate", operator: ">=", value: "<vorig jaar>-01-01" }]`, `limit: 10000`. Het antwoord bevat alleen kopregels. |
| `raw/<div>_purch.json` | `table: "Purchase/PurchaseInvoices"`, `select: ["ID", "EntryNumber", "InvoiceDate", "DueDate", "Supplier", "Description", "YourRef", "Amount", "VATAmount", "Currency", "Status", "Type", "Journal", "FinancialYear", "FinancialPeriod", "Modified"]`, `filters: [{ column: "Supplier", operator: "IN", values: [<relaties>] }, { column: "InvoiceDate", operator: ">=", value: "<vorig jaar>-01-01" }]`, `limit: 10000` |

## 4. Per administratie: open posten (read_operation)

| Bestand | Aanroep |
|---|---|
| `raw/<div>_recv.json` | `read_operation(service: "Bulk", entity: "Cashflow/Receivables", division: <div>, filters: { Status: [20, 30, 40], Account: [<relaties>] }, select: "ID,Account,AccountCode,AccountName,AmountDC,AmountFC,Currency,Description,DueDate,InvoiceDate,InvoiceNumber,YourRef,Status,TransactionAmountDC,GLAccountCode,GLAccountDescription,EntryNumber,Journal")`; alle pagina's via page_token |
| `raw/<div>_pay.json` | `read_operation(service: "Bulk", entity: "Cashflow/Payments", division: <div>, filters: { Status: [20, 30, 40], Account: [<relaties>] }, select: "ID,Account,AccountCode,AccountName,AmountDC,AmountFC,Currency,Description,DueDate,InvoiceDate,InvoiceNumber,YourRef,Status,TransactionAmountDC,GLAccountCode,GLAccountDescription,EntryNumber,Journal,PaymentMethod")`; alle pagina's |

Bij meer dan circa 20 relaties in één filter: splits het filter over meerdere aanroepen en zet de antwoorden in
één bestand.

Status 20, 30 en 40 zijn open; 40 is een post die in een incasso- of betaalopdracht zit en nog niet is
afgeletterd. Alleen status 50 is afgeletterd. Laat je 40 weg, dan lijkt een post die bij de ene maatschappij in
de betaalrun zit bij de andere "open zonder tegenhanger".

Tekens: in Cashflow/Receivables staat een open verkoopfactuur met een negatief `AmountDC` en een open
creditnota met een positief; in Cashflow/Payments staat een open inkoopfactuur positief en een creditnota
negatief. De cockpit draait het teken van Receivables om en laat dat van Payments staan, zodat een factuur aan
beide zijden positief is en een creditnota aan beide zijden negatief. Gebruik nergens een absolute waarde.

## Velden die de cockpit gebruikt

- Divisions: Code, HID, Description, Currency, Country, VATNumber, Main.
- Accounts: ID, Code, Name, Type (D = divisie), VATNumber, ChamberOfCommerce.
- GLAccounts: Code, Description, Type, BalanceType (B/W), BalanceSide (D/C). Omzet = type 110, 140, 160 of
  W-rekening met creditzijde; kosten = de overige W-rekeningen; debiteuren = type 20; crediteuren = type 22.
- GLAccountClassificationMappings: GLAccountCode, ClassificationCode, GLSchemeCode.
- ReportingBalance: gl_account_code, reporting_year, reporting_period, Saldo (of Amount).
- TransactionLines: id, date, financial_year, financial_period, entry_number, invoice_number, your_ref, description,
  gl_account_code, account, account_name, amount_dc, type (20 verkoop, 30 inkoop, 40 bank, 90 memoriaal),
  journal_code, journal_description.
- Receivables/Payments: Account, AccountName, AmountDC, DueDate, InvoiceDate, InvoiceNumber, YourRef, EntryNumber,
  Description, Status. De koppeling loopt op `Account` (GUID), niet op `AccountCode`: die code komt met
  voorloopspaties terug.
- SalesInvoices: invoice_number, invoice_date, invoice_to, amount_dc, vat_amount_dc, type (8021, 8024 creditnota).
  Een rij zonder invoice_number is een concept dat nog niet is verwerkt; de cockpit meldt die apart en eist er
  geen spiegel voor.
- PurchaseInvoices: entry_number, invoice_date, supplier, your_ref (factuurnummer van de verkoper), amount (de
  kolom heet hier `Amount`, niet `AmountDC`), vat_amount, type (8031, 8034 creditnota), financial_year, financial_period.

## Facturen die niet in de factuurtabellen staan

SalesInvoices en PurchaseInvoices bevatten alleen facturen die via de factuurmodule zijn gemaakt. Een verkoop-
of inkoopboeking die rechtstreeks in het dagboek is ingevoerd staat er niet in; de tabel kan voor een
administratie zelfs helemaal leeg zijn. De cockpit vult daarom aan uit de detailregels (`<div>_lines`): een
boeking van type 20 of 21 op een debiteurenrekening, of type 30 of 31 op een crediteurenrekening, met een
groepsrelatie, telt als factuur als hij nog niet in de factuurtabel voorkomt. Dat werkt alleen voor het jaar
waarvan de detailregels zijn opgehaald.

Vult de koper bij de inkoopboeking geen "Uw referentie" in, dan koppelt de cockpit op gelijk bedrag incl. btw en
de dichtstbijzijnde factuurdatum (hooguit 31 dagen verschil). In de factuurspiegel staat dan "op bedrag".
