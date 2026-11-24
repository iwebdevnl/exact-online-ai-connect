---
name: btw-aangifte-assistent
description: >
  Deze skill moet gebruikt worden wanneer de gebruiker een BTW-aangifte in Exact Online wil
  controleren of voorbereiden: BTW-bedragen uit de boekingen vergelijken met de aangifte,
  afwijkingen opsporen en ICP-prestaties nalopen. Ook bij een losse vraag als "check mijn BTW"
  of "klopt mijn aangifte". Alleen lezen: de skill boekt niets. De volledige maand- of
  kwartaalafsluiting (bank, boekingsvoorstellen, tussenrekeningen) hoort bij maandafsluiting.

  Triggers: 'btw aangifte', 'btw controle', 'btw aansluiting', 'omzetbelasting',
  'kwartaalaangifte', 'btw verschil', 'suppletie', 'ICP opgave', 'voorbelasting', 'vat return'.
---

# BTW-aangifte Assistent

Controleer en bereid BTW-aangiftes voor in Exact Online. Deze skill helpt bij het opsporen van
afwijkingen tussen boekingen en aangifte, zodat je met vertrouwen kunt indienen.

## Waarom deze skill bestaat

De BTW-aangifte is een van de meest voorkomende foutbronnen in de boekhouding. Typische problemen:
boekingen op verkeerde BTW-codes, vergeten facturen, ICP-leveringen niet correct gerapporteerd,
afrondingsverschillen die oplopen, en openstaande boekingsvoorstellen die de aangifte beïnvloeden.
Door systematisch te controleren voorkom je naheffingen en boetes.

## Stap-voor-stap Workflow

### Stap 0: Administratie kiezen

Roep `get_started` aan. Heeft de gebruiker meer dan één administratie, laat hem dan kiezen
(`get_divisions` of `list_administrations`). Stuur daarna bij elke `read_operation` en
`analyze_data` het administratienummer expliciet mee in `division` (een getal), ook als je het
eerder al gebruikte: de server kan niet zien uit welk gesprek een aanroep komt. Lees in de
`get_started`-respons ook het abonnement af: `analyze_data` bestaat alleen op Trial en Analytics,
en kan per administratie uitstaan.

### Stap 1: Bepaal de BTW-periode

Vraag de gebruiker welke periode ze willen controleren als dit niet duidelijk is.
Nederlandse BTW-aangifteperiodes:

- **Maandelijks**: Periode 1-12 (januari = 1, december = 12)
- **Per kwartaal**: Q1 = periode 1-3, Q2 = 4-6, Q3 = 7-9, Q4 = 10-12
- **Jaarlijks**: Periode 1-12

Bepaal ook het boekjaar (FinancialYear). Standaard is dit het huidige jaar, tenzij anders aangegeven.
In alle voorbeelden hieronder staat `<jaar>` voor dat boekjaar en staan `<beginperiode>` en
`<eindperiode>` voor de periodegrenzen. Vul die overal in, gebruik geen vast jaartal.

### Stap 2: Haal de BTW-aangifte op

Gebruik het Returns endpoint om de ingediende of concept-aangifte op te halen.

**Tool: `read_operation`** (deze tool doet alleen GET en heeft geen `operation`-parameter)

```json
{
  "service": "Read",
  "entity": "Returns",
  "division": {division},
  "filters": { "Type": 31, "Year": <jaar> },
  "select": "DocumentID,Period,Year,Status,Amount,Description,Frequency,DueDate,Type"
}
```

**Let op**: Het Returns endpoint heeft beperkte velden. Beschikbare velden zijn:
DocumentID, Amount, Created, Currency, Description, DocumentViewUrl, DueDate, Frequency,
Period, PeriodDescription, Status, Subject, Type, Year.

**NIET beschikbaar**: TotalRevenue, TotalVATDue, TotalVATDeductible, ReportingFrequency.

**Status-waarden**: de volledige reeks die op Returns voorkomt is -10, 0, 5, 10, 20, 30, 40, 50.
Vastgelegde betekenis: 10 = Concept, 20 = Open, 30 = Approved, 40 = Realized,
50 = Verwerkt (Processed). Van -10, 0 en 5 is de betekenis niet betrouwbaar vastgelegd: toon
de ruwe waarde en trek er geen conclusie uit.

