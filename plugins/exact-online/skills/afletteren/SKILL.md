---
name: afletteren
description: >
  Gebruik deze skill wanneer de gebruiker in Exact Online openstaande posten wil afletteren in de
  chat: debiteuren, crediteuren, tussenrekeningen en uitbetalingen van betaalproviders (Mollie,
  Stripe, PayPal) die als één bedrag op een tussenrekening staan. De skill haalt de
  open posten op (ook ontvangen of betaald geld dat nog niet aan een factuur hangt), doet per
  match een voorstel met zekerheidsklasse, toont het overzicht, lettert na akkoord af via
  MatchSets in batches binnen het Exact-callbudget en controleert daarna het resultaat. Optioneel
  levert hij een afletteroverzicht als artifact. Triggers: 'afletteren', 'onafgeletterde posten',
  'betalingen zonder factuur', 'ongekoppelde ontvangsten', 'creditnota matchen', 'deelbetaling',
  'tussenrekening opschonen', 'kruisposten', 'Mollie-uitbetaling afletteren', 'Stripe payout',
  'afletterdesk', 'afletter-dashboard'. Niet voor het inlezen en importeren van een creditcard- of
  PSP-afschrift als nieuwe bankboeking: daarvoor is de skill creditcard-aflettering.
---

# Afletteren in Exact Online

Lettert openstaande posten af in elke Exact Online-administratie. Grootboekrekeningen, dagboeken
en relaties worden per administratie ontdekt op `Type` en `Matching`, nooit op nummer of naam.
Afletteren wijzigt de administratie en is niet vanuit de API terug te draaien: de skill doet
daarom altijd eerst een voorstel, wacht op akkoord en voert dan per set een preview en een
bevestiging uit.

```
Stap 0  Start            get_started, administratie kiezen, division vastleggen
Stap 1  Discovery        debiteuren-, crediteuren- en tussenrekeningen, dagboeken, valuta
Stap 2  Open posten      ReceivablesList/PayablesList (incl. InvoiceNumber 0), tussenrekeningregels
Stap 3  Regel-ID's       TransactionLines per boekstuk, voor MatchSets
Stap 4  Voorstellen      per match een klasse A, B of C met redenen
Stap 5  Overzicht        tonen, akkoord vragen (per klasse of per regel)
Stap 6  Uitvoeren        MatchSets: preview, dan confirmed, in batches
Stap 7  Verifiëren       open posten opnieuw lezen, verslag
```

## Stap 0: start en administratie

1. Roep `get_started` aan. Heeft de gebruiker meerdere administraties, laat hem kiezen (toon de
   lijst uit `get_divisions` of `list_administrations`, kies nooit zelf).
2. Leg het administratienummer vast en stuur het als `division` mee bij **elke**
   `read_operation`, `write_operation` en `analyze_data`, ook als het eerder al is gebruikt.
   Controleer in elk antwoord het veld `administration` voordat je een uitkomst meldt. De preview
   en het resultaat van MatchSets dragen dat veld niet: daar staat het nummer in `division`
   (resultaat) en herken je de administratie aan de boekstukken in `preview.lines`.
3. Kijk naar het abonnement in de `get_started`-respons. Deze skill werkt volledig met
   `read_operation` en `write_operation`, dus ook op Essentials. `analyze_data` is alleen een
   versneller voor grote scans (Trial of Analytics, en alleen als analyse voor deze administratie
   aanstaat); zie [references/query-patterns.md](references/query-patterns.md).

De gebruiker heeft schrijfrechten in Exact nodig en het schrijfbeleid van de organisatie moet
schrijven toestaan. Krijg je `WRITE_POLICY_BLOCKED` of `WRITE_LIMIT_REACHED`, stop en geef de
melding met de link uit het antwoord door; probeer het niet opnieuw.

## Stap 1: discovery

