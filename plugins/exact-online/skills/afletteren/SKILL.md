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
   Controleer in elk antwoord het veld `administration` voordat je een uitkomst meldt.
3. Kijk naar het abonnement in de `get_started`-respons. Deze skill werkt volledig met
   `read_operation` en `write_operation`, dus ook op Essentials. `analyze_data` is alleen een
   versneller voor grote scans (Trial of Analytics, en alleen als analyse voor deze administratie
   aanstaat); zie [references/query-patterns.md](references/query-patterns.md).

De gebruiker heeft schrijfrechten in Exact nodig en het schrijfbeleid van de organisatie moet
schrijven toestaan. Krijg je `WRITE_POLICY_BLOCKED` of `WRITE_LIMIT_REACHED`, stop en geef de
melding met de link uit het antwoord door; probeer het niet opnieuw.

## Stap 1: discovery

**Grootboekrekeningen.** Eén aanroep levert alles wat nodig is:

**Tool: `read_operation`**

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
| Tussenrekening (kruisposten, betaalprovider, wachtrekening) | `Matching = true` en `Type` niet 20 of 22 |

Haal daarnaast bank en kas op (`filters: {"Type": [10, 12]}`) als je wilt weten op welke
rekening het geld binnenkwam. Codes uit `GLAccounts` komen rechts uitgelijnd met spaties terug;
trim ze voordat je ze vergelijkt met `GLAccountCode` op een boekingsregel.

**Dagboeken.** `read_operation` op `Financial/Journals` met `filters: {"Type": [10, 12, 20, 22, 80]}`
en `select: "Code,Description,Type"` (10 kas, 12 bank, 20 verkoop, 22 inkoop, 80 memoriaal). Het
memoriaaldagboek is nodig voor betaalprovider-boekingen en het uitsplitsen van kruisposten.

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
| Factuur | `InvoiceNumber > 0`, `Amount > 0` | openstaand bedrag van een factuur |
| Creditnota | `InvoiceNumber > 0`, `Amount < 0` | openstaande creditnota |
| Ongekoppeld geld | `InvoiceNumber = 0`, meestal `Amount < 0`, `JournalCode` = bank- of kasdagboek | ontvangst of betaling die nog aan niets hangt |

Wil je alleen het ongekoppelde geld, filter dan `{"InvoiceNumber": 0}`. `Amount` is het nog
openstaande bedrag, dus bij een deels afgeletterde factuur het restant.

`Bulk/Cashflow/Receivables` en `Bulk/Cashflow/Payments` (met `select`, `filters: {"Status": [20, 30]}`)
zijn aanvullend: ze geven per factuur de betaalconditie, betaalreferentie en betaalwijze. Ze
bevatten **geen** ongekoppeld geld, dus gebruik ze nooit als enige bron voor afletteren.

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
dezelfde boeking; geen van beide zegt of de regel is afgeletterd (zie
[references/offsetid-matching.md](references/offsetid-matching.md)). Een regel die al is
afgeletterd geeft bij uitvoeren `RECONCILE_FAILED` met "Niet gevonden": er wordt dan niets dubbel
afgeletterd, markeer de regel als al verwerkt. Begrens grote rekeningen (bijvoorbeeld de laatste
600 regels) en zeg dat erbij.

## Stap 3: regel-ID's voor MatchSets

MatchSets heeft GUID's van transactieregels nodig, geen ID's uit de lijst. Zoek ze per boekstuk op,
in blokken van maximaal 18 boekstuknummers per aanroep:

**Tool: `read_operation`**

```json
{
  "service": "Financialtransaction",
  "entity": "TransactionLines",
  "division": 123456,
  "filters": {"EntryNumber": [26700012, 26700013, 26200045], "GLAccountCode": "{debiteurenCode}"},
  "select": "ID,EntryNumber,JournalCode,AccountCode,AmountDC,InvoiceNumber,Date,Description"
}
```

Koppel de rij uit Stap 2 aan de regel op `EntryNumber`, relatie en bedrag, nooit op positie in de
lijst. Tekenregel: debiteuren `AmountDC = Amount`, crediteuren `AmountDC = -Amount`.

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

