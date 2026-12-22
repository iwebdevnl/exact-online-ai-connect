---
name: mollie-afletteren
description: >
  Deze skill moet gebruikt worden wanneer de gebruiker Mollie-uitbetalingen (settlements) in
  Exact Online wil boeken en afletteren: elke uitbetaling als bankboeking in een apart
  Mollie-dagboek, met betalingen, refunds, chargebacks en Mollie-kosten, en de klantbetalingen
  via MatchSets afgeletterd op de verkoopfacturen. Triggers: 'Mollie verwerken', 'Mollie
  boeken', 'Mollie afletteren', 'Mollie-uitbetaling', 'settlement boeken', 'Mollie-kosten
  boeken'. Vereist naast Exact Online ook de Mollie-koppeling. Schrijft alleen na een preview
  en uitdrukkelijke bevestiging. Een creditcard- of PSP-afschrift met inkoopfacturen hoort bij
  creditcard-aflettering.
---

# Mollie-settlements afletteren in Exact Online

Een Mollie-settlement is één uitbetaling naar de bank: alle betalingen van de periode, min
refunds en chargebacks, min de Mollie-kosten. Deze skill boekt elke settlement als één
bankafschrift in een apart Mollie-bankdagboek en lettert de klantbetalingen af op de
verkoopfacturen. Zo staat het geld dat bij Mollie staat zichtbaar op de balans, blijven de
kosten uit de omzet en sluit elke uitbetaling exact aan op de bankregel.

```
Fase 0 → Inrichting controleren     eerdere inrichting overnemen, afleiden, vragen wat ontbreekt
Fase 1 → Settlements ophalen        Mollie: welke uitbetalingen zijn nog niet geboekt
Fase 2 → Regels verzamelen          betalingen, refunds, chargebacks, captures, kosten per settlement
Fase 3 → Matchen op facturen        open posten in Exact; onzekere regels STOP en voorleggen
Fase 4 → Bankboeking aanmaken       één BankEntry per settlement, preview en bevestiging
Fase 5 → Afletteren                 MatchSets per factuur, met pauzes
Fase 6 → Verificatie                open posten en kruisposten controleren, eindoverzicht
```

> Regels die niet met zekerheid aan een factuur of relatie te koppelen zijn, worden nooit
> zelf op omzet of een kostenrekening gezet. Ze gaan in een overzicht en de gebruiker beslist
> per regel. Schrijfacties alleen na preview en expliciete bevestiging (`confirmed: true`).

---

## Fase 0: Inrichting controleren

Deze skill werkt in elke administratie. Neem nooit een dagboekcode, grootboeknummer of
btw-code over uit een voorbeeld of uit een andere administratie. Stel de inrichting per
administratie vast in de volgorde hieronder en vraag alleen wat daarna nog ontbreekt. Codes
die in deze skill staan, zijn voorbeelden.

**A. Vereisten.** Naast de Exact-koppeling is de Mollie-koppeling (connector) nodig; zonder die
koppeling kan deze skill niet werken. `get_started` → administratie; stuur bij elke call `division` mee.
Controleer daarna of de uitbetalingen leesbaar zijn (`ListSettlements`, limit 1). Geeft Mollie
een rechtenfout op `settlements.read`, stop dan en meld dat de Mollie-koppeling opnieuw
verbonden moet worden met het recht om uitbetalingen te lezen.

De skill gaat ervan uit dat klantbetalingen als open post op debiteuren staan. Boekt een
webshopkoppeling de orders direct als betaald op een tussenrekening of verzameldebiteur, dan
past deze werkwijze niet: meld dat en stop.

