# Data ophalen voor het dashboard

Elke aanroep krijgt `"division": <DIV>` en `"ignore_context": true`; zonder die twee kan het antwoord uit
een andere administratie komen of stil gefilterd zijn op een eerder opgezochte relatie. `<Y0>` is het jaar
van het tijdvak min 1. Exports vraag je met `"export": true, "format": "json"` en haal je op met
`curl -sL -o data/<prefix>_<naam>.json "<download_url>"` (de link is 30 minuten geldig). Het bestand is
JSON Lines met snake_case-sleutels (`gl_account_code`, `vat_type`, `amount_dc`, `created`), precies zoals
`analyse.py` ze leest. Komt er `EXPORT_EMPTY` terug, bewaar dan een leeg bestand: leeg is een uitkomst,
een ontbrekend bestand betekent "niet opgehaald".

**Bovengrens van 10.000 rijen.** `analyze_data` levert per aanroep hooguit 10.000 rijen en meldt niet dat
er meer waren, ook niet bij een export. Kijk naar `row_count_estimate` in het antwoord: is dat 10.000,
splits dan de query (per boekjaar, daarna per halfjaar of per periode) en bewaar de delen als
`<prefix>_lines-1.json`, `<prefix>_lines-2.json`, enzovoort. `analyse.py` voegt de delen samen, ontdubbelt
op `id` en weigert een deel van precies 10.000 rijen.

## Q0: zijn er btw-regels (geen export)
```json
{"table":"Financial/TransactionLines","groupBy":["FinancialYear","FinancialPeriod","VATType"],
 "aggregations":[{"function":"COUNT","column":"ID","alias":"n"},{"function":"SUM","column":"AmountDC","alias":"amt"}],
 "filters":[{"column":"FinancialYear","operator":">=","value":<Y0>}],"limit":10000}
```
Bewaar dit antwoord: het is de controle achteraf (zie Verificatie). `VATType`: `V` grondslag verkoop, `A`
btw verkoop, `X` en `Z` hetzelfde voor creditnota's, `I` grondslag inkoop, `O` voorbelasting, `P` verlegde
btw die je afdraagt, `S` geen btw. Staan er alleen `S`-regels, dan is er geen aangifte op te bouwen.

