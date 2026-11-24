---
name: cashflow-analyse
description: >
  Deze skill moet gebruikt worden wanneer de gebruiker een kasstroomoverzicht of cashflow-analyse
  uit Exact Online wil, volgens de directe en de indirecte methode, met werkkapitaal-KPI's
  (DSO, DPO, DIO, kasconversiecyclus), vrije kasstroom en een beknopte vooruitblik, uitgeleverd
  als Excel-werkmap. Kijkt terug over afgelopen periodes. Triggers: 'cashflow-analyse',
  'kasstroomoverzicht', 'directe methode', 'indirecte methode', 'operationele kasstroom',
  'vrije kasstroom', 'waar ging ons geld heen', 'kasstroom in Excel'. Niet voor een
  vooruitkijkende liquiditeitsprognose of een cashflow-dashboard (skill liquiditeitsprognose),
  en niet voor een betaalvoorstel (skill betaalvoorstel).
---

# Cashflow-analyse, generiek kasstroomoverzicht (directe + indirecte methode)

Deze skill bouwt een volledig kasstroomoverzicht en cashflow-analyse uit een Exact Online-
administratie. Hij werkt in **elke** administratie omdat hij classificeert op **rekeningtype**,
niet op grootboeknummers of -namen.

## Waarom dit generiek is (lees dit eerst)

Grootboeknummers en -namen verschillen per administratie: 8000 is niet altijd omzet, 4200 is
niet altijd afschrijving. Wat wél in elke Exact Online-administratie identiek is, is het veld
`Type` op de grootboekrekening, een vaste, platform-brede classificatie (bijvoorbeeld 12 = Bank,
20 = Debiteuren, 30 = Vaste activa, 110 = Omzet). **Classificeer altijd op `Type`, nooit op
nummer of omschrijving.** Zo blijft de analyse correct, ongeacht het rekeningschema.

> Let op: de richtlijn-tekst van de Exact-koppeling bevat een verkorte, deels afwijkende
> Type-lijst. Gebruik de volledige, officiële lijst uit `references/rekeningtype-classificatie.md`
> (die komt uit het entiteitsschema en is leidend).

## Het rekenhart: één identiteit die alles sluitend maakt

Elke boeking is in evenwicht (debet = credit). Per periode geldt daarom over álle rekeningen:

```
Σ mutatie(alle rekeningen) = 0
⇒ mutatie(liquide middelen) = − Σ mutatie(alle niet-liquide rekeningen)
```

De mutatie op de liquide rekeningen (Type 10/12/14/16) **is** de netto kasstroom van de
periode. Diezelfde uitkomst wordt door de indirecte methode heropgebouwd uit resultaat,
afschrijvingen, werkkapitaal, investeringen en financiering. Hierdoor sluiten de directe en
indirecte methode per definitie op elkaar aan, en dat is meteen de ingebouwde controle.

**Kasvuistregel:** het kaseffect van elke niet-liquide rekening = **− mutatie (AmountDC)**.
Een toename van een actief (debet, +AmountDC) kost geld (−). Een toename van een schuld
(credit, −AmountDC) levert geld op (+).

## Werkwijze

### Stap 0, verbinden en scope bepalen
1. Roep `get_started` aan (regelt inlog en administratiekeuze). Bij meer dan één administratie
   laat je de gebruiker kiezen (`get_divisions` of `list_administrations`). Stuur daarna bij
   elke `read_operation` en `analyze_data` het administratienummer expliciet mee in `division`
   (een getal), ook als je het eerder al gebruikte.
2. Lees in de `get_started`-respons het abonnement af: stap 2 met `analyze_data` werkt alleen op
   Trial of Analytics en als analyse voor deze administratie aanstaat. Anders volg je de
   terugval onder stap 2.
3. Vraag de gebruiker (of leid af): welk jaar/periode, en welke granulariteit (per maand is
   standaard). Vraag of er meerdere jaren vergeleken moeten worden.

### Stap 1, liquide rekeningen en beginsaldo
- Bepaal de liquide middelen: rekeningen met `Type` in 10, 12, 14, 16.
- Beginsaldo liquide middelen = stand aan het begin van de periode. Met analyse: de som van
  `AmountDC` op de liquide typen over alle boekjaren vóór het gekozen jaar (zelfde join als in
  stap 2, filter `FinancialYear < <jaar>`, `groupBy: ["t1.Type"]`, zonder het 310-filter).
  Zonder analyse: `read_operation` op service `Openingbalance`, entity `CurrentYear/AfterEntry`
  (select `GLAccountCode,Amount,BalanceSide,ReportingYear`, filter op de liquide rekeningcodes)
  geeft de beginbalans van het lopende boekjaar; geen rij betekent 0. `Financial/ReportingBalance`
  bevat alleen mutaties, de beginbalans zit daar niet in.