**B. Eerder gebruikte inrichting overnemen.** Zoek eerdere boekingen van deze skill:
`BankEntryLines` (Financialtransaction) filter `Notes contains "stl_"`, orderby `Date desc`,
select `EntryNumber, Date, GLAccountCode, GLAccountDescription, AccountName, AmountFC,
AmountVATFC, VATCode, Description`. De regels van het laatste boekstuk laten de inrichting
zien: de debiteurenrekening (regel met relatie), de kostenrekening met btw-code (regel met
`AmountVATFC`), de code zonder btw (kostenregel zonder btw) en kruisposten (regel
"uitbetaling"). Het dagboek vind je via `TransactionLines` filter `EntryNumber` (veld
`JournalCode`). Btw-codes komen terug met spaties erachter; haal die weg. Gevonden: neem de
inrichting over, haal de GUID's op, meld in één regel wat je gebruikt en stel geen vragen.
Weet je de inrichting nog uit een eerder gesprek, controleer die dan eerst op deze manier
tegen de administratie.

**C. Afleiden wat ontbreekt** (de eerste keer, of als B niets oplevert):

1. **Mollie-dagboek**: `Journals` (Financial) filter `Type = 12`, zoek op omschrijving
   "Mollie" (type Bank, net als een creditcarddagboek). Exact kent daarnaast het dagboektype Betalingsdienst (16) met Mollie
   als provider; dat is bedoeld voor Exact's eigen Mollie-koppeling (uitbetalingsgegevens
   ontvangen) en gebruik je niet voor deze skill, anders boek je dubbel. Is er geen dagboek
   met Mollie in de omschrijving, vraag dan of er een bestaand dagboek voor is of dat je het
   mag aanmaken. Aanmaken: eerst `GLAccounts` POST (Code, Description "Mollie", Type 12,
   BalanceSide D), daarna `Journals` POST (Code, Description, Type 12, GLAccount, Currency
   EUR, BankAccountIncludingMask = het Mollie Partner-ID als rekeningnummer,
   BankAccountDescription, PaymentInTransitAccount = kruispostenrekening). Stel vrije codes
   voor die aansluiten op de nummering van de bestaande bankrekeningen en bankdagboeken en
   laat ze bevestigen. Eén dagboek per valuta; bij een settlement in een andere valuta dan
   het dagboek: stop.
2. **Debiteurenrekening**: `GLAccounts` filter `Type = 20`. Eén rekening: overnemen.
   Meerdere: vragen.
3. **Kruisposten**: het veld `PaymentInTransitAccount` van het Mollie-dagboek, anders van het
   bankdagboek waarop de uitbetalingen binnenkomen. Zoek niet alleen op naam: een
   administratie kan meerdere rekeningen met "kruisposten" in de omschrijving hebben. Is het
   veld leeg, vraag dan welke rekening. Hierop boek je de uitbetaling; de bankregel op de
   echte bank wordt later tegen dezelfde rekening geboekt, zodat kruisposten per settlement
   weer op nul komt.
4. **Kostenrekening transactiekosten**: zoek kandidaten met `GLAccounts` filter
   `Description: ["Mollie", "betaaldienst", "transactiekosten", "bankkosten"]` en neem alleen
   rekeningen met `BalanceType` W. Leg de kandidaten altijd voor, ook als het er één is, met
   als extra keuze een nieuwe rekening naast bankkosten.
5. **Btw-codes**: `VATCodes` (VAT), select `Code, Description, Percentage, Type, Charged,
   IsBlocked`. De kostenregel is het brutobedrag van de bankregel en Exact rekent de btw
   eruit, dus voor kosten met btw is een **inclusief**-code nodig: `Type` I, niet geblokkeerd,
   met het percentage dat Mollie rekent (`amountVat` gedeeld door `amountNet`). Voor regels
   zonder btw gebruik je de code met `Type` N. Precies één passende code: overnemen. Geen of
   meerdere: vragen. Geef `VATCode` altijd expliciet mee op de regel als de standaardcode van
   de kostenrekening ontbreekt of geen inclusief-code is.
6. **Koersverschillen** (alleen bij betalingen in vreemde valuta): vraag de rekening expliciet
   aan de gebruiker, nooit een default aannemen.