**Type-waarden**: 31 = BTW-aangifte, 32 = ICP-opgave, 146 = Loonheffing
**Frequency**: M = Maandelijks, Q = Per kwartaal, Y = Jaarlijks

Filter op `Type` 31 en `Year`, en kies daarna de aangifte van het gewenste tijdvak. Let op
`Period`: dat is het volgnummer van het tijdvak, geen boekperiode. Bij `Frequency` Q is het het
kwartaal (1 tot en met 4, dus Q3 = `Period` 3 en niet 7 tot en met 9), bij M de maand.

`Amount` is het saldo van de aangifte: negatief is te betalen, positief is terug te ontvangen.
Dat is hetzelfde teken als de som van de BTW-rekeningen in stap 4.

Komt er geen aangifte terug (nog niet opgemaakt, of de aangifte loopt buiten Exact om), zeg dat
dan en doe de rest van de controle zonder de vergelijking met `Amount`.

### Stap 3: Haal de BTW-grootboekrekeningen op

BTW-rekeningen hebben `GLAccount.Type = 24` (VAT). Filter daarop, niet op rekeningnummer
(rekeningnummers verschillen per administratie):

**Tool: `read_operation`**

```json
{
  "service": "Financial",
  "entity": "GLAccounts",
  "division": {division},
  "filters": { "Type": 24 },
  "select": "Code,Description,BalanceType"
}
```

Zo krijg je alle BTW-rekeningen, ongeacht het gebruikte rekeningschema. Typische rubrieken
(de rekeningnummers verschillen per administratie):
- Af te dragen BTW hoog/laag tarief (rubriek 1a/1b)
- Af te dragen BTW privégebruik (rubriek 1d)
- Af te dragen BTW die naar jou is verlegd, binnenland (rubriek 2a)
- Af te dragen BTW leveringen en diensten uit landen buiten de EU (rubriek 4a)
- Af te dragen BTW leveringen en diensten uit landen binnen de EU, de intracommunautaire
  verwervingen (rubriek 4b)
- Te vorderen (voor)belasting (rubriek 5b)

Een administratie die in andere EU-landen btw afdraagt (afstandsverkopen, OSS) heeft daar eigen
BTW-rekeningen voor, vaak tientallen. Die horen niet in de Nederlandse aangifte: houd ze apart
en laat de gebruiker bevestigen welke rekeningen meetellen.

**Bewaar de gevonden `Code`-waarden en koppel ze aan een rubriek.** Leid de rubriek af uit de
`Description`, laat de indeling bij twijfel door de gebruiker bevestigen, en gebruik in alle
volgende stappen deze codes. Nooit een aangenomen rekeningnummer of nummerbereik.

**Fallback**: levert `Type: 24` niets op in een niet-standaard administratie, haal de
BTW-rekeningen dan uit de BTW-codes zelf: `GLToPayCode` (af te dragen) en `GLToClaimCode`
(te vorderen) op `Vat/VATCodes` (stap 5) wijzen per code de rekening aan. Gebruik geen
rekeningnummer-bereik. Laat de gevonden rekeningen door de gebruiker bevestigen voordat je ze in
de berekening gebruikt.

### Stap 4: Haal BTW-boekingen op uit de administratie

Dit is de kern van de controle. Gebruik ReportingBalance als primaire bron (altijd beschikbaar).

**Via ReportingBalance (aanbevolen)**:

**Tool: `read_operation`**

```json
{
  "service": "Financial",
  "entity": "ReportingBalance",
  "division": {division},
  "filters": {
    "GLAccountCode": ["<code1 uit stap 3>", "<code2 uit stap 3>", "<...>"],
    "ReportingYear": <jaar>,
    "ReportingPeriod": { "$gte": <beginperiode>, "$lte": <eindperiode> }
  },
  "select": "GLAccountCode,GLAccountDescription,ReportingPeriod,Amount,Type"
}
```

Een array in een filter wordt een OR-conditie, dus zo haal je precies de rekeningen uit stap 3 op.

