# Structuur van het datablok (data.json)

Eén JSON-object, ingebed in de template als `<script id="payload" type="application/json">`. Beide
cockpits (E-commerce en Prijs & Marge) lezen exact hetzelfde blok; één `data.json` bouwt dus beide.
Alle bedragen zijn exclusief btw in de administratievaluta, datums `JJJJ-MM-DD`.

```
meta        titel, maker, division, divisionName, generated (peildatum), source, currency, years,
            currentYear, channels, channelRules, ossThreshold, homeCountry, notes {scope, costThin,
            singleChannel, demo}
controls    telresultaten bij het bouwen (zie onder), ook in de voettekst van de cockpit
lineCols    kolomvolgorde van lines:  inv, date, cust, item, qty, amount, vat, vatPct, gl, channel, journal, kind
costCols    kolomvolgorde van cogs:   date, item, amount, journal
groups      [{code, name}]
items       [{code, id, desc, group, groupName, unit, costStd, costAvg, listPrice, isStock, isSales, created}]
accounts    [{id, code, name, city, country, countryName, kind (B2B|B2C), classification, since, isSales, isSupplier}]
invoices    [{nr, id, date, due, cust, custName?, status, type, amount, total, channel, yourRef?, desc?, payCond?, processed, refInv?}]
lines       [[inv, date, cust, item, qty, amount, vat, vatPct, gl, channel, journal, kind], ...]
cogs        [[date, item, amount, journal], ...]
receivables [{inv, cust, open, due}]
vatCodes    [{code, desc, pct}]
```

## Regels (`lines`)

Compacte arrays, één per grootboekregel op een omzetrekening (type 110), jaarafsluiting uitgesloten.

- `inv` factuurnummer (null bij een boeking zonder factuur), `date`, `cust` relatiecode (getrimd),
  `item` artikelcode of null (tekstregel, verzendkosten, handmatige boeking), `qty` aantal,
  `amount` bedrag exclusief btw met **omgekeerd teken** ten opzichte van `AmountDC` (verkoop positief),
  `vat` btw-code, `vatPct` percentage als fractie (0.21), `gl` omzetrekening, `channel` herkend
  verkoopkanaal, `journal` dagboekcode.
- `kind`: `S` regel op een verkoopfactuur (ook negatieve korting- of verrekenregels), `C` regel op
  een creditnota (type 8021/8024; bedrag negatief), `O` omzetboeking zonder factuur (bank, memoriaal).
  `O`-regels tellen mee in het grootboektotaal, maar staan buiten kanalen, klanten en retouren.

De browser leidt af: maand, jaar, kostprijs per regel (aantal maal kostprijs van het artikel;
`null` als er geen kostprijs is), lijstwaarde (aantal maal lijstprijs; `null` zonder lijstprijs),
klanttype en land van de relatie, artikelgroep.

## Facturen (`invoices`)

Koppen uit `SalesInvoice/SalesInvoices`, aangevuld met koppen die alleen uit grootboekregels bekend
zijn. `nr` is null voor onverwerkte facturen (die hebben nog geen nummer); `processed` zegt of de
factuur in het grootboek staat. `amount` is bij een verwerkte factuur de som van haar regels, bij een
onverwerkte het kopbedrag. `channel` volgt de kanaalregels. `refInv` (creditnota → factuur) wordt
gevuld door de fixture; bij echte data zoekt de browser de koppeling via een factuurnummer in de
omschrijving of dezelfde `yourRef`.

## Kostprijsboekingen (`cogs`)

Grootboekregels op rekeningtype 111 (kostprijs verkopen), bedrag zoals geboekt (debet positief).
Alleen voor de aansluiting "berekend versus geboekt" in de Prijs & Marge Cockpit; bij een
Facturen-abonnement zonder voorraad is dit meestal leeg en zegt de cockpit dat.

## Controls

```
lines          count, amount, qty                    alle omzetregels
revenueByYear  {jaar: bedrag}                        netto (S + C + O)
creditByYear   {jaar: bedrag}                        creditregels (negatief)
invoices       count, amountExclVat, creditNotes
cogs           count, amount
items          count, withCost, withListPrice
accounts       count, b2b, b2c
receivables    count, open
channels       gesorteerde lijst van herkende kanalen
```

`validate_data.py` herberekent dit blok uit de regels en vergelijkt het; met `--server` ook tegen de
omvangstoets uit `references/data-ophalen.md`.

## Notes (toelichtingen)

`build_data.py` vult `scope` (bron en rekenwijze), `costThin` (minder dan de helft van de artikelen
heeft een kostprijs) en `singleChannel` (maar één kanaal herkend) automatisch. Met `--notes notes.json`
overschrijf je ze; `null` verwijdert een toelichting, `demo` markeert een fictieve dataset. De
toelichtingen staan in de voettekst en, waar relevant, als notitie bovenaan een tabblad.

## Kanaalregels (`meta.channelRules`)

Lijst van `{field, match, channel}`; eerste regel die past wint. Velden: `salesChannel`, `journal`,
`customerName`, `classification`, `yourRef`, `customerKind`, of `*` voor de restregel. `{value}` in
`channel` neemt de gevonden waarde over (zo wordt `SalesChannelDescription` letterlijk het kanaal).
"Overige omzet" is geen regelkanaal maar de vaste naam voor `O`-regels.

`meta.notFetched` is de lijst met onderdelen waarvan het bestand ontbrak (bijvoorbeeld lijstprijzen of
openstaande posten). De pagina toont ze als "niet opgehaald"; dat is iets anders dan nul. Een bestand
zonder rijen telt als opgehaald en leeg.
