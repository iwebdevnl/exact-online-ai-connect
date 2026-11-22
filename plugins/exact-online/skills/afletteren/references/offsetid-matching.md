# OffsetID en afletterstatus

Aanvulling op SKILL.md. Kort: `OffsetID` op een transactieregel is de tegenregel binnen dezelfde
boeking. Het veld zegt niets over afletteren en verandert niet wanneer een post wordt afgeletterd.
De afletterstatus lees je uit de open-postenlijst.

## Wat OffsetID wel is

Binnen een bank- of kasboeking wijst de regel op de tegenrekening (debiteuren, crediteuren,
tussenrekening, kosten) naar de regel op de bankrekening van dezelfde boeking. Dat is de gewone
structuur van de dubbele boeking.

```
Bankboeking:
  [Bank]        (ID=AAA, OffsetID=null)   <- bankzijde, altijd leeg
  [Debiteuren]  (ID=BBB, OffsetID=AAA)    <- wijst naar de bankregel van dezelfde boeking
```

Een factuurregel op debiteuren of crediteuren (verkoop-, inkoop- of memoriaaldagboek) heeft een
lege `OffsetID`.

## Wat er bij afletteren verandert, en wat niet

| Regel | Voor afletteren | Na afletteren |
|-------|-----------------|---------------|
| Factuurregel op debiteuren of crediteuren | `OffsetID` leeg | `OffsetID` leeg, ongewijzigd |
| Bankregel op debiteuren of crediteuren | `OffsetID` = bankregel van dezelfde boeking, `InvoiceNumber` leeg | `OffsetID` ongewijzigd, `InvoiceNumber` = nummer van de afgeletterde factuur |
| Memoriaalregel op debiteuren of crediteuren | `OffsetID` leeg, `InvoiceNumber` = eigen boekstuknummer | ongewijzigd |
| Regel op een tussenrekening | `OffsetID` zoals geboekt | ongewijzigd, aan de regel is niets te zien |
| Open-postenlijst | post staat erin | post is weg, of toont het restant |

Er bestaat dus geen `OffsetID` die van de factuur naar de betaling wijst. Een lege `OffsetID` op
een factuurregel betekent niet "open", en een gevulde `OffsetID` op een bankregel betekent niet
"afgeletterd".

## Afletterstatus bepalen

### Methode 1: de open-postenlijst (gebruik deze)

**Tool: `read_operation`**

```json
{
  "service": "Read",
  "entity": "ReceivablesList",
  "division": 123456,
  "filters": {"InvoiceNumber": "{factuurnummer}"},
  "select": "HID,AccountName,InvoiceNumber,Amount,Description,EntryNumber,JournalCode"
}
```

| Uitkomst | Status |
|----------|--------|
| Geen rij | Volledig afgeletterd |
| `Amount > 0` | Openstaand (niet of deels betaald) |

Ongekoppeld geld van een relatie vind je met `{"InvoiceNumber": 0}` (eventueel samen met
`"AccountId": "{guid}"`): rijen met `Amount < 0` en het bank- of kasdagboek in `JournalCode`. Voor
crediteuren: `Read/PayablesList`, met dezelfde tekens.

### Methode 2: InvoiceNumber op de bankregel (aanvullend)

Op een bank- of kasregel op debiteuren of crediteuren is `InvoiceNumber` leeg zolang de regel
aan geen factuur hangt, en gevuld met het factuurnummer zodra hij is afgeletterd. Bruikbaar om te
zien tegen welke factuur een betaling is weggeboekt. Een leeg nummer is geen bewijs dat de regel
nog openstaat (hij kan tegen een andere post zonder factuurnummer zijn afgeletterd); kijk daarvoor
in de open-postenlijst met `{"InvoiceNumber": 0}`.

### Tussenrekeningen: geen status

Voor een rekening met `Matching = true` die geen debiteuren- of crediteurenrekening is, geeft de
API geen afletterstatus. Het enige signaal komt bij het uitvoeren: een set met een regel die al is
afgeletterd geeft `RECONCILE_FAILED` met "Niet gevonden", en er wordt dan niets geboekt. De preview
ziet dat niet.

## Patronen voor MatchSets

Alle regels krijgen `line_type: "TransactionLine"` met het ID uit
`Financialtransaction/TransactionLines`. Binnen een set staan alle regels op dezelfde
grootboekrekening en dezelfde relatie (of allemaal zonder relatie), en de som van `AmountDC` is
nul, tenzij je een afboeking meegeeft.

| Patroon | Regels in de set |
|---------|------------------|
| Betaling tegen factuur (1:1) | factuurregel en de debiteuren- of crediteurenregel van de bankboeking |
| Betaling tegen meerdere facturen (N:1) | alle factuurregels plus de ene bankregel |
| Meerdere deelbetalingen tegen een factuur | alle bankregels plus de factuurregel |
| Creditnota tegen factuur | de twee factuurregels, tegengesteld teken |
| Memoriaalpost tegen factuur | factuurregel en de memoriaalregel op dezelfde relatie |
| Tussenrekening | debetregel(s) en creditregel(s) op dezelfde tussenrekening |

Bij een incassobatch of een verzamelbetaling staat elke relatie als eigen regel in de bankboeking;
elke regel wordt los afgeletterd tegen de factuur van die relatie.

## Betalingsverschillen herkennen

| Patroon | Waar | Kenmerk |
|---------|------|---------|
| Afboeking door Exact bij afletteren | eigen memoriaalboeking, omschrijving "Betalingsverschil" | regel op de relatie plus een regel op de verschillenrekening; `InvoiceNumber` = de factuur |
| Betalingsverschil in een bankboeking | extra regels binnen de bankboeking | klein bedrag op debiteuren of crediteuren met een lege `OffsetID`, en een regel op de verschillenrekening die ernaar wijst |
| Betaling zonder factuur | bankregel op crediteuren | `InvoiceNumber` leeg; staat in `Read/PayablesList` met `InvoiceNumber = 0` |
| Geparkeerd bedrag | bankregel op een tussenrekening | `InvoiceNumber` leeg; uitsplitsen of afletteren tegen een tegenregel |
