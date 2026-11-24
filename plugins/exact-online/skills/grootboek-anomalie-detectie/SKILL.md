---
name: grootboek-anomalie-detectie
description: >
  Deze skill moet gebruikt worden wanneer de gebruiker de kwaliteit van de boekhouding in Exact
  Online wil controleren: tussenrekeningen die niet op nul staan, afwijkende bedragen, dubbele
  boekingen en onlogische balanssaldi. Ook bij jaarwerk-voorbereiding of het vermoeden van
  fouten in de administratie.

  Triggers: 'anomalie detectie', 'grootboek controle', 'fouten opsporen', 'dubbele boekingen',
  'jaarwerk controle', 'tussenrekeningen controleren', 'verdachte boekingen'. Alleen lezen en
  signaleren: de skill boekt niets. De vaste checklist voor de maand- of kwartaalafsluiting hoort
  bij maandafsluiting; het opruimen van openstaande posten bij afletteren.
---

# Grootboek Anomalie-detectie

Automatische controle op veelvoorkomende boekingsfouten en onregelmatigheden. Bespaart de
boekhouder uren handmatig speurwerk en verhoogt de betrouwbaarheid van de administratie. Deze
skill werkt in **elke** administratie omdat hij classificeert op **rekeningtype**
(`GLAccount.Type` en `BalanceType`), niet op administratie-specifieke grootboeknummers,
-namen of codebereiken.

## Waarom dit generiek is (lees dit eerst)

Grootboeknummers verschillen per administratie: 1050 is niet altijd een kruispost, 4100 niet
altijd kantoorkosten. Wat wél in elke Exact Online-administratie identiek is, is het veld `Type`
op de grootboekrekening, een vaste platform-brede classificatie (bijv. 12 = Bank, 24 = VAT,
90 = General). **Selecteer op `Type`, nooit op vast nummer, naam of codebereik.** Zo blijft de
detectie correct, ongeacht het rekeningschema van de klant.

> Vuistregel: haal de relevante rekeningen altijd eerst live op met GLAccounts (op `Type`),
> lees hun `Code` uit de response, en gebruik díe codes in de saldo-query's. Nooit een
> aangenomen bereik als `1050-1099` in een filter zetten.

## Waarom anomalie-detectie

Zelfs in goed bijgehouden administraties sluipen fouten erin: een factuur op de verkeerde
grootboekrekening, een dubbele boeking door een importfout, of een tussenrekening die vergeten
is. Handmatig controleren is tijdrovend en foutgevoelig. Geautomatiseerde detectie pakt de
meest voorkomende problemen op.

> In alle voorbeelden hieronder staat `<jaar>` voor het boekjaar dat je controleert. Bepaal dat
> aan het begin (huidig boekjaar of wat de gebruiker vraagt) en vul het overal in, gebruik geen
> vast jaartal.

## Stap 0: administratie kiezen

Roep `get_started` aan. Heeft de gebruiker meer dan één administratie, laat hem dan kiezen
(`get_divisions` of `list_administrations`). Stuur daarna bij elke `read_operation` en
`analyze_data` het administratienummer expliciet mee in `division` (een getal), ook als je het
eerder al gebruikte. Lees in de respons ook het abonnement af, zie de tier-gate hieronder.

## Controle-categorieën

### 1. Tussenrekeningen die niet op nul staan

De belangrijkste controle. Tussenrekeningen (kruisposten, vraagposten, tussenrekening
uitgestelde kosten/omzet, PSP-tussenrekeningen) horen op nul te staan aan het einde van een
periode.

**Stap 1a, identificeer de kandidaten via Type:**

**Tool: `read_operation`** (deze tool doet alleen GET en heeft geen `operation`-parameter)

```json
{
  "service": "Financial",
  "entity": "GLAccounts",
  "division": {division},
  "filters": { "Type": [32, 60, 90] },
  "select": "Code,Description,Type,TypeDescription,BalanceType"
}
```

**BELANGRIJK**: Tussenrekeningen worden NIET gevonden via Type [20, 22, 24]:
- Type 20 = Accounts Receivable (Debiteuren)
- Type 22 = Accounts Payable (Crediteuren)
- Type 24 = VAT (BTW-rekeningen)

