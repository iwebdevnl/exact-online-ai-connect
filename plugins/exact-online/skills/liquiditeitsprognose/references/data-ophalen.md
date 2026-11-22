# Data ophalen en het datamodel vullen

Dit is het kookboek: elke query letterlijk, en het datamodel waarin de resultaten
landen. Werkwijze per query: aanroepen, resultaat **1:1** naar een bestand schrijven,
verdergaan. Nooit samenvatten, afronden of handmatig optellen; de controletotalen
(marginalen) bestaan om elke overnamefout te vangen en `validate_data.py` vergelijkt
ze hard.

Afspraken voor elke aanroep:

- Stuur `division` altijd expliciet mee, ook als je die eerder al gebruikte.
- Bij `analyze_data` staat de query in het veld `query`; hieronder staat alleen de
  inhoud van `query`. Een volledige aanroep ziet er zo uit:
  `{"division": <id>, "query": { ...query hieronder... }}`.
- `<J-1>` is het vorige boekjaar, `<J>` het lopende boekjaar (of de jaren die de
  gebruiker koos). Gebruik nooit een vast jaartal uit dit bestand.
- Gebruik alleen cijfers uit antwoorden met `success: true`. Faalt een aanroep, meld
  dan welk onderdeel ontbreekt en bouw niet.
- Meldt `analyze_data` dat analyse voor deze administratie uitstaat of dat het
  abonnement geen analyse heeft: stop met dit kookboek en volg
  `references/terugval-zonder-analyse.md`.

## Het datamodel (invoer voor build_dashboard.py)

```json
{
  "meta": {
    "stand": "2026-06-15",
    "stand_label": "15 juni 2026",
    "valuta": "EUR"
  },
  "divisions": [
    {
      "id": 1234567, "code": "234", "name": "Voorbeeld B.V.",
      "beginsaldo": 0.0,
      "matrix":  [ {"type": 110, "type_description": "Revenue", "balance_type": "W", "Mutatie": -118000.0, "Maand": "2025-08-01"} ],
      "tech":    [ {"type": 12,  "type_description": "Bank",    "balance_type": "B", "Mutatie": 50000.0,   "Maand": "2025-01-01"} ],
      "gl":      [ {"type": 110, "description": "Omzet hoog",   "balance_type": "W", "Mutatie": -51920.0,  "Maand": "2025-08-01", "gl_account_code": "8000"} ],
      "open": {
        "debiteuren":  [ {"naam": "Klant B.V.", "bedrag": -3800.0, "vervaldatum": "2026-10-23", "factuurdatum": "2026-08-10", "factuurnr": 26700246} ],
        "crediteuren": [ {"naam": "Leverancier B.V.", "bedrag": 2400.0, "vervaldatum": "2026-09-04", "factuurdatum": "2026-08-05", "factuurnr": 26600083} ]
      },
      "budget": {
        "scenario": "Budget 2026",
        "per_maand": [ {"maand": "2026-01", "omzet": 40000.0, "kosten": 30500.0} ]
      },
      "controls": {
        "per_type_totals": {"12": 833716.97, "110": -1702608.04},
        "per_gl_totals_w": {"8000": -1198434.93},
        "receivables_total": -184569.73, "receivables_count": 41,
        "payables_total": 98764.0, "payables_count": 18
      }
    }
  ]
}
```

De waarden hierboven zijn fictief en tonen alleen de vorm. De grootboekcode in `gl` is
een label voor de weergave; de classificatie loopt altijd via `type`.

Afspraken: `Maand` altijd als `JJJJ-MM-01`; `Mutatie` en `bedrag` exact zoals de
koppeling ze teruggeeft (debiteuren dus negatief laten); `budget: null` als er geen
budget is; `tech: []` als er geen openings- of jaarafsluitingsboekingen zijn;
`beginsaldo` is verplicht (0.0 mag, weglaten niet). Meerdere administraties betekent
meerdere objecten in `divisions`; het administratiefilter in het dashboard komt daar
vanzelf uit.

## 1. Diagnose vooraf: welke boekingstypen komen voor

```json
{ "table": "Financial/TransactionLines",
  "aggregations": [{"function": "SUM", "column": "AmountDC", "alias": "Totaal"},
                   {"function": "COUNT", "column": "AmountDC", "alias": "Regels"}],
  "groupBy": ["Type"],
  "filters": [{"column": "FinancialYear", "operator": "IN", "values": [<J-1>, <J>]}],
  "limit": 100 }
```

