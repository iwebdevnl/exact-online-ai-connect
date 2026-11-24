---
name: resultatenrekening-analyse
description: >
  Deze skill moet gebruikt worden wanneer om een formele resultatenrekening uit Exact Online
  wordt gevraagd. Classificatie gebeurt op GLAccount.Type en niet op rekeningnummers, en de
  structuur volgt het categorale model van BW2 Titel 9. Triggers: 'resultatenrekening',
  'winst- en verliesrekening', 'W&V', 'P&L', 'profit and loss', 'income statement',
  'exploitatieoverzicht', 'maandresultaat', 'kwartaalresultaat', 'jaarresultaat',
  'resultatenrekening maken', 'BW2 Titel 9', 'jaarrekening model', 'RGS'. Voor KPI's, omzet per
  klant of een managementrapport is management-informatie bedoeld; voor de afsluitchecklist
  maandafsluiting.
---

# Resultatenrekening Analyse

Genereer een volledige, correcte resultatenrekening vanuit Exact Online. Classificatie is
volledig gebaseerd op het `Type` veld van de GLAccounts API, NIET op rekeningnummerreeksen.

Classificeren op nummerbereik (4xxx = kosten, 8xxx = omzet) is onbetrouwbaar: administraties
zijn vrij in hun rekeningschema, en 9xxx-rekeningen (koersverschillen, rente, belasting)
worden dan gemist. Het `Type` veld sluit exact aan bij de posten van een categorale
resultatenrekening.

## Rapportagestructuur en Type-mapping

Volgorde conform BW2 Titel 9 (Besluit modellen jaarrekening, Model I). De volgorde staat
vast, uitsplitsen mag.

| Type | Beschrijving (API) | Rapportagesectie |
|------|-----------------------------------------|---------------------------|
| 110 | Revenue | 1. Netto-omzet |
| 111 | Cost of goods | 2. Kostprijs van de omzet |
| 125 | Employee costs | 3. Personeelskosten |
| 122 | Depreciation costs | 4. Afschrijvingen |
| 120 | Other costs | 5. Overige bedrijfskosten |
| 121 | Sales, general administrative expenses | 5. Overige bedrijfskosten |
| 123 | Research and development | 5. Overige bedrijfskosten |
| 126 | Employment costs | 5. Overige bedrijfskosten |
| 160 | Interest income | 6. Financiële baten en lasten |
| 130 | Exceptional costs | 7. Buitengewone baten en lasten |
| 140 | Exceptional income | 7. Buitengewone baten en lasten |
| 150 | Income taxes | 8. Belastingen |
| 90 | General | 9. Overig |

Type 120 (Other costs) is gewone bedrijfsvoering: betalings- en koersverschillen, kortingen en
overige kosten. Het hoort dus bij de overige bedrijfskosten, niet bij buitengewoon. Type 126 heet
in de API "Employment costs", maar bevat in het standaardschema huisvesting, kantoor, vervoer en
verkoopkosten; de lonen staan op Type 125.

Tussentellingen tussen de secties: Bruto-marge (na 2), Bedrijfsresultaat (na 5), Resultaat
voor belastingen (na 7), Nettoresultaat (na 9). De exacte formules staan in
`references/bw2-model.md`.

## Sign conventions

Gebruik de `BalanceSide` van de GLAccount om te bepalen of een bedrag geflipt moet worden:
`"C"` (credit) betekent flippen naar positief voor weergave, `"D"` (debit) blijft ongewijzigd.

- Type 110 (omzet): negatief in Exact (credit), flip voor weergave.
- Type 111, 120, 121, 122, 123, 125, 126, 130, 150 (kosten): positief (debit), toon als kosten.
  Een creditbedrag in zo'n sectie (bijvoorbeeld een doorbelasting of ontvangen korting) blijft
  negatief staan en verlaagt de kosten.
- Type 140 (buitengewone baten): negatief (credit), flip.
- Type 160 (financieel) en Type 90 (general): bevatten zowel baten als lasten, bepaal per
  rekening op `BalanceSide`. Het sectietotaal is baten min lasten en moet gelijk zijn aan min de
  som van `Amount` over de sectie; gebruik dat als controle.

## Stap 0: administratie kiezen

Roep `get_started` aan. Heeft de gebruiker meer dan één administratie, laat hem dan kiezen
(`get_divisions` of `list_administrations`). Stuur daarna bij elke `read_operation` en
`analyze_data` het administratienummer expliciet mee in `division` (een getal), ook als je het
eerder al gebruikte: de server kan niet zien uit welk gesprek een aanroep komt.

## Stap 1: bepaal de scope