Tussenrekeningen: debet tegen credit met gelijk bedrag. Een gedeeld kenmerk in de omschrijving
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

   De preview bevat `preview.lines`, `preview.gl_account`, `preview.account`,
   `preview.total_difference` en `preview.write_off_needed`. Controleer dat rekening, relatie en
   verschil overeenkomen met je voorstel. Wijkt iets af: niet uitvoeren, meld het.
2. **Uitvoeren**: dezelfde aanroep met `"confirmed": true` (top-level, naast `data`).
3. Bij een verschil voeg je `"write_off": {"gl_account_code": "{code}", "date": "JJJJ-MM-DD"}` toe
   aan `data`, alleen met de rekening en het verschil waarvoor de gebruiker akkoord gaf.

`line_type: "TransactionLine"` werkt voor factuur-, bank-, kas- en memoriaalregels zolang je het ID
uit `Financialtransaction/TransactionLines` gebruikt. De andere waarden (`BankEntryLine`,
`CashEntryLine`, `GeneralJournalEntryLine`) horen bij ID's uit de bijbehorende entry-endpoints; meng
geen ID's en types. `SalesEntryLine` en `PurchaseEntryLine` bestaan niet.

**Callbudget.** Exact staat 60 calls per minuut toe per app per administratie, gedeeld met alle
gebruikers en achtergrondprocessen op die administratie. Eén MatchSets-aanroep is onder water
meerdere Exact-calls (regels, grootboekrekening, relatie, upload), en preview plus uitvoering samen
kosten al snel rond de tien. Werk daarom zo:

- batches van maximaal 5 sets, daarna een korte stand van zaken aan de gebruiker;
- lees vóór elke batch de open posten van de betrokken relaties opnieuw (één aanroep per lijst)
  en sla sets over waarvan een post niet meer zo openstaat;
- krijg je `RATE_LIMITED`, stop direct en herhaal niet: meld wat is gelukt, wat nog openstaat en
  vraag de gebruiker over een minuut verder te gaan;
- krijg je een timeout of `WRITE_OUTCOME_UNKNOWN`, voer niets opnieuw uit maar controleer eerst
  met een read of de set al is afgeletterd.

Meld fouten per code: `AMOUNT_MISMATCH` (verschil, afboeking nodig of verkeerde regel),
`GL_MISMATCH` en `ACCOUNT_MISMATCH` (verkeerde combinatie, laat de afwijkende regel weg),
`RECONCILE_FAILED` met "Niet gevonden" (regel was al afgeletterd), `FETCH_ERROR` (regel-ID klopt
niet).

## Stap 7: verifiëren en verslag

Lees na de laatste batch `ReceivablesList` en/of `PayablesList` opnieuw voor de betrokken relaties
(en de tussenrekeningregels). Een afgeletterde post staat er niet meer in of toont het juiste
restant. Rapporteer:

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
`write_operation` op het memoriaal-endpoint (zoek het met `search_endpoints` en controleer de
velden met `get_entity_schema`, preview vóór `confirmed`). Daarna kan de tussenrekeningregel tegen
de nieuwe memoriaalregel worden afgeletterd.

## Bekende beperkingen

- De crediteurenlijst heet in de API `Cashflow/Payments` (niet `Payables`); de afletterlijsten zijn
  `Read/ReceivablesList` en `Read/PayablesList`.
- `Read/ReceivablesList` en `Read/PayablesList` staan niet in de analyse-database; de volledige
  afletterpositie komt dus altijd uit `read_operation`.
- `OffsetID` is niet server-side op leegheid te filteren; selecteer het en filter zelf.
- `read_operation` levert maximaal 60 records per pagina (Bulk: 1000); pagineer met `page_token`.
- Vreemde valuta en deels afgeletterde posten verwerkt de gebruiker in Exact zelf.
- Een geslaagde aflettering is in de API alleen terug te zien aan de open posten; controleer dus
  altijd met een read.
