# Betaalprovider-uitbetalingen naar een tussenrekening

Aanvulling op SKILL.md. Voor administraties waar klanten via een betaalprovider betalen (Mollie,
Stripe, PayPal, Adyen, een webshopplatform) en de provider periodiek één verzameld bedrag
uitbetaalt.

## Uitgangssituatie

- De verkoopfacturen staan open bij de debiteuren.
- De uitbetaling van de provider staat als bankregel op een tussenrekening (een rekening met
  afletteren aan, `Matching = true`), één bedrag voor veel betalingen, verminderd met kosten.
- Soms staan de transactiekosten al als aparte regel op de tussenrekening, soms niet.

Een factuur kan niet rechtstreeks tegen de uitbetaling worden afgeletterd: die staan op
verschillende rekeningen en de uitbetaling heeft geen relatie. Daarom twee stappen.

## Stap A: bepalen welke facturen bij de uitbetaling horen

Gebruik in deze volgorde:

1. **Het uitbetalingsoverzicht van de provider.** Vraag de gebruiker om het settlement- of
   payout-rapport (CSV of PDF) van die uitbetaling. Daarin staan per betaling het bedrag, de
   referentie (vaak het factuur- of ordernummer) en de kosten. Dit is de betrouwbaarste bron.
2. **De betaalconditie of omschrijving.** `Bulk/Cashflow/Receivables` met `select` en
   `filters: {"Status": [20, 30, 40]}` geeft per open factuur `PaymentCondition`,
   `PaymentConditionDescription` en `PaymentReference`. Facturen met de betaalconditie van de
   provider zijn kandidaten.
3. **Bedrag en datum.** Als laatste: open facturen waarvan de som min de kosten op de uitbetaling
   uitkomt. Dit levert hooguit een C-voorstel op.

Toon de koppeling factuur, bedrag, kosten en uitbetaling in een tabel. Telt de som van de
facturen min de kosten niet op tot het uitbetaalde bedrag, benoem het verschil en ga niet verder
zonder uitleg van de gebruiker (refunds, chargebacks, reserves van de provider).

## Stap B: memoriaalboeking per factuur (of per uitbetaling)

Per factuur een memoriaalregel van de debiteur tegen de tussenrekening, zodat de factuur sluit en
het bedrag op de tussenrekening komt. Mag ook als één memoriaalboeking met een regel per factuur
plus één tegenregel.

Zoek het endpoint en de velden eerst op: `search_endpoints` met "memoriaal" geeft
`GeneralJournalEntries` en `GeneralJournalEntryLines` (service `Generaljournalentry`), daarna
`get_entity_schema` op `GeneralJournalEntries`. Verplicht zijn `JournalCode` en de regels, per
regel `GLAccount` en `AmountFC`. Het memoriaaldagboek is een dagboek met `Type` 90 (SKILL.md
Stap 1). De vorm:

**Tool: `write_operation`** (eerst zonder `confirmed`)

```json
{
  "service": "Generaljournalentry",
  "entity": "GeneralJournalEntries",
  "operation": "POST",
  "division": 123456,
  "data": {
    "JournalCode": "{memoriaaldagboek}",
    "GeneralJournalEntryLines": [
      {"GLAccount": "{guid-debiteurenrekening}", "Account": "{guid-klant}", "AmountFC": -121.00, "Date": "2026-11-14", "Description": "Mollie uitbetaling 14-11, factuur 26700012"},
      {"GLAccount": "{guid-tussenrekening}", "AmountFC": 121.00, "Date": "2026-11-14", "Description": "Mollie uitbetaling 14-11, factuur 26700012"}
    ]
  }
}
```

Regels voor deze boeking:

- `GLAccount` en `Account` zijn GUID's (`ID` uit `GLAccounts`, `AccountId` uit de open-postenlijst),
  geen codes.
- Positief `AmountFC` is debet, negatief is credit. De debiteurregel is credit (de vordering gaat
  af), de tussenrekening debet. Stuur alleen `AmountFC` mee: `AmountDC` berekent Exact zelf, een
  regel met alleen `AmountDC` komt met bedrag nul in de boeken.
- De preview toont de regels zoals je ze instuurt en rekent de balans niet na. Tel zelf na dat de
  som van `AmountFC` nul is voordat je bevestigt.
- De boekdatum valt in een open periode; standaard de datum van de uitbetaling. Stuur je geen
  `FinancialYear` en `FinancialPeriod` mee, dan kiest Exact ze zelf; controleer ze in het antwoord.
- De tussenrekeningregel krijgt geen `Account`: de bankregel van de uitbetaling heeft er ook geen,
  en regels met en zonder relatie zijn niet samen af te letteren.
- Transactiekosten die nog niet op de tussenrekening staan: een extra regel kostenrekening (debet)
  tegen tussenrekening (credit). Welke kostenrekening vraag je aan de gebruiker.

Toon alle voorgestelde memoriaalregels als overzicht, wacht op akkoord, doe de preview, en voer pas
daarna uit met `confirmed: true`. Het antwoord geeft `EntryID` en `EntryNumber` van de nieuwe
boeking. Lees de regels daarna terug via `Financialtransaction/TransactionLines` met
`filters: {"EntryNumber": [{boekstuknummer}]}` en noteer per regel het `ID`, de rekening en het
bedrag; dat zijn de ID's voor Stap C.

Tot hij is afgeletterd staat de creditregel op de debiteur in `Read/ReceivablesList` als een
negatieve post met het boekstuknummer van de memoriaalboeking als `InvoiceNumber`, naast de nog
open factuur. Dat is geen ongekoppeld geld (`InvoiceNumber` is niet 0) en geen creditnota.

## Stap C: afletteren

1. **Factuur tegen memoriaalregel** op de debiteurenrekening: per factuur een MatchSets-set met de
   factuurregel en de debiteurregel uit de memoriaalboeking (beide `TransactionLine`, ID uit
   `Financialtransaction/TransactionLines`). Zelfde relatie, zelfde rekening, verschil nul.
2. **Uitbetaling tegen memoriaal- en kostenregels** op de tussenrekening: één set met de bankregel
   van de uitbetaling, de tussenrekeningregels uit de memoriaalboeking en eventuele kostenregels
   (allemaal `TransactionLine`). De uitbetaling staat credit op de tussenrekening (negatieve
   `AmountDC`), de memoriaalregels debet. Samen moeten ze op nul uitkomen; een klein verschil
   alleen met akkoord afboeken. In de preview is `account` leeg, dat klopt voor een tussenrekening.

Controle achteraf: de factuur en de memoriaalpost zijn uit `Read/ReceivablesList` verdwenen. De
aflettering op de tussenrekening is via de API niet terug te lezen; het geslaagde antwoord van
MatchSets is daar het bewijs (SKILL.md Stap 7).

Pas het callbudget uit SKILL.md Stap 6 toe: een uitbetaling met 40 facturen is 40 sets in stap 1.
Werk in batches en meld de voortgang.

## Wanneer niet

- Er is geen tussenrekening met afletteren aan: vraag de gebruiker of de rekening bestaat; de
  instelling `Matching` wijzigen hoort niet bij deze skill.
- De uitbetaling staat nog niet als bankregel in Exact maar de gebruiker heeft een afschrift om in
  te lezen: gebruik de skill creditcard-aflettering.
- Lukt de preview van de memoriaalboeking niet (veldnamen, dagboek, periode op slot), stop dan met
  dit onderdeel en meld waarom. Letter de rest gewoon af.