7. **Startpunt**: vraag vanaf welke datum uitbetalingen verwerkt moeten worden, met als
   keuzes het begin van deze maand, het begin van dit boekjaar of een eigen datum. Oudere
   uitbetalingen zijn vaak al op een andere manier geboekt.

**D. Vragen stellen.** Stel alle open punten in één keer, als keuzevragen waar dat kan en
anders als genummerde lijst. Geef per vraag de gevonden kandidaten met code en omschrijving,
zet je aanbeveling vooraan en vraag in de taal van de boekhouder ("Op welke kostenrekening
boeken we de Mollie-kosten?"). Vraag niets wat B of C al eenduidig beantwoordt.

**E. Bevestigen.** Toon de inrichting als tabel (dagboek, debiteuren, kostenrekening,
btw-codes, kruisposten, startpunt) en laat die één keer bevestigen vóór de eerste boeking.
Vanaf de tweede keer vindt stap B de inrichting terug. Bewaar codes én GUID's van alle
rekeningen.

---

## Fase 1: Settlements ophalen uit Mollie

- `ListSettlements` (nieuwste eerst, pagineer met `from_`). Verwerk alleen status
  `paidout`; `open` en `pending` zijn nog niet uitbetaald en dienen hooguit als preview
  (`GetOpenSettlement`, `GetNextSettlement`).
- Per settlement gebruik je: `id` (stl_…), `reference` (bankreferentie, zo staat hij ook op het bankafschrift), `settledAt` (boekdatum, omzetten
  naar Nederlandse datum), `amount` (netto uitbetaald), `periods` (kosten en omzet per maand
  met Mollie-factuurreferentie).
- **Dubbelcontrole**: zoek in Exact of de settlement al geboekt is: `BankEntryLines`
  (Financialtransaction) filter `Notes contains "<stl_id>"` in het Mollie-dagboek, en
  `TransactionLines` filter `Notes contains "<stl_id>"` voor al verwerkte boekingen. Gevonden
  → overslaan en melden. Verwerk de rest van oud naar nieuw, vanaf het startpunt uit Fase 0;
  boek nooit uitbetalingen van vóór dat startpunt.
- Staat de Exact-koppeling van Mollie zelf aan (Instellingen > Betalingsprovider,
  "Uitbetalingsgegevens ontvangen")? Dan boekt Exact de uitbetalingen zelf al; wijs de
  gebruiker daarop en ga niet dubbel boeken.

## Fase 2: Regels verzamelen per settlement

Haal per settlement op (reads mogen parallel, max 10):

| Bron | Tool | Gebruik |
|------|------|---------|
| Betalingen | `ListSettlementPayments` (settlement_id; profile_id weglaten, alle profielen) | `settlementAmount.value`, `description`, `metadata`, `details` (naam, e-mail, IBAN), `paidAt`, `method` |
| Refunds | `ListSettlementRefunds` (embed `payment`) | negatief `settlementAmount`, bijbehorende betaling |
| Chargebacks | `ListSettlementChargebacks` (embed `payment`) | negatief `settlementAmount`; de chargebackfee staat bij de kosten |
| Captures | `ListSettlementCaptures` (embed `payment`) | Klarna en andere capture-methoden; tellen als betalingen |
| Kosten | `GetSettlement` → `periods.{jaar}.{maand}.costs[]` | per regel `description`, `method`, `amountNet`, `amountVat`, `amountGross`, plus `invoiceReference` (Mollie-factuur) |

**Rondrekening (verplicht voordat je boekt):**
Σ betalingen + Σ captures − Σ refunds − Σ chargebacks − Σ kosten(bruto) = `amount`.
Kosten met negatief bedrag (bv. "Invoice Compensation") zijn een teruggave van Mollie en
tellen dus op. Mollie rekent met vier decimalen; rond per kostenregel netto en btw apart af op
centen en neem als bruto de som van die twee (zo sluit de btw aan op de Mollie-factuur). De
Mollie-regel "Rounding differences" sla je over: die zit in deze afronding. Blijft er daarna
nog een restant over tegenover `amount` (hooguit een paar cent), boek dat als aparte
afrondingsregel zonder btw. Sluit de rondrekening niet, stop dan en meld het.

Voorbeeld (settlement van € 38,09): betaling 39,95 − creditcardkosten 1,88 (netto 1,5484 →
1,55, btw 0,3252 → 0,33) + factuurcompensatie 0,02 = 38,09; restant 0,00.

## Fase 3: Matchen op verkoopfacturen

Zoek gericht op de referentie uit de betaling en neem relatie, bedrag en boekingsregel over
van de gevonden post. Zoek de relatie niet apart op in `Accounts` zolang een referentie een
treffer geeft: de post levert zelf de juiste `Account`, terwijl zoeken op naam of e-mail
meerdere relaties kan opleveren (dubbele relaties met dezelfde naam en hetzelfde e-mailadres
komen voor).

Gerichte lookups gaan via entity `Receivables`, service `Cashflow` (niet Bulk: daar geeft
een filter op `YourRef` of `AmountDC` een 400), zonder Status-filter, met select
`Account, AccountName, InvoiceNumber, EntryNumber, YourRef, Description, AmountDC, Status, TransactionID, InvoiceDate`.
Een arrayfilter haalt meerdere waarden in één call op, bv.
`InvoiceNumber: [20260012, 20260015]` (maximaal 20 per call). Waarden zonder treffer komen
stil niet terug, dus vergelijk de uitkomst met wat je vroeg. Verzamel eerst de referenties
van alle betalingen van de settlement en vraag ze samen op in plaats van per betaling.

Zo lees je een treffer:

- `Status` 20 of 30 is een open post. `AmountDC` van een open factuur is negatief (−500,00
  bij een factuur van 500,00); vergelijk dus het omgekeerde bedrag met `settlementAmount`.
- `Status` 40 zit in een incasso-opdracht en is nog niet ontvangen. Komt er een Mollie-betaling
  op binnen, dan dreigt een dubbele inning: altijd een **voorstel**, nooit zeker.
- `Status` 50 met `AmountDC` 0 is een factuur die al is afgeletterd. Komt er toch een
  betaling op binnen, dan is dat een **voorstel** (mogelijk dubbel betaald), nooit zeker.
- `TransactionID` is het TransactionLine-ID van de debiteurenregel van de factuur. Bewaar
  het: Fase 5 gebruikt het rechtstreeks in MatchSets.

Bij een settlement met meer dan ongeveer 60 betalingen is één keer alle open posten ophalen
goedkoper: `Cashflow/Receivables` (service `Bulk`), filter `Status in (20, 30, 40)`, dezelfde
select, en lokaal matchen. Haal alle pagina's op met `page_token`.

Match per betaling in deze volgorde en noteer de zekerheid:

1. **Factuurnummer**: alle getallenreeksen van vier of meer cijfers uit `description`,
   `metadata` en de betaallinkreferentie, opgevraagd met filter `InvoiceNumber: [...]`. Open
   post gevonden én bedrag gelijk aan `settlementAmount` → **zeker**. De relatie (`Account`)
   neem je van de post.
2. **Uw ref.**: alleen voor referenties die op factuurnummer niets opleverden (bij
   betaallinks uit Exact zelf staat het kenmerk in Uw ref.). Filter `YourRef: [...]` zoekt op
   de volledige referentie; voor een deel van de referentie gebruik je
   `YourRef: {"contains": "<deel>"}`. Precies één open post én bedrag gelijk → **zeker**.
   Dezelfde Uw ref. komt bij meerdere relaties voor; bij meer dan één open post is het een
   **voorstel**, ook als het bedrag klopt.
3. **Bedrag + naam**: geen referentie of geen treffer. Filter `AmountDC: <−bedrag>` en
   `Status: [20, 30]`. Precies één open post waarvan `AccountName` duidelijk overeenkomt met
   `details.consumerName` / `cardHolder` → **zeker**; meerdere posten of een afwijkende naam
   → **voorstel**. Pas als ook dit niets oplevert zoek je de relatie via `Accounts` (CRM) op
   naam of `billingEmail`, en dat blijft altijd een voorstel.
4. **Meerdere facturen in één betaling**: relatie bekend maar het bedrag wijkt af. Haal de
   open posten van die relatie op (service `Bulk`, filter `Account` en `Status in (20, 30, 40)`);
   som gelijk aan het bedrag → zeker, afletteren als 1:N in één MatchSet.
5. **Geen match** → categorie **ontbrekend**.

Refunds en chargebacks koppel je aan de oorspronkelijke betaling (`paymentId`) en daarmee aan
dezelfde relatie. Bij een refund hoort in Exact een creditnota; bestaat die niet, dan is de
regel een **voorstel** (debiteur bekend, tegenpost ontbreekt).

**Stop** zolang er regels zijn in de categorieën voorstel of ontbrekend. Presenteer een
tabel (datum, Mollie-id, relatie, bedrag, omschrijving, gevonden kandidaten) en vraag per
regel: A) factuur of creditnota wordt nog aangemaakt, daarna opnieuw matchen; B) alvast op
debiteuren boeken met de genoemde relatie, afletteren later; C) andere relatie of post. Kies
nooit zelf een omzet- of kostenrekening voor een klantbetaling.

