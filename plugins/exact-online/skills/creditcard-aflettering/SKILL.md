---
name: creditcard-aflettering
description: >
  Deze skill moet gebruikt worden wanneer de gebruiker een creditcard- of PSP-afschrift volledig
  in Exact Online wil verwerken: transacties uit de PDF halen, openstaande inkoopfacturen matchen,
  als BankEntry importeren en afletteren via MatchSets. Regels zonder factuur gaan nooit
  automatisch naar een kostenrekening. Triggers: 'creditcard afletteren', 'creditcard verwerken',
  'creditcard afschrift importeren', 'PSP afletteren', 'Mollie verwerken', 'Stripe verwerken'.
  Begint altijd bij een afschrift (PDF) dat nog niet in Exact staat. Voor het afletteren van
  posten die al in Exact geboekt zijn (bankregels, ontvangsten, creditnota's) is de skill
  afletteren bedoeld; voor het betalen van openstaande facturen de skill betaalvoorstel.
---

# Creditcard-aflettering, van PDF tot afgeletterd

Volledige verwerking van een creditcard- of PSP-afschrift in vijf fasen:

```
Fase 0 → Intake                 Dagboek en rekeningnummers ophalen bij de gebruiker
Fase 1 → PDF inlezen            Transacties extraheren en structureren
Fase 2 → Voorbereiding          GUIDs en openstaande facturen ophalen
Fase 2.5 → Ontbrekende facturen Overzicht presenteren + wachten op actie gebruiker
Fase 3 → BankEntry import       Transacties aanmaken in Exact Online dagboek
Fase 4 → Afletteren             MatchSets per factuur
```

> **Regel**: Regels zonder factuur worden **nooit automatisch op een kostenrekening
> geboekt**. Ze worden altijd eerst in een overzicht gepresenteerd. De gebruiker beslist
> per regel: factuur uploaden/aanmaken, alvast op crediteuren boeken, of expliciet
> toestemming geven voor directe kostenboeking, inclusief de gewenste rekening.

## Welke tool wanneer

| Tool | Waarvoor |
|------|----------|
| `read_operation` | Alle GET-queries: dagboek, GLAccounts, leveranciers, openstaande facturen, TransactionLines. Levert maximaal 60 records per pagina (op Bulk-endpoints 1000). |
| `write_operation` | Alle schrijfacties: BankEntry POST, BankEntryLine POST, BankEntry DELETE, MatchSets POST. `division` is verplicht. |

Stuur bij elke aanroep het administratienummer mee in `division` (een getal), ook als je het
eerder al gebruikte: de server kan niet zien uit welk gesprek een aanroep komt.

**Schrijven gaat altijd in twee stappen.** Toon eerst het overzicht van wat je gaat boeken en
wacht op akkoord van de gebruiker. Roep `write_operation` dan aan zonder `confirmed`: je krijgt
een preview met eventuele ontbrekende velden en de administratie. Pas na die preview roep je
dezelfde aanroep opnieuw aan met `confirmed: true`. Controleer in elk antwoord het veld
`administration` voordat je een boeking als geslaagd meldt, en controleer het resultaat daarna
met een `read_operation`. De voorbeelden hieronder tonen de bevestigde aanroep.

Zo ziet de preview eruit: `confirmation_required: true`, `action`, de ingestuurde `data`,
`administration` (nummer en naam) en `required_fields`. Ontbreekt er een verplicht veld, dan
staat dat in `missing_fields` en in een `warning` ("ONTBREKENDE VELDEN"); vul het aan voordat je
bevestigt. De preview rekent niets na: saldo, periode en rekeningen controleert Exact pas bij de
uitvoering. MatchSets heeft een eigen preview, zie Fase 4c.

Op Bulk-endpoints pagineer je met de `page_token` uit `next_page.page_token` van de vorige
respons. `skip` wordt daar niet geaccepteerd, en een `select` is verplicht.

---

## Fase 0: Intake, configuratie ophalen

Roep eerst `get_started` aan. Heeft de gebruiker meer dan één administratie, laat hem dan
kiezen (`get_divisions` of `list_administrations`) en onthoud het nummer als `{division}`.

Deze skill werkt in elke administratie. Bepaal daarom de dagboeken en rekeningen live uit de
administratie op basis van hun **type**, en gebruik geen vaste "standaard"-nummers. Die
verschillen per organisatie en leiden bij een andere klant tot een verkeerde boeking.

**Creditcarddagboek.** Vraag welk dagboek het is (code of naam) of leid het af. Bankdagboeken
hebben `Type` 12; een creditcard- of PSP-dagboek staat soms als een apart banktype. Verifieer:

**Tool: `read_operation`**

```json
{
  "service": "Financial", "entity": "Journals", "division": {division},
  "filters": {"Code": "{dagboekcode}"},
  "select": "Code,Description,Type,GLAccount,GLAccountCode"
}
```

Verwacht een bankdagboek (Type 12; een correct ingericht creditcard- of PSP-dagboek kan afwijken).
Meld het gevonden type aan de gebruiker in plaats van hard te stoppen bij een ander type, zodat een
legitiem creditcarddagboek niet onterecht wordt geweigerd.

**Crediteurenrekening, afleiden via Type 22, niet aannemen.** Crediteuren hebben
`GLAccount.Type` = 22 (Accounts payable). Haal ze op en kies bij meerdere de juiste samen met
de gebruiker:

**Tool: `read_operation`**

```json
{
  "service": "Financial", "entity": "GLAccounts", "division": {division},
  "filters": { "Type": [22] },
  "select": "ID,Code,Description,Type"
}
```

**Koersverschillenrekening, verplicht opvragen, geen default.** Koersverschil is een
W&V-kostenrekening zonder onderscheidend `Type`, dus een type-lookup is hier niet mogelijk.
Vraag de gebruiker expliciet welke grootboekrekening voor koersverschillen gebruikt wordt en
toon geen gesuggereerd standaardnummer. Bevestig de gekozen code voordat je verder gaat.

Bewaar voor de rest van de verwerking:
- `dagboekcode`, code van het creditcarddagboek
- `rek_crediteuren` / `guid_crediteuren`, code én GUID van de crediteurenrekening (Type 22)
- `rek_koersverschillen` / `guid_koersverschillen`, code én GUID, door de gebruiker opgegeven

---

## Fase 1: PDF inlezen en transacties structureren

Vraag de gebruiker het PDF-afschrift te uploaden als de bijlage ontbreekt.

Extraheer per transactieregel:

| Veld | Beschrijving | Voorbeeld |
|------|-------------|---------|
| `datum` | Transactiedatum | 2026-02-03 |
| `omschrijving` | Originele omschrijving uit PDF | "Supplier invoice" |
| `valuta` | Transactievaluta | USD / EUR |
| `bedrag_vreemd` | Bedrag in transactievaluta | 100.00 |
| `bedrag_eur` | Bedrag in EUR (afgeschreven) | 95.80 |
| `koersopslag` | Apart vermelde koersopslag | 0.38 |
| `leverancier` | Herkende leveranciersnaam | "Supplier B.V." |
| `factuurnummer` | Herkend factuurnummer uit omschrijving | "INV-2026-001" |
| `type` | `factuur` / `kosten` / `koersopslag` / `verrekening` | factuur |

**Speciale regels:**
- **Verrekening vorig overzicht**: positief bedrag, overslaan bij BankEntry aanmaken, verwerken via OpeningBalance
- **Koersopslagen**: apart vermeld in het afschrift, boek op `rek_koersverschillen` als losse BankEntryLine
- **Regels zonder factuur**: markeer als `ontbrekend`, worden **niet** automatisch verwerkt

Presenteer een gestructureerde tabel ter bevestiging vóór je verder gaat:

```
Datum      | Leverancier         | EUR     | Type         | Factuur / Actie
-----------|---------------------|---------|--------------|---------------------
2026-02-03 | Supplier A          | 1010,05 | factuur      | INV-2026-010
2026-02-05 | Supplier B          |   17,05 | ontbreekt    | factuur aanmaken?
2026-02-07 | Koersopslag Bank    |    0,38 | koersopslag  | → rek_koersverschillen
...
```

Vraag bevestiging of correcties vóór Fase 2.

---

## Fase 2: Voorbereiding in Exact Online

Voer de volgende lookups parallel uit:

### 2a. GUIDs ophalen voor vaste rekeningen

**Tool: `read_operation`**

```json
{
  "service": "Financial", "entity": "GLAccounts", "division": {division},
  "filters": {"Code": ["{rek_crediteuren}", "{rek_koersverschillen}"]},
  "select": "ID,Code,Description"
}
```
Bewaar: `guid_crediteuren`, `guid_koersverschillen`.
Kostenrekeningen worden pas opgezocht nádat de gebruiker ze expliciet heeft aangewezen in Fase 2.5.

### 2b. Leverancier GUIDs ophalen

**Tool: `read_operation`**

```json
{
  "service": "CRM", "entity": "Accounts", "division": {division},
  "filters": {"Name": ["{leverancier1}", "{leverancier2}", "..."]},
  "select": "ID,Name"
}
```
Maak een lookup-tabel: `leveranciersnaam → Account GUID`.

### 2c. Openstaande inkoopfacturen ophalen

**Tool: `read_operation`**

```json
{
  "service": "Bulk", "entity": "Cashflow/Payments", "division": {division},
  "filters": {"Status": [20, 30, 40]},
  "select": "ID,AccountName,AmountDC,InvoiceNumber,EntryNumber,Description,InvoiceDate"
}
```

**Haal de lijst volledig op vóórdat je gaat matchen.** Staat er in de respons een
`next_page.page_token` of een `truncation_warning`, dan is de lijst niet compleet: herhaal de
aanroep met de `page_token` uit `next_page.page_token` van de vorige respons en ga door tot er geen
vervolgpagina meer is. Bulk-endpoints accepteren geen `skip` en leveren tot 1000 records per pagina. Bij een grote crediteurenadministratie
kun je in plaats daarvan gericht per leverancier ophalen, met de namen uit Fase 1 als
`AccountName`-filter.

Sla je dit over, dan blijven de facturen op de volgende pagina's onzichtbaar. Hun afschriftregels worden
dan onterecht als `ontbrekend` bestempeld en belanden in de handmatige stop van Fase 2.5, terwijl
de factuur gewoon in Exact Online staat. Meld altijd hoeveel facturen je in totaal hebt opgehaald,
zodat de gebruiker kan zien dat de scan compleet was.

Match elke transactie uit Fase 1 aan een factuur. Match op **leverancier + factuurnummer +
bedrag**, waarbij het bedrag binnen een tolerantie mag vallen in plaats van exact gelijk te
zijn. Dat is belangrijk: juist bij vreemde valuta wijkt het in EUR afgeschreven bankbedrag
structureel af van het factuurbedrag (de reden dat de koersverschil-route in Fase 4 bestaat).
Een exacte-bedrag-eis zou precies die valutafacturen onterecht als "ontbrekend" bestempelen en
de koersverschil-afhandeling nooit laten aankomen.

Match-logica:
- **Exacte match** (leverancier + bedrag gelijk): direct koppelen.
- **Match met verschil** (leverancier klopt, factuurnummer herkenbaar, bedrag binnen tolerantie,
  bijvoorbeeld een paar procent of een vast bedrag door koersopslag): koppelen én markeren als
  "koersverschil", zodat Fase 4 het restant via `write_off` naar de koersverschillenrekening
  boekt. Toon het verschil in het overzicht zodat de gebruiker het kan controleren.
- **Geen betrouwbare match** (leverancier onbekend, of bedrag wijkt te veel af zonder plausibele
  valuta- of opslagverklaring): categorie "ontbrekend", door naar Fase 2.5.

Noteer per match: `factuur_EntryNumber`, `factuur_ID` en het eventuele bedragverschil.

### 2d. OpeningBalance ophalen

**Tool: `read_operation`**

```json
{
  "service": "Financialtransaction", "entity": "BankEntries", "division": {division},
  "filters": {"JournalCode": "{dagboekcode}"},
  "select": "EntryID,EntryNumber,OpeningBalanceFC,ClosingBalanceFC,FinancialYear,FinancialPeriod",
  "orderby": "FinancialYear desc,FinancialPeriod desc,EntryNumber desc",
  "top": 1
}
```
`OpeningBalanceFC` = `ClosingBalanceFC` van de chronologisch laatste boeking. De sortering op
FinancialYear, FinancialPeriod en pas daarbinnen EntryNumber levert die als eerste rij.
`EntryNumber desc` alleen geeft niet gegarandeerd de laatste boeking, want de nummering hoeft niet
gelijk te lopen met de datumvolgorde bij terugwerkende boekingen. Rond het saldo af op twee
decimalen: Exact kan een waarde als `253.53000000000003` teruggeven. Bij twijfel: laat de
gebruiker het slotsaldo van het vorige afschrift bevestigen. Geeft de aanroep geen rijen, dan is
dit de eerste boeking in het dagboek: gebruik 0.

**Verrekening vorig overzicht.** Een positief "verrekening"-bedrag bovenaan het afschrift is het
openstaande slotsaldo van het vorige overzicht. Dat hoort in `OpeningBalanceFC` te zitten en
wordt niet als losse BankEntryLine geboekt. Controleer expliciet dat het verrekenbedrag aansluit
op het `ClosingBalanceFC` van de vorige boeking; wijkt het af, meld dat en zoek uit waar het
verschil zit voordat je de BankEntry aanmaakt, anders faalt de saldovalidatie of wordt de
verrekening dubbel of helemaal niet geboekt.

---

## Fase 2.5: Ontbrekende facturen, overzicht en beslissing

**Stop hier** als er na Fase 2 nog transacties zijn zonder gekoppelde factuur.

Presenteer een overzicht van alle ontbrekende facturen:

```
ONTBREKENDE FACTUREN: actie vereist
══════════════════════════════════════════════════════════════════
 #  Datum      Leverancier      Bedrag    Omschrijving afschrift
────────────────────────────────────────────────────────────────
 1  05-02-2026 Supplier B       €  17,05  Subscription jan
 2  11-02-2026 Supplier C       €  84,13  Invoice feb 2026
══════════════════════════════════════════════════════════════════
Totaal ontbrekend: € 101,18

Voor elke regel, geef aan wat er moet gebeuren:
  A) Factuur wordt nog geüpload/aangemaakt in Exact Online
     → Geef aan wanneer dit gedaan is, dan gaan we verder
  B) Alvast op crediteuren boeken, factuur koppelen zodra beschikbaar
     → Geef aan en we boeken de regel op {rek_crediteuren} met leverancier
  C) Rechtstreeks op kostenrekening boeken (geen factuur beschikbaar)
     → Geef per regel de gewenste rekeningcode op
```

**Wacht op expliciete instructie van de gebruiker per regel** voordat je verdergaat naar Fase 3.

| Actie gebruiker | Wat de skill doet |
|-----------------|-------------------|
| "Factuur is aangemaakt" | Opnieuw ophalen via Cashflow/Payments (alle pagina's), dan matchen |
| "Boek alvast op crediteuren" | BankEntryLine op `guid_crediteuren` + leverancier GUID |
| "Boek op rekening X" | GUID van X ophalen, BankEntryLine op X boeken |
| Geen reactie / onduidelijk | Niet verder gaan, nogmaals vragen |

> **Nooit zelf een rekening kiezen of aanname doen.** De gebruiker moet altijd expliciet
> de rekening of actie benoemen. Bij twijfel: vragen.

Pas als alle regels een actie hebben gekregen: doorgaan naar Fase 3.

---

## Fase 3: BankEntry aanmaken in Exact Online

Maak één BankEntry aan met alle transacties als geneste BankEntryLines.

**Saldoberekening:**
```
ClosingBalance = OpeningBalance + som_alle_regels
```
Betalingen zijn **negatief**. Koersopslagen ook **negatief**.
Verrekening vorig overzicht: **niet** als BankEntryLine, verwerkt via OpeningBalance.

### POST BankEntry met geneste lines

**Tool: `write_operation`**

```json
{
  "service": "Financialtransaction",
  "entity": "BankEntries",
  "division": {division},
  "operation": "POST",
  "confirmed": true,
  "data": {
    "JournalCode": "{dagboekcode}",
    "FinancialYear": {jaar},
    "FinancialPeriod": {periode},
    "OpeningBalanceFC": {vorig_slotbalans},
    "ClosingBalanceFC": {berekend_slotbalans},
    "Currency": "EUR",
    "BankEntryLines": [
      {
        "Date": "{datum}",
        "Description": "{leverancier} {factuurnummer}",
        "AmountFC": -{bedrag},
        "GLAccount": "{guid_crediteuren}",
        "Account": "{guid_leverancier}"
      },
      {
        "Date": "{datum}",
        "Description": "Koersopslag {leverancier}",
        "AmountFC": -{koersopslag},
        "GLAccount": "{guid_koersverschillen}"
      }
    ]
  }
}
```

**Regels per type:**

| Type | GLAccount | Account | AmountFC |
|------|-----------|---------|----------|
| Factuur | `guid_crediteuren` | `guid_leverancier` | negatief |
| Alvast op crediteuren (geen factuur) | `guid_crediteuren` | `guid_leverancier` | negatief |
| Kosten (na expliciete bevestiging + rekening) | `guid_kostenrekening` | optioneel | negatief |
| Koersopslag (apart op afschrift) | `guid_koersverschillen` | leeg | negatief |

> **Koersopslagen** zijn apart vermelde bankkosten op het afschrift. Ze worden als losse
> BankEntryLines op `guid_koersverschillen` geboekt en horen altijd in de BankEntry.
> Ze worden **niet** in Fase 2.5 gepresenteerd als ontbrekende factuur.

Na aanmaken: noteer `EntryID` en `EntryNumber` uit de response (onder `data.d`). De boeking staat
dan op status 20 (open) in het opgegeven boekjaar en de opgegeven periode.

**Losse BankEntryLine toevoegen achteraf** (bijvoorbeeld een vergeten koersopslag):

**Tool: `write_operation`**

```json
{
  "service": "Financialtransaction", "entity": "BankEntryLines", "division": {division},
  "operation": "POST",
  "confirmed": true,
  "data": {
    "EntryID": "{EntryID}",
    "Date": "{datum}", "Description": "{omschrijving}",
    "AmountFC": -{bedrag}, "GLAccount": "{guid}"
  }
}
```

---

## Fase 4: Afletteren via MatchSets

### 4a. TransactionLine IDs bankregels ophalen

Filter op de crediteurenrekening via de al opgehaalde GUID (`guid_crediteuren`) in plaats van een
los ingevoerd nummer, zo hangt de afletter niet af van een handmatig correct getypt rekeningnummer.

**Tool: `read_operation`**

```json
{
  "service": "Financialtransaction", "entity": "TransactionLines", "division": {division},
  "filters": {"EntryNumber": "{EntryNumber}", "GLAccount": "{guid_crediteuren}"},
  "select": "ID,AmountDC,AccountName,Description"
}
```

Zonder het filter op de grootboekrekening krijg je ook de tegenregels op de bankrekening van het
dagboek terug, twee regels per afschriftregel. Koppel elke regel aan de afschriftregel op
leverancier, bedrag en omschrijving. Het teken draait om: een betaling die je als
`AmountFC: -100.00` hebt ingestuurd, staat op de crediteurenregel als `AmountDC: 100.00` (debet).
De openstaande factuur staat er als `-100.00` tegenover.

### 4b. TransactionLine IDs facturen ophalen

**Tool: `read_operation`**

```json
{
  "service": "Financialtransaction", "entity": "TransactionLines", "division": {division},
  "filters": {"EntryNumber": ["{entryNr1}", "{entryNr2}", "..."], "GLAccount": "{guid_crediteuren}"},
  "select": "ID,AmountDC,AccountName,EntryNumber"
}
```

### 4c. MatchSets per factuur

**Tool: `write_operation`**

```json
{
  "service": "Financial", "entity": "MatchSets", "division": {division},
  "operation": "POST", "confirmed": true,
  "data": {
    "matches": [
      {"line_id": "{bankregel_TL_ID}", "line_type": "TransactionLine"},
      {"line_id": "{factuur_TL_ID}", "line_type": "TransactionLine"}
    ]
  }
}
```

De preview van MatchSets (zonder `confirmed`) wijkt af van de gewone preview: hij bevat
`preview.lines` (dagboek, boekstuk, boekjaar, periode en bedrag per regel), `preview.gl_account`
en `preview.account` (codes van rekening en leverancier), `preview.total_difference` en
`preview.write_off_needed`, maar geen `administration`. Controleer daar de boekstuknummers en de
leverancier. Het geslaagde antwoord meldt `success: true`, "2 regels afgeletterd" en het
administratienummer in `division`.

Komen de bedragen niet op nul uit en geef je geen `write_off` mee, dan weigert al de preview met
`AMOUNT_MISMATCH` en het verschil in `details.total_difference`. Er is dan niets geboekt.

Bij **koersverschil** (bankbedrag wijkt af van factuurbedrag) boek je het restant weg via
`write_off` naar de door de gebruiker opgegeven koersverschillenrekening. Voeg dit veld toe binnen
`data` van dezelfde `write_operation`:

**Tool: `write_operation`, binnen `data`**

```json
"write_off": {
  "gl_account_code": "{rek_koersverschillen}",
  "date": "{datum_afschrift}"
}
```

> **Laat `type` weg.** Het veld is optioneel. De debet- of creditzijde volgt vanzelf uit het
> verschil: betaal je minder dan het factuurbedrag, dan komt het verschil credit op de opgegeven
> rekening, betaal je meer, dan debet. Exact boekt de afboeking als een eigen memoriaalboeking met
> de omschrijving "Betalingsverschil" (leverancier tegen de opgegeven rekening), in het boekjaar
> en de periode van de **eerste** regel in `matches`. Zet daarom de bankregel voorop. Controleer na
> de eerste match dat het bedrag op de koersverschillenrekening het teken heeft dat je op grond
> van het verschil uit Fase 2c verwacht, en noem het boekstuk van de afboeking in het eindoverzicht.

### 4d. N:1 matching (meerdere bankregels naar 1 factuur)

**Tool: `write_operation`, veld `data`**

```json
{
  "matches": [
    {"line_id": "{bankregel_1}", "line_type": "TransactionLine"},
    {"line_id": "{bankregel_2}", "line_type": "TransactionLine"},
    {"line_id": "{factuur_TL_ID}", "line_type": "TransactionLine"}
  ]
}
```

Bij N:1 met resterend verschil: match alleen de beschikbare factuur af. De bankregel
blijft voor het restant open staan totdat de bijbehorende factuur beschikbaar is.

---

## Verificatie

**Tool: `read_operation`**

```json
{
  "service": "Bulk", "entity": "Cashflow/Payments", "division": {division},
  "filters": {"Status": [20, 30, 40]},
  "select": "AccountName,AmountDC,InvoiceNumber"
}
```

Pagineer ook hier met `page_token` tot de lijst compleet is, anders lijkt een factuur afgeletterd
terwijl hij alleen op een volgende pagina stond.

Controleer daarnaast de bankregels zelf. `Cashflow/Payments` bevat alleen facturen; een
afschriftregel die op crediteuren is geboekt maar nog aan geen factuur hangt, staat in
`Read/PayablesList` met `InvoiceNumber` 0 en een negatief bedrag:

**Tool: `read_operation`**

```json
{
  "service": "Read", "entity": "PayablesList", "division": {division},
  "filters": {"InvoiceNumber": 0},
  "select": "HID,AccountName,Amount,Description,EntryNumber,JournalCode"
}
```

Na een volledige verwerking staan hier van dit afschrift (`EntryNumber` van de BankEntry) alleen
nog de regels uit de categorie "op crediteuren geboekt, wacht op factuur".

Presenteer een eindoverzicht:
- Afgeletterd
- Koersverschil geboekt op koersverschillenrekening
- Geboekt op kostenrekening (geen factuur)
- Op crediteuren geboekt, wacht op factuur
- Niet verwerkt (periodegrens of ontbrekende factuur)

---

## Snelle referentie

| Actie | Tool | Service | Entity | Methode |
|-------|------|---------|--------|---------|
| Dagboek verifiëren | `read_operation` | Financial | Journals | GET |
| GLAccount GUIDs | `read_operation` | Financial | GLAccounts | GET |
| Leverancier GUIDs | `read_operation` | CRM | Accounts | GET |
| Openstaande facturen | `read_operation` | Bulk | Cashflow/Payments | GET |
| Vorig banksaldo | `read_operation` | Financialtransaction | BankEntries | GET |
| TL IDs ophalen | `read_operation` | Financialtransaction | TransactionLines | GET |
| Ongekoppelde betalingen | `read_operation` | Read | PayablesList | GET |
| BankEntry aanmaken | `write_operation` | Financialtransaction | BankEntries | POST |
| Losse BankEntryLine toevoegen | `write_operation` | Financialtransaction | BankEntryLines | POST |
| BankEntry verwijderen | `write_operation` | Financialtransaction | BankEntries | DELETE |
| Afletteren | `write_operation` | Financial | MatchSets | POST |

Elke `write_operation` vereist `division`. Zonder `confirmed: true` krijg je alleen een preview;
die preview komt altijd eerst, na akkoord van de gebruiker op het overzicht.

Zie `references/beperkingen-en-fouten.md` voor foutmeldingen en workarounds.