- **Vraag de gebruiker altijd of het berekende beginsaldo klopt met de werkelijke bankstand.**

### Stap 2, de bewegingsmatrix ophalen (de kern)
Haal in één analyse de mutatie per rekeningtype per maand op. Dit vereist Analytics of Trial;
op Essentials bestaat `analyze_data` niet.

**Tool: `analyze_data`**

```json
{
  "division": {division},
  "query": {
    "table": "Financial/TransactionLines",
    "joins": [{
      "table": "Financial/GLAccounts", "type": "INNER",
      "on": {"leftColumn": "GLAccountCode", "rightColumn": "Code"},
      "select": ["Type", "TypeDescription", "BalanceType"]
    }],
    "aggregations": [{"function": "SUM", "column": "AmountDC", "alias": "Mutatie"}],
    "groupBy": ["t1.Type", "t1.TypeDescription", "t1.BalanceType"],
    "dateGroupBy": [{"column": "Date", "part": "MONTH", "alias": "Maand"}],
    "filters": [
      {"column": "FinancialYear", "operator": "=", "value": <jaar>},
      {"column": "t0.Type", "operator": "!=", "value": 310}
    ],
    "limit": 1000
  }
}
```

Vul `<jaar>` in met het boekjaar dat je analyseert (bepaald in stap 0). Gebruik nooit een vast
jaartal uit dit voorbeeld. Stuur `"ignore_context": true` mee naast `division` en `query`: de
koppeling onthoudt een eerder opgezochte relatie en filtert een brede analyse daar anders stil op
(te zien aan `context_applied` in het antwoord; staat dat erin, dan zijn de cijfers niet van de
hele administratie).

Analyseer je het lopende boekjaar, voeg dan `{"column": "Date", "operator": "<", "value":
"<eerste dag van de volgende maand>"}` toe aan de filters. Vooruitgeboekte posten (spreiding van
jaarfacturen, transitoria) staan anders als losse maanden aan het eind van de reeks. Gebruik `<`
en niet `<=`: de datumkolom is tekst met een tijdstempel, `<=` laat de einddag zelf weg.

Het antwoord geeft de kolommen in snake_case terug (`type`, `type_description`, `balance_type`)
naast je eigen aliassen (`Mutatie`, `Maand`). Voor de generator wordt dat per rij `type` (als
tekst), `balance_type`, `maand` en `mutatie`. `t0.Type != 310` sluit de jaarafsluitingsboeking uit: die boekt in een
afgesloten jaar alle W&V-rekeningen tegen de winstreserve weg, waardoor het resultaat op ongeveer
nul uitkomt en als mutatie in het eigen vermogen (Type 52) verschijnt. De boeking is zelf in
evenwicht, dus de double-entry-check blijft gelden.

Controleer: de som van `Mutatie` over alle rijen van een periode moet **0** zijn (double-entry).
Wijkt het af, meld dat en stop, de data is dan onvolledig gesynchroniseerd.

Zonder Analytics- of Trial-tier, of als analyse voor deze administratie uitstaat of nog wordt
ingericht (`SYNC_IN_PROGRESS`): gebruik `read_operation` op service `Financial`, entity
`ReportingBalance`, met filters `ReportingYear` en `ReportingPeriod` per periode, select
`GLAccountCode,ReportingPeriod,Amount`. Er komen meerdere rijen per rekening per periode (een per
boekingssoort); tel ze per `GLAccountCode` op. Het veld `Type` op ReportingBalance is die
boekingssoort, niet het rekeningtype: het rekeningtype haal je uit `Financial/GLAccounts` (select
`Code,Type,BalanceType`, de rekeningen één keer ophalen) en koppel je op `GLAccountCode` = `Code`.
Beide leveren 60 rijen per pagina; zonder `top` haalt de koppeling zelf tot drie pagina's op.
Staat `data_completeness.has_more` op `true`, blader dan verder met de `page_token` uit
`next_page.page_token`. Komt de som van
de W-rekeningen in een afgesloten boekjaar op ongeveer nul uit, dan zit de jaarafsluiting in de
cijfers: meld dat, want de indirecte methode start dan bij een resultaat van nul. Gebruik niet `analyze_data` op `Financial/ReportingBalance`: de analyse-kopie van
die tabel kan verwerkte periodes dubbel tellen.

