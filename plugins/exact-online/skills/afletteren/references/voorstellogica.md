# Voorstellogica en zekerheidsklassen

Aanvulling op SKILL.md, Stap 4. Beschrijft hoe een afletter-voorstel tot stand komt en welke
klasse het krijgt. De klasse bepaalt alleen wat je de gebruiker voorlegt; uitvoeren gebeurt
altijd pas na zijn akkoord.

## Begrippen

- **Doelbedrag**: voor een ongekoppeld bedrag uit de lijst (`InvoiceNumber = 0`) is dat `-Amount`.
  Een ontvangst van 1.210,00 op debiteuren staat als `Amount = -1210.00`, het doelbedrag is dus
  1.210,00 aan open facturen.
- **Kandidaten**: open facturen en creditnota's van dezelfde relatie (`AccountId`) in dezelfde
  valuta. Een post uit het memoriaal op de relatie telt mee: positief als factuur, negatief als
  tegenpost (behandel hem als een creditnota). Of een post in vreemde valuta is zie je niet in de
  lijst (`CurrencyCode` is daar altijd de administratievaluta) maar op de transactieregel, aan
  `Currency` en `AmountFC`.
- **Referentie**: het factuurnummer (`InvoiceNumber`) of `YourRef` van een kandidaat, gevonden in
  de `Description` van het ongekoppelde bedrag. Vergelijk zonder spaties en voorloopnullen.
- **Marge**: de door de gebruiker gekozen afboekmarge (standaard 2,00).

## Debiteuren en crediteuren

Werk per relatie en per ongekoppeld bedrag, in deze volgorde. Een kandidaat die in een voorstel
zit, doet in de volgende stappen niet meer mee.

1. **Referentie en exact bedrag.** Eén kandidaat met referentie en gelijk bedrag: **A**.
2. **Enige factuur.** De relatie heeft precies één open factuur en die heeft het doelbedrag: **A**.
   Twee uitzonderingen maken er **C** van, met de reden erbij: de omschrijving noemt een ander
   factuurnummer dan dat van de kandidaat (een nummer in het formaat van de factuurnummers van de
   administratie), of de factuurdatum ligt na de datum van de ontvangst. Bij abonnementen met een
   vast bedrag past een betaling voor een al gesloten factuur anders precies op de volgende.
3. **Referentie, meerdere facturen.** Meerdere kandidaten met referentie in de omschrijving die
   samen precies het doelbedrag zijn (N:1): **A**.
4. **Exact bedrag zonder referentie.** Eén kandidaat met het doelbedrag: **B**. Meerdere
   kandidaten met precies dat bedrag: kies de oudste, **C**, met de waarschuwing "meerdere facturen
   met hetzelfde bedrag".
5. **Creditnota tegen factuur.** Een open creditnota en een open factuur van dezelfde relatie met
   gelijk bedrag (tegengesteld teken): **B**. Beide zijn gewone transactieregels.
6. **Subset.** Een combinatie van maximaal 4 kandidaten die precies optelt: **B** als het de enige
   combinatie is, anders **C** met de combinatie met de oudste facturen.
7. **Referentie met verschil.** Referentie gevonden, bedrag wijkt af:
   - verschil binnen de marge: **B** met afboeking;
   - verschil groter dan de marge: "deelbetaling", geen voorstel, de post blijft open.
8. **Binnen de marge zonder referentie.** Eén kandidaat binnen de marge: **C** met afboeking.
9. Anders: **geen voorstel**.

Begrens de subset-zoektocht: maximaal 4 facturen en maximaal 25 kandidaten per relatie. Heeft een
relatie er meer, zeg dat en laat de gebruiker kiezen.

## Tussenrekeningen

Per rekening, op regels uit `Financialtransaction/TransactionLines`:

1. **Paren.** Debetregel tegen creditregel met gelijk bedrag (`AmountDC` tegengesteld).
   - gedeeld kenmerk in beide omschrijvingen en enige kandidaat: **A**;
   - gedeeld kenmerk, of enige kandidaat binnen 45 dagen: **B**;
   - anders: **C**.
2. **Sets.** 1:N en N:1 combinaties van maximaal 3 regels die op nul uitkomen, alleen als er
   precies één passende combinatie is: **C**.
3. De rest: toon met een lopend saldo, zodat de gebruiker zelf regels kan aanwijzen die samen op
   nul (of binnen de marge, met afboeking) uitkomen.

Een kenmerk is een patroon van letters en cijfers zoals `KP-2026-092` of `INV-10442`, of een getal
van vijf of meer cijfers. Kale jaartallen (2025, 2026) tellen niet.

Tussenrekeningregels zonder relatie mogen samen worden afgeletterd. Hebben de regels wél een
relatie, dan moet die op alle regels gelijk zijn; een regel met relatie en een regel zonder gaan
niet samen (`ACCOUNT_MISMATCH`).

Het teken op een tussenrekening: geld dat via de bank binnenkomt staat credit (negatieve
`AmountDC`), geld dat uitgaat debet. Omdat de API geen afletterstatus per grootboekregel geeft,
kunnen er regels tussen zitten die al zijn afgeletterd; die vallen pas bij uitvoeren af
(`RECONCILE_FAILED`, "Niet gevonden").

## Redenen in gewone taal

Elk voorstel krijgt korte redenen die de gebruiker zonder uitleg begrijpt, bijvoorbeeld:

- "Factuurnummer 26700012 staat in de omschrijving van de betaling"
- "Bedrag gelijk aan de enige open factuur van deze klant"
- "2 openstaande facturen tellen precies op tot € 9.800,00"
- "Dit is de enige combinatie die past"
- "Let op: 3 facturen hebben dit bedrag, de oudste is gekozen"
- "Verschil € 0,35, voorstel: afboeken op betalingsverschillen"

## Wat nooit een voorstel krijgt

| Situatie | Toon als |
|----------|----------|
| Valuta wijkt af van de administratievaluta | "Vreemde valuta, verwerk in Exact" |
| Post deels afgeletterd (geen regel met het openstaande bedrag) | "Deels afgeletterd, verwerk in Exact" |
| Verschil groter dan de marge | "Deelbetaling, restant blijft open" |
| Omschrijving noemt een factuurnummer dat niet meer openstaat, en de relatie heeft geen passende open post | "Factuur al voldaan, mogelijk dubbel betaald (bijvoorbeeld incasso plus overboeking): terugbetalen of verrekenen, niet afletteren" |
| Relatie heeft geen enkele open factuur | "Tegoed van de klant: vooruitbetaling of dubbele betaling" |
| Tussenrekening: gelijk bedrag, maar de ene regel heeft een relatie en de andere niet of een andere | "Relatie verschilt, verwerk in Exact" |
| Regels van verschillende relaties of rekeningen | niet combineren |
