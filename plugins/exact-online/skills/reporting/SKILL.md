---
name: reporting
description: >
  Deze skill moet gebruikt worden wanneer de vraag gaat over de keuze van tool of endpoint in
  Exact Online, niet over de financiële inhoud zelf. Triggers: 'welk endpoint', 'waar haal ik
  dit uit', 'welke tool voor', 'analyze_data of read_operation', 'welke tabel gebruik ik',
  'hoe pagineer ik', 'welk endpoint voor openstaande posten', 'klopt dit endpoint wel'.
  Geeft per vraagsoort het juiste endpoint, de juiste JOIN en filters, plus de paginatie-
  en abonnementsregels.
---

# Endpoint- en toolkeuze

Gebruik deze skill om bij een vraag meteen het juiste endpoint en de juiste tool te kiezen,
in plaats van te gokken of te improviseren.

Deze skill gaat over de routing, niet over de inhoudelijke analyse. Voor een formele
resultatenrekening is `resultatenrekening-analyse` de juiste skill, voor stuurinformatie
en commerciële KPI's is dat `management-informatie`.

## Altijd eerst: administratie en abonnement

Roep `get_started` aan en laat bij meer dan één administratie de gebruiker kiezen
(`get_divisions` of `list_administrations`). Stuur daarna bij elke `read_operation`,
`write_operation` en `analyze_data` het administratienummer expliciet mee in `division` (een
getal), ook als je het eerder al gebruikte: één gebruiker kan meerdere gesprekken tegelijk
voeren en de server kan niet zien uit welk gesprek een aanroep komt. Bij `write_operation` is
`division` verplicht.

Lees in de `get_started`-respons het abonnement af. Trial en Analytics: REST en analyse.
Essentials: alleen REST en de rapportage-endpoints, nooit `analyze_data` of
`list_available_tables`. Een administratie kan ook binnen een Analytics-abonnement analyse uit
hebben staan (`ADMINISTRATION_TIER_RESTRICTED`): dan niets laten upgraden, de eigenaar zet het
aan.

## Openstaande debiteuren en crediteuren

- Openstaande debiteuren: `Bulk/Cashflow/Receivables`, filter `Status` in `[20, 30]`.
- Openstaande crediteuren: `Bulk/Cashflow/Payments` (let op: dit endpoint heet "Payments"
  in de API, ook al gaat het om crediteuren), zelfde filter `Status` in `[20, 30]`.
- Bulk-endpoints eisen een `select`; zonder select weigert Exact de aanroep, en een
  ongewijzigde herhaling faalt opnieuw.
- Ontvangen geld dat nog niet aan een factuur is gekoppeld staat NIET in Cashflow/Receivables,
  maar in `Read/ReceivablesList` met filter `InvoiceNumber = 0` (crediteuren:
  `Read/PayablesList`). Die twee staan niet in de analyse-database, dus de volledige positie en
  de afletterachterstand haal je altijd met `read_operation`.

Met `read_operation`:

```json
{
  "service": "Bulk",
  "entity": "Cashflow/Receivables",
  "division": {division},
  "filters": { "Status": [20, 30] },
  "select": "AccountName,AmountDC,DueDate,InvoiceNumber"
}
```

**Paginatie op Bulk-endpoints.** Bulk levert tot 1000 records per pagina en pagineert alleen
via een cursor: `skip` geeft daar een fout. Neem `next_page.page_token` uit de vorige respons en geef die mee in de volgende
`read_operation`. `top`, `skip`, `filters` en `select` worden dan genegeerd, de cursor draagt
ze al mee.

```json
{
  "service": "Bulk",
  "entity": "Cashflow/Receivables",
  "division": {division},
  "page_token": "<next_page.page_token uit de vorige respons>"
}
```

## Omzet, kosten en marge

Gebruik `analyze_data` op `Financial/TransactionLines` met een JOIN naar
`Financial/GLAccounts` op `GLAccountCode` = `Code`, gefilterd op `t1.BalanceType = 'W'`
(resultatenrekening). Kies daarna de grootboeksoort die bij de vraag hoort:

| Vraag | Filter |
|---|---|
| Omzet | `t1.Type = 110` |
| Kosten | `t1.Type in (111, 120, 121, 122, 123, 125, 126)` |
| Marge (omzet plus kostprijs) | `t1.Type in (110, 111)` |

Filter je alleen op `BalanceType = 'W'` en laat je `Type` weg, dan tel je de hele
resultatenrekening bij elkaar op en presenteer je omzet en kosten door elkaar als één bedrag.

**Meerdere boekjaren.** Voeg dan ook `t0.Type != 310` toe. De jaarafsluiting boekt elke
W&V-rekening van een afgesloten jaar tegen zichzelf terug, waardoor dat jaar zonder dit
filter op ongeveer nul uitkomt.

Gebruik hiervoor NIET `SalesInvoices`: dat endpoint mist creditnota's en handmatige
boekingen, waardoor de omzet onjuist uitvalt.

Let op de naam: `Financial/TransactionLines` is de tabelnaam in `analyze_data`. Dezelfde regels
via `read_operation` vraag je op met service `Financialtransaction` en entity
`TransactionLines`; de service `Financial` bestaat daar niet.

Zonder analyse (Essentials, of analyse uit voor deze administratie): `Read/ProfitLossOverview`
voor omzet, kosten en resultaat van dit en vorig jaar (pre-berekend, altijd beschikbaar), en
`Financial/ReportingBalance` via `read_operation` per periode, gekoppeld aan `GLAccount.Type`,
voor de uitsplitsing per rekening.

## Winst en resultaat

`Read/ProfitLossOverview` geeft het resultaat van de lopende en de vorige periode en het
lopende en vorige jaar, pre-berekend en op elk abonnement. Vermeld "voorlopige cijfers" als de
periode nog open is.

## Ouderdomsanalyse

Gebruik `Read/AgingReceivablesList` voor een kant-en-klare ouderdomsanalyse per bucket, in
plaats van dit zelf te berekenen uit losse facturen. Het levert een rij per klant en maximaal
60 per pagina; voor de totalen per bucket is `Read/AgingOverview` altijd compleet.

## Balans en kolommenbalans

Gebruik `Financial/ReportingBalance` via `read_operation` voor het saldo per
grootboekrekening, gegroepeerd naar balanspost. Amount is de mutatie per periode: een saldo is
de som over alle periodes. Gebruik hiervoor niet `analyze_data` op ReportingBalance: de
analyse-kopie van die tabel kan verwerkte periodes dubbel tellen.

## analyze_data versus read_operation

Gebruik `analyze_data` zodra er meer dan circa 30 records geaggregeerd moeten worden
(bijvoorbeeld omzet over een heel jaar of over meerdere klanten). Voor kleinere, specifieke
opvragingen volstaat `read_operation`, dat maximaal 60 records per pagina teruggeeft (Bulk:
1000). Tel nooit zelf tientallen pagina's op als `analyze_data` beschikbaar is.

`read_operation` doet alleen GET. Aanmaken, wijzigen en verwijderen gaat via
`write_operation`, altijd in twee stappen: eerst zonder `confirmed` (je krijgt een preview met
ontbrekende velden en de administratie), en pas na akkoord van de gebruiker dezelfde aanroep met
`confirmed: true`. Afletteren gaat via `write_operation` met service `Financial`, entity
`MatchSets`, operation `POST`. De verouderde tool `execute_operation` niet gebruiken.

`analyze_data` en `list_available_tables` bestaan alleen op het Trial- en
Analytics-abonnement. Op het Essentials-abonnement val je terug op de rapportage-endpoints via
`read_operation`: `Read/ProfitLossOverview`, `Financial/ReportingBalance`,
`Bulk/Cashflow/Receivables` en `Bulk/Cashflow/Payments` (met select) en
`Read/AgingReceivablesList`.