**Werkelijke tussenrekeningen hebben doorgaans deze Types:**
- **Type 90** (General): uitzoekrekening, tussenrekening lonen, uitgestelde kosten/omzet,
  PSP-tussenrekening, incasso te ontvangen, de meeste tussenrekeningen.
- **Type 32** (Other assets): sommige kruisposten. Hier staan ook deelnemingen, leningen en
  rekening-courant; die horen niet op nul.
- **Type 60** (Current portion of debt): in sommige rekeningschema's de rekeningen "nog te
  ontvangen facturen" en "te betalen bedragen".

Type 90 bevat ook resultatenrekeningen (`BalanceType` W); die vallen in stap 1b af.

**Stap 1b, beoordeel álle balansrekeningen uit die set en gebruik omschrijving-trefwoorden
alleen om te prioriteren.** Type 90 (General) bevat óók gewone grootboekrekeningen, maar een
naam is geen classificatie: filter dus niets weg op naam. Neem alle rekeningen met
`BalanceType = 'B'` uit stap 1a mee in de saldocontrole van stap 2, en markeer de rekeningen
waarvan de `Description` (case-insensitive) een van deze trefwoorden bevat als waarschijnlijke
tussenrekening, die komen bovenaan het rapport:

`tussenrekening`, `tussenrek`, `kruispost`, `uitzoek`, `vraagpost`, `te ontvangen`,
`te betalen`, `nog te`, `psp`, `mollie`, `stripe`, `paypal`, `adyen`, `buckaroo`, `betaalprovider`,
`incasso`, `uitgestelde`, `overloop`, `transitoria`, `clearing`, `suspense`, `interim`,
`wip`, `onderhanden`.

Een rekening met saldo die niet op de lijst staat, toon je ook, als "controleer of dit een
tussenrekening is". Laat de gebruiker bevestigen welke rekeningen op nul horen te staan: de
trefwoordlijst is een hulpmiddel, geen classificatie.

**Let op de limiet van 60 records per pagina.** Een groot rekeningschema kan meer dan 60
rekeningen met Type 32 of 90 hebben. Staat er een `next_page.page_token` of een
`truncation_warning` in de respons, blader dan door met `page_token` tot de lijst compleet is.

**Stap 2, controleer het saldo per gevonden rekening.** Gebruik de `Code`-waarden uit stap 1,
niet een aangenomen bereik. Via ReportingBalance (aanbevolen, altijd actueel):

**Tool: `read_operation`**

```json
{
  "service": "Financial",
  "entity": "ReportingBalance",
  "division": {division},
  "filters": {
    "GLAccountCode": ["<code1 uit stap 1>", "<code2>", "<...>"],
    "ReportingYear": <jaar>
  },
  "select": "GLAccountCode,GLAccountDescription,ReportingPeriod,Amount,Type"
}
```

Een array in `GLAccountCode` haalt meerdere rekeningen in één aanroep op (houd het bij een
tiental per aanroep). Per rekening en periode kunnen er meerdere rijen zijn (per boekingstype
en kostenplaats): tel ze op.

**CRUCIAAL, ReportingBalance bevat mutaties, NIET saldi, en de openingsbalans zit er niet in.**
Er bestaat geen periode 0 of beginsaldo-rij: met `ReportingYear` krijg je alleen de mutaties
van dat jaar. Haal de openingsbalans van het lopende boekjaar apart op:

```json
{
  "service": "Openingbalance",
  "entity": "CurrentYear/AfterEntry",
  "division": {division},
  "filters": { "GLAccountCode": ["<code1 uit stap 1>", "<code2>", "<...>"] }
}
```

Saldo = `Amount` uit de openingsbalans + SUM(`Amount`) uit ReportingBalance over de periodes
tot en met de periode die je beoordeelt. Een rekening zonder rij in de openingsbalans begon het
jaar op nul. Controleer je het vorige boekjaar, gebruik dan `PreviousYear/AfterEntry`. Sla je
de openingsbalans over, dan mis je elk saldo dat uit een vorig jaar is meegenomen, en dat zijn
bij tussenrekeningen juist de posten die zijn blijven hangen.

**Uitzondering**: rekeningen voor uitgestelde kosten/omzet mogen bewust een saldo hebben bij
doorlopende contracten. Wijst de omschrijving daarop (`uitgesteld`, `overloop`, `transitoria`),
markeer ze dan als "controle" in plaats van "fout" en laat de gebruiker het bevestigen.