`Type` is hier het **boekingstype** (t0), niet het rekeningtype. Elk type hoort naar
ongeveer 0 te sommeren (elke boeking is in evenwicht). Zie je type 10 (openingsbalans)
of 310 (jaarafsluiting), dan bestaan er technische boekingen: die horen in `tech`, niet
in `matrix`. Andere typen (20/21 verkoop, 30/31 inkoop, 40 bank, 90 memoriaal, ...)
zijn gewone boekingen. Het aantal regels per jaar zegt je ook of de vervolgqueries
binnen de limiet blijven.

## 2. De bewegingsmatrix (kern), zonder technische boekingen

```json
{ "table": "Financial/TransactionLines",
  "joins": [{"table": "Financial/GLAccounts", "type": "INNER",
             "on": {"leftColumn": "GLAccountCode", "rightColumn": "Code"},
             "select": ["Type", "TypeDescription", "BalanceType"]}],
  "aggregations": [{"function": "SUM", "column": "AmountDC", "alias": "Mutatie"}],
  "groupBy": ["t1.Type", "t1.TypeDescription", "t1.BalanceType"],
  "dateGroupBy": [{"column": "Date", "grain": "month", "alias": "Maand"}],
  "filters": [{"column": "FinancialYear", "operator": "IN", "values": [<J-1>, <J>]},
              {"column": "t0.Type", "operator": "NOT IN", "values": [10, 310]}],
  "orderBy": [{"column": "Maand", "direction": "ASC"}],
  "limit": 3000 }
```

Let op: **`grain: "month"`**, niet `part: "MONTH"`; `part` voegt januari van het ene
jaar en januari van het volgende samen. Resultaatrijen gaan 1:1 naar `matrix`. Verwacht
je meer dan ongeveer 2500 rijen (veel typen maal veel maanden)? Splits per boekjaar en
voeg de bestanden samen.

## 3. Technische boekingen apart (alleen als de diagnose ze toonde)

Zelfde query als de matrix, maar met `{"column": "t0.Type", "operator": "IN",
"values": [10, 310]}`. Resultaat naar `tech`. De template houdt ze buiten de
kasstroomactiviteiten maar telt ze mee in het saldoverloop, met een eigen regel in
waterval en kasstroomoverzicht.

## 4. Beginsaldo (liquide middelen vóór de periode)

```json
{ "table": "Financial/TransactionLines",
  "joins": [{"table": "Financial/GLAccounts", "type": "INNER",
             "on": {"leftColumn": "GLAccountCode", "rightColumn": "Code"}, "select": ["Type"]}],
  "aggregations": [{"function": "SUM", "column": "AmountDC", "alias": "Saldo"}],
  "groupBy": ["t1.Type"],
  "filters": [{"column": "FinancialYear", "operator": "<", "value": <J-1>}],
  "limit": 100 }
```

`beginsaldo` is de som van de rijen met type 10, 12, 14 of 16 (inclusief eventuele
openingsbalansboekingen van vóór de periode; die zitten hier gewoon in). Geen rijen
terug betekent beginsaldo 0.0; benoem dat in de oplevering ("eerste boeking in ...").
Filter niet met `IN` op de joinkolom (`t1.Type`): dat geeft soms een cast-fout;
groepeer op type en selecteer daarna in code.

## 5. Grootboekdetail W&V (omzet- en kostenopbouw)

```json
{ "table": "Financial/TransactionLines",
  "joins": [{"table": "Financial/GLAccounts", "type": "INNER",
             "on": {"leftColumn": "GLAccountCode", "rightColumn": "Code"},
             "select": ["Type", "Description", "BalanceType"]}],
  "aggregations": [{"function": "SUM", "column": "AmountDC", "alias": "Mutatie"}],
  "groupBy": ["GLAccountCode", "t1.Description", "t1.Type", "t1.BalanceType"],
  "dateGroupBy": [{"column": "Date", "grain": "month", "alias": "Maand"}],
  "filters": [{"column": "FinancialYear", "operator": "IN", "values": [<J-1>, <J>]},
              {"column": "t1.BalanceType", "operator": "=", "value": "W"},
              {"column": "t0.Type", "operator": "NOT IN", "values": [10, 310]}],
  "orderBy": [{"column": "Maand", "direction": "ASC"}],
  "limit": 3000 }
```

Naar `gl`, met veldnamen `gl_account_code` en `description` zoals het datamodel ze
verwacht. Deze set moet per type per maand exact aansluiten op de W-regels van de
matrix; `validate_data.py` controleert dat.

## 6. Openstaande posten (subadministratie)

```json
read_operation: { "division": <id>, "service": "Bulk", "entity": "Cashflow/Receivables",
  "select": "AccountName,AmountDC,DueDate,InvoiceNumber,InvoiceDate,Status",
  "filters": {"Status": [20, 30]} }
```

Idem voor crediteuren: entity `Cashflow/Payments` (heet in Exact "Payments"). `select`
is verplicht op deze endpoints. Volg `next_page.page_token` tot alles binnen is (60 per
pagina). Debiteurenbedragen zijn negatief: zo laten. Naar `open.debiteuren` /
`open.crediteuren` met de veldnamen uit het datamodel.