**Let op de paginering.** `read_operation` geeft 60 rijen per pagina en haalt zonder `top` zelf
tot drie pagina's op (180 rijen). ReportingBalance levert minstens een rij per combinatie van
rekening, periode en Type, soms meerdere (per kostenplaats): tel ze altijd op. Bij veel
BTW-rekeningen is 180 snel bereikt, en een afgekapt resultaat geeft een BTW-positie die op het
eerste gezicht klopt en toch te laag is. Staat er `data_completeness.has_more: true` of een
`next_page.page_token` in de respons, blader dan door met `page_token` of splits de call op per
periode, en tel de delen op.

**CRUCIAAL, het Type-veld op ReportingBalance**:

ReportingBalance groepeert mutaties per boekingstype. De Type-codes zijn:
- **Type 20**: Verkoopboekingen (reguliere BTW op verkoop)
- **Type 21**: Creditnota's verkoop
- **Type 30**: Inkoopboekingen (voorbelasting, en de verlegde BTW van rubriek 2a, 4a en 4b)
- **Type 31**: Creditnota's inkoop
- **Type 40**: Bank-/kasboekingen (BTW die rechtstreeks op een bankregel is geboekt)
- **Type 50**: De BTW-aangifteboeking. Exact maakt die bij het opmaken van de aangifte en boekt
  hem in het memoriaal, in de eerste periode ná het tijdvak (de aangifte over Q2 staat dus in
  periode 7). Hij boekt de BTW-rekeningen van het vorige tijdvak leeg tegen de Belastingdienst.
- **Type 90**: Overige memoriaalboekingen (handmatige BTW-correcties)

**Tel alle Types mee behalve Type 50** bij het berekenen van de BTW-positie van het tijdvak.
Type 50 is de afrekening van het vórige tijdvak en vertekent het beeld. Een Type weglaten omdat
het niet in een rijtje staat (31, 40, 90) maakt de positie te hoog of te laag.

**Via analyze_data (als beschikbaar en gesynchroniseerd)**:

**Tool: `analyze_data`** (bestaat alleen op Trial en Analytics, niet op Essentials, en kan per
administratie uitstaan). Stuur `division` altijd mee.

```json
{
  "division": {division},
  "query": {
    "table": "Financial/TransactionLines",
    "select": ["GLAccountCode", "GLAccountDescription", "Type"],
    "aggregations": [
      { "function": "SUM", "column": "AmountDC", "alias": "BTW_Bedrag" },
      { "function": "COUNT", "column": "ID", "alias": "Aantal_Boekingen" }
    ],
    "groupBy": ["GLAccountCode", "GLAccountDescription", "Type"],
    "filters": [
      { "column": "FinancialYear", "operator": "=", "value": <jaar> },
      { "column": "FinancialPeriod", "operator": ">=", "value": <beginperiode> },
      { "column": "FinancialPeriod", "operator": "<=", "value": <eindperiode> },
      { "column": "GLAccountCode", "operator": "IN", "values": ["<code1 uit stap 3>", "<code2 uit stap 3>", "<...>"] }
    ]
  }
}
```

**Let op analyze_data veldnamen**:
- Omdat de query alleen de BTW-rekeningen uit stap 3 selecteert, is `SUM(AmountDC)` daar het
  BTW-bedrag in de valuta van de administratie. Een veld `VATAmountDC` bestaat niet op
  TransactionLines; de query wordt dan geweigerd.
- `AmountVATFC` en `AmountVATBaseFC` (grondslag) staan in de transactievaluta (FC). Gebruik ze
  alleen als indicatie bij een administratie die uitsluitend in euro boekt.
- Check altijd of de analyze_data tabel gesynchroniseerd is via `list_available_tables`
- Bij status `syncing`: val terug op ReportingBalance via REST API
- Op Essentials, of als analyse voor deze administratie uitstaat (`ADMINISTRATION_TIER_RESTRICTED`),
  werkt `analyze_data` niet. Zeg dat dan expliciet en doe de hele controle via ReportingBalance

### Stap 5: Haal BTW-codes op

Haal altijd de werkelijke BTW-codes op uit de administratie:

**Tool: `read_operation`**

