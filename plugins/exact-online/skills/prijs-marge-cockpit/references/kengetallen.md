# Kengetallen en kaarten van de Prijs & Marge Cockpit

De template rekent alles zelf uit het datablok. Dit document legt vast wát er gerekend wordt, zodat je
het in de overdracht kunt uitleggen en een vraag van een controller kunt beantwoorden zonder de code
te lezen. "Periode" is het gekozen bereik in de filterrij; "vorige periode" is het bereik van
gelijke lengte direct ervoor. Alle bedragen zijn exclusief btw.

## Drie bronnen voor prijs en marge

- **Gerealiseerde prijs** = regelbedrag / aantal op de verkoopregel (grootboek, type 110).
- **Lijstprijs** = algemene verkoopprijs op de artikelkaart (`Logistics/SalesItemPrices` zonder
  relatie, laatste startdatum). Korting = 1 − gerealiseerd / lijstwaarde; alleen regels met een
  lijstprijs tellen mee.
- **Kostprijs** = gemiddelde kostprijs van het artikel, anders standaardkostprijs (artikelkaart).
  Marge = regelbedrag − aantal × kostprijs; alleen regels met een kostprijs tellen mee. De marge is
  daarmee indicatief: hij rekent met de kostprijs van nu, niet met de inkoopprijs van toen. De
  geboekte kostprijs verkopen (type 111) dient alleen voor de aansluiting.

## Filters

Periode, kanaal, artikelgroep, klanttype en zoeken, identiek aan de E-commerce Cockpit. Bij een
kanaal-, groep- of klanttypefilter is de aansluiting met de geboekte kostprijs niet zuiver (die kent
geen dimensies); de kaart zegt dat.

## Signalenbalk

Kostprijs bekend voor minder dan 70 % van de omzet; verkoopregels onder de kostprijs; marge meer dan
3 punten onder de vorige periode; meer dan 10 % onder lijstprijs verkocht; berekende kostprijs meer
dan 10 % naast de geboekte (alleen zonder filters en als er kostprijsboekingen zijn); meer dan 75 %
van de orders met één artikel (bij 50+ orders).

## Marge

| Cijfer | Definitie |
|---|---|
| Brutomarge (indicatief) | Σ (regelbedrag − aantal × kostprijs) over verkoopregels met kostprijs; "na retouren" telt de creditregels met kostprijs mee |
| Margepercentage | brutomarge / omzet met kostprijs; verschil in punten t.o.v. de vorige periode |
| Omzet met kostprijs | deel van de bruto-omzet met een kostprijs (dekking); oranje onder 70 % |
| Kostprijs verkopen | Σ aantal × kostprijs |
| Onder kostprijs | verkoopregels waarvan de prijs onder de kostprijs ligt, met de negatieve marge |
| Artikelen zonder kostprijs | verkochte artikelen zonder kostprijs, met hun omzet |
| Marge per maand | margepercentage; of omzet, kostprijs en marge als staven; of marge na retouren |
| Marge per artikelgroep, kanaal, klanttype of land | bedrag in de staaf, percentage ernaast; klik → detail |
| Verdeling van de marge | omzet per margeklasse van de verkoopregel (negatief, 0–20 %, … 80 %+) |
| Artikelen op marge | meeste marge, laagste marge % (minimaal € 100 omzet), of zonder kostprijs |
| Klanten op marge | meeste marge of laagste marge % (minimaal € 250 omzet), met kortingspercentage |
| Aansluiting met de geboekte kostprijs | per maand: berekend (verkoop en retouren) tegenover geboekt op type 111; rood boven 10 % verschil |
| Verkoopregels onder de kostprijs | datum, factuur, klant, kanaal, artikel, prijs, kostprijs, lijstprijs, marge |

## Prijzen en korting