## lines (export, verplicht)
```json
{"table":"Financial/TransactionLines",
 "select":["ID","EntryID","EntryNumber","Date","FinancialYear","FinancialPeriod","GLAccount","GLAccountCode","GLAccountDescription",
           "AmountDC","AmountVATBaseFC","AmountVATFC","VATCode","VATCodeDescription","VATType","VATPercentage","Description",
           "Account","AccountCode","AccountName","JournalCode","JournalDescription","Type","InvoiceNumber","Created"],
 "filters":[{"column":"FinancialYear","operator":">=","value":<Y0>}],"limit":10000}
```
Geen bovengrens op het jaar: regels in latere periodes (vooruitgeboekte facturen, leaseschema's) zijn nodig
om het saldo einde tijdvak uit `gl_total` terug te rekenen, en om de afdracht na het tijdvak te vinden.
Splitsen doe je met een extra filter `FinancialYear = <jaar>` per deel, plus een laatste deel
`FinancialYear > <tijdvakjaar>`.

## glaccounts (export, verplicht)
```json
{"table":"Financial/GLAccounts","select":["ID","Code","Description","Type","BalanceType","BalanceSide","VATCode"],"limit":10000}
```

## vatcodes (export, verplicht)
```json
{"table":"Vat/VATCodes","select":["Code","Description","Percentage","Type","Charged","EUSalesListing","GLToPayCode","GLToClaimCode","OssCountry","IsBlocked"],"limit":10000}
```

## accounts (export)
```json
{"table":"Crm/Accounts","select":["ID","Code","Name","Country","VATNumber","Status","IsSales","IsSupplier","City"],"limit":10000}
```
Ontbreekt dit bestand, dan geven de controles ICP, VIES, verlegd en afstandsverkopen "niet beoordeeld".
Meer dan 10.000 relaties: splits op `IsSales` en `IsSupplier`, of op `Country`.

## gl_total (export)
```json
{"table":"Financial/TransactionLines","groupBy":["GLAccountCode"],
 "aggregations":[{"function":"SUM","column":"AmountDC","alias":"amt"},{"function":"COUNT","column":"ID","alias":"n"}],"limit":10000}
```
Zonder jaarfilter: dit is het saldo over alle jaren. Zet hier geen filter op boekingstype; de btw-rekeningen
zijn balansrekeningen en de jaarafsluiting (type 310) raakt ze niet. Ontbreekt het bestand, dan geeft de
controle "BTW-saldi" "niet beoordeeld".

## vies (company_verify_vat, een voor een, optioneel)
Voor elk btw-nummer: `company_verify_vat(vat_number, company_name)`. Schrijf per nummer een regel in
`data/<prefix>_vies.json`:
```json
{"vat_number":"<nummer>","account_name":"<naam>","valid":true,"registered_name":"<naam bij VIES>","registered_address":"<adres>","checked_at":"<JJJJ-MM-DD>","error":null}
```
VIES staat per lidstaat een aanvraag tegelijk toe (`RATE_LIMITED`, `MS_MAX_CONCURRENT_REQ`): roep na elkaar
aan, wacht bij een weigering 20 tot 60 seconden en probeer opnieuw. Mislukt het, vul dan `error` en laat
`valid` op `null`; verzin geen uitkomst. Welke nummers: de afnemers in rubriek 3b en de buitenlandse
leveranciers eerst, daarna de overige relaties met boekingen in de geladen tijdvakken. Er geldt een
dagtegoed; vraag bij meer dan enkele tientallen nummers eerst of de gebruiker dat wil.

## division (read_operation, optioneel)
Service `Hrm`, entity `Divisions`, filters `{"Code": <DIV>}`, select `Code,Description,Country,VATNumber,Currency`.
Schrijf `data/<prefix>_division.json` als een object `{"code","description","country","vat_number","currency"}`.

## Verificatie tegen Exact
1. **5a en 5b**: tel uit het Q0-antwoord over de periodes van het tijdvak op: `A` + `Z` + `P` (maal -1)
   is rubriek 5a, `O` is rubriek 5b. Dat hoort op de cent gelijk te zijn aan wat `analyse.py` print.
2. **Grootboek**: haal met `read_operation` service `Financial`, entity `ReportingBalance` op, filters
   `{"ReportingYear": <jaar>, "GLAccountCode": ["<btw-rekeningen>"]}`, select
   `GLAccountCode,ReportingPeriod,Amount`. De som per rekening over de periodes van het tijdvak hoort
   gelijk te zijn aan "Mutatie tijdvak" in de controle Aansluiting. ReportingBalance komt rechtstreeks uit
   Exact en is actueel; een verschil is meestal een boeking na de laatste synchronisatie van de analyse.
3. **Het BTW-aangifteoverzicht in Exact** blijft de eindcontrole: de rubriekindeling leidt het dashboard af
   uit de eigenschappen van de btw-code, Exact uit de inrichting van de aangifte.

## Vorm van dashboard_data.json (kern)
```
{ generated, generated_label, mode: "Q"|"M",
  tijdvakken: [{key, label, year, nr, periods, start, end, deadline, months}], default_key,
  admins: [{ name, division, base_url, missing, sources, vat_number, n_lines_total,
             codes: [{code, desc, pct, verkoop, inkoop, charged, listing}],
             tijdvakken: { "<key>": { kpi: {r5a, r5b, r5c, r3b, omzet_belast, n_lines, n_vat_lines, deadline, days_left, n_err, n_warn, n_ok, n_na, n_man},
                                      checks: [{id, cat, status, title, detail, advice, rows, ...}] } } }] }
```
Grootboekverwijzing `{code, desc, id, pfrom, pto, year}`; relatie `{id, name, country, vat}`; regel
(`_row`) `{date, created, entry, journal, journal_desc, gl, amount, code, code_desc, vt, rubriek, desc, rel, type, period}`.
