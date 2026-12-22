# Kengetallen en kaarten van de E-commerce Cockpit

De template rekent alles zelf uit het datablok. Dit document legt vast wát er gerekend wordt, zodat je
het in de overdracht kunt uitleggen en een vraag van de klant kunt beantwoorden zonder de code te
lezen. "Periode" is het gekozen bereik in de filterrij; "peildatum" is `meta.generated`. Alle
bedragen zijn exclusief btw.

## Twee omzetbegrippen

- **Netto-omzet uit facturen** = verkoopregels (S) min creditregels (C) in de periode. Dit is de
  omzet waar kanalen, klanten, artikelen en retouren over gaan.
- **Omzet zonder factuur** = boekingen rechtstreeks op een omzetrekening (bank, memoriaal; kind O).
  Die horen bij geen kanaal en staan apart in de hoofdtegel en als notitie in Kanalen. Samen vormen
  ze het grootboektotaal (type 110), dat gelijk is aan de winst-en-verliesrekening.

## Filters

- **Periode**: presets (boekjaar, vorig boekjaar, laatste 12 of 3 maanden, deze maand, alle data) of
  een eigen maandbereik; de maandas loopt tot en met de maand van de peildatum. "Vorige periode" is
  altijd het bereik van gelijke lengte direct ervoor.
- **Kanaal**: herkend verkoopkanaal (zie kanaalregels in de voettekst). "Overige omzet" is geen kanaal.
- **Artikelgroep**: alleen regels met een artikel in die groep; een factuur telt dan mee met het
  bedrag van die regels.
- **Klanttype**: B2B of B2C van de relatie (btw-nummer, classificatie, naamvorm).
- **Zoek**: opent het detail van een artikel, klant of kanaal.

## Signalenbalk

Onverwerkte facturen (status 20, met bedrag buiten het grootboek); retourpercentage boven 5 %;
netto-omzet meer dan 10 % onder de vorige periode; btw-combinaties die niet bij het land passen;
EU-afstandsverkopen boven 80 % van de drempel terwijl nog thuisland-btw wordt gerekend; trouwe
klanten (3+ orders) zonder bestelling in het laatste half jaar. Geen signalen: één groene chip.

## Overzicht

| Cijfer | Definitie |
|---|---|
| Netto-omzet uit facturen | S − C in de periode, met verschil t.o.v. de vorige periode; bruto en retouren erbij; omzet zonder factuur apart |
| Orders | verwerkte verkoopfacturen (type 8020, in het grootboek) met datum in de periode; onverwerkte apart geteld |
| Gemiddelde orderwaarde | bruto-omzet / verwerkte orders; artikelregels per order = regels met artikel / orders |
| Nieuwe klanten | klanten met hun allereerste factuur ooit in de periode (ook data vóór het periodefilter telt voor "eerste") |
| Retouren | creditnota's als percentage van de bruto-omzet; oranje boven 5 % |
| Brutomarge (indicatief) | (omzet met kostprijs − aantal × kostprijs) / omzet met kostprijs; dekking = deel van de omzet met een kostprijs |
| Omzet en orders | per maand of ISO-week: bruto-omzet met creditnota's, orders (waarvan nieuwe klanten), of netto-omzet tegenover dezelfde maanden een jaar eerder |
| Omzet per kanaal | aandeel (staven) of verloop per maand; klik → kanaaldetail |
| Orders per weekdag | gemiddeld aantal orders per weekdag over de weken in de periode |
| Omzet per artikelgroep, Top 10 klanten en artikelen | netto-omzet; klik → detail |

## Kanalen

Per kanaal een tegel met omzet, aandeel en groei. Tabel: orders, omzet, aandeel, vorige periode, groei,
gemiddelde orderwaarde, regels per order, klanten, nieuwe klanten, landen, retouren en marge.
Aandeel per kanaal per maand (procentueel), orderwaarde, retouren en regels per order per kanaal,
en artikelgroepen per kanaal (gestapeld, bedrag of aandeel).

## Klanten

