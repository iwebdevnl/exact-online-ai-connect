---
name: betaalvoorstel
description: >
  Gebruik deze skill wanneer de gebruiker wil weten welke leveranciers hij deze week, deze maand
  of tot een bepaalde datum moet betalen in Exact Online. De skill leest de openstaande crediteuren,
  groepeert ze per vervaldatum, valuta en leverancier, toont kortingstermijnen, al verlopen posten
  en creditnota's die verrekend kunnen worden, en waarschuwt bij leveranciers zonder IBAN of met
  een recent gewijzigd IBAN. Leest alleen en maakt niets aan in Exact. Optioneel levert hij een
  SEPA-betaalbestand (pain.001) als download, voor elke bank. Triggers: 'betaalvoorstel',
  'betaalrun', 'wat moet ik deze week betalen', 'welke facturen vervallen', 'te betalen
  crediteuren', 'betaalbatch', 'betaalbestand', 'pain.001', 'SEPA-bestand', 'leveranciers
  betalen', 'betalen met korting', 'buitenlandse betaling'. Niet voor een liquiditeitsprognose of
  kasstroom over meerdere maanden (cashflow-analyse) en niet voor het afletteren van betalingen die
  al gedaan zijn (afletteren).
---

# Betaalvoorstel crediteuren

Maakt een betaalvoorstel uit de openstaande crediteuren van één Exact Online-administratie: wat
moet er betaald worden, wanneer, aan wie, en waar moet je eerst naar kijken. Deze skill leest
alleen. Hij zet niets klaar voor betaling in Exact, maakt geen betaalbatch aan in Exact en wijzigt
geen bankgegevens. Een betaalbestand is een download die de gebruiker zelf bij zijn bank inleest.

```
Stap 0  Start             get_started, administratie kiezen, division vastleggen
Stap 1  Vragen            periode, eigen rekening, wat mee moet
Stap 2  Open posten       Bulk/Cashflow/Payments (of analyze_data bij grote sets)
Stap 3  Bankgegevens      CRM/BankAccounts per leverancier: ontbrekend, geblokkeerd, gewijzigd
Stap 4  Indelen           verlopen, in periode, korting, creditnota's, niet zelf te betalen
Stap 5  Voorstel tonen    per vervaldatum, valuta en leverancier, met waarschuwingen
Stap 6  Optioneel         SEPA-betaalbestand (pain.001)
```

## Stap 0: start en administratie

1. Roep `get_started` aan. Bij meerdere administraties laat je de gebruiker kiezen; kies nooit
   zelf.
2. Stuur het administratienummer als `division` mee bij **elke** `read_operation` en
   `analyze_data`. Controleer in elk antwoord het veld `administration`.
3. Lees het abonnement uit de `get_started`-respons. `read_operation` werkt altijd; `analyze_data`
   alleen op Trial of Analytics en als analyse voor deze administratie aanstaat (zie Stap 2).
4. Stel de valuta van de administratie vast.

## Stap 1: vragen of bevestigen

- **Periode**: "deze week" is tot en met de komende vrijdag, "deze maand" tot de laatste dag van de
  maand; anders een datum. Gebruik de datum van vandaag als peildatum en noem die.
- **Verlopen posten meenemen**: standaard ja, apart getoond.
- **Kortingen benutten**: standaard ja, posten waarvan de kortingsdatum in de periode valt komen
  in het voorstel, ook als de vervaldatum later is.
- **Eigen betaalrekening** (alleen nodig voor een betaalbestand): IBAN, eventueel BIC. Elke post
  draagt in `BankAccountNumber` de eigen rekening waarvan Exact zou betalen; stel die voor en laat
  de gebruiker hem bevestigen.

## Stap 2: openstaande crediteuren ophalen

**Standaardroute: `read_operation` op `Bulk/Cashflow/Payments`.** Dit endpoint eist een `select`
en filtert alleen op een beperkte set velden (onder andere `Status`, `Account`, `InvoiceDate`,
`EntryDate`), niet op `DueDate` of `Currency`. Filter dus op status en deel de rest zelf in.

**Tool: `read_operation`**