**Via analyze_data (als alternatief, check eerst sync-status)**, geef ook hier de dynamisch
gevonden codes mee in plaats van een bereik:

**Tool: `analyze_data`**

```json
{
  "division": {division},
  "query": {
    "table": "Financial/TransactionLines",
    "select": ["GLAccountCode", "GLAccountDescription"],
    "aggregations": [
      { "function": "SUM", "column": "AmountDC", "alias": "Saldo" }
    ],
    "groupBy": ["GLAccountCode", "GLAccountDescription"],
    "filters": [
      { "column": "GLAccountCode", "operator": "IN", "values": ["<code1>", "<code2>", "..."] },
      { "column": "t0.Type", "operator": "!=", "value": 310 }
    ]
  }
}
```

Zonder jaarfilter is de SUM over alle boekjaren voor een balansrekening het saldo van nu: de
beginstand zit erin, je hoeft geen openingsbalans op te tellen. Zet je er wel een jaarfilter
op, dan krijg je alleen de mutaties van dat jaar.

**Waarom `t0.Type != 310`**: deze query heeft bewust geen jaarfilter en loopt dus over alle
boekjaren heen. Type 310 zijn de jaarafsluitingsboekingen, die bij het afsluiten elke
resultatenrekening van dat jaar tegen zichzelf wegboeken, waardoor een afgesloten jaar zonder
deze uitsluiting op ongeveer nul uitkomt. Neem dezelfde uitsluiting op in élke analyze_data-query
die een afgesloten boekjaar raakt of meerdere boekjaren vergelijkt.

**Let op**: Check altijd `list_available_tables` of analyze_data gesynchroniseerd is.
Bij status `syncing` geeft analyze_data incomplete data, val terug op ReportingBalance.

### Tier-gate: op Essentials vervalt een deel van deze skill

`analyze_data` en `list_available_tables` bestaan alleen op Trial en Analytics, en analyse kan
per administratie uitstaan (`ADMINISTRATION_TIER_RESTRICTED`). Meldt `analyze_data`
`SYNC_IN_PROGRESS`, dan wordt de analyse-omgeving nog ingericht: dat is tijdelijk en zegt niets
over het abonnement, maar voor dit moment geldt dezelfde terugval. Op Essentials (tier 2) of bij een
administratie zonder analyse vallen de categorieën 2, 3 en 4 hieronder weg: die draaien
uitsluitend op analyze_data. Sla ze niet stil over, maar zeg tegen de gebruiker welke controles
je wel en niet hebt kunnen doen, en gebruik voor de rest de REST-route:

- **Categorie 1 (tussenrekeningen)** en **categorie 5 (balans-plausibiliteit)** werken volledig
  via GLAccounts + ReportingBalance en zijn dus onbeperkt beschikbaar.
- **Categorie 2 (afwijkende bedragen)**: haal per verdachte rekening de mutaties per periode op
  met ReportingBalance en beoordeel de uitschieters handmatig. Dat is grover dan de
  analyze_data-route en werkt alleen rekening voor rekening, niet administratie-breed.
- **Categorie 3 (dubbele boekingen)** en **categorie 4 (rekeningen met weinig boekingen)** zijn
  op Essentials niet betrouwbaar te doen: die vergen een aggregatie over alle boekingsregels van
  een boekjaar, en `read_operation` levert er maximaal 60 per pagina. Meld dat, en noem de
  Analytics-tier als de route die dit wel mogelijk maakt (bij een administratie met analyse uit:
  de eigenaar zet het aan, niets upgraden).

### 2. Afwijkende bedragen (outlier detectie)

Zoek boekingen die significant afwijken van het gebruikelijke op dezelfde grootboekrekening.
Een factuur van € 50.000 op een rekening waar normaal € 500-facturen staan, is verdacht.

**Tool: `analyze_data`**

```json
{
  "division": {division},
  "query": {
    "table": "Financial/TransactionLines",
    "select": ["GLAccountCode", "GLAccountDescription"],
    "aggregations": [
      { "function": "AVG", "column": "AmountDC", "alias": "Gemiddeld" },
      { "function": "MAX", "column": "AmountDC", "alias": "Maximum" },
      { "function": "MIN", "column": "AmountDC", "alias": "Minimum" },
      { "function": "COUNT", "column": "ID", "alias": "Aantal" }
    ],
    "groupBy": ["GLAccountCode", "GLAccountDescription"],
    "filters": [
      { "column": "FinancialYear", "operator": "=", "value": <jaar> },
      { "column": "Type", "operator": "!=", "value": 310 }
    ],
    "limit": 2000
  }
}
```