### Stap 3, openstaande posten (voor KPI's en vooruitblik)
Beide via `read_operation` (werkt op elk abonnement). Bulk-endpoints eisen een `select` en
leveren tot 1000 records per pagina; pagineer met de `page_token` uit `next_page.page_token`
tot de lijst compleet is (`skip` werkt daar niet).
- Debiteuren: service `Bulk`, entity `Cashflow/Receivables`, filter `Status: [20, 30, 40]`, select
  `AccountName,AmountDC,DueDate,InvoiceNumber,InvoiceDate`. **AmountDC is negatief: keer het teken
  om (bedrag = −AmountDC).** Neem niet per post de absolute waarde: een post met een positieve
  AmountDC is een creditnota of vooruitbetaling en hoort als aftrek mee te tellen.
- Crediteuren: service `Bulk`, entity `Cashflow/Payments`, filter `Status: [20, 30, 40]`, select
  `AccountName,AmountDC,DueDate,InvoiceNumber,InvoiceDate` (Payables heet *Payments*).
- Ontvangen geld dat nog niet aan een factuur hangt, staat niet in Cashflow/Receivables maar in
  `Read/ReceivablesList` met `InvoiceNumber = 0`. Neem het mee als je de debiteurenstand
  aansluit, anders lijkt de stand hoger dan hij is.

### Stap 4, classificeren en beide methoden opbouwen
Map elk `Type` naar een kasstroomcategorie volgens `references/rekeningtype-classificatie.md`.
Lees `references/methodologie.md` voor de exacte opbouw van de indirecte methode (resultaat +
afschrijvingen + werkkapitaal), de afgeleide directe methode, en de KPI-formules.

Kernpunten:
- **Indirect** = nettoresultaat + afschrijvingen (terug) ± werkkapitaalmutaties (operationeel),
  −investeringen (investering), ± vermogen/leningen (financiering).
- **Direct (afgeleid)** = ontvangsten van klanten, betalingen aan leveranciers/voorraad,
  lonen, belastingen, afgeleid uit resultaatposten gecorrigeerd voor de bijbehorende
  werkkapitaalmutaties. Sluit per definitie aan op de operationele kasstroom van de indirecte
  methode.
- **Onbekende types**: elk `Type` dat niet in de map staat, toon als aparte regel "Niet
  geclassificeerd" en meld het. Nooit stil weglaten.

### Stap 5, Excel-werkmap genereren
Schrijf de opgehaalde data naar een JSON-invoerbestand en draai de generator.

Dit vereist codeuitvoering. De generator gebruikt `openpyxl`. Controleer dat de module
beschikbaar is voordat je hem draait (`python3 -c "import openpyxl"`); ontbreekt hij, meld dat
aan de gebruiker en laat hem `pip install openpyxl` draaien, anders stopt stap 5 op een
ImportError.

```bash
python3 "${CLAUDE_SKILL_DIR}/scripts/build_cashflow_workbook.py" invoer.json uitvoer.xlsx
```

**Terugval zonder codeuitvoering.** Kan de omgeving geen Python draaien, lever het
kasstroomoverzicht dan als tabellen in het antwoord: indirecte methode, directe methode, de
aansluitcontrole en de KPI's, met dezelfde Type-classificatie uit
`references/rekeningtype-classificatie.md`. Zeg erbij dat de Excel-werkmap in deze omgeving niet
gemaakt kon worden.

De generator zet de ruwe matrix op een **Brondata**-tab en een **Classificatie**-tab, en bouwt
alle overzichten met **SUMIFS-formules** daarop. Zo is elk getal herleidbaar en herrekent de
werkmap automatisch.

**Verificatie na het draaien.** Het script print zelf een JSON-samenvatting op stdout. Lees die
en controleer drie dingen voordat je de werkmap aanbiedt:
- `recon_ok` is `true`, en `verschil_netto_vs_liquide` ligt binnen ± €1. Dat is de aansluitcontrole:
  operationeel + investering + financiering = mutatie liquide middelen.