```json
{
  "service": "Bulk",
  "entity": "Cashflow/Payments",
  "division": 123456,
  "filters": {"Status": [20, 30]},
  "select": "ID,Account,AccountCode,AccountName,AccountBankAccountID,AccountBankAccountNumber,BankAccountNumber,AmountDC,AmountFC,Currency,AmountDiscountFC,DiscountDueDate,PaymentDiscountPercentage,DueDate,InvoiceDate,InvoiceNumber,YourRef,Description,EntryNumber,EntryID,PaymentMethod,PaymentReference,PaymentSelected,Status,TransactionType,TransactionIsReversal"
}
```

Een pagina bevat maximaal 1000 rijen. Staat er een `next_page.page_token` in het antwoord, haal
dan alle vervolgpagina's op voordat je iets optelt.

| Veld | Gebruik |
|------|---------|
| `Status` | 20 open, 30 al geselecteerd voor betaling (kan al in een betaalbatch of bankopdracht zitten). 40 is verwerkt in een betaal- of incasso-opdracht maar nog niet afgeletterd: die posten staan nog open in de boeken en horen niet in dit voorstel; 50 is afgeletterd |
| `AmountFC`, `Currency` | te betalen bedrag in de factuurvaluta |
| `AmountDC` | bedrag in de valuta van de administratie, voor totalen |
| `DueDate` | vervaldatum, als ISO-datum (`2026-11-30T00:00:00.000Z`) |
| `DiscountDueDate`, `AmountDiscountFC`, `PaymentDiscountPercentage` | kortingstermijn en kortingsbedrag; zonder kortingsafspraak `null` en 0 |
| `PaymentMethod` | `B` op rekening (zelf betalen), `I` incasso door de leverancier, `V` creditcard, `K` kas |
| `AccountBankAccountID`, `AccountBankAccountNumber` | de hoofdrekening van de leverancier. Leeg als de relatie geen bankrekening heeft, en dat komt veel voor (leveranciers die per incasso of creditcard worden betaald) |
| `BankAccountNumber` | de eigen rekening waarvan betaald wordt |
| `TransactionType` | 30 inkoopfactuur, 31 creditnota, 90 memoriaalpost op de leverancier |
| `YourRef` | factuurnummer van de leverancier, voor de betaalomschrijving |

Het teken: een open inkoopfactuur staat met een **positief** `AmountDC` en `AmountFC`, een
creditnota negatief. Leun voor het onderscheid op `TransactionType` (30 of 31), niet alleen op het
teken. `TransactionAmountDC` is het geboekte bedrag en heeft het omgekeerde teken; reken daar niet
mee. Voor debiteuren (`Cashflow/Receivables`) is het precies andersom: daar staat een open factuur
negatief.

**Grote sets: `analyze_data` op `Cashflow/Payments`.** Bij honderden open posten mag je de
totalen per vervaldatum, valuta en leverancier met `analyze_data` maken (bijvoorbeeld
`aggregations` SUM `AmountDC` en COUNT, `groupBy` `AccountName` en `Currency`, filter op
`Status`). Controleer eerst met `get_entity_schema` welke kolommen de tabel heeft. Daarna haal je
voor de posten in het voorstel de details alsnog met `read_operation` op, want de analyse-database
loopt achter op Exact en een betaling moet op de actuele stand. Krijg je
`ADMINISTRATION_TIER_RESTRICTED`, een melding dat de tabel niet gesynchroniseerd is, of is het
abonnement Essentials: gebruik alleen de `read_operation`-route; die is compleet, alleen trager.

**Betalingen die al zijn gedaan maar nog niet gekoppeld.** `Bulk/Cashflow/Payments` bevat alleen
posten uit een factuur. Een betaling aan een leverancier die nog niet aan een factuur is gekoppeld
staat er niet in, waardoor een al betaalde factuur open lijkt. Controleer dat met `Read/PayablesList`
en filter `{"InvoiceNumber": 0}` (select `AccountId,AccountName,Amount,CurrencyCode,Description,EntryNumber,JournalCode`).
Heeft een leverancier zulk ongekoppeld geld, toon dat bij die leverancier als waarschuwing
"mogelijk al betaald, eerst afletteren" en verwijs naar de skill afletteren.