**Grootboekrekeningen.** Twee aanroepen: een voor debiteuren en crediteuren, een voor de
tussenrekeningen. Debiteuren- en crediteurenrekeningen hebben `Matching` zelf op `false` staan (zij
worden via de open posten afgeletterd), dus een filter op `Matching` alleen levert ze niet op.

**Tool: `read_operation`** (debiteuren en crediteuren)

```json
{
  "service": "Financial",
  "entity": "GLAccounts",
  "division": 123456,
  "filters": {"Type": [20, 22]},
  "select": "ID,Code,Description,Type,TypeDescription,BalanceType,BalanceSide,Matching,IsBlocked"
}
```

**Tool: `read_operation`** (tussenrekeningen)

```json
{
  "service": "Financial",
  "entity": "GLAccounts",
  "division": 123456,
  "filters": {"Matching": true},
  "select": "ID,Code,Description,Type,TypeDescription,BalanceType,BalanceSide,Matching,IsBlocked"
}
```

| Rekening | Herkenning |
|----------|------------|
| Debiteuren | `Type` 20 |
| Crediteuren | `Type` 22 |
| Tussenrekening (kruisposten, betaalprovider, wachtrekening) | `Matching = true` (elk `Type` behalve 20 en 22) |

Een administratie kan meerdere debiteuren- of crediteurenrekeningen hebben; neem ze allemaal mee
(en sla geblokkeerde over als er niets op openstaat). Onder `Matching = true` vallen vaak ook de
btw-rekeningen (`Type` 24) en loonrekeningen: die lopen via de aangifte of de salarisverwerking.
Toon de lijst en laat de gebruiker kiezen welke rekeningen als tussenrekening meedoen; neem
btw-rekeningen niet ongevraagd mee.

Haal daarnaast bank en kas op (`filters: {"Type": [10, 12]}`) als je wilt weten op welke
rekening het geld binnenkwam. Codes kunnen rechts uitgelijnd met spaties terugkomen (bijvoorbeeld
`AccountCode` in de open-postenlijst); trim een code altijd voordat je hem vergelijkt.

**Dagboeken.** `read_operation` op `Financial/Journals` met `filters: {"Type": [10, 12, 20, 22, 90]}`
en `select: "Code,Description,Type"` (10 kas, 12 bank, 20 verkoop, 22 inkoop, 90 memoriaal). Het
memoriaaldagboek is nodig voor betaalprovider-boekingen en het uitsplitsen van kruisposten. Type 90
omvat elk algemeen dagboek (ook bijvoorbeeld een dagboek voor activamutaties): zijn er meerdere,
laat de gebruiker het memoriaal aanwijzen. Het veld `TypeDescription` bestaat op `Journals` niet.

**Valuta.** Stel de valuta van de administratie vast (uit `get_started` of de administratie-
gegevens). Posten in een andere valuta krijgen geen automatisch voorstel, zie Stap 4.

**Instellingen met de gebruiker.** Vraag of bevestig:

- de rekening voor betalingsverschillen (voor een afboeking bij een klein verschil). Vraag de
  gebruiker welke rekening dat is. Weet hij het niet, laat dan kandidaten zien uit
  `GLAccounts` met `BalanceType` 'W' en laat hem kiezen; kies nooit zelf;
- de toegestane afboekmarge (standaard 2,00 in de valuta van de administratie);
- de startdatum voor tussenrekeningregels (standaard begin vorig boekjaar);
- welke onderdelen: debiteuren, crediteuren, tussenrekeningen, betaalprovider.

## Stap 2: open posten ophalen

Lees altijd alle pagina's: herhaal de aanroep met `page_token` uit `next_page.page_token` tot er
geen vervolg meer is. Een afgekapte lijst laat posten stil verdwijnen.

**Debiteuren en crediteuren: `Read/ReceivablesList` en `Read/PayablesList`.** Dit is de enige
bron die ook ongekoppeld geld bevat.

**Tool: `read_operation`**

