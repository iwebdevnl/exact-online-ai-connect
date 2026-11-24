# Rekeningtype naar kasstroomcategorie (Exact Online)

Dit is de `GLAccount.Type`-lijst uit het entiteitsschema, aangevuld met type 65
(Intercompany): dat staat niet in het schema, maar komt in de praktijk voor op de
rekening-courant met groepsmaatschappijen. Deze codes zijn platform-breed identiek in
elke administratie. Classificeer hierop,
niet op rekeningnummer of -naam. De dashboard-template (`assets/dashboard-app.js`)
bevat exact deze indeling; deze pagina is de leesbare bron ernaast.

Kasvuistregel: **kaseffect = -mutatie(AmountDC)** voor elke niet-liquide rekening.
Een toename van een actief kost geld; een toename van een schuld levert geld op.

| Type | Omschrijving (EN) | Balans/W&V | Categorie | Subcategorie |
|---|---|---|---|---|
| 10 | Cash | B | Liquide middelen | Kas |
| 12 | Bank | B | Liquide middelen | Bank |
| 14 | Credit card | B | Liquide middelen | Creditcard |
| 16 | Payment services | B | Liquide middelen | Payment service (PSP) |
| 20 | Accounts receivable | B | Operationeel | Werkkapitaal: debiteuren |
| 21 | Prepayment accounts receivable | B | Operationeel | Werkkapitaal: vooruitbetaald aan debiteuren |
| 22 | Accounts payable | B | Operationeel | Werkkapitaal: crediteuren |
| 24 | VAT | B | Operationeel | Werkkapitaal: btw |
| 25 | Employees payable | B | Operationeel | Werkkapitaal: personeel te betalen |
| 26 | Prepaid expenses | B | Operationeel | Werkkapitaal: vooruitbetaalde kosten |
| 27 | Accrued expenses | B | Operationeel | Werkkapitaal: nog te betalen kosten |
| 29 | Income taxes payable | B | Operationeel | Werkkapitaal: vpb te betalen |
| 40 | Inventory | B | Operationeel | Werkkapitaal: voorraad |
| 100 | Tax payable | B | Operationeel | Werkkapitaal: belasting te betalen |
| 35 | Accumulated depreciation | B | Operationeel | Afschrijving (terugname, geen kas) |
| 90 | General | B | Operationeel | Overig werkkapitaal (controleer grote mutaties) |
| 30 | Fixed assets | B | Investering | (Des)investering vaste activa |
| 32 | Other assets | B | Investering | Overige langlopende activa |
| 50 | Capital stock | B | Financiering | Eigen vermogen: kapitaal |
| 52 | Retained earnings | B | Financiering | Eigen vermogen: winstreserve/uitkering |
| 55 | Long term debt | B | Financiering | Langlopende schuld |
| 60 | Current portion of debt | B | Financiering | Kortlopend deel langlopende schuld |
| 65 | Intercompany | B | Financiering | Rekening-courant groepsmaatschappijen |
| 110 | Revenue | W | Operationeel (resultaat) | Omzet |
| 111 | Cost of goods | W | Operationeel (resultaat) | Kostprijs omzet |
| 120 | Other costs | W | Operationeel (resultaat) | Overige kosten |
| 121 | Sales, general & admin. expenses | W | Operationeel (resultaat) | Verkoop/algemeen/beheer |
| 122 | Depreciation costs | W | Operationeel (resultaat) | Afschrijvingskosten (non-cash) |
| 123 | Research and development | W | Operationeel (resultaat) | R&D |
| 125 | Employee costs | W | Operationeel (resultaat) | Personeelskosten |
| 126 | Employment costs | W | Operationeel (resultaat) | Bedrijfskosten (huisvesting, kantoor, vervoer, verkoop) |
| 130 | Exceptional costs | W | Operationeel (resultaat) | Bijzondere lasten |
| 140 | Exceptional income | W | Operationeel (resultaat) | Bijzondere baten |
| 150 | Income taxes | W | Operationeel (resultaat) | Belasting over resultaat |
| 160 | Interest income | W | Operationeel (resultaat) | Rentebaten/-lasten |
| 300 | Year end reflection | B/W | Technisch | Jaareinde-spiegeling |
| 301 | Indirect year end costing | B/W | Technisch | Jaareinde-kostenverdeling |
| 302 | Direct year end costing | B/W | Technisch | Jaareinde-kostenverdeling |

## Hoe de template hiermee omgaat

- **Type 90** kan zowel B als W voorkomen. B telt als overig werkkapitaal; W telt mee
  in het resultaat. Grote mutaties op 90 verdienen altijd een blik in de administratie
  (tussenrekeningen kunnen investering of financiering verbergen).
- **Afschrijving (35 vs 122).** Type 122 verlaagt het resultaat, type 35 is de
  non-cash terugname in de operationele kasstroom; samen heffen ze elkaar in kas op.
  Boekt een administratie afschrijving direct op de activarekening (geen type 35),
  dan is de investeringskasstroom netto in plaats van bruto; benoem dat in de
  oplevering.
- **Typen 300–302 en alles wat niet in deze lijst staat** vallen in de zichtbare
  restpost "Niet geclassificeerd": ze tellen mee in de aansluiting (die daardoor
  altijd klopt) en de datakwaliteitscontrole markeert ze, zodat niets stil wegvalt.
- **Type 126 is geen loon.** De Engelse naam "Employment costs" misleidt: in het
  standaardschema van Exact hangen hieronder huur, kantoor-, auto- en verkoopkosten.
  Lonen, sociale lasten en pensioen staan op type 125. In de directe methode telt
  126 daarom bij de overige operationele uitgaven, niet bij "betaald aan personeel",
  en het telt mee in de inkoop waarop de crediteurendagen worden berekend.
- **Intercompany (65)** staat onder financiering. Loopt er gewoon handelsverkeer met
  groepsmaatschappijen over deze rekening, benoem dan dat een deel eigenlijk
  werkkapitaal is.
- **Winstbestemming (52)** is meestal non-cash (resultaat naar winstreserve). Alleen
  echte uitkeringen zijn een financieringsuitstroom; markeer grote 52-mutaties.
- **Rente (160) en winstbelasting (150)** staan volgens de standaardindeling onder
  operationeel; wil de gebruiker een IFRS-achtige presentatie, benoem dan dat dit een
  presentatiekeuze is.
