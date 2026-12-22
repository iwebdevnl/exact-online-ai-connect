# Datamodel van data.json

Eén JSON-object, geproduceerd door `scripts/build_data.py` (echte exports) of `scripts/make_fixture.py`
(demo). De template leest het uit het `<script id="payload">`-blok en rekent alles zelf. Datums zijn
`YYYY-MM-DD`, bedragen in euro exclusief btw tenzij anders vermeld, en alle bedragen zijn positief in
hun natuurlijke richting (omzet, kostprijs, openstaand). Velden die niet bekend zijn staan op `null`.

## meta

| Veld | Betekenis |
|---|---|
| `title`, `maker` | tekst in merkbalk en voettekst (standaard Handelscockpit; `maker` is leeg tenzij opgegeven) |
| `division`, `divisionName` | administratienummer (voor deeplinks) en naam |
| `generated` | peildatum van de momentopname; alle "te laat" en ouderdom rekenen hiervandaan |
| `source` | bronvermelding in de voettekst |
| `currentYear` | boekjaar dat standaard in het periodefilter staat |
| `years` | boekjaren waarvoor data bestaat |
| `warehouses[]` | `{code, name}`; bij één magazijn staat het filter uit |
| `notFetched` | lijst met onderdelen waarvan het bestand ontbrak; de pagina toont ze als "niet opgehaald" (iets anders dan nul) |
| `notes` | toelichtingen: `scope` (voettekst), `purchaseThin` (notitie op Inkoop), `negativeStock` (notitie op Voorraad), `demo` (voettekst) |

## controls

Herberekende totalen voor de voettekst en `validate_data.py`: `orders`, `orderLines`, `glRevenue` per
jaar, `glCost` per jaar, `glRevenueItems` per jaar, `invoices`, `receivables`, `payables`, `stock`,
`purchaseOrders`, `purchaseInvoices`, `items`.

## Stamgegevens

`groups[]` `{code, name}`

`items[]` `{code, id, desc, group, groupName, unit, costStd, costAvg|null, salesPrice, isStock, isSales,
isPurchase, glRevenue, glCosts, glStock, created}`: kostprijs voor de voorraadwaarde is `costAvg`,
anders `costStd`.

`stock[]` `{item, wh, cur, free, res, pin, pout, proj, reorder}`: één per artikel per magazijn.
`proj` = `cur + pin − pout` zoals Exact het levert.

`accounts[]` `{id, code, name, city, country, countryName, isSales, isSupplier, status, since,
payCondSales, leadDays}`: `code` zonder voorloopspaties; de template koppelt grootboekregels
(`acct` = code) aan orders (`custId` = id) via deze lijst.

`salesPrices[]` `{item, price}` en `purchasePrices[]` `{item, supplierId, supplierName, price, qty, unit, start}`

## Verkoop

`orders[]` `{id, nr, date, delDate, custId, custName, invToName, status, delStatus, invStatus, amount,
total, wh, salesperson, desc, created}`: statuscodes van Exact: 12 open, 20 gedeeltelijk, 21 volledig,
45 geannuleerd. `amount` excl. btw, `total` incl.

`orderLines[]` `{order, line, item, qty, del, inv, price, amount, delDate, delStatus, invStatus, unit}` -
`amount` positief (Exact levert het credit). Backorder = `qty − del` over niet-geannuleerde orders.

`invoices[]` `{nr, date, due, orderNr, custId, custName, status, type, typeTxt, amount, total,
salesperson, desc}`: status 20 open (niet verwerkt, niet in grootboek), 50 verwerkt; type 8020
factuur, 8021 creditnota.

`glRev[]` en `glCost[]` `{y, p, item|null, acct|null, acctName, gl, glName, journal, amount, qty, n}` -
per boekjaar, periode, artikel, relatie en grootboekrekening. `glRev.amount` is omzet (positief),
`glCost.amount` is kostprijs verkopen (positief). Periode wordt als kalendermaand gelezen.

## Open posten

`receivables[]` en `payables[]` `{acct, acctName, invNr, invDate, due, open, total, status, desc,
orderNr, payDays, yourRef}`: `open` positief; ouderdom = dagen na `due` op de peildatum.

## Inkoop

`purchaseOrders[]` `{id, nr, date, receiptDate, supplierId, supplierCode, supplierName, status,
receiptStatus, invStatus, amount, vat, wh, desc, yourRef, agent}`: statuscodes 10 open, 20
gedeeltelijk, 30 volledig, 40 geannuleerd.

`poLines[]` `{po, poId, line, item, desc, qty, received, invoiced, price, listPrice, amount,
receiptDate}`: nog te ontvangen = `qty − received`.

`purchaseInvoices[]` `{id, nr, date, due, supplierId, supplierName, amount, total, vat, status, type,
desc, yourRef, lines[]}` met `lines[] {item, desc, qty, price, listPrice, amount}`.

## Leveringen

`deliveries[]` `{id, nr, date, acct, acctName, wh, desc, lines[]}` met `lines[] {item, qtyOrdered, qty,
order, line}`: `order` + `line` verwijzen naar `orderLines`; op tijd = `date ≤ orderLine.delDate`.

## Eigen toelichtingen meegeven

`build_data.py --notes notes.json`:

```json
{"scope": "Eigen omschrijving van bron en methode voor de voettekst.",
 "purchaseThin": null,
 "negativeStock": "Negatieve posities komen door achterlopende ontvangstboekingen in het magazijn.",
 "demo": null}
```

`null` verwijdert een automatisch gegenereerde toelichting; weggelaten sleutels houden de
automatische tekst.
