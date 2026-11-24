# Controles per boekingsvoorstel: beslisregels

Hoort bij Stap 2 en Stap 3 van `SKILL.md`. Lees dit bij de eerste factuur van een run.

## Welke bijlage is leidend

| Bijlage | Wat het is | Gebruik |
|---|---|---|
| Factuur-PDF | De originele factuur van de leverancier | Leidend voor alle controles. Altijd lezen, ook als er een XML bij zit |
| Kleine XML (circa 2 KB) samen met `RawResponse.txt` | Exact's Scan & Herken-resultaat, als UBL weggeschreven | Geen bron: dezelfde herkenning als het voorstel zelf |
| XML zonder `RawResponse.txt`, met volledige `_invoice_summary` | Echte e-factuur (Peppol of UBL) van de leverancier | Betrouwbaar, mag naast de PDF gebruikt worden |
| PDF in `embedded_files` van een e-factuur | De leesbare weergave die de leverancier in de XML meestuurde | Gelijkwaardig aan een losse factuur-PDF |
| Alleen een PDF, voorstel zonder leverancier en bedrag 0 | Nog niet herkend | PDF lezen en de gegevens aan de gebruiker voorleggen |

Zo herken je de Scan & Herken-XML: `_invoice_summary` heeft één regel met als omschrijving
"Leverancier - factuurnummer", geen aantal en geen dienstperiode, en `missing_for_booking` bevat
`line_vat_percent` en `due_date` (meestal ook `payment_reference`). Die ene regel draagt het
subtotaal van de hele factuur, ook als de factuur zelf meerdere regels heeft. Een echte e-factuur
draagt de werkelijke factuurregels en `missing_for_booking` is leeg of bijna leeg; hij is vaak veel
groter dan 2 KB omdat de PDF erin is ingebed.

Bij een echte e-factuur zonder `service_period` op de regels: lees ook de XML zelf en zoek naar
`cac:InvoicePeriod` met `cbc:StartDate` en `cbc:EndDate`, op kopniveau en binnen
`cac:InvoiceLine`. Een periode op de regel gaat voor een periode op de kop.

## Factuur of receipt

Het mailonderwerp zegt weinig, en de XML van een receipt is vaak gelijk aan die van de factuur
(zelfde factuurnummer en bedrag). Het document beslist.

- Geen factuur: het document heet "Receipt", "Bon", "Kwitantie" of "Payment confirmation", er staat
  "paid" in plaats van een vervaldatum, of er is alleen een order- of transactienummer.
- Wel een factuur: het document heet "Factuur", "Invoice" of "Tax Invoice", met factuurnummer en
  btw-nummer van de leverancier.

Een receipt boek je niet. Meld het met het advies het voorstel in Exact af te keuren, en noem het
factuurnummer zodat duidelijk is bij welke factuur het hoort. Is er alleen een receipt en nergens
een factuur, leg dat voor en beslis niet zelf.

## Bedrag en valuta

Vergelijk `AmountFC` en `Currency` van het document (wat Exact herkende) met het totaal en de valuta
op de factuur. Typische herkenningsfouten: een weggevallen decimaalteken (`12545` waar `123,45`
staat), een verwisselde valuta, of het subtotaal in plaats van het totaal. Bij een afwijking: niet
boeken, beide bedragen tonen en de gebruiker laten beslissen. Boek altijd het bedrag van de
factuur, nooit het herkende bedrag.

## Duplicaat

Zoek op `YourRef` zonder filter op leverancier. Let op varianten van hetzelfde factuurnummer
(voorloopnullen, spaties, een prefix als "INV-"); vind je niets maar lijkt een bestaande boeking
van dezelfde leverancier met hetzelfde bedrag en dezelfde datum sterk op deze factuur, meld die
dan als mogelijk duplicaat. Een treffer betekent: niet boeken, het voorstel in Exact laten
afkeuren.

## Leverancier en dubbele relatiekaarten

Scan & Herken koppelt een voorstel soms aan een nieuw aangemaakte relatie ("Voorbeeld, Inc.")
terwijl de historie op een bestaande kaart staat ("Voorbeeld Inc."). Boek dan op de kaart met de
historie en adviseer de gebruiker de dubbele kaart samen te voegen of te blokkeren, anders koppelt
Exact de volgende factuur er weer aan. Controleer dat de gekozen kaart `IsSupplier: true` heeft.

Staat er op de factuur een andere naam dan op de relatie van het voorstel (bijvoorbeeld een
dochter of handelsnaam van dezelfde groep), kijk dan in de historie van die relatie: staan daar
eerdere facturen van dezelfde afzender, dan boekt de organisatie ze bewust op één kaart en volg je
dat. Staan ze er niet, leg het verschil dan voor en boek niet op gevoel.

## Rekening en kostenplaats uit de historie

