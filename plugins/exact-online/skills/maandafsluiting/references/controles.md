# De controles

Eén lijst, voor beide routes. De drempels staan in `scripts/analyse.py`; de kolom
"Zonder analyse" zegt wat de REST-route (`references/rest-route.md`) ervan kan.

Statussen: **Actie** (rood, `err`), **Aandacht** (geel, `warn`), **In orde** (groen,
`ok`), **Niet van toepassing** (`na`). In de REST-route komt daar **Niet te
controleren** bij: de controle kan wel, maar niet zonder analyse; zeg dat altijd met
naam, laat hem nooit stil weg.

Classificatie: altijd op `GLAccount.Type`, `BalanceType` en `BalanceSide`. Exact heeft
geen eigen type voor tussenrekeningen en voorzieningen, en het type voor rekening-courant
(65, Intercompany) wordt in veel rekeningschema's niet gebruikt; daar zoekt de skill
aanvullend op trefwoorden in de omschrijving, en alleen binnen balansrekeningen.
Toon de gevonden rekeningen aan de gebruiker zodat die kan aanvullen of schrappen.

## Consistentie en verloop

| Id | Controle | Logica en status | Zonder analyse |
|---|---|---|---|
| `cons_gl` | Consistentie per grootboekrekening (vangt ook vergeten terugkerende boekingen) | Alle resultatenrekeningen (`BalanceType` W, ook die van het type 90) met activiteit; creditrekeningen positief getoond. Maand tegenover het gemiddelde van de drie voorgaande maanden; melden bij minimaal 25% en minimaal 250 euro verschil. `ontbreekt` (maand nagenoeg 0, gemiddelde minimaal 50) is Actie, anders Aandacht. | Ja, via `ReportingBalance` per periode (vier periodes, alleen BalanceType W) |
| `cons_rel_omzet` | Consistentie per klant | Omzet (type 110) per relatie per maand. `verdwenen` = actief in minimaal twee van de drie voorgaande maanden, nu niets: Actie. `afwijking` = minimaal twee actieve maanden en minimaal 40% en 250 euro verschil: Aandacht. `nieuw`, `incidenteel` en `zonder relatie` (memoriaal) zijn informatief. | Niet te controleren |
| `cons_rel_inkoop` | Crediteuren-check | Zelfde logica op alle W&V-kosten per relatie: welke terugkerende leveranciers ontbreken. | Niet te controleren |
| `verloop` | Logisch maandverloop | Dertien maanden omzet, kosten en resultaat plus dezelfde maanden een jaar eerder; Aandacht bij minimaal 25% afwijking van omzet of kosten tegenover het driemaandsgemiddelde. Omzet is type 110, kosten zijn alle andere resultatenrekeningen. Levert de KPI's. | Ja, voor de maand zelf: `ReportingBalance` per periode met `BalanceType` W. `Read/ProfitLossOverview` geeft alleen het lopende jaar en de lopende periode, niet de te sluiten maand |
| `outliers` | Opvallende boekingen | Regels uit de maand die meer dan drie standaarddeviaties van het rekeninggemiddelde (over het jaar, minimaal drie regels) afliggen, ondergrens 250 euro; op rekeningen met een gemiddelde rond 0: absoluut minimaal 10.000 euro. Overboekingen tussen eigen bankrekeningen uitgesloten. De btw-aangifteboeking (boekingstype 50) telt niet mee. Aandacht bij treffers; een outlier is een signaal, geen fout. | Niet te controleren |

## Aansluitingen op de balans

| Id | Controle | Logica en status | Zonder analyse |
|---|---|---|---|
| `bank` | Banksaldi tegenover de balans (bankboekingen verwerkt) | Per bank- of kasdagboek: grootboeksaldo einde maand tegenover `ClosingBalanceFC` van het laatste afschrift tot en met de maand. Verschil onder 1 euro In orde, onder 2.500 Aandacht, daarboven Actie; geen afschrift in de maand minimaal Aandacht, behalve bij een rekening die op nul staat; vreemde valuta Aandacht met toelichting. | Ja: `BankEntries` en saldo via `ReportingBalance` |
| `tussen` | Tussen- en overlooprekeningen | Balansrekeningen met trefwoorden als kruispost, tussenrek, uitzoek, vraagpost, nog te ontvangen/betalen, betalingen onderweg, suspense, clearing, psp, mollie, stripe, paypal, adyen, buckaroo, incasso (niet de typen bank, debiteuren, crediteuren, btw). Saldo einde maand onder 1 euro In orde, onder 2.500 Aandacht, daarboven Actie. Overlooprekeningen (type 26 en 27, en overlopend, transitoria, uitgesteld, vooruit, deferred, accrued, goederen onderweg, onderhanden werk) mogen structureel een saldo hebben: alleen Aandacht bij een sprong van minimaal 50% en 2.500 euro. Past een rekening op beide lijsten ("tussenrekening uitgestelde omzet"), dan is het een overlooprekening. | Ja: kandidaten via `GLAccounts`, saldo via `ReportingBalance` |
| `rc` | Rekening-courant | Balansrekeningen van het type 65 (Intercompany) en rekeningen met rekening-courant, R/C, RC, intercompany, current account, groepsmaatschappij in de omschrijving (niet de rekening-courant bij een betaalprovider, die valt onder de tussenrekeningen). Spiegelrekening zoeken in de andere geladen administraties: de tegenrekening noemt deze administratie, of deze rekening noemt de andere administratie en die heeft precies één RC-rekening met saldo. Som hoort 0 te zijn (In orde), anders Actie; geen spiegel gevonden Aandacht; geen RC-rekeningen Niet van toepassing. | Ja, per rekening via `ReportingBalance` in beide administraties |
| `voorz` | Voorzieningen tegenover de omzet | Balansrekeningen met voorziening, provision, garantie, dubieus. Dotatie in de maand als percentage van de omzet tegenover het gemiddelde percentage van de drie voorgaande maanden (Aandacht bij minimaal 25% verschil of omzet zonder dotatie). Extra: debiteuren meer dan 90 dagen vervallen voor minimaal 1.000 euro zonder rekening voor dubieuze debiteuren is Aandacht. | Ja, grof: saldo via `ReportingBalance`, ouderdom via `AgingReceivablesList` |