```json
{
  "service": "Vat",
  "entity": "VATCodes",
  "division": {division},
  "select": "Code,Description,Percentage,Charged,EUSalesListing,GLToPayCode,GLToClaimCode"
}
```

**Let op**:
- Service is `Vat` (NIET `Financial`)
- De velden `TransactionType` en `VatTransactionType` bestaan NIET op VATCodes
- Gebruik `EUSalesListing` om ICP-gerelateerde codes te identificeren
- `Charged: true` betekent dat de BTW bij deze code wordt verlegd (leveringen en diensten uit
  het buitenland, binnenlandse verlegging): de BTW wordt dan op `GLToPayCode` afgedragen en op
  `GLToClaimCode` teruggevorderd
- `Percentage` is een fractie (0,21 voor 21%); `Code` heeft spaties achteraan
- `GLToPayCode` en `GLToClaimCode` zijn leeg bij codes zonder BTW-bedrag (0%, export, ICP)

Dit is nodig om ICP-leveringen, verlegd BTW, en andere speciale situaties te identificeren.

### Stap 6: Vergelijk en analyseer

Bereken de BTW-positie door de ReportingBalance-data te groeperen (excl. Type 50). Groepeer op
de **rubriek die je in stap 3 aan elke rekening hebt toegekend**, niet op rekeningnummer: welke
nummers een administratie gebruikt ligt niet vast, welke rubriek een rekening bedient wel.

Per rubriek is het bedrag de SUM(Amount) over de rekeningen van die rubriek, over alle Types
behalve 50. Toon de uitsplitsing per Type als toelichting (verkoop, creditnota's, inkoop, bank,
memoriaal), niet als selectie.

| Rubriek | Rekeningen |
|---------|------------|
| 1a - Verschuldigde BTW hoog tarief | "af te dragen BTW hoog tarief" |
| 1b - Verschuldigde BTW laag tarief | "af te dragen BTW laag tarief" |
| 1d - Privégebruik | "af te dragen BTW privégebruik" |
| 2a - Naar jou verlegd, binnenland | "af te dragen verlegde BTW" |
| 4a - Uit landen buiten de EU | "af te dragen BTW leveringen/diensten buiten de EU" |
| 4b - Uit landen binnen de EU | "af te dragen BTW leveringen/diensten binnen de EU" |
| 5b - Voorbelasting | "te vorderen (voor)belasting" |
| Per saldo | som van alle rubrieken (negatief = te betalen, positief = terug te ontvangen) |

Vergelijk het per-saldo bedrag met het Amount-veld uit de Returns.

**Rondrekening per BTW-code (alleen met analyse).** Controleer of de grondslag maal het tarief
de geboekte BTW oplevert. In TransactionLines staat de BTW-code zowel op de omzet- of
kostenregel (de grondslag) als op de BTW-regel zelf; splits die met het rekeningtype:

```json
{
  "division": {division},
  "query": {
    "table": "Financial/TransactionLines",
    "joins": [{ "table": "Financial/GLAccounts", "type": "INNER",
                "on": { "leftColumn": "GLAccountCode", "rightColumn": "Code" } }],
    "groupBy": ["t0.VATCode", "t0.VATPercentage", "t0.Type"],
    "aggregations": [
      { "function": "SUM", "column": "t0.AmountDC", "alias": "Grondslag",
        "where": [{ "column": "t1.Type", "operator": "!=", "value": 24 }] },
      { "function": "SUM", "column": "t0.AmountDC", "alias": "BTW",
        "where": [{ "column": "t1.Type", "operator": "=", "value": 24 }] }
    ],
    "filters": [
      { "column": "t0.FinancialYear", "operator": "=", "value": <jaar> },
      { "column": "t0.FinancialPeriod", "operator": ">=", "value": <beginperiode> },
      { "column": "t0.FinancialPeriod", "operator": "<=", "value": <eindperiode> },
      { "column": "t0.VATCode", "operator": "IS NOT NULL" },
      { "column": "t0.Type", "operator": "!=", "value": 50 }
    ],
    "limit": 200
  }
}
```

