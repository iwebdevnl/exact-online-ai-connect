# REST-route: de checklist zonder analyse of zonder code

Gebruik deze route als `analyze_data` niet beschikbaar is (Essentials, of analyse staat
voor deze administratie uit) of als de omgeving geen code kan uitvoeren. Alles gaat via
`read_operation`, met `division` bij elke aanroep, maximaal 60 records per pagina en
`next_page.page_token` voor de volgende pagina.

Houd het callbudget in de gaten: Exact staat 60 aanroepen per minuut per administratie
toe. Vraag gericht op (filter op jaar, periode en rekening) in plaats van brede lijsten.
Moet je meer dan ongeveer 30 bedragen optellen en is er geen code-uitvoering, toon dan
de regels en tel niet zelf: zeg welke som de gebruiker in Exact kan nalopen.

`<J>` is het boekjaar, `<P>` de te sluiten periode.

## 1. Dagboekstatus

```json
{ "division": <id>, "service": "Read", "entity": "JournalStatusList",
  "select": "Journal,JournalDescription,JournalType,Period,Year,Status,StatusDescription",
  "filters": {"Year": <J>} }
```

Lees open of gesloten uit `StatusDescription`. Neem dagboeknummers en -namen letterlijk
over uit de respons; verzin geen namen. Open dagboeken in eerdere periodes zijn een
aandachtspunt; in periode `<P>` zijn ze normaal.

## 2. Rekeningschema op type

```json
{ "division": <id>, "service": "Financial", "entity": "GLAccounts",
  "select": "Code,Description,Type,TypeDescription,BalanceType",
  "filters": {"Type": [<typen>]} }
```

Vraag per controle alleen de typen op die je nodig hebt:

| Controle | Typen |
|---|---|
| Bank en kas | 10, 12, 14, 16 |
| Tussenrekeningen (kandidaten) | 32, 90, daarna filteren op trefwoorden (zie `controles.md`) |
| Overlooprekeningen | 26, 27 |
| Btw | 24 |
| Debiteuren / crediteuren | 20 / 22 |
| Vaste activa / afschrijving | 30, 32 / 35, 122 |
| Loon | 125 (kosten), 25 en 27 (balans) |

Toon de gevonden tussenrekeningen aan de gebruiker ter bevestiging; een afwijkend
benoemde rekening kan dan alsnog mee.

## 3. Saldi en mutaties via ReportingBalance

`Financial/ReportingBalance` geeft **mutaties per periode per boekingstype**, geen saldi.

```json
{ "division": <id>, "service": "Financial", "entity": "ReportingBalance",
  "select": "GLAccountCode,GLAccountDescription,ReportingYear,ReportingPeriod,Type,Amount,BalanceType",
  "filters": {"ReportingYear": <J>, "GLAccountCode": "<code>"} }
```

- Saldo balansrekening einde `<P>` = som van `Amount` over alle periodes van `<J>` tot
  en met `<P>` (de openingsbalans zit in het boekjaar).
- Mutatie in de maand = de regels met `ReportingPeriod` = `<P>`.
- Het veld `Type` verklaart een saldo:

| Type | Herkomst | Wat je ermee doet |
|---|---|---|
| 40 | Bank- en kasboekingen | Kruispost uit een bankafschrift: afletteren of via memoriaal uitsplitsen |
| 50 | Memoriaal, onder meer de btw-afdracht van het vorige tijdvak | Apart houden bij de beoordeling van de huidige periode |
| 84 / 86 | Automatische boekingen uitgestelde omzet / kosten | Verwacht saldo bij doorlopende contracten: Aandacht, geen fout |
| 95 / 96 | Tegenboekingen uitgestelde omzet / kosten | Horen 84/86 tegen te boeken; blijft er saldo over, onderzoek dat |

Consistentie per grootboekrekening: vraag `ReportingBalance` op met
`{"ReportingYear": <J>, "ReportingPeriod": <p>, "BalanceType": "W"}` voor `<P>` en de
drie periodes ervoor (bij januari: de laatste drie van `<J-1>`). Tel per
`GLAccountCode` op over de typen en pas de regel uit `controles.md` toe. Dit zijn vier
reeksen met paginering; zonder code-uitvoering alleen als het rekeningschema klein is.

## 4. Banksaldi tegenover het afschrift

```json
{ "division": <id>, "service": "Financialtransaction", "entity": "BankEntries",
  "select": "EntryNumber,FinancialYear,FinancialPeriod,JournalCode,JournalDescription,ClosingBalanceFC,Currency",
  "filters": {"FinancialYear": <J>, "JournalCode": "<dagboek>"} }
```

Koppel dagboek en grootboekrekening via `Financial/Journals` (select
`Code,Description,GLAccountCode,Currency,BankAccountIBAN`). Neem per dagboek het laatste
afschrift tot en met `<P>` (hoogste periode, dan hoogste boekstuknummer) en vergelijk
`ClosingBalanceFC` met het grootboeksaldo uit stap 3. Vraag de gebruiker altijd of dat
saldo klopt met de werkelijke bankstand.

## 5. Openstaande posten

```json
{ "division": <id>, "service": "Bulk", "entity": "Cashflow/Receivables",
  "select": "AccountName,AmountDC,DueDate,InvoiceNumber,Status",
  "filters": {"Status": [20, 30]} }
```

Idem `Cashflow/Payments`. `select` is verplicht; debiteurenbedragen zijn negatief.
Ouderdom in één aanroep: service `Read`, entity `AgingReceivablesList` (en
`AgingPayablesList`). Ontvangen geld dat nog niet aan een factuur is gekoppeld staat
niet in Cashflow/Receivables: `Read/ReceivablesList` met filter `InvoiceNumber` = 0.

## 6. Activa en resultaat

- `Assets/Assets` (select zoals in `queries.md`) voor het activaregister.
- `Read/ProfitLossOverview` voor omzet, kosten en resultaat van de periode tegenover
  dezelfde periode vorig jaar. Noem de cijfers voorlopig als de periode nog open is.

## Wat deze route niet kan

Consistentie per klant en per leverancier en de opvallende boekingen vragen alle
boekingsregels van meerdere maanden. Die zijn via REST alleen met honderden pagina's
te krijgen. Zet ze in de checklist als "Niet te controleren zonder analyse".