Zijn het meer dan een paar honderd posten, haal ze dan in één keer op met
`analyze_data` op de tabel `Cashflow/Receivables` (resp. `Cashflow/Payments`), select
`AccountName, AmountDC, DueDate, InvoiceNumber, InvoiceDate, Status`, filter
`Status IN [20, 30]`, limit 10000. Kort de lijst nooit stilzwijgend in: de
ouderdomsanalyse rekent op volledigheid.

## 7. Budgetten

```json
read_operation: { "division": <id>, "service": "Budget", "entity": "Budgets",
  "select": "AmountDC,BudgetScenarioCode,BudgetScenarioDescription,GLAccountCode,ReportingPeriod,ReportingYear",
  "filters": {"ReportingYear": [<J-1>, <J>]} }
```

- Leeg: `budget: null`; het dashboard toont zelf een nette lege staat. Het endpoint
  is alleen-lezen: budgetten maak je niet via de koppeling aan.
- Gevuld: koppel elke `GLAccountCode` aan zijn rekeningtype. De typen zitten al in je
  grootboekdetail (stap 5); voor codes die daar niet in staan haal je ze op met
  `read_operation` op service `Financial`, entity `GLAccounts` (select
  `Code,Description,Type,BalanceType`).
- Aggregeer per maand: `omzet` uit type-110-rekeningen, `kosten` uit de overige
  W-typen. Budgetbedragen volgen normaal het boekhoudkundige teken (omzet credit,
  dus negatief): dan is omzet = -som en kosten = +som. Controleer het teken door één
  maand naast de realisatie te leggen; staan de omzetbudgetten positief in Exact,
  neem ze dan zonder minteken.
- Meerdere scenario's (`BudgetScenarioCode`)? Vraag de gebruiker welk scenario, of
  kies het meest recente en benoem die keuze. Eén scenario per dashboard.
- `ReportingPeriod` is normaal de maand (1 tot en met 12). Heeft de administratie 13
  periodes (vierwekenadministratie), meld dat dan: periode is geen maand, en overleg
  voordat je budget toont.

## 8. Controletotalen (verplicht, voor `controls`)

1. **Per rekeningtype**: zelfde joins en filters als de matrix (inclusief
   `NOT IN [10, 310]`), maar zonder maandgroepering: `groupBy: ["t1.Type"]`,
   aggregaties SUM en COUNT. Naar `controls.per_type_totals`.
2. **Per grootboekrekening (W)**: zelfde filters als stap 5, `groupBy:
   ["GLAccountCode"]`. Naar `controls.per_gl_totals_w`.
3. **Open posten**: som en aantal aan de serverkant:

```json
{ "table": "Cashflow/Receivables",
  "aggregations": [{"function": "SUM", "column": "AmountDC", "alias": "Totaal"},
                   {"function": "COUNT", "column": "AmountDC", "alias": "Aantal"}],
  "filters": [{"column": "Status", "operator": "IN", "values": [20, 30]}], "limit": 10 }
```

   Idem `Cashflow/Payments`. Naar `receivables_total/count`, `payables_total/count`.
   Kwamen de posten via `read_operation` (actueel) en het totaal via `analyze_data`
   (gesynchroniseerd, kan achterlopen), dan kan een klein verschil op een
   synchronisatiemoment wijzen. Haal dan lijst en totaal uit dezelfde bron.
4. **Dubbel boekhouden aan de serverkant**: matrix-query met alleen de
   maandgroepering (`dateGroupBy` grain month, geen andere groupBy): elke maand moet op
   0 uitkomen. Wijkt een maand af, dan is de synchronisatie onvolledig: stop, meld het,
   en bouw niet. (`validate_data.py` herhaalt deze controle op de overgenomen data.)

## Grote administraties

- Matrix en grootboekdetail: splits per boekjaar bij meer dan 2500 rijen per query.
- Meer dan ongeveer 24 maanden gevraagd? Kan voor de matrix, maar overleg of het
  dashboard niet beter twee jaren met kwartaalweergave toont; alles blijft in het
  dashboard filterbaar.
- Bulk-endpoints pagineren met `page_token` (niet `skip`).
- Grote resultaten kun je met `"export": true, "format": "json"` als bestand laten
  klaarzetten (de downloadlink is kort geldig). Dat werkt alleen als je
  code-omgeving internettoegang heeft; anders de query splitsen.
- De analyse-database kan tot 24 uur achterlopen op Exact ("tabel niet gevonden" of
  lege recente maanden): meld het en overleg; bouw geen dashboard op data waarvan je
  weet dat die achterloopt.