| Cijfer | Definitie |
|---|---|
| Klanten met een order | unieke relaties met een verwerkte order in de periode; nieuw = eerste order ooit in de periode |
| Orders van terugkerende klanten | orders van klanten die vóór die order al eens bestelden |
| Herhaalaankoop | klanten met meer dan één order in de periode / klanten met een order |
| Klantconcentratie | aandeel van de 10 grootste klanten in de netto-omzet; oranje boven 50 % |
| Zakelijk / consument | aandeel B2B-orders |
| Sluimerende klanten | 3 of meer orders ooit, laatste 180 tot 540 dagen geleden (winback-lijst) |
| Nieuwe en terugkerende klanten per maand | orders per maand gesplitst |
| Klantsegmenten (RFM) | over alle data: Kampioenen (4+ orders, laatste ≤ 90 d), Trouw (2+, ≤ 180 d), Nieuw (1 order, ≤ 90 d), Sluimerend (2+, 180–365 d), Eenmalig (1 order, > 90 d), Verloren (> 365 d); omzet over de laatste 12 maanden; klik → klantenlijst |
| Cohorten | per maand van eerste order: deel van die klanten dat in maand 1 t/m 6 erna opnieuw bestelde |
| Klanten per land, Grootste klanten | netto-omzet in de periode |

Staat een webshopkoppeling op een verzameldebiteur, dan zeggen nieuw, terugkerend en RFM weinig;
de tab toont dan een notitie (minder dan 15 % unieke klanten).

## Artikelen

Artikelen verkocht, stuks, nieuw in het assortiment (eerste verkoop ooit in de periode), aandeel top
10. Best verkochte artikelen (omzet, stuks of orders), top artikelen per kanaal (gestapeld), stijgers
en dalers tegenover de vorige periode, nieuw in het assortiment, artikelregels per order.

## Retouren

| Cijfer | Definitie |
|---|---|
| Retouren | som van de creditnota's (type 8021/8024) in de periode |
| Retourpercentage | creditnota's / bruto-omzet |
| Orders met retour | orders met een gekoppelde creditnota (refInv, factuurnummer in de omschrijving of dezelfde referentie) |
| Doorlooptijd | mediaan aantal dagen van factuur tot creditnota over de gekoppelde paren |
| Nog terug te betalen | openstaande creditnota's uit de open posten op de peildatum |
| Retouren per maand | creditnota's als percentage van de bruto-omzet in dezelfde maand |
| Retouren per kanaal, artikelgroep of land; meest geretourneerde artikelen; redenen (omschrijvingen); lijst van creditnota's | |

Negatieve regels op een gewone factuur (korting, termijnverrekening) zijn geen retour; alleen
creditnota's tellen.

## Landen en btw

| Cijfer | Definitie |
|---|---|
| Thuisland, overige EU, buiten de EU | netto-omzet naar land van de relatie (`meta.homeCountry`, standaard NL) |
| EU-afstandsverkopen | kalenderjaar van `meta.currentYear`, aan consumenten (B2C) in andere EU-landen, ongeacht het periodefilter; tegen `meta.ossThreshold` (standaard € 10.000); groen als de btw van het bestemmingsland (OSS-code of afwijkend percentage) al wordt toegepast |
| Btw-combinaties met een vraag | per land × klanttype × btw-code × percentage: 0 % aan een consument in het thuisland; 0 % in het thuisland zonder verlegging of vrijstelling in de code-omschrijving; thuisland-btw op een EU-consument (OSS?); btw op een EU-bedrijf (ICP verwacht); btw op export buiten de EU |

De btw-controle is een signaal, geen oordeel: een verlegde of vrijgestelde levering of een
marge-regeling kan terecht afwijken. De kaarttekst zegt dat.

## Details

- **Kanaal**: omzet en orders per maand, top artikelen, landen, grootste klanten binnen het kanaal.
- **Klant**: relatiegegevens met deeplink naar de relatiekaart, omzet in de periode en levenslang,
  gemiddelde orderwaarde, retouren, laatste order; omzet per maand, gekochte artikelen, alle
  facturen en creditnota's.
- **Artikel**: artikelkaart-deeplink, omzet, stuks, gemiddelde prijs tegenover lijstprijs, retouren,
  marge; verkoop per maand per kanaal, klanten, landen en kanalen.
- **Segment**: klanten in een RFM-segment.

Deeplinks: `ItemCard.aspx?ID=<GUID>&Division=<div>` en `CRMAccountCard.aspx?_Division_=<div>&AccountID=<GUID>`.