- **Rekening.** Neem de rekening die in de historie het vaakst voorkomt. Wisselt de rekening per
  factuur zonder duidelijk patroon, toon de verdeling en vraag welke hoort.
- **Kostenplaats.** Alleen overnemen als de historie eenduidig is. Wisselt hij, of is hij soms leeg,
  toon wat er eerder gebruikt is en vraag.
- **Aanwijzing van de leverancier.** Draagt een e-factuurregel `accounting_cost_code` of
  `accounting_cost`, dan stuurde de leverancier zelf een grootboek-aanwijzing mee. Weeg die mee,
  maar laat de historie leidend zijn.
- **Meerdere regels.** Heeft de factuur regels van duidelijk verschillende aard (bijvoorbeeld een
  licentie en eenmalige installatie), stel dan per regel een rekening voor en zeg welke regels je
  samenvoegt.

## Btw-code

Neem de btw-code uit de historie en niet uit het percentage op de factuur: een buitenlandse
leverancier factureert met 0% of "reverse charge", en in Exact hoort daar een verlegd-code bij die
per situatie verschilt. Komen er in de historie meerdere codes met hetzelfde percentage voor, noem
ze allebei, vergelijk met `PurchaseVATCode` op de relatiekaart en vraag welke hoort. Betekenis van
een code: `read_operation` op service `VAT`, entity `VATCodes`.

Toets de voorgestelde code aan het btw-nummer op de factuur en het vestigingsadres:

| Situatie | Verwachte soort code |
|---|---|
| Btw-nummer uit het land van de administratie en btw op de factuur | Gewone voorbelasting |
| Btw-nummer uit een ander EU-land, btw verlegd | EU-verlegd |
| Geen EU-btw-nummer, leverancier buiten de EU | Niet-EU-verlegd |
| Tegenstrijdig (bijvoorbeeld vestiging buiten de EU maar een EU-btw-nummer) | Niet zelf kiezen: beide gegevens melden, gebruiker of accountant beslist |

Wijkt de historie af van wat het btw-nummer doet verwachten, stel de historie dan niet
stilzwijgend voor maar benoem de afwijking. Wil de gebruiker het btw-nummer laten toetsen en is
`company_verify_vat` beschikbaar, dan kan dat als extra controle.

## Dienstperiode

Doel: kosten landen in de juiste periode via `From` en `To` op de regel. Onderzoek dit altijd boven
`{periode_drempel}`, en daaronder als de factuur een periode noemt. Bepaal de periode in deze
volgorde en noem altijd de bron:

1. De periode op de factuurregel ("1 maart t/m 28 februari", "betreft periode augustus",
   "licentie Q4", "Nov 8 - Dec 8").
2. `service_period` in `_invoice_summary`, of `cac:InvoicePeriod` in de UBL: eerst regelniveau,
   dan kopniveau.
3. Een periode in de kop of het onderwerp van de factuur, als die duidelijk op de hele factuur
   slaat. Let op het verschil tussen de afrekenperiode in de kop en de dienstperiode op de regel;
   de regel telt.
4. Het periodepatroon uit de historie (hoe vaak `From` en `To` gevuld waren en over hoeveel
   maanden), als de factuur zelf niets noemt maar de leverancier eerder steeds op dezelfde manier
   is gespreid. Stel die periode voor als suggestie, met vermelding dat hij uit de historie komt.

Aandachtspunten:

- Internationale leveranciers schrijven datums vaak als maand/dag/jaar; zet ze om voordat je ze
  gebruikt.
- Achteraf gefactureerde diensten (een factuur van 1 oktober voor september) krijgen `From` en `To`
  in de voorgaande maand.
- Verzekeringen, huur, abonnementen, licenties en onderhoudscontracten zijn typische kandidaten voor
  spreiding. Verbruik ("usage") en losse aankopen krijgen geen periode.
- Wijst de omschrijving op een abonnement, verzekering of contract maar levert geen van de vier
  routes een periode op, vraag dan welke periode hoort. Niet overslaan, niet verzinnen.

## Beslisboom

```
Open voorstel
  -> Factuur te lezen?            nee                          -> NIET BOEKEN, melden
  -> Is het een factuur?          receipt                      -> NIET BOEKEN, afkeuren in Exact
  -> Bedrag en valuta kloppen?    nee                          -> NIET BOEKEN, afwijking melden
  -> Duplicaat?                   ja                           -> NIET BOEKEN, afkeuren in Exact
  -> Rekening en kostenplaats     geen of wisselende historie  -> VRAGEN
  -> Btw-code past bij het land?  tegenstrijdig                -> VRAGEN
  -> Periode nodig?               niet te bepalen              -> VRAGEN
  -> VOORSTEL TONEN -> akkoord -> PREVIEW -> confirmed -> VERIFIEREN
```