Vraag, of leid af uit de context: welk boekjaar (standaard het huidige), welke periodes
(standaard alle beschikbare) en of de gebruiker wil vergelijken met vorig jaar.

## Stap 2: haal de GLAccounts-classificatie op

Dit is verplicht en gaat vooraf aan alles. Zonder de Type-informatie kun je de rekeningen
niet indelen.

Met `read_operation`:

```json
{
  "service": "Financial",
  "entity": "GLAccounts",
  "division": {division},
  "filters": { "BalanceType": "W" },
  "select": "Code,Description,Type,TypeDescription,BalanceSide",
  "top": 60
}
```

Pagineer tot je alle W&V-rekeningen hebt (`skip: 0`, `skip: 60`, `skip: 120`, stop zodra het
aantal records kleiner is dan `top`). Bewaar als lookup: `Code` naar
`{Type, TypeDescription, BalanceSide}`.

Optioneel: verrijk met RGS-subcategorieën voor een fijnmazigere uitsplitsing binnen een
sectie. Zie `references/rgs-classificatie.md`.

## Stap 3: haal de saldi op via read_operation

Dit is de normale route, en hij werkt op elk abonnement. Gebruik voor ReportingBalance altijd
`read_operation`: de analyse-kopie van die tabel kan verwerkte periodes dubbel tellen, het
REST-endpoint zelf klopt.

Met `read_operation`:

```json
{
  "service": "Financial",
  "entity": "ReportingBalance",
  "division": {division},
  "filters": {
    "ReportingYear": <jaar>,
    "ReportingPeriod": <periode>,
    "BalanceType": "W"
  },
  "select": "ID,GLAccountCode,GLAccountDescription,ReportingPeriod,Amount,BalanceType",
  "top": 60
}
```

**Kritieke regels:**

1. **Pagineer volledig.** `read_operation` geeft maximaal 60 records per call. ReportingBalance
   geeft per rekening meerdere records per periode (een per boekingssoort), in een actieve
   administratie al snel meer dan 120 per periode. Hoog `skip` op met 60 en stop zodra het
   aantal records kleiner is dan `top`.
2. **Herhaal per periode.** Doe dit voor elke maand in scope.
3. **Aggregeer per GLAccountCode plus ReportingPeriod.** Eén rekening kan meerdere records per
   periode hebben (meerdere dagboeken, kostenplaatsen).
4. Voor cumulatief YTD: laat `ReportingPeriod` weg uit het filter.

Vul `<jaar>` en `<periode>` in met de scope uit stap 1; gebruik geen vast jaartal.

## Stap 4 (optioneel): analyze_data als versneller

Alleen op Trial of Analytics, en als analyse voor deze administratie aanstaat. Gebruik dan niet
de analyse-tabel `Financial/ReportingBalance` (die kan verwerkte periodes dubbel tellen), maar de
boekingsregels zelf, gegroepeerd per rekening en periode:

```json
{
  "division": {division},
  "query": {
    "table": "Financial/TransactionLines",
    "joins": [{
      "table": "Financial/GLAccounts", "type": "INNER",
      "on": { "leftColumn": "GLAccountCode", "rightColumn": "Code" }
    }],
    "select": ["GLAccountCode", "GLAccountDescription", "FinancialPeriod"],
    "aggregations": [{ "function": "SUM", "column": "AmountDC", "alias": "Bedrag" }],
    "groupBy": ["GLAccountCode", "GLAccountDescription", "FinancialPeriod"],
    "filters": [
      { "column": "FinancialYear", "operator": "=", "value": <jaar> },
      { "column": "t1.BalanceType", "operator": "=", "value": "W" },
      { "column": "t0.Type", "operator": "!=", "value": 310 }
    ],
    "orderBy": [
      { "column": "GLAccountCode", "direction": "ASC" },
      { "column": "FinancialPeriod", "direction": "ASC" }
    ],
    "limit": 10000
  }
}
```

Stuur `"ignore_context": true` mee naast `division` en `query`: de koppeling onthoudt een eerder
opgezochte relatie en filtert een brede analyse daar anders stil op (`context_applied` in het
antwoord). Het antwoord geeft de kolommen als `gl_account_code`, `gl_account_description` en
`financial_period` terug, naast je alias `Bedrag`.

`t0.Type != 310` sluit de jaarafsluitingsboeking uit; zonder dat filter komt een afgesloten
boekjaar op ongeveer nul uit. Slaagt dit, dan heb je het hele jaar in één call en kun je Stap 3
overslaan. Controleer met `list_available_tables` dat TransactionLines niet op `syncing` staat;
anders ga je door met Stap 3.

## Stap 5: classificeer en structureer