## Periodeboekingen

| Id | Controle | Logica en status | Zonder analyse |
|---|---|---|---|
| `afschr` | Afschrijvingen en activaregister | Type 122 geboekt in de maand, tegenover de verwachte maandafschrijving uit het register (lineair, duur uit de methode-omschrijving); per activum de verwachte cumulatieve afschrijving tegenover `DepreciatedAmount`, als het register dat bijhoudt. Actieve activa of vaste activa (type 30, met boekwaarde) zonder afschrijving in de maand: Actie; minimaal 10% afwijking van het driemaandsgemiddelde of van de verwachting uit het register: Aandacht; alles volledig afgeschreven: In orde. Type 32 (Other assets) telt niet als vaste activa: daar staan ook deelnemingen, leningen en kruisposten. Meldt ook als het register minder dan 90% van de vaste activa op de balans dekt. | Ja: `Assets` en `ReportingBalance` |
| `loon` | Loonjournaal | Type 125 geboekt in de maand. Actie als de maand leeg is terwijl minstens twee van de drie voorgaande maanden personeelskosten hadden; loonbalansrekeningen type 25/27 tonen; Niet van toepassing zonder personeelskosten dit en vorig jaar, of als ze alleen incidenteel voorkomen (type 125 bevat ook losse personeelskosten zoals een verzekering). | Ja: `ReportingBalance` |
| `btw` | Btw-positie | Netto saldo van type 24. Het deel dat niet uit het lopende aangiftetijdvak komt (kwartaal, of maand met `--btw-tijdvak maand`): onder 250 euro In orde, onder 5.000 Aandacht, daarboven Actie. De aangifte van het vorige tijdvak boekt Exact met boekingstype 50 (btw-aangifte), in het memoriaal in de eerste periode van het lopende tijdvak; die boeking ruimt het oude saldo op en telt daarom niet mee als mutatie van het lopende tijdvak. Is de aangifte nog niet opgemaakt, of is de afdracht anders geboekt (rechtstreeks vanaf de bank), dan blijft er een ouder deel staan. Volledige btw-controle: skill `btw-aangifte-assistent`. | Ja: openingsbalans plus `ReportingBalance`, met type 50 apart |
| `perioden` | Dagboekstatus per periode | `Read/JournalStatusList`: open dagboeken in eerdere periodes van het jaar zijn Aandacht; open dagboeken in de te sluiten maand zijn normaal (die sluit de gebruiker na de controles zelf). | Ja, zelfde endpoint |
| (vraag) | Boekingsvoorstellen en inkoopfacturen | Vraag of er nog inkoopfacturen of boekingsvoorstellen zijn die in deze maand thuishoren. Geen automatische controle; noem het als handmatig punt in de checklist. | Idem |

## Openstaande posten

| Id | Controle | Logica en status | Zonder analyse |
|---|---|---|---|
| `debiteuren` / `crediteuren` | Open posten en aansluiting | Open posten (Status 20/30, creditnota's tellen negatief mee), ouderdom tegenover het einde van de maand, DSO/DPO = open / stroom laatste twaalf maanden maal 365, grootboeksaldo type 20/22 van nu tegenover openstaand. Aandacht bij een verschil vanaf 1 euro of meer dan 90 dagen vervallen voor minimaal 1.000 euro. Een verschil komt van geld dat nog niet aan een factuur is gekoppeld (`Read/ReceivablesList` of `Read/PayablesList` met `InvoiceNumber` 0) of van posten in een betaal- of incassobatch (Status 40): benoem dat als af te letteren, niet als fout. | Ja: `Bulk/Cashflow/Receivables` en `Payments` (select verplicht), `AgingReceivablesList`, `AgingPayablesList`; de totalen van `Read/AgingOverview` zijn gelijk aan het grootboeksaldo |

## Rekenregels

- Saldo einde maand = cumulatief per rekening over alle jaren, min alle mutaties ná de
  maand (ook toekomstboekingen zoals een leaseschema).
- Boekingstype 310 (jaarafsluiting) wordt overal uitgesloten.
- Omzet = rekeningtype 110; kosten = alle andere resultatenrekeningen (`BalanceType` W).
  Daardoor is omzet min kosten het resultaat volgens `Read/ProfitLossOverview`, ook in
  een rekeningschema dat resultatenrekeningen op type 90 (General) heeft staan.
- Periode = `FinancialPeriod`. Een administratie met dertien periodes per jaar
  (vierwekenadministratie) past niet op "maand": meld dat en overleg.
- Open posten zijn een momentopname van vandaag. De aansluiting vergelijkt ze daarom met
  het grootboeksaldo van vandaag (einde maand plus de boekingen daarna); de ouderdom
  wordt gemeten tegenover het einde van de maand.