## Stap 3: bankgegevens van de leveranciers

Haal voor de leveranciers in het voorstel de bankrekeningen op, met maximaal ongeveer 20 GUID's
per aanroep:

**Tool: `read_operation`**

```json
{
  "service": "CRM",
  "entity": "BankAccounts",
  "division": 123456,
  "filters": {"Account": ["{account-guid-1}", "{account-guid-2}"]},
  "select": "ID,Account,AccountName,IBAN,BankAccount,BICCode,BankAccountHolderName,Main,Blocked,Created,Modified,ModifierFullName"
}
```

Een leeg `AccountBankAccountNumber` op de post betekent in de praktijk dat er ook in `BankAccounts`
geen rij voor die leverancier is. Staat er wel een rij, dan is dat de rekening voor het
betaalbestand. `BICCode`, `BankAccountHolderName` en `ModifierFullName` zijn vaak leeg.

Waarschuw, per leverancier:

| Signaal | Herkenning | Waarschuwing |
|---------|-----------|--------------|
| Geen rekening | `AccountBankAccountNumber` leeg en geen rij in `BankAccounts` | "Geen IBAN bekend, niet betaalbaar" |
| Geblokkeerd | `Blocked = true` op de rekening van de post | "Rekening geblokkeerd in Exact". Exact zet een rekening die het zelf aanmaakte (uit een bankafschrift of een gescande factuur) vaak op geblokkeerd tot iemand hem vrijgeeft; `Created` gelijk aan `Modified` en een lege `ModifierFullName` wijzen daarop. Behandel het als "nog niet gecontroleerd", niet als onbelangrijk |
| Recent gewijzigd of nieuw | `Created` of `Modified` binnen 30 dagen voor de peildatum | "Bankgegevens recent gewijzigd op {datum} door {naam}: controleer telefonisch bij de leverancier via een bekend nummer voordat je betaalt" |
| Meerdere rekeningen | meer dan één rij, of de rekening op de post is niet `Main` | "Post staat op een andere rekening dan de hoofdrekening" |
| Afwijkende tenaamstelling | `BankAccountHolderName` gevuld en duidelijk anders dan `AccountName` | "Tenaamstelling wijkt af" |

Een gewijzigd IBAN vlak voor een betaling is het bekendste patroon van factuurfraude. Zet die
waarschuwing bovenaan het voorstel en neem zulke posten niet stilzwijgend mee in een
betaalbestand: vraag per post akkoord. `Modified` verandert bij elke wijziging van de rekening,
niet alleen van het IBAN; zeg dat erbij.

## Stap 4: indelen

Werk per post, met de peildatum van vandaag en de einddatum van de periode:

1. **Niet zelf te betalen**: `PaymentMethod` is `I` (de leverancier incasseert), `V` of `K`. Toon
   apart, niet in het totaal van de betaalrun.
2. **Al geselecteerd**: `Status` 30. Toon apart met "al geselecteerd voor betaling in Exact, kan al
   in een bankopdracht zitten". Neem ze niet op in een betaalbestand zonder uitdrukkelijk akkoord:
   dubbel betalen is het grootste risico van deze skill.
3. **Verlopen**: `DueDate` vóór de peildatum. Sorteer op ouderdom.
4. **Korting**: `DiscountDueDate` op of na de peildatum en uiterlijk aan het eind van de periode,
   met `AmountDiscountFC` groter dan nul. Te betalen bedrag is `AmountFC` min de korting; toon
   beide. Een verlopen kortingsdatum noem je niet als voordeel.
5. **In de periode**: `DueDate` tussen peildatum en einde periode.
6. **Later**: alleen in de totalen, niet in het voorstel.
7. **Creditnota's**: per leverancier en valuta. Een open creditnota mag tegen facturen in het
   voorstel worden weggestreept, zolang het saldo per leverancier positief blijft. Is de creditnota
   groter dan wat er in de periode vervalt, betaal die leverancier niet en meld het restant.
8. **Vreemde valuta**: `Currency` anders dan de administratievaluta. Groepeer apart per valuta,
   betaal in `AmountFC`. Details: [references/vreemde-valuta.md](references/vreemde-valuta.md).