```json
{
  "service": "Read",
  "entity": "ReceivablesList",
  "division": 123456,
  "select": "Id,HID,AccountId,AccountCode,AccountName,Amount,CurrencyCode,Description,DueDate,EntryNumber,InvoiceDate,InvoiceNumber,JournalCode,YourRef"
}
```

Voor crediteuren hetzelfde met entity `PayablesList`. Lees de rijen zo:

| Rij | Herkenning | Betekenis |
|-----|------------|-----------|
| Factuur | `InvoiceNumber > 0`, `Amount > 0`, `JournalCode` = verkoop- of inkoopdagboek | openstaand bedrag van een factuur |
| Creditnota | `InvoiceNumber > 0`, `Amount < 0`, `JournalCode` = verkoop- of inkoopdagboek | openstaande creditnota |
| Memoriaalpost | `JournalCode` = memoriaaldagboek; `InvoiceNumber` is het eigen boekstuknummer, of het factuurnummer dat op de memoriaalregel is ingevuld | post die via het memoriaal op de relatie is geboekt; positief telt als factuur, negatief als tegenpost |
| Ongekoppeld geld | `InvoiceNumber = 0`, `JournalCode` = bank- of kasdagboek | ontvangst of betaling die nog aan niets hangt |

Het teken is in beide lijsten hetzelfde: een open factuur staat positief, en ongekoppeld geld staat
negatief, zowel een ontvangst van een klant in `ReceivablesList` als een betaling aan een
leverancier in `PayablesList`. Een terugbetaling heeft het omgekeerde teken.

Wil je alleen het ongekoppelde geld, filter dan `{"InvoiceNumber": 0}`. Per relatie opnieuw lezen
kan met `{"AccountId": "{guid}"}`. `Amount` is het nog openstaande bedrag, dus bij een deels
afgeletterde factuur het restant. Verder:

- `Id` is in deze lijsten altijd een lege GUID; de sleutel van een rij is `HID`. Geen van beide is
  bruikbaar voor MatchSets, zie Stap 3.
- `CurrencyCode` en `Amount` staan in de valuta van de administratie, ook bij een factuur in
  vreemde valuta. Vreemde valuta herken je pas op de transactieregel (Stap 3).
- Meerdere regels van één boekstuk op dezelfde relatie staan als losse rijen met hetzelfde
  `EntryNumber`.

`Bulk/Cashflow/Receivables` en `Bulk/Cashflow/Payments` (met `select`, `filters: {"Status": [20, 30, 40]}`)
zijn aanvullend: ze geven per factuur de betaalconditie, betaalreferentie en betaalwijze
(`PaymentCondition`, `PaymentConditionDescription`, `PaymentReference`). Status 40 is een factuur
die al in een incasso- of betaalopdracht zit maar nog openstaat; met alleen 20 en 30 mis je die. Een
ongekoppelde ontvangst van een klant met zo'n factuur kan een dubbele betaling zijn (incasso plus
overboeking). Ze bevatten **geen**
ongekoppeld geld, dus gebruik ze nooit als enige bron voor afletteren. Let op het teken: in
`Cashflow/Receivables` staat een open verkoopfactuur met een negatieve `AmountDC`, in
`Cashflow/Payments` een open inkoopfactuur positief. Neem bedragen voor een voorstel daarom uit de
open-postenlijst en de transactieregels.

**Tussenrekeningen.** Er is via de API geen afletterstatus per grootboekregel. Haal de regels op
en laat de matching het werk doen:

**Tool: `read_operation`**

```json
{
  "service": "Financialtransaction",
  "entity": "TransactionLines",
  "division": 123456,
  "filters": {"GLAccountCode": "{code}", "Date": {"$gte": "{startdatum}"}},
  "select": "ID,EntryID,EntryNumber,Date,Description,AmountDC,AmountFC,Currency,JournalCode,AccountCode,AccountName,InvoiceNumber,OffsetID",
  "orderby": "Date desc"
}
```

