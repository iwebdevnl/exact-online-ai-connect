# Data ophalen en het datamodel vullen

Dit is het kookboek: elke query letterlijk, en het datamodel waarin de resultaten
landen. Werkwijze per query: aanroepen, resultaat **1:1** naar een bestand schrijven,
verdergaan. Nooit samenvatten, afronden of handmatig optellen; de controletotalen
(marginalen) bestaan om elke overnamefout te vangen en `validate_data.py` vergelijkt
ze hard.

Afspraken voor elke aanroep:

- Stuur `division` altijd expliciet mee, ook als je die eerder al gebruikte.
- Stuur bij elke `analyze_data` ook `"ignore_context": true` mee (naast `division` en
  `query`). De koppeling onthoudt een eerder opgezochte relatie en filtert een brede
  analyse daar anders stil op. Staat er `context_applied` in een antwoord, dan zijn de
  cijfers niet van de hele administratie: gooi het antwoord weg en vraag opnieuw op.
- Bij `analyze_data` staat de query in het veld `query`; hieronder staat alleen de
  inhoud van `query`. Een volledige aanroep ziet er zo uit:
  `{"division": <id>, "ignore_context": true, "query": { ...query hieronder... }}`.
- `<J-1>` is het vorige boekjaar, `<J>` het lopende boekjaar (of de jaren die de
  gebruiker koos). Gebruik nooit een vast jaartal uit dit bestand.
- `<EINDE>` is de eerste dag van de maand na de stand-datum (stand 15 juni wordt
  1 juli, als `JJJJ-MM-DD`). Het filter `Date < <EINDE>` staat in elke query op de
  boekingsregels en houdt vooruitgeboekte posten (spreiding van jaarfacturen,
  transitoria) buiten het dashboard: die staan in maanden die nog moeten komen en
  vertekenen anders het ankerpunt en de run-rate. Gebruik `<` en nooit `<=`: de
  datumkolom is tekst met een tijdstempel, waardoor `<=` de boekingen van de einddag
  zelf weglaat.
- Elk `analyze_data`-antwoord draagt `data_as_of.last_updated`. Alle antwoorden van één
  administratie horen hetzelfde tijdstip te dragen. Verschilt het, dan is er tussen je
  aanroepen gesynchroniseerd: haal de eerdere opnieuw op, anders sluiten matrix en
  controletotalen niet op elkaar aan.
- Kolomnamen komen in snake_case terug (`type`, `type_description`, `balance_type`,
  `gl_account_code`); de aliassen die je zelf opgeeft (`Mutatie`, `Maand`, `Totaal`)
  blijven ongewijzigd. Neem de rijen over zoals ze zijn.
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
koppeling ze teruggeeft (debiteuren dus negatief laten, en een post met het omgekeerde
teken, een creditnota of vooruitbetaling, ook zo laten: het buildscript telt die als
aftrek); open posten mogen ook met de veldnamen van de koppeling in het model
(`AccountName`, `AmountDC`, `DueDate`, `InvoiceDate`, `InvoiceNumber`, of de
snake_case-vorm uit `analyze_data`), de scripts zetten ze om en korten de datums in
tot `JJJJ-MM-DD`; `budget: null` als er geen budget is; `tech: []` als er geen openings- of jaarafsluitingsboekingen zijn;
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
              {"column": "t0.Type", "operator": "NOT IN", "values": [10, 310]},
              {"column": "Date", "operator": "<", "value": "<EINDE>"}],
  "orderBy": [{"column": "Maand", "direction": "ASC"}],
  "limit": 3000 }
```

Let op: **`grain: "month"`**, niet `part: "MONTH"`; `part` voegt januari van het ene
jaar en januari van het volgende samen. Resultaatrijen gaan 1:1 naar `matrix`. Verwacht
je meer dan ongeveer 2500 rijen (veel typen maal veel maanden)? Splits per boekjaar en
voeg de bestanden samen.

## 3. Technische boekingen apart (alleen als de diagnose ze toonde)

Zelfde query als de matrix (inclusief het datumfilter), maar met `{"column":
"t0.Type", "operator": "IN", "values": [10, 310]}`. Resultaat naar `tech`. De template houdt ze buiten de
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
Sommen op resultaatrekeningen komen hier als 0 of als afrondingsruis (bijvoorbeeld
`-1e-12`) terug; die tel je niet mee.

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
              {"column": "t0.Type", "operator": "NOT IN", "values": [10, 310]},
              {"column": "Date", "operator": "<", "value": "<EINDE>"}],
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
  "filters": {"Status": [20, 30, 40]} }
```