- `VATPercentage` is een fractie (0,21). Per rij hoort `Grondslag × VATPercentage` gelijk te
  zijn aan `BTW`, op centen afronding na. `VATCode` kan spaties achteraan hebben.
- Bij een code waarbij de BTW wordt verlegd (`Charged: true` in stap 5) is de kolom `BTW` 0:
  de BTW-regels van die boekingen dragen geen code. Vergelijk daar
  `Grondslag × VATPercentage` met de mutatie op de `GLToPayCode`-rekening uit stap 4; hetzelfde
  bedrag hoort als voorbelasting op de `GLToClaimCode`-rekening te staan.
- De som van `BTW` over de verkooptypes (20 en 21) hoort gelijk te zijn aan de mutatie op de
  rekeningen van rubriek 1a en 1b. Een verschil wijst op een BTW-bedrag dat handmatig is
  aangepast of zonder code is geboekt.

Zonder analyse is de rondrekening niet te maken (dat vraagt alle boekingsregels van het
tijdvak); zeg dat en beperk je tot de aansluiting per rekening.

**Tolerantie**: werk relatief, niet met een vast bedrag. Een afwijking tot circa 0,1% van het
totaal verschuldigde BTW-bedrag is doorgaans afronding over veel boekingsregels. Hanteer daarbij
een ondergrens van een paar euro, zodat een kleine administratie niet op een afwijking van
€ 2 alarm slaat. Noem in het rapport altijd zowel het verschil als de tolerantie waartegen je
hebt getoetst, zodat de gebruiker de beoordeling kan navolgen. Alles daarboven onderzoek je
regel voor regel.

**Verlegde BTW**: Bij leveringen en diensten uit het buitenland (4a buiten de EU, 4b binnen de
EU) en bij binnenlands verlegde BTW (2a) wordt de BTW zowel als verschuldigd als aftrekbaar
geboekt, op de bijbehorende rekeningen uit stap 3. Het netto-effect in de aangifte is € 0, maar
de bruto bedragen moeten wel kloppen. Leveringen náár andere EU-landen (ICP, rubriek 3b) hebben
geen BTW-bedrag; die herken je aan `EUSalesListing` op de BTW-code.

### Stap 7: Check openstaande items

Controleer factoren die de aangifte nog kunnen beïnvloeden:

1. **De aangifteboeking (Type 50)**: de Type 50-regels in de eerste periode van het tijdvak
   zijn de aangifte over het vórige tijdvak. Hun som over de BTW-rekeningen hoort gelijk te
   zijn aan het `Amount` van die vorige aangifte (met omgekeerd teken), en het saldo van de
   BTW-rekeningen over het vorige tijdvak is daarna (nagenoeg) nul.

   **Nagekomen boekingen**: is de aangifte van het tijdvak dat je controleert al opgemaakt,
   haal dan de Type 50-regels op uit de eerste periode ná het tijdvak (ReportingBalance met
   `"Type": 50`, of `analyze_data` met `Type = 50`). Per BTW-rekening hoort dat bedrag de
   mutatie van het tijdvak precies weg te boeken. Blijft er per rekening een verschil over,
   dan is er na het opmaken van de aangifte nog in het tijdvak geboekt: dat is het bedrag
   voor een suppletie of voor de volgende aangifte. Noem de rekening en het bedrag.

2. **Openstaande boekingsvoorstellen**: Facturen die nog niet geboekt zijn maar in de periode vallen.
   Tel ze met `read_operation` op service `Documents`, entity `Documents`, filter
   `ProposedEntryStatus: 20`, select `ID,Subject,DocumentDate,AccountName,AmountFC`. Verwerken
   hoort bij de skill boekingsvoorstellen, niet hier.

3. **Naboekingen**: Boekingen na de maandafsluiting die aan een afgesloten periode zijn toegerekend.

4. **BTW-tussenrekeningen**: Controleer of deze op nul staan na de afdrachtboeking.

### Stap 8: Genereer rapport

Presenteer de bevindingen als een duidelijk overzicht. Gebruik dit format:

```
BTW-controle rapport, Q4 2025 (oktober t/m december)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Stand per [datum] | Aangifte status: [Concept/Ingediend/Verwerkt]

[OK] Verschuldigde BTW hoog tarief (1a):  € 47.830,34
   Verkoop:       € 54.700,99
   Creditnota's:  € -6.870,65

[OK] Uit landen buiten de EU (4a):        € 12.073,14
[OK] Uit landen binnen de EU (4b):        €  8.627,39
   Totaal verschuldigd:                    € 68.530,87

[OK] Voorbelasting 9% (5b):               €     81,00
[OK] Voorbelasting 21% (5b):              € 53.429,85
   Totaal voorbelasting:                   € 53.510,85

[OK] Per saldo terug te ontvangen:        € 15.020,02
[OK] Aangifte bedrag:                     € 15.032,00

[LET OP] Afrondingsverschil:              €     11,98
   → 0,02% van het verschuldigde bedrag, binnen tolerantie

Aanbevelingen:
1. Geen actie nodig, aangifte sluit aan
2. Afrondingsverschil kan worden opgenomen in volgende periode
```

## Veelvoorkomende aandachtspunten

- **Privégebruik auto**: Forfaitaire BTW-correctie moet als aparte boeking in het laatste kwartaal
- **Kleine ondernemersregeling (KOR)**: Check of de ondernemer hiervoor in aanmerking komt
- **Margeregeling**: Bij tweedehands goederen geldt een afwijkende BTW-berekening
- **Factuurdatum vs boekperiode**: Een factuur van 31 maart die in april wordt geboekt hoort
  bij Q1 maar staat misschien in Q2, signaleer dit
- **Verlegde BTW**: Controleer dat bij verlegde BTW zowel de verschuldigde als de te vorderen BTW correct zijn geboekt
- **De aangifteboeking (Type 50)**: de afrekening van het VORIGE tijdvak, geboekt in de eerste
  periode van het huidige. Deze moet worden uitgefilterd bij de controle van het huidige
  tijdvak.

## API-gedrag om rekening mee te houden

| Punt | Toelichting |
|------|-------------|
| VATCodes zit in de `Vat`-service | Niet in `Financial` |
| `TransactionType` bestaat niet op VATCodes | Gebruik `EUSalesListing` om ICP-gerelateerde codes te herkennen en `Charged` voor verlegde BTW |
| Returns heeft `Frequency`, niet `ReportingFrequency` | Het veld heet Frequency |
| BTW-rekeningen herken je aan `GLAccount.Type = 24` | Levert dat niets op, neem `GLToPayCode`/`GLToClaimCode` van de VATCodes. Nooit een nummerbereik. Type 12 = Bank en Type 22 = Crediteuren zijn nooit BTW-rekeningen |
| analyze_data: `VATAmountDC` bestaat niet op TransactionLines | Sommeer `AmountDC` over de BTW-rekeningen; `AmountVATFC` en `AmountVATBaseFC` zijn transactievaluta |
| TransactionLines zit in de `Financialtransaction`-service | Niet in `Financial`, bij gebruik via `read_operation` |
| `read_operation` levert 60 records per pagina, zonder `top` tot drie pagina's | Blader door met `page_token` zolang `data_completeness.has_more` true is |
| Returns: `Period` is het volgnummer van het tijdvak | Bij `Frequency` Q het kwartaal (1-4), niet de boekperiode |
| ReportingBalance Type 50 is de BTW-aangifteboeking | Geen gewoon memoriaal (dat is Type 90); tel alle Types mee behalve 50 |
| analyze_data en list_available_tables bestaan niet op Essentials | Alleen op Trial en Analytics, en per administratie kan analyse uitstaan. Doe de controle dan volledig via ReportingBalance |
| `division` bij elke aanroep | Altijd expliciet meesturen; de server kan niet zien uit welk gesprek een aanroep komt |

## Communicatie

- Presenteer als "Stand per [datum]", nooit als "definitief"
- Vermeld als periodes nog open zijn dat cijfers voorlopig zijn
- Gebruik € Nederlands formaat (€ 1.234,56)
- Geef concrete aanbevelingen bij afwijkingen
- Bij afwijkingen buiten de tolerantie: adviseer contact met accountant
- Leg uit dat Type 50 de aangifteboeking van het vorige tijdvak is en daarom niet meetelt