`Status` op een transactieregel is de verwerkingsstatus en `OffsetID` de tegenregel binnen
dezelfde boeking; geen van beide zegt of de regel is afgeletterd, en geen van beide verandert door
afletteren (zie [references/offsetid-matching.md](references/offsetid-matching.md)). Een regel die al is
afgeletterd geeft bij uitvoeren `RECONCILE_FAILED` met "Niet gevonden": er wordt dan niets dubbel
afgeletterd, markeer de regel als al verwerkt. De preview ziet dat nog niet, die slaagt ook voor
een regel die al is afgeletterd. Begrens grote rekeningen (bijvoorbeeld de laatste 600 regels) en
zeg dat erbij.

## Stap 3: regel-ID's voor MatchSets

MatchSets heeft GUID's van transactieregels nodig, geen ID's uit de lijst. Zoek ze per boekstuk op,
in blokken van maximaal 40 boekstuknummers per aanroep (een pagina telt 60 regels; staat er een
`next_page.page_token` in het antwoord, lees dan door):

**Tool: `read_operation`**

```json
{
  "service": "Financialtransaction",
  "entity": "TransactionLines",
  "division": 123456,
  "filters": {"EntryNumber": [26700012, 26700013, 26200045], "GLAccountCode": "{debiteurenCode}"},
  "select": "ID,EntryNumber,JournalCode,AccountCode,AmountDC,AmountFC,Currency,InvoiceNumber,Date,Description"
}
```

Het filter op de grootboekrekening is nodig: zonder krijg je ook de andere regels van het boekstuk
(bank, omzet, btw). In plaats van `GLAccountCode` mag ook `"GLAccount": "{guid}"`; zijn er meerdere
debiteuren- of crediteurenrekeningen, geef de codes dan als lijst. Een bankboekstuk is vaak een
heel afschrift met tientallen regels van verschillende relaties op dezelfde rekening: je krijgt ze
allemaal terug. Voeg voor één ontvangst `"Account": "{AccountId uit de lijst}"` toe, of lees door
met `page_token`. Dit endpoint eist een `select`.

Koppel de rij uit Stap 2 aan de regel op `EntryNumber`, relatie en bedrag, nooit op positie in de
lijst. Tekenregel: debiteuren `AmountDC = Amount`, crediteuren `AmountDC = -Amount`. Een ontvangst
van 100,00 staat dus als `-100.00` op de debiteurenregel, een betaling van 100,00 als `+100.00` op
de crediteurenregel. Let op: `BankEntryLines` toont hetzelfde bedrag vanuit de bank, dus met het
omgekeerde teken; reken altijd met `TransactionLines`.

Wijkt `Currency` af van de administratievaluta (of `AmountFC` van `AmountDC`), dan is het een post
in vreemde valuta: geen voorstel, zie Stap 4.

Exact herkent een regel in een afletterset aan boekjaar, periode, dagboek, boekstuknummer en
bedrag, niet aan het ID. Heeft één boekstuk twee regels met hetzelfde bedrag op dezelfde rekening
en relatie, dan zijn die voor Exact niet te onderscheiden: zet zo'n post onder "verwerk in Exact".

Vind je bij een boekstuk geen regel met precies het openstaande bedrag, maar wel een met hetzelfde
`InvoiceNumber`, dan is de post deels afgeletterd. Die is via MatchSets niet sluitend te maken
(Exact geeft `AMOUNT_MISMATCH`); zet hem onder "verwerk in Exact".

## Stap 4: voorstellen maken

Volledige regels en scores: [references/voorstellogica.md](references/voorstellogica.md). In het
kort, per relatie en per ongekoppeld bedrag:

| Klasse | Wanneer |
|--------|---------|
| **A, zeker** | Exact bedrag én factuurnummer of `YourRef` in de omschrijving, of de relatie heeft maar één open factuur met dat bedrag. Referentie in de omschrijving met meerdere facturen die samen precies optellen (N:1). |
| **B, sterk** | Exact bedrag zonder referentie; creditnota tegen factuur met gelijk bedrag; één unieke subset van maximaal 4 facturen die precies optelt; referentie plus verschil binnen de marge (met afboeking). |
| **C, beoordelen** | Meerdere facturen met hetzelfde bedrag (oudste gekozen, met waarschuwing); meerdere passende combinaties; één factuur binnen de marge zonder referentie. |
| Geen voorstel | Al het overige: toon onder "Zonder voorstel" met de openstaande posten van die relatie. |

Altijd uitsluiten van een voorstel, met de reden erbij:

- posten in een andere valuta dan die van de administratie ("vreemde valuta, verwerk in Exact");
- deels afgeletterde posten (Stap 3);
- regels van verschillende relaties of verschillende grootboekrekeningen: MatchSets weigert die
  (`ACCOUNT_MISMATCH`, `GL_MISMATCH`). Twee tussenrekeningen onderling kan dus niet.
- deelbetalingen waarvan nog termijnen volgen: geen afboeking, het restant blijft open.

Een voorstel op "enige open factuur met dat bedrag" is alleen A als de omschrijving van de
ontvangst geen ander factuurnummer noemt en de factuur niet van ná de ontvangst is. Bij vaste
maandbedragen past een betaling voor een al gesloten factuur anders "zeker" op de volgende.

Tussenrekeningen: debet tegen credit met gelijk bedrag en dezelfde relatie (of beide zonder). Een gedeeld kenmerk in de omschrijving
(letters en cijfers zoals `KP-2026-092`, of een getal van vijf of meer cijfers; kale jaartallen
tellen niet) plus enige kandidaat is A; kenmerk of enige kandidaat binnen 45 dagen is B; anders C.
Daarna 1:N en N:1 sets van maximaal 3 regels als er precies één passende combinatie is (C).

## Stap 5: overzicht tonen en akkoord vragen

Toon per onderdeel (Debiteuren, Crediteuren, per tussenrekening, Betaalprovider) een tabel:

| # | Klasse | Relatie / rekening | Ontvangst of betaling | Tegenpost(en) | Verschil | Afboeking | Redenen |
|---|--------|--------------------|-----------------------|---------------|----------|-----------|---------|
| 1 | A · zeker | Voorbeeld B.V. | 12-11 bank, € 1.210,00, "factuur 26700012" | factuur 26700012, € 1.210,00 | 0,00 | nee | factuurnummer in omschrijving, bedrag gelijk |

Daaronder: aantallen per klasse, het totaalbedrag in voorstellen, de lijst "Zonder voorstel" en
de lijst "Verwerk in Exact" met reden. Zeg erbij dat afletteren niet vanuit de chat ongedaan te
maken is.

Vraag dan expliciet wat er uitgevoerd mag worden: alle A, A plus geselecteerde B/C-nummers, of
losse nummers. Een afboeking vraagt altijd een eigen akkoord met de rekening en het bedrag. Zonder
akkoord gebeurt er niets.

## Stap 6: uitvoeren via MatchSets

Per set, in deze volgorde:

1. **Preview**, zonder `confirmed`:

   **Tool: `write_operation`**

   ```json
   {
     "service": "Financial",
     "entity": "MatchSets",
     "operation": "POST",
     "division": 123456,
     "data": {
       "matches": [
         {"line_id": "{guid-factuurregel}", "line_type": "TransactionLine"},
         {"line_id": "{guid-bankregel}", "line_type": "TransactionLine"}
       ]
     }
   }
   ```

   De preview bevat `preview.lines` (per regel `journal`, `entry`, `finyear`, `finperiod`,
   `amount`), `preview.gl_account` en `preview.account` (de codes van rekening en relatie; bij een
   tussenrekening zonder relatie is `account` leeg), `preview.total_difference` en
   `preview.write_off_needed`. Controleer dat rekening, relatie, boekstukken en verschil
   overeenkomen met je voorstel. Wijkt iets af: niet uitvoeren, meld het.
