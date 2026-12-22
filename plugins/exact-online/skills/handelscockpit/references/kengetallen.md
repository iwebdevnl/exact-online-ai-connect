# Kengetallen en kaarten: wat elk cijfer precies is

De template rekent alles zelf uit het datablok. Dit document legt vast wát er gerekend wordt, zodat je
het in de overdracht kunt uitleggen en een vraag van een controller kunt beantwoorden zonder de code te
lezen. "Periode" is het gekozen bereik in de filterrij; "peildatum" is `meta.generated`.

## Filters

- **Periode**: presets (boekjaar, vorig boekjaar, laatste 12 of 3 maanden, deze maand, alle data) of een
  eigen maandbereik. De maandas loopt tot en met de maand van de peildatum. Periodegrootheden (omzet,
  intake, kostprijs, inkoop, leveringen) volgen het filter; standgrootheden (voorraad, backorders,
  open posten, nog te ontvangen) zijn altijd de stand op de peildatum en negeren het periodefilter.
- **Artikelgroep**: filtert artikelen en alles wat aan een artikel hangt. Grootboekregels zonder
  artikel vallen weg zodra een groep is gekozen; facturen en inkoopfacturen (kop-niveau, zonder
  artikel) ook.
- **Magazijn**: filtert orders, inkooporders, voorraadposities en leveringen op magazijncode.
- **Zoek**: opent het detail van een artikel, klant of leverancier.

## Signalenbalk

Elke chip springt naar het tabblad waar het thuishoort: verkooporders over de leverdatum, negatieve
voorraadposities, artikelen met verwacht tekort, artikelen met voorraad maar zonder verkoop,
onverwerkte verkoopfacturen (met bedrag buiten het grootboek), vervallen debiteuren, inkooporders
over de ontvangstdatum, vervallen crediteuren. Geen signalen → één groene chip met de peildatum.

## Verkoop

| Cijfer | Definitie |
|---|---|
| Orderintake | som van `orderLines.amount` van orders met orderdatum in de periode, niet geannuleerd; aantal orders en gemiddelde orderwaarde |
| Gefactureerde omzet | som `glRev.amount` (type 110) in de periode; "op artikelen" is het deel met artikelcode |
| Brutomarge | omzet − kostprijs verkopen (type 111) in de periode; oranje markering onder 15 % |
| Openstaande orderportefeuille | Σ (besteld − geleverd) × regelprijs over alle open orders op de peildatum |
| Actieve klanten | klanten met orders of omzet in de periode |
| Onverwerkte verkoopfacturen | facturen met status 20 in de periode, excl. btw; staan nog niet in het grootboek |
| Orderintake en omzet per maand | twee lijnen; tweede weergave: omzet, kostprijs en marge |
| Top 10 klanten | op omzet (grootboek), orderintake of marge; klik → klantdetail |
| Top 10 artikelen | op omzet, marge of aantal uit het grootboek; klik → artikeldetail |
| Omzetverdeling | per artikelgroep, omzetrekening of land van de klant |
| Status van de verkooporders | aantallen en orderwaarde per leverings- of factureringsstatus |
| Verkooporders (tabel) | alle orders in de periode met status, te laat (dagen na leverdatum als niet volledig geleverd), orderwaarde en nog te leveren; ordernummer is deeplink |
| Klanten (tabel) | orders, intake, omzet, marge, openstaand en vervallen per klant |

## Inkoop

| Cijfer | Definitie |
|---|---|
| Inkooporders | aantal en bedrag (excl. btw) van inkooporders met orderdatum in de periode |
| Nog te ontvangen | Σ (besteld − ontvangen) × prijs over open inkoopregels op de peildatum |
| Over de ontvangstdatum | open regels met ontvangstdatum vóór de peildatum; oudste in dagen |
| Inkoopfacturen | aantal en bedrag excl. btw in de periode |
| Kostprijs verkopen | type 111 in de periode en als percentage van de omzet |
| Openstaande crediteuren | open posten op de peildatum, met vervallen deel |
| Inkoop per maand | inkooporders, inkoopfacturen en kostprijs verkopen naast elkaar |
| Leveranciers | inkooporders in de periode, nog te ontvangen of openstaand per leverancier |
| Kostprijs verkopen per artikel | inkoopwaarde van wat verkocht is, uit het grootboek |
| Nog te ontvangen inkoopregels | per regel met te laat-status |
| Inkoopadvies | voorraadartikelen met `proj < reorder` (bestelpunt 0 = onder nul): te bestellen = bestelpunt − verwacht; prijs uit prijsafspraak, anders laatste inkooporder, anders standaard kostprijs; leverancier idem |
| Inkoopprijzen en kostprijs | prijsafspraak tegenover standaard kostprijs en laatste orderprijs |