Geef altijd een `limit` mee die ruim boven het aantal rekeningen ligt: zonder `limit` krijg je
100 rijen in willekeurige volgorde en de respons zegt niet dat er meer zijn. Krijg je precies
het aantal van `limit` terug, dan is de lijst afgekapt.

**Kies de drempel robuust.** De DSL kent alleen SUM, COUNT, AVG, MIN, MAX en COUNT_DISTINCT,
dus er is geen standaarddeviatie beschikbaar: reken niet met spreiding. Een naïeve ratio-regel
als "MAX > 10× gemiddelde" faalt bovendien op rekeningen waar debet en credit elkaar bijna
opheffen, want daar ligt het gemiddelde dicht bij nul en wordt bijna élke boeking onterecht als
outlier gemarkeerd. Gebruik daarom:

- **Primair een absolute-bedragdrempel die past bij de rekening**: markeer regels boven een
  bedrag dat duidelijk buiten het gebruikelijke ligt op díe rekening, bijvoorbeeld boven
  € 10.000 waar het gemiddelde onder € 1.000 ligt.
- **Als tweede signaal de afstand tussen MAX, MIN en het gemiddelde.** Ligt MAX een orde van
  grootte boven het gemiddelde én is dat gemiddelde duidelijk niet nul, dan is dat een kandidaat.
- **Sla rekeningen met een gemiddelde rond nul over voor elke ratio-vergelijking** en beoordeel
  die uitsluitend op absolute bedragen.

Filter rekeningen met slechts 1-2 boekingen uit (te weinig data voor een betrouwbaar beeld).
Haal daarna de specifieke boekingen op voor nader onderzoek.

### 3. Potentiële dubbele boekingen

Laat de database het zware werk doen in plaats van 5000 ruwe regels op te halen en met het oog
te vergelijken, want bij grotere administraties valt data buiten zo'n limiet weg (stille misser).
Aggregeer server-side op relatie + bedrag + datum, en alleen over de factuurregels op de
crediteurenrekeningen: rekeningtype `t1.Type = 22` en boekingstype `t0.Type` 30 of 31 (inkoop
en creditnota inkoop). Zo telt elke factuur één keer. Zonder het rekeningtype leveren gewone
boekingen met meerdere gelijke regels (zelfde relatie, datum en bedrag op kosten- of
btw-regels) valse dubbelen op; zonder het boekingstype tellen ook de betalingen, betalings- en
koersverschillen op de crediteurenrekening mee. Draai dezelfde query daarna met `t1.Type = 20`
en `t0.Type` 20 of 21 voor de verkoopkant.

**Tool: `analyze_data`**

```json
{
  "division": {division},
  "query": {
    "table": "Financial/TransactionLines",
    "joins": [{
      "table": "Financial/GLAccounts", "type": "INNER",
      "on": { "leftColumn": "GLAccountCode", "rightColumn": "Code" }
    }],
    "select": ["AccountName", "AmountDC", "Date"],
    "aggregations": [
      { "function": "COUNT_DISTINCT", "column": "EntryNumber", "alias": "Aantal" }
    ],
    "groupBy": ["AccountName", "AmountDC", "Date"],
    "orderBy": [{ "column": "Aantal", "direction": "DESC" }],
    "filters": [
      { "column": "t1.Type", "operator": "=", "value": 22 },
      { "column": "t0.Type", "operator": "IN", "values": [30, 31] },
      { "column": "FinancialYear", "operator": "=", "value": <jaar> }
    ],
    "limit": 200
  }
}
```

**De DSL kent geen HAVING**, dus je kunt niet server-side op `COUNT > 1` filteren. Sorteer in
plaats daarvan aflopend op de telling en negeer in de output alle rijen met Aantal 1. Omdat
COUNT aflopend sorteert, staat elke echte dubbele boeking boven elke unieke regel, dus tot aan
de limiet mis je niets. Staat er op de laatste rij nog een Aantal van 2 of meer, verhoog dan de
limiet: er kunnen meer kandidaten zijn. Een treffer is een kandidaat, geen bewijs: twee losse
aankopen bij dezelfde leverancier op dezelfde dag voor hetzelfde bedrag (tegoed opwaarderen,
twee abonnementen) zien er hetzelfde uit.