2. **Uitvoeren**: dezelfde aanroep met `"confirmed": true` (top-level, naast `data`). Een geslaagd
   antwoord heeft `success: true`, `message` ("2 regels afgeletterd"), `division`, `line_count` en
   `details.lines`.
3. Bij een verschil voeg je `"write_off": {"gl_account_code": "{code}", "date": "JJJJ-MM-DD"}` toe
   aan `data`, alleen met de rekening en het verschil waarvoor de gebruiker akkoord gaf. Zonder
   `write_off` weigert al de preview een set met een verschil (`AMOUNT_MISMATCH`, met
   `details.total_difference`); met `write_off` toont de preview `write_off_needed: true` en
   `write_off_config`. Exact boekt het verschil zelf als een extra memoriaalboeking
   "Betalingsverschil" (relatie tegen de opgegeven rekening), in het boekjaar en de periode van de
   eerste regel in `matches`. Zet daarom de regel uit de lopende periode voorop, en meld het
   boekstuk van de afboeking in het verslag.

`line_type: "TransactionLine"` werkt voor factuur-, bank-, kas- en memoriaalregels zolang je het ID
uit `Financialtransaction/TransactionLines` gebruikt, op debiteuren, crediteuren en op elke
tussenrekening met `Matching = true`. Gebruik in deze skill alleen dat type. De andere waarden
(`BankEntryLine`, `CashEntryLine`, `GeneralJournalEntryLine`) horen bij ID's uit de bijbehorende
entry-endpoints en kosten per type extra Exact-calls. `SalesEntryLine` en `PurchaseEntryLine`
bestaan niet.

**Callbudget.** Exact staat 60 calls per minuut toe per app per administratie, gedeeld met alle
gebruikers en achtergrondprocessen op die administratie. Eén MatchSets-aanroep is onder water
meerdere Exact-calls: de preview haalt de regels, de grootboekrekening en de relatie op (drie
calls), de uitvoering doet dat opnieuw en uploadt daarna (vier calls). Een set kost dus zeven
Exact-calls, vijf op een tussenrekening zonder relatie, ongeacht of er twee of twintig regels in
zitten. De antwoorden zelf melden dat aantal niet. Werk daarom zo:

- batches van maximaal 5 sets, daarna een korte stand van zaken aan de gebruiker;
- lees vóór elke batch de open posten van de betrokken relaties opnieuw (één aanroep per lijst)
  en sla sets over waarvan een post niet meer zo openstaat;
- krijg je `RATE_LIMITED`, stop direct en herhaal niet: meld wat is gelukt, wat nog openstaat en
  vraag de gebruiker over een minuut verder te gaan;
- krijg je een timeout, `WRITE_OUTCOME_UNKNOWN` of `UPLOAD_ERROR`, voer niets opnieuw uit maar
  controleer eerst met een read of de set al is afgeletterd.

Meld fouten per code: `AMOUNT_MISMATCH` (verschil, afboeking nodig of verkeerde regel),
`GL_MISMATCH` en `ACCOUNT_MISMATCH` (verkeerde combinatie, laat de afwijkende regel weg),
`RECONCILE_FAILED` met "Niet gevonden" (regel was al afgeletterd; de volledige melding van Exact
staat in `error`), `FETCH_ERROR` (regel-ID klopt niet), `INVALID_LINE_TYPE` (onbekend `line_type`).

## Stap 7: verifiëren en verslag

Lees na de laatste batch `ReceivablesList` en/of `PayablesList` opnieuw voor de betrokken relaties.
Een afgeletterde post staat er niet meer in of toont het juiste restant. Op een tussenrekening is
er niets om na te lezen: de regels blijven ongewijzigd in `TransactionLines` staan, ook na
afletteren. Daar is het geslaagde antwoord van MatchSets het bewijs; houd zelf bij welke regels in
een geslaagde set zaten en neem ze niet opnieuw mee in een voorstel. Rapporteer:

- aantal sets uitgevoerd per klasse en het totaalbedrag;
- afboekingen met rekening en bedrag;
- sets die zijn overgeslagen of mislukt, met reden;
- wat nog openstaat: "Zonder voorstel" en "Verwerk in Exact".

Vermeld alleen cijfers uit geslaagde antwoorden. Laat de gebruiker bij een eerste keer in een
nieuwe administratie eerst één A-voorstel uitvoeren en in Exact controleren voordat er een batch
volgt.

## Betaalprovider-uitbetalingen (Mollie, Stripe, PayPal)

Een betaalprovider betaalt veel klantbetalingen in één bedrag uit, verminderd met kosten. In de
gangbare inrichting staat die uitbetaling als bankregel op een tussenrekening, terwijl de
facturen bij de debiteuren openstaan. Afletteren gaat dan in twee stappen: per factuur een
memoriaalboeking (debiteur tegen tussenrekening), daarna de uitbetaling op de tussenrekening tegen
die memoriaalregels en de kosten afletteren. Werkwijze, boekingsvorm en controles:
[references/betaalprovider.md](references/betaalprovider.md).

Staat de uitbetaling nog niet in Exact en heeft de gebruiker een afschrift (PDF of CSV) dat als
bankboeking moet worden ingelezen, gebruik dan de skill creditcard-aflettering.

## Optioneel: afletteroverzicht als artifact

Vraagt de gebruiker om een dashboard of afletterdesk, of is het overzicht te groot voor de chat,
lever het overzicht uit Stap 5 dan ook als interactieve pagina. Dat is een extra uitvoer, geen
vereiste: alles werkt ook met tabellen in de chat. Opbouw, stijl en de grens tussen bekijken en
uitvoeren: [references/afletteroverzicht.md](references/afletteroverzicht.md).

## Kruisposten die niet af te letteren zijn

Staat een bedrag op een tussenrekening zonder tegenhanger (bijvoorbeeld een betaling die over
meerdere kostenrekeningen moet), dan lost afletteren het niet op. Stel dan een memoriaalboeking
voor die het bedrag uitsplitst, toon die eerst, en voer hem alleen na akkoord uit via
`write_operation` op het memoriaal-endpoint (`search_endpoints` op "memoriaal" geeft
`GeneralJournalEntries`, service `Generaljournalentry`; controleer de velden met
`get_entity_schema`, preview vóór `confirmed`). De boekingsvorm staat in
[references/betaalprovider.md](references/betaalprovider.md). Daarna kan de tussenrekeningregel
tegen de nieuwe memoriaalregel worden afgeletterd.

## Bekende beperkingen

- De crediteurenlijst heet in de API `Cashflow/Payments` (niet `Payables`); de afletterlijsten zijn
  `Read/ReceivablesList` en `Read/PayablesList`.
- `Read/ReceivablesList` en `Read/PayablesList` staan niet in de analyse-database; de volledige
  afletterpositie komt dus altijd uit `read_operation`.
- `OffsetID` zegt niets over afletteren, ook niet na een geslaagde aflettering; gebruik het niet
  als filter of als bewijs.
- `read_operation` levert 60 records per pagina (Bulk: 1000) en haalt per aanroep zelf hooguit drie
  pagina's op; pagineer verder met `page_token` tot `next_page` ontbreekt en tel de rijen na tegen
  `data_completeness.total_available`.
- Vreemde valuta en deels afgeletterde posten verwerkt de gebruiker in Exact zelf.
- Een geslaagde aflettering op debiteuren of crediteuren is in de API alleen terug te zien aan de
  open posten; controleer dus altijd met een read. Op een tussenrekening is hij via de API niet
  terug te zien.