Koppel elke `GLAccountCode` aan het Type uit de lookup van Stap 2 en plaats de rekening in de
bijbehorende sectie uit de tabel bovenaan. Onbekende of ontbrekende Types gaan naar sectie 9
(Overig), met een waarschuwing in de uitvoer.

Staat een wezenlijk deel van het resultaat op Type 90 (General), dan zijn de resultaatrekeningen
in die administratie nooit ingedeeld: de netto-omzet komt dan op nul en bijna alles belandt in
Overig. Lever zo'n overzicht niet zonder uitleg op. Toon de Type 90-rekeningen met omschrijving
en bedrag, stel per rekening een sectie voor (op de RGS-code als die er is, zie
`references/rgs-classificatie.md`, anders op de omschrijving) en laat de gebruiker die indeling
bevestigen voordat je de resultatenrekening opbouwt. Noem in de uitvoer dat de indeling van deze
rekeningen een voorstel is.

Pas per sectie de sign convention toe. Voor secties 6, 7 en 9 geldt de per-rekening-regel op
`BalanceSide`, de overige secties hebben een vast teken.

Binnen Overige bedrijfskosten (Type 120, 121, 123, 126) is een subsectie-indeling gewenst. Met
RGS-mapping komen die subsecties uit de ClassificationDescription, zonder RGS gebruik je de
`TypeDescription` uit de API als label. Zie `references/rgs-classificatie.md`.

## Stap 6: bereken de tussentellingen

Zie `references/bw2-model.md` voor de vijf verplichte tussentellingen. Bevat een sectie geen
data, sla die sectie en de bijbehorende tussentelling over.

## Stap 7: lever de rapportage

Beschikt de omgeving over een spreadsheet- of xlsx-vaardigheid, lever dan een Excel-bestand
met twee tabbladen ("Per Grootboekrekening" en "Samenvatting"). Ontbreekt die vaardigheid,
lever de resultatenrekening dan als tabel in het antwoord met dezelfde secties, subtotalen en
tussentellingen, en meld dat een Excel-export in deze omgeving niet beschikbaar is.

Ga nooit uit van een vast bestandspad voor een xlsx-vaardigheid. De volledige opmaakspecificatie
staat in `references/excel-opmaak.md`.

## Stap 8: validatie

1. **Type-check:** elke rekening heeft een bekend Type uit GLAccounts. Log onbekende Types.
2. **Sign-check:** omzet (Type 110) is negatief in de brondata, kosten positief.
3. **Balans-check:** nettoresultaat is de som van alle W&V-bedragen met het juiste teken.
4. **YTD-check:** per rekening moet de som van de maandkolommen gelijk zijn aan de YTD-kolom.
5. **Vergelijk met Exact:** `Read/ProfitLossOverview` (select
   `CurrentYear,CurrentPeriod,RevenueCurrentYear,CostsCurrentYear,ResultCurrentYear`) geeft
   Exact's eigen omzet, kosten en resultaat voor het lopende jaar; het nettoresultaat moet
   daarop aansluiten. Dat cijfer telt het hele boekjaar, ook posten die al in latere periodes
   zijn vooruitgeboekt: vergelijk dus met de som over alle periodes, niet met de stand tot en
   met de huidige periode. Komt de analyse uit stap 4 een klein bedrag lager uit, dan is er
   sinds de laatste synchronisatie geboekt (`data_as_of` in het antwoord). Levert de gebruiker een export aan, vergelijk dan regel voor regel.

## Veelvoorkomende valkuilen

1. **Classificeren op rekeningnummer in plaats van GLAccount.Type.** Rekeningnummers zijn niet
   gestandaardiseerd tussen administraties.
2. **De GLAccounts-lookup overslaan.** Zonder Stap 2 is correcte sectie-indeling onmogelijk.
3. **Niet alle pagina's ophalen.** `read_operation` stopt bij 60 records, ook als er meer zijn.
4. **Dubbele records niet aggregeren.** Aggregeer per GLAccountCode plus ReportingPeriod.
5. **Sign convention vergeten.** Gebruik `BalanceSide`, geen aanname op basis van het nummer.
6. **Structuur niet conform BW2.** Volgorde en tussentellingen liggen vast: Omzet, Kostprijs,
   Bruto-marge, Bedrijfskosten, Bedrijfsresultaat, Financieel, Buitengewoon, Belasting,
   Resultaat.

## Verdieping

| Onderwerp | Bestand |
|---|---|
| BW2 Titel 9-model en de tussentellingsformules | `references/bw2-model.md` |
| RGS-subcategorieën via GLAccountClassificationMappings | `references/rgs-classificatie.md` |
| Excel-opbouw, opmaak en de fallback zonder xlsx | `references/excel-opmaak.md` |