Voor elke kandidaat-combinatie haal je daarna de onderliggende regels op (EntryNumber,
Description, factuurnummer) om te bevestigen of het echt een dubbel is. Houd rekening met
terugkerende facturen: maandelijks dezelfde leverancier en bedrag is normaal, check of de
beschrijvingen/factuurnummers verschillen en of de datums minstens ongeveer een maand uit elkaar
liggen. Wil je ook near-duplicates (binnen enkele dagen) vangen, groepeer dan op een afgekapte
datum (bijv. per week) of vergelijk de kandidaten met dezelfde AccountName+AmountDC op
datum-afstand.

### 4. Boekingen op ongebruikelijke rekeningen

Zoek rekeningen die maar 1-2 boekingen per jaar hebben, dit kan duiden op een verkeerde
rekeningkeuze:

**Tool: `analyze_data`**

```json
{
  "division": {division},
  "query": {
    "table": "Financial/TransactionLines",
    "select": ["GLAccountCode", "GLAccountDescription"],
    "aggregations": [
      { "function": "COUNT", "column": "ID", "alias": "Aantal_Boekingen" },
      { "function": "SUM", "column": "AmountDC", "alias": "Totaal" }
    ],
    "groupBy": ["GLAccountCode", "GLAccountDescription"],
    "filters": [
      { "column": "FinancialYear", "operator": "=", "value": <jaar> }
    ],
    "orderBy": [{ "column": "Aantal_Boekingen", "direction": "ASC" }]
  }
}
```

Rekeningen met slechts 1-2 boekingen per jaar zijn verdacht (tenzij het bewust eenmalige
posten zijn zoals afschrijvingen, jaarwerk-boekingen, of BTW-correcties).

### 5. Balans-plausibiliteit

Controleer of de balans "logisch" is. De signalen hieronder betreffen verschillende
rekeningtypes, dus bepaal de betrokken rekeningen via hun `Type` en beoordeel dan het saldo:
- **Bank negatief zonder kredietfaciliteit** → rekeningen met `Type` 12 (Bank), ook 10/14/16.
- **Debiteurensaldo negatief** (vooruitbetalingen zijn ok, maar signaleer) → `Type` 20.
- **Crediteurensaldo positief** (leverancier is jou geld schuldig) → `Type` 22.

Haal per relevant type de rekeningen op via GLAccounts (met `read_operation`) en controleer het
cumulatieve saldo via de openingsbalans plus ReportingBalance, precies zoals in stap 2 van de
tussenrekeningen. Voor het totaal van debiteuren en crediteuren is er een snellere weg:
`Read/AgingOverview` geeft in één aanroep het totaal en de ouderdomsgroepen, en dat totaal is
gelijk aan het grootboeksaldo. Gebruik geen enkel `Type 40`-filter voor deze controles: Type 40 in
ReportingBalance duidt op bank-/kasboekingen en dekt debiteuren/crediteuren niet.

## Rapportage

Neem rekeningcodes en -omschrijvingen over zoals ze in de administratie heten. Onderstaand
format is een **voorbeeld met fictieve nummers**, vul het met de werkelijke data:

```
Grootboek Anomalie-rapport, <periode> <jaar>
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Stand per [datum]

Gecontroleerd: X boekingsregels over Y periodes

[KRITIEK] Tussenrekeningen met saldo:
   • <code> Kruisposten:                   € 498,40  (2 openstaande regels)
   • <code> Kruisposten liquide middelen:  €  31,29  (1 regel)

[CONTROLE] Tussenrekeningen met bewust saldo:
   • <code> Uitgestelde kosten:            € 7.073,51  (doorlopende contracten)
   • <code> Uitgestelde omzet:             € 5.483,20  (doorlopende contracten)
   [OK] <code> Incasso te ontvangen:      € 0,00

[LET OP] Afwijkende bedragen:
   • <rek> Kantoorkosten:  € 8.500 op 15-jan (gemiddelde op deze rekening € 340)
     → Boeking #<nr>, omschrijving: "Nieuwe laptops"
     → Mogelijk: Investering i.p.v. kosten? Controleer activering.

[LET OP] Potentiële dubbelen:
   • Leverancier X, € 1.250,00 op 10-jan en 12-jan
     → Factuurnr verschilt (F-001 vs F-002) → waarschijnlijk geen dubbel

[OK] Balans-plausibiliteit: geen onlogische saldi gevonden
[INFO] Ongebruikelijke rekeningen: 3 rekeningen met 1 boeking
   → <rek> Kosten Servers/Hosting: € 455,48, controleer classificatie

Samenvatting:
  Kritiek:      2 items (tussenrekeningen met onverklaard saldo)
  Waarschuwing: 2 items (outlier + mogelijke dubbelen)
  Info:         1 item (ongebruikelijke rekening)
```