## Voorraad

| Cijfer | Definitie |
|---|---|
| Voorraadwaarde | Σ actueel × kostprijs (gemiddeld, anders standaard) over positieve posities |
| Voorraadartikelen | artikelen met `isStock`; met positie ≠ 0; zonder kostprijs |
| Negatieve voorraad | aantal posities < 0, artikelen, stuks en waarde tegen kostprijs |
| Verwacht tekort | artikelen (niet al negatief) met verwachte voorraad onder het bestelpunt |
| Dode voorraad | positieve voorraad, geen omzetboeking en geen orderregel in de periode |
| Voorraaddekking (DIO) | voorraadwaarde ÷ (kostprijs verkopen ÷ dagen in de periode) |
| Voorraadwaarde per artikelgroep | positief en negatief apart in de tabel |
| Voorraadpositie per artikel | actueel, verwacht of waarde; negatief in statuskleur |
| ABC-analyse | artikelen op omzet gesorteerd; A tot 80 %, B tot 95 %, C rest; tegels met aantal, omzetaandeel en voorraadwaarde per klasse |
| Omloopsnelheid en dekking | verkocht (grootboekaantal) ÷ dagen = per dag; dekking = voorraad ÷ per dag; omloop = verkocht ÷ voorraad × 365 ÷ dagen |
| Voorraadposities | alle posities per artikel en magazijn |

## Keten & werkkapitaal

| Cijfer | Definitie |
|---|---|
| Backorders | open orderregels (besteld > geleverd): regels, stuks, waarde tegen regelprijs |
| Over de leverdatum | orders met open regels waarvan de leverdatum vóór de peildatum ligt; gemiddelde dagen te laat |
| Leverbetrouwbaarheid | geleverde regels in de periode met leverdatum ≤ afgesproken datum van de orderregel ÷ alle geleverde regels; oranje onder 90 % |
| Openstaande debiteuren | open posten, vervallen deel, DSO = openstaand ÷ (omzet ÷ dagen) |
| Openstaande crediteuren | idem, DPO = openstaand ÷ (kostprijs ÷ dagen) |
| Kasconversiecyclus | DSO + DIO − DPO; oranje boven 60 dagen |
| Backorders per artikel / per klant | stuks of waarde, met oudste te-laat |
| Leveringen per maand | geleverde regels en waarvan op tijd |
| Ouderdom van de open posten | niet vervallen, 1–30, 31–60, 61–90, > 90 dagen na vervaldatum |
| Kasconversiecyclus (kaart) | DIO, DSO, DPO (negatief) en het saldo als staven, met de rekenbasis in de tabel |

## Detailweergaven

- **Artikel**: stamgegevens en deeplink; omzet, marge, orderintake, voorraad, verwacht, dekking;
  verloop per maand (omzet en intake, aantal, omzet en kostprijs); klanten voor dit artikel; open
  orderregels; inkoop en prijzen; voorraad per magazijn.
- **Klant**: omzet en marge, orderintake, openstaand (met vervallen), nog te leveren; omzet en intake
  per maand; artikelen voor deze klant; alle verkooporders (ongeacht periode); open posten.
- **Leverancier**: inkooporders, nog te ontvangen, openstaand, inkoopfacturen; alle inkooporderregels;
  prijsafspraken; open posten.

## Statuskleuren

Rood/oranje/groen zijn statuskleuren en komen nooit als seriekleur voor. Ze staan altijd naast een
tekstlabel (pil of tegeltekst), nooit alleen: negatieve voorraad, te laat, vervallen, tekort verwacht,
geen verkoop, op schema.