## Fase 4: Bankboeking aanmaken

Eén `BankEntries` POST (Financialtransaction) per settlement, met geneste `BankEntryLines`.
Datum van alle regels = settlementdatum; `FinancialYear`/`FinancialPeriod` uit die datum. Is
de periode al gesloten, stop dan en overleg (heropenen of andere periode).

Omdat de uitbetaling in dezelfde boeking naar kruisposten gaat, sluit elke settlement op
nul: `OpeningBalanceFC` = `ClosingBalanceFC` = saldo van de vorige boeking in dit dagboek
(bij de eerste boeking 0). Exact valideert `Opening + Σ regels = Closing`.

Tekenconventie: ontvangst positief, betaling of inhouding negatief.

| Regel | GLAccount | Account | AmountFC | Overige velden |
|-------|-----------|---------|----------|----------------|
| Betaling / capture | debiteuren | relatie-GUID | + settlementAmount | `OurRef` = factuurnummer, `Description` = "Mollie <tr_id> <factuurnr> <naam>" |
| Refund | debiteuren | relatie-GUID | − bedrag | `Description` = "Mollie refund <re_id> op <tr_id>" |
| Chargeback | debiteuren | relatie-GUID | − bedrag | `Description` = "Mollie chargeback <chb_id> op <tr_id>" |
| Kosten per kostenregel | kostenrekening | leeg | − (netto afgerond + btw afgerond) | `VATCode` inclusief-code als `amountVat` gevuld is, anders de code zonder btw uit Fase 0; `AmountVATFC` = − amountVat afgerond; `Description` = "Mollie kosten <method> <maand> <invoiceReference>" |
| Factuurcompensatie / teruggave | kostenrekening | leeg | + bedrag | zonder btw (amountVat is null) |
| Afrondingsverschil | kostenrekening | leeg | ± restant | zonder btw, alleen als het niet nul is |
| Uitbetaling | kruisposten | leeg | − amount | `Description` = "Mollie uitbetaling <reference>" |