Idem voor crediteuren: entity `Cashflow/Payments` (heet in Exact "Payments"). `select`
is verplicht op deze endpoints. Een Bulk-endpoint levert tot 1000 posten per pagina;
staat `data_completeness.has_more` op `true`, volg dan `next_page.page_token` tot alles
binnen is. Debiteurenbedragen zijn negatief: zo laten. Naar `open.debiteuren` /
`open.crediteuren`; de velden mogen hun naam uit de koppeling houden.

Zijn het meer dan een paar duizend posten, haal ze dan in één keer op met
`analyze_data` op de tabel `Cashflow/Receivables` (resp. `Cashflow/Payments`), select
`AccountName, AmountDC, DueDate, InvoiceNumber, InvoiceDate, Status`, filter
`Status IN [20, 30, 40]`, limit 10000. Die tabel kan nog ontbreken terwijl de
boekingsregels er al zijn (`SYNC_IN_PROGRESS` op alleen deze tabel): blijf dan bij
`read_operation`. Kort de lijst nooit stilzwijgend in: de ouderdomsanalyse rekent op
volledigheid.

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
   `NOT IN [10, 310]` en het datumfilter), maar zonder maandgroepering: `groupBy: ["t1.Type"]`,
   aggregaties SUM en COUNT. Naar `controls.per_type_totals`.
2. **Per grootboekrekening (W)**: zelfde filters als stap 5, `groupBy:
   ["GLAccountCode"]`. Naar `controls.per_gl_totals_w`.
3. **Open posten**: aantal en som uit dezelfde bron als de lijst. De analyse-tabel
   loopt achter op Exact en kan posten bevatten die de REST-lijst niet toont; een
   lijst uit de ene bron sluit daarom zelden aan op een totaal uit de andere.

   - Lijst via `read_operation`: `receivables_count` (resp. `payables_count`) is
     `data_completeness.total_available` uit het antwoord (het totaal over alle
     pagina's). Laat `receivables_total` en `payables_total` weg; het script telt de
     som zelf. Een lege lijst geeft aantal 0.
   - Lijst via `analyze_data`: som en aantal aan de serverkant:

```json
{ "table": "Cashflow/Receivables",
  "aggregations": [{"function": "SUM", "column": "AmountDC", "alias": "Totaal"},
                   {"function": "COUNT", "column": "AmountDC", "alias": "Aantal"}],
  "filters": [{"column": "Status", "operator": "IN", "values": [20, 30, 40]}], "limit": 10 }
```

     Idem `Cashflow/Payments`. Naar `receivables_total/count`, `payables_total/count`.
     Zonder posten komt `Totaal` als `null` terug: dat is 0.
4. **Dubbel boekhouden aan de serverkant**: matrix-query met alleen de
   maandgroepering (`dateGroupBy` grain month, geen andere groupBy): elke maand moet op
   0 uitkomen. Wijkt een maand af, dan is de synchronisatie onvolledig: stop, meld het,
   en bouw niet. (`validate_data.py` herhaalt deze controle op de overgenomen data.)

## Grote administraties

- Matrix en grootboekdetail: splits per boekjaar bij meer dan 2500 rijen per query.
- Meer dan ongeveer 24 maanden gevraagd? Kan voor de matrix, maar overleg of het
  dashboard niet beter twee jaren met kwartaalweergave toont; alles blijft in het
  dashboard filterbaar.
- Bulk-endpoints leveren tot 1000 records per pagina en pagineren met `page_token`
  (niet `skip`).
- Grote resultaten kun je met `"export": true, "format": "json"` als bestand laten
  klaarzetten (de downloadlink is kort geldig). Dat werkt alleen als je
  code-omgeving internettoegang heeft; anders de query splitsen.
- De analyse-database kan tot 24 uur achterlopen op Exact ("tabel niet gevonden" of
  lege recente maanden): meld het en overleg; bouw geen dashboard op data waarvan je
  weet dat die achterloopt.