## Stap 5: voorstel tonen

Begin met de waarschuwingen (gewijzigde bankgegevens, geen IBAN, mogelijk al betaald, al
geselecteerd). Daarna, per valuta:

```
BETAALVOORSTEL t/m vrijdag 27-11-2026   (peildatum 22-11-2026, administratie 123456 Voorbeeld B.V.)

Verlopen                         5 posten    € 4.312,50
Korting binnen periode           2 posten    € 2.900,00  (korting € 58,00)
Vervalt in periode              11 posten    € 18.640,20
Creditnota's verrekend           1 post      -€ 250,00
Te betalen totaal (EUR)                      € 25.544,70
Niet zelf te betalen (incasso)   3 posten    € 1.020,00
```

Daaronder per vervaldatum, en binnen een datum per leverancier:

| Vervaldatum | Leverancier | Factuur (YourRef) | Bedrag | Korting tot | Te betalen | IBAN | Let op |
|-------------|-------------|-------------------|--------|-------------|------------|------|--------|
| 20-11 (verlopen) | Leverancier A B.V. | F2026-0142 | € 1.210,00 | | € 1.210,00 | NL..1234 | |
| 25-11 | Leverancier B B.V. | 88412 | € 2.000,00 | 25-11 (2%) | € 1.960,00 | NL..9876 | IBAN gewijzigd 18-11 |

Toon IBAN's ingekort (eerste vier en laatste vier tekens). Vraag tot slot welke posten mee mogen in
de betaalrun en of de gebruiker een betaalbestand wil. Presenteer alleen cijfers uit geslaagde
antwoorden; ontbreekt een deel van de data, zeg welk deel.

## Stap 6: optioneel, SEPA-betaalbestand (pain.001)

Alleen op verzoek en na akkoord op de lijst met posten. Het bestand werkt bij elke bank die
ISO 20022 pain.001 accepteert (standaard versie `pain.001.001.03`, op verzoek `.09`). Het verandert
niets in Exact: de posten blijven open tot de bankafschrijving is ingelezen en afgeletterd. Zeg dat
erbij, en waarschuw dat een betaalbatch die tegelijk in Exact of de bank wordt gemaakt tot dubbele
betalingen leidt.

Dit vereist codeuitvoering. Schrijf een `batch.json` (schema bovenin het script) met de eigen
rekening, de uitvoerdatum en per post naam, IBAN, bedrag, valuta, `YourRef` als `end_to_end_id` en
een omschrijving zoals "Factuur F2026-0142". Draai dan:

```bash
python3 "${CLAUDE_SKILL_DIR}/scripts/pain001.py" batch.json betaalbestand_PREVIEW.xml
```

Het script controleert IBAN's (mod 97) en BIC's, zet euro-betalingen naar een IBAN in een
SEPA-blok (`SLEV`), andere valuta in een eigen blok per valuta, en meldt overgeslagen posten. Geef
het bestand als download, met de samenvatting van het script, en noem expliciet:

- welke posten zijn overgeslagen en waarom;
- posten met een waarschuwing uit Stap 3 die toch zijn opgenomen (alleen na akkoord);
- dat de gebruiker het bestand bij zijn bank inleest en daar de opdracht zelf autoriseert.

Is er geen codeuitvoering, lever dan de betaallijst als tabel (naam, IBAN, bedrag, omschrijving)
die de gebruiker in zijn bankomgeving kan overnemen, en zeg dat een bestand niet kon worden
gemaakt.

## Bekende beperkingen

- `Bulk/Cashflow/Payments` filtert niet op `DueDate` of `Currency`; indelen gebeurt na het ophalen.
- Ongekoppelde betalingen staan alleen in `Read/PayablesList`, niet in `Cashflow/Payments` en niet
  in de analyse-database.
- De analyse-database loopt achter; een definitief voorstel komt altijd uit `read_operation`.
- Een wijziging van bankgegevens is alleen te zien aan `Created` en `Modified` van de rekening; een
  volledige wijzigingshistorie is er via de API niet.
- De skill zet in Exact niets op "geselecteerd" en maakt geen betaalopdracht aan.