Zet op elke regel `Notes` = settlement-id (stl_…) voor de dubbelcontrole van Fase 1. Zonder
`Account` op een debiteurenregel boekt Exact de regel wel, maar is afletteren later
onmogelijk; controleer dat vóór de POST.

Btw-gedrag (getest): geef op de kostenregel het brutobedrag mee als `AmountFC` met de
inclusief-code; Exact splitst de regel zelf en slaat hem op als netto `AmountFC` (bv. −1,46)
plus `AmountVATFC` (−0,31). Lees je de regels later terug, dan is bruto dus AmountFC +
AmountVATFC; de saldocontrole van de boeking rekent met bruto.

Voorbeeld van de kern van de payload (alle waarden zijn fictief; vul de inrichting uit Fase 0 in):

```json
{
  "service": "Financialtransaction", "entity": "BankEntries", "operation": "POST",
  "division": <nummer>, "confirmed": true,
  "data": {
    "JournalCode": "<dagboek>", "FinancialYear": 2026, "FinancialPeriod": 9, "Currency": "EUR",
    "OpeningBalanceFC": 0, "ClosingBalanceFC": 0,
    "BankEntryLines": [
      {"Date": "2026-09-11", "AmountFC": 39.95, "GLAccount": "{guid_debiteuren}",
       "Account": "{guid_relatie}", "OurRef": 20260012, "Notes": "stl_voorbeeld",
       "Description": "Mollie tr_voorbeeld 20260012"},
      {"Date": "2026-09-11", "AmountFC": -1.88, "AmountVATFC": -0.33, "VATCode": "<incl-code>",
       "GLAccount": "{guid_kosten}", "Notes": "stl_voorbeeld",
       "Description": "Mollie kosten creditcard 2026-09 <Mollie-factuurnr>"},
      {"Date": "2026-09-11", "AmountFC": 0.02, "VATCode": "<code zonder btw>", "GLAccount": "{guid_kosten}",
       "Notes": "stl_voorbeeld", "Description": "Mollie factuurcompensatie 2026-08"},
      {"Date": "2026-09-11", "AmountFC": -38.09, "GLAccount": "{guid_kruisposten}",
       "Notes": "stl_voorbeeld", "Description": "Mollie uitbetaling <referentie>"}
    ]
  }
}
```