Vermeld in het rapport welke categorieën je hebt kunnen draaien. Op Essentials zijn dat er
minder, zie de tier-gate hierboven.

## API-gedrag om rekening mee te houden

| Verwachting | Correct | Toelichting |
|----------------|---------|-------------|
| GLAccounts Type [20, 22, 24] voor tussenrekeningen | Type [32, 90], alle balansrekeningen met saldo; trefwoorden alleen om te prioriteren | Type 20=Debiteuren, 22=Crediteuren, 24=VAT, dit zijn GEEN tussenrekeningen |
| Tussenrekeningen via vast codebereik (1050-1099 e.d.) of op naam wegfilteren | GLAccounts op Type → codes uit de response in de saldo-query | Codebereiken verschillen per administratie |
| Hardcoded GLAccountCodes | Altijd eerst GLAccounts opzoeken | Rekeningnummers variëren per administratie |
| Outlier = MAX > 10× gemiddelde, of > 3× stdev | Absolute-bedragdrempel per rekening | De DSL kent geen STDDEV, en bij een gemiddelde rond nul markeert de ratio-regel bijna alles onterecht |
| Dubbelen: 5000 regels ophalen en met het oog vergelijken | Server-side GROUP BY relatie+bedrag+datum op de factuurregels van crediteuren of debiteuren (`t1.Type` 22 met `t0.Type` 30/31, of `t1.Type` 20 met `t0.Type` 20/21), aflopend sorteren op de telling | De DSL heeft geen HAVING; COUNT aflopend sorteren zet elk dubbel bovenaan |
| SUM over een afgesloten boekjaar geeft de mutaties | Sluit `t0.Type = 310` uit | De jaarafsluiting boekt elke resultatenrekening van dat jaar tegen zichzelf weg |
| analyze_data SUM met jaarfilter = saldo | Met jaarfilter: alleen de mutaties van dat jaar. Zonder jaarfilter: het saldo van een balansrekening | Via REST: openingsbalans (`Openingbalance`, `CurrentYear/AfterEntry`) + ReportingBalance |
| ReportingBalance van een jaar bevat de beginstand | Nee, alleen mutaties; er is geen periode 0 | Openingsbalans apart ophalen |
| analyze_data altijd actueel | analyze_data kan status 'syncing' hebben | Check list_available_tables, val terug op ReportingBalance |
| analyze_data beschikbaar op elke tier | Alleen op Trial en Analytics | Op Essentials vervallen categorie 2, 3 en 4 |
| `read_operation` levert onbeperkt records | Maximaal 60 per pagina | Blader met `page_token` zolang er een `next_page` is |
| `division` weglaten | Altijd expliciet meesturen | De server kan niet zien uit welk gesprek een aanroep komt |
| service: "Financial", entity: "TransactionLines" | service: "Financialtransaction", entity: "TransactionLines" | TransactionLines zit in de Financialtransaction-service (bij gebruik via `read_operation`) |

## Communicatie

- Begin altijd met de meest kritieke bevindingen (tussenrekeningen)
- Geef bij elke anomalie een mogelijke verklaring EN een aanbevolen actie
- Wees voorzichtig met het label "fout", het kan ook een bewuste boeking zijn
- Vermeld dat uitgestelde kosten/omzet bewust een saldo kunnen hebben; herken die aan de
  omschrijving, niet aan een vast nummer
- Zeg expliciet welke controle-categorieën je niet hebt kunnen draaien en waarom
- Bij jaarwerk: bied aan om bevindingen als checklist te exporteren
- Adviseer contact met accountant bij complexe correcties
- Gebruik € Nederlands formaat (€ 1.234,56)
- Vermeld altijd "Stand per [datum]", cijfers zijn momentopnames