| Cijfer | Definitie |
|---|---|
| Korting op lijstprijs | 1 − gerealiseerd / lijstwaarde over regels met lijstprijs; oranje boven 10 % |
| Lijstprijs bekend | deel van de bruto-omzet met een lijstprijs |
| Onder / boven lijstprijs | artikelen waarvan de gemiddelde prijs meer dan 0,5 % onder of boven de lijstprijs ligt |
| Prijsspreiding | mediaan over artikelen met 5+ orders van (hoogste − laagste prijs) / mediane prijs; oranje boven 30 % |
| Korting B2B / B2C | kortingspercentage per klanttype |
| Gerealiseerde prijs tegenover de lijstprijs | per maand, per kanaal, klanttype of artikelgroep (100 % = tegen lijstprijs) |
| Korting per kanaal, klanttype of artikelgroep | korting in euro's en procenten |
| Klanten met de meeste korting | korting in euro's, percentage en marge; klik → klantdetail |
| Prijsrealisatie per artikel | lijstprijs, gemiddelde, laagste en hoogste prijs, spreiding, aantal verschillende prijzen, marge |
| Grootste prijsspreiding | artikelen met 5+ orders en de grootste spreiding |
| Verdeling van de korting | omzet per kortingsklasse van de verkoopregel |

## Mandjes

Alleen verwerkte verkoopfacturen; "producten" zijn artikelregels met aantal > 0, zonder dienst- en
kostenregels (verzendkosten, toeslagen, betaalkosten, herkend op naam en artikelgroep) en zonder
artikelen die in meer dan 35 % van de orders zitten (die combineren met alles).

| Cijfer | Definitie |
|---|---|
| Orders met meer dan één artikel | orders met 2+ verschillende producten / orders met producten |
| Artikelen per order | gemiddeld aantal verschillende producten |
| Gemiddeld mandje | bruto-omzet per verwerkte order |
| Combinaties gezien | artikelparen die 2+ keer samen besteld zijn |
| Vaakst samen besteld | per paar: samen, support (deel van alle orders), A→B en B→A (deel van de orders met A waarin ook B zit), lift = support / (kans A × kans B) |
| Cross-sell per topartikel | de 12 meest bestelde producten met hun drie vaakste metgezellen en het deel van de orders waarin ze alleen besteld zijn |
| Artikelen per order, Mandje per maand, Artikelgroepen die samen gaan | verdelingen en verloop |

Bij minder dan 50 orders zijn combinaties toeval; de tab zegt dat.

## Verloop

| Cijfer | Definitie |
|---|---|
| Marge nu / vorige periode | margepercentage over de periode tegenover het bereik van gelijke lengte ervoor |
| Korting nu / vorige periode | kortingspercentage idem |
| Artikelen met dalende / stijgende marge | meer dan 3 punten verschil, artikelen met omzet en kostprijs in beide periodes |
| Gemiddelde prijs | mediane prijsverandering per artikel tegenover de vorige periode |
| Margepercentage per maand | per artikelgroep, kanaal of klanttype (grootste zeven) |
| Korting per maand | per kanaal of klanttype |
| Kostprijs en prijs per maand | gemiddelde verkoop- en kostprijs per verkocht stuk (let op de artikelmix) |
| Marge-erosie per artikel | marge en gemiddelde prijs nu tegenover de vorige periode, gesorteerd op de grootste daling |

## Details

- **Artikel**: lijstprijs, kostprijs en marge op lijstprijs; brutomarge, gemiddelde prijs met korting,
  laagste en hoogste prijs, stuks, retouren; prijs, kostprijs en marge per maand; prijs per klant;
  prijs en marge per kanaal; vaak samen besteld met.
- **Klant**: brutomarge, omzet, korting, retouren; omzet en marge per maand (of marge % en korting %);
  gekochte artikelen met prijs tegenover lijstprijs en marge.
- **Kanaal**: marge, omzet, korting, retouren; marge per artikelgroep; marge en korting per maand;
  artikelen op marge.
- **Artikelgroep**: marge per kanaal, marge per maand, artikelen op marge.

Deeplinks: `ItemCard.aspx?ID=<GUID>&Division=<div>` en `CRMAccountCard.aspx?_Division_=<div>&AccountID=<GUID>`.