De eerste call geeft een preview met `confirmation_required: true`; toon de regels en de
rondrekening aan de gebruiker en herhaal de call met `confirmed: true`. Noteer `EntryID` en
`EntryNumber`. Regels zijn na POST niet te wijzigen; corrigeren = hele BankEntry verwijderen
(alleen bij Status 20) en opnieuw aanmaken.

**Bankzijde.** De ontvangst van `amount` op de echte bankrekening (omschrijving bevat de
Mollie-referentie) wordt in het gewone bankdagboek tegen kruisposten geboekt. Komt die regel
via de bankkoppeling binnen, geef dan het voorstel; kruisposten moet daarna per settlement op
nul staan.

## Fase 5: Afletteren via MatchSets

1. TransactionLine-ID's van de nieuwe debiteurenregels: `TransactionLines`
   (Financialtransaction) filter `EntryNumber = <EntryNumber>` en `GLAccount = <guid_debiteuren>`,
   select `ID, Account, AmountDC, InvoiceNumber, Description` (in de referentieboeking staat
   het factuurnummer uit `OurRef` in `InvoiceNumber`, zodat je bankregel en factuur daarop
   paart). Gebruik altijd het TransactionLine-ID, niet
   het BankEntryLine-ID.
2. TransactionLine-ID van elke factuur: dat is `TransactionID` van de open post uit Fase 3
   (getest: gelijk aan het `ID` van de debiteurenregel van de verkoopboeking). Een aparte
   lookup per factuur is dus niet nodig. Het `ID` van de open post zelf is een ander GUID en
   werkt niet in MatchSets. Alleen als `TransactionID` ontbreekt of een factuur over meerdere
   termijnen is gesplitst (meerdere posten met hetzelfde `InvoiceNumber`), zoek je de regel
   op via `TransactionLines` filter `EntryNumber` van de verkoopboeking en
   `GLAccount = <guid_debiteuren>` en controleer je bedrag en relatie op de gevonden regel.
   Een nog niet verwerkte bankboeking (Status 20) is al af te letteren; verwerken hoeft niet
   eerst.
3. Per factuur één `MatchSets` POST (Financial), `confirmed: true`:

```json
{"matches": [
  {"line_id": "{bankregel_TL_ID}", "line_type": "TransactionLine"},
  {"line_id": "{factuur_TL_ID}",  "line_type": "TransactionLine"}
]}
```

- 1:N (één betaling, meerdere facturen) en N:1 (meerdere betalingen, één factuur): alle regels
  in dezelfde `matches`-array; de som moet sluiten.
- Vreemde valuta: wijkt `settlementAmount` af van het factuurbedrag, boek het verschil via
  `write_off` naar de door de gebruiker opgegeven koersverschillenrekening (`type` 3 = debet,
  4 = credit; richting eerst met één testmatch verifiëren). Deelbetalingen kan MatchSets via
  de connector niet aan (AMOUNT_MISMATCH): laat zo'n regel open en meld het.
- Refund tegen creditnota: zelfde werkwijze, beide regels op dezelfde relatie. Chargeback
  zonder tegenpost blijft bewust open staan als nieuwe vordering op de klant.
- Houd een pauze van enkele seconden tussen MatchSets-calls (rate limits van Exact).
- Factuur in een afgesloten periode: melding "Betalingstermijn … Niet gevonden"; periode
  tijdelijk heropenen of handmatig afletteren in Exact.

## Fase 6: Verificatie en eindoverzicht

- `Cashflow/Receivables` opnieuw ophalen: de gematchte facturen staan op Status 50 met
  AmountDC 0.
- De bankboeking zelf blijft in Exact op status Open (20) staan; verwerken gebeurt in Exact
  (Financieel > Bank en kas > Bankboekingen) en is geen voorwaarde voor het afletteren. Meld
  dat in het eindoverzicht.
- Saldo kruisposten controleren (`ReportingBalance` op de kruispostenrekening) zodra de
  bankregel is geboekt.
- Eindoverzicht per settlement: referentie, datum, uitbetaald bedrag, aantal betalingen,
  afgeletterd, op debiteuren geboekt in afwachting van factuur of creditnota, kosten (netto,
  btw) met Mollie-factuurreferentie, niet verwerkt met reden.

## Snelle referentie

| Actie | Tool / entity |
|-------|---------------|
| Settlements | Mollie `ListSettlements`, `GetSettlement`, `GetOpenSettlement`, `GetNextSettlement` |
| Regels per settlement | Mollie `ListSettlementPayments`, `ListSettlementRefunds`, `ListSettlementChargebacks`, `ListSettlementCaptures` |
| Mollie-facturen (kosten) | Mollie `ListInvoices`, `GetInvoice` |
| Dagboek, rekeningen, btw-codes | Exact `Journals`, `GLAccounts` (Financial), `VATCodes` (VAT) |
| Open post op referentie | Exact `Receivables` (service `Cashflow`), filter `InvoiceNumber`, `YourRef` of `AmountDC` |
| Alle open posten (grote settlement) | Exact `Cashflow/Receivables` (Bulk) |
| Relaties (alleen als terugval) | Exact `Accounts` (CRM) |
| Bankboeking | Exact `BankEntries` POST, `BankEntryLines` (Financialtransaction) |
| Afletteren | Exact `TransactionLines` GET, `MatchSets` POST (Financial) |

Gerelateerde skill: `creditcard-aflettering` (creditcard- en PSP-afschriften voor inkoopfacturen).

## Getest gedrag van Exact

- `TransactionID` van een open post is gelijk aan het `ID` van de debiteurenregel van de
  verkoopboeking; dat is de regel die MatchSets nodig heeft.
- Dezelfde Uw ref. kan op open posten van verschillende relaties staan, ook met hetzelfde bedrag.
  Vandaar de eis van precies één open post bij een treffer op Uw ref.
- Een kostenregel met een inclusief-btw-code slaat Exact op als netto plus btw; de saldocontrole
  van de boeking rekent met bruto.
- MatchSets 1:1 zet de factuur direct op status 50, ook als de bankboeking nog op Open staat.