- `onbekende_types` is leeg. Staat er iets in, meld die types expliciet aan de gebruiker.
- `beginsaldo` en `eindsaldo` zijn wat je verwacht op grond van stap 1.

Klopt de aansluiting niet, meld dat en ga niet verder met interpreteren, dan is de aangeleverde
matrix onvolledig.

### Stap 6, beknopte vooruitblik
Houd dit licht (een gedetailleerde 13-weeks prognose of een liquiditeitsdashboard hoort bij de
skill liquiditeitsprognose):
- Neem de gemiddelde operationele maandkasstroom van de laatste 3 tot 6 maanden als run-rate.
- Tel de zekere posten erbij: openstaande debiteuren op vervaldatum (inkomend) en crediteuren
  op vervaldatum (uitgaand), de komende circa 3 maanden.
- Toon één base-scenario met het verwachte eindsaldo per maand en markeer waar het saldo onder
  een veilige buffer (circa 1,5x gemiddelde maanduitgaven) zou komen. Noem dit "indicatief".

## KPI's die in elke analyse horen
- **DSO** (debiteurendagen) = openstaande debiteuren / omzet × dagen-in-periode.
- **DPO** (crediteurendagen) = openstaande crediteuren / inkoop × dagen-in-periode.
- **DIO** (voorraaddagen) = voorraad / inkoopwaarde omzet × dagen (alleen bij voorraad).
- **Kasconversiecyclus (CCC)** = DSO + DIO − DPO.
- **Operationele kasstroom (OCF)** en **vrije kasstroom (FCF)** = OCF − investeringen.
- **Kasstroommarge** = OCF / omzet. **Operationele-kasstroomratio** = OCF / kortlopende schulden.
- **Cash runway** = liquide middelen / gemiddelde netto kasuitstroom per maand (indien negatief).

## Communicatie
- Schrijf "verwacht" of "indicatief" voor de vooruitblik, nooit "zeker".
- Leg uit dat de directe methode de werkelijke geldstromen toont en de indirecte methode laat
  zien hoe het resultaat zich tot de kasstroom verhoudt; benoem dat beide op elkaar aansluiten.
- Presenteer cijfers als "stand per [datum]", niet als definitief; afgesloten periodes kunnen
  nog corrigeren.
- Vraag of het beginsaldo klopt met de werkelijke bankstand.
- Bied de Excel-werkmap aan en vat de 3 tot 5 belangrijkste bevindingen samen.

## Bekende eigenaardigheden (Exact-koppeling)
| Verwachting | Werkelijkheid | Oplossing |
|---|---|---|
| Kolomnamen in het antwoord zijn CamelCase | `analyze_data` geeft snake_case terug (`type`, `balance_type`) | Zet om naar de veldnamen van het invoerformaat |
| `Type` in de matrix is tekst | `t1.Type` is een getal; filters met getallen werken, ook `IN` | Zet `type` pas bij het vullen van het invoerbestand om naar tekst |
| Alle typen staan in de schemalijst | Type 65 (Intercompany) komt voor maar staat niet in het schema | Zit in de classificatie onder financiering |
| `Date <= einddatum` neemt de einddag mee | De datumkolom is tekst met tijdstempel; `<=` laat de einddag weg | Filter met `<` en de dag erna |
| Afschrijving altijd op aparte rekening | Soms direct op de activarekening | Geen Type 35? Leid de terugname af uit Type 122 (afschrijvingskosten) |
| Receivables AmountDC positief | Is **negatief**; positief is een creditnota | Teken omkeren, niet ABS() per post |
| Alle W-posten = operationeel | Rente/belasting soms apart | Standaard operationeel; benoem als de gebruiker IFRS-splitsing wil |
| Banksaldo uit mutaties | ReportingBalance = mutatie, geen saldo en zonder beginbalans | Saldo = beginbalans (`Openingbalance`, `CurrentYear/AfterEntry`) + mutaties |

## Invoerformaat voor de generator

Het volledige, becommentarieerde invoerformaat staat in
[references/voorbeeld-invoer.json](references/voorbeeld-invoer.json). Neem dat bestand als
uitgangspunt en vul het met de data uit stap 2 en stap 3.

De generator bevat zelf de volledige Type-naar-categorie-map en de kasvuistregel; lever dus
uitsluitend de ruwe matrix aan, niet voorberekende totalen. Alle accounting gebeurt in het
script en in de Excel-formules, zodat het deterministisch en controleerbaar is.
