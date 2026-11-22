# De controles

Eén lijst, voor beide routes. De drempels staan in `scripts/analyse.py`; de kolom
"Zonder analyse" zegt wat de REST-route (`references/rest-route.md`) ervan kan.

Statussen: **Actie** (rood, `err`), **Aandacht** (geel, `warn`), **In orde** (groen,
`ok`), **Niet van toepassing** (`na`). In de REST-route komt daar **Niet te
controleren** bij: de controle kan wel, maar niet zonder analyse; zeg dat altijd met
naam, laat hem nooit stil weg.

Classificatie: altijd op `GLAccount.Type`, `BalanceType` en `BalanceSide`. Exact heeft
geen eigen type voor tussenrekeningen, rekening-courant en voorzieningen; daar zoekt de
skill aanvullend op trefwoorden in de omschrijving, en alleen binnen balansrekeningen.
Toon de gevonden rekeningen aan de gebruiker zodat die kan aanvullen of schrappen.

## Consistentie en verloop

| Id | Controle | Logica en status | Zonder analyse |
|---|---|---|---|
| `cons_gl` | Consistentie per grootboekrekening (vangt ook vergeten terugkerende boekingen) | Alle W&V-rekeningen (type 110, 111, 120 tot en met 126, 130, 140, 150, 160) met activiteit; creditrekeningen positief getoond. Maand tegenover het gemiddelde van de drie voorgaande maanden; melden bij minimaal 25% en minimaal 250 euro verschil. `ontbreekt` (maand nagenoeg 0, gemiddelde minimaal 50) is Actie, anders Aandacht. | Ja, via `ReportingBalance` per periode (vier periodes, alleen BalanceType W) |
| `cons_rel_omzet` | Consistentie per klant | Omzet (type 110) per relatie per maand. `verdwenen` = actief in minimaal twee van de drie voorgaande maanden, nu niets: Actie. `afwijking` = minimaal twee actieve maanden en minimaal 40% en 250 euro verschil: Aandacht. `nieuw`, `incidenteel` en `zonder relatie` (memoriaal) zijn informatief. | Niet te controleren |
| `cons_rel_inkoop` | Crediteuren-check | Zelfde logica op alle W&V-kosten per relatie: welke terugkerende leveranciers ontbreken. | Niet te controleren |
| `verloop` | Logisch maandverloop | Dertien maanden omzet, kosten en resultaat plus dezelfde maanden een jaar eerder; Aandacht bij minimaal 25% afwijking van omzet of kosten tegenover het driemaandsgemiddelde. Levert de KPI's. | Deels: `Read/ProfitLossOverview` (deze periode tegenover dezelfde periode vorig jaar) |
| `outliers` | Opvallende boekingen | Regels uit de maand die meer dan drie standaarddeviaties van het rekeninggemiddelde (over het jaar, minimaal drie regels) afliggen, ondergrens 250 euro; op rekeningen met een gemiddelde rond 0: absoluut minimaal 10.000 euro. Overboekingen tussen eigen bankrekeningen uitgesloten. Aandacht bij treffers; een outlier is een signaal, geen fout. | Niet te controleren |

## Aansluitingen op de balans

| Id | Controle | Logica en status | Zonder analyse |
|---|---|---|---|
| `bank` | Banksaldi tegenover de balans (bankboekingen verwerkt) | Per bank- of kasdagboek: grootboeksaldo einde maand tegenover `ClosingBalanceFC` van het laatste afschrift tot en met de maand. Verschil onder 1 euro In orde, onder 2.500 Aandacht, daarboven Actie; geen afschrift in de maand minimaal Aandacht; vreemde valuta Aandacht met toelichting. | Ja: `BankEntries` en saldo via `ReportingBalance` |
| `tussen` | Tussen- en overlooprekeningen | Balansrekeningen met trefwoorden als kruispost, tussenrek, uitzoek, vraagpost, nog te ontvangen/betalen, suspense, clearing, psp, mollie, stripe, paypal, incasso, onderhanden (niet de typen bank, debiteuren, crediteuren, btw). Saldo einde maand onder 1 euro In orde, onder 2.500 Aandacht, daarboven Actie. Overlooprekeningen (type 26 en 27, en overlopend, transitoria, uitgesteld, vooruit, deferred, accrued, goederen onderweg) mogen structureel een saldo hebben: alleen Aandacht bij een sprong van minimaal 50% en 2.500 euro. | Ja: kandidaten via `GLAccounts`, saldo via `ReportingBalance` |
| `rc` | Rekening-courant | Balansrekeningen met rekening-courant, R/C, RC, intercompany, current account, groepsmaatschappij. Spiegelrekening zoeken in de andere geladen administraties op naam; som hoort 0 te zijn (In orde), anders Actie; geen spiegel gevonden Aandacht; geen RC-rekeningen Niet van toepassing. | Ja, per rekening via `ReportingBalance` in beide administraties |
| `voorz` | Voorzieningen tegenover de omzet | Balansrekeningen met voorziening, provision, garantie, dubieus. Dotatie in de maand als percentage van de omzet tegenover het gemiddelde percentage van de drie voorgaande maanden (Aandacht bij minimaal 25% verschil of omzet zonder dotatie). Extra: debiteuren meer dan 90 dagen vervallen voor minimaal 1.000 euro zonder rekening voor dubieuze debiteuren is Aandacht. | Ja, grof: saldo via `ReportingBalance`, ouderdom via `AgingReceivablesList` |

## Periodeboekingen

| Id | Controle | Logica en status | Zonder analyse |
|---|---|---|---|
| `afschr` | Afschrijvingen en activaregister | Type 122 geboekt in de maand; per activum de verwachte cumulatieve afschrijving (lineair) tegenover `DepreciatedAmount`. Activa of vaste activa (type 30/32) zonder afschrijving in de maand: Actie; minimaal 10% afwijking van het driemaandsgemiddelde: Aandacht. Meldt ook als het register minder dan 90% van de vaste activa op de balans dekt. | Ja: `Assets` en `ReportingBalance` |
| `loon` | Loonjournaal | Type 125 geboekt in de maand (Actie als het jaar wel personeelskosten heeft en de maand niet); loonbalansrekeningen type 25/27 tonen; Niet van toepassing zonder personeelskosten dit en vorig jaar. | Ja: `ReportingBalance` |
| `btw` | Btw-positie | Netto saldo van type 24. Het deel dat niet uit het lopende aangiftetijdvak komt (kwartaal, of maand met `--btw-tijdvak maand`): onder 250 euro In orde, onder 5.000 Aandacht, daarboven Actie. Een btw-afdracht van het vorige tijdvak staat in Exact als memoriaal (ReportingBalance-type 50): de btw-rekeningen van het vorige tijdvak horen daarna nagenoeg op 0 te staan. Volledige btw-controle: skill `btw-aangifte-assistent`. | Ja: `ReportingBalance`, met type 50 apart |
| `perioden` | Dagboekstatus per periode | `Read/JournalStatusList`: open dagboeken in eerdere periodes van het jaar zijn Aandacht; open dagboeken in de te sluiten maand zijn normaal (die sluit de gebruiker na de controles zelf). | Ja, zelfde endpoint |
| (vraag) | Boekingsvoorstellen en inkoopfacturen | Vraag of er nog inkoopfacturen of boekingsvoorstellen zijn die in deze maand thuishoren. Geen automatische controle; noem het als handmatig punt in de checklist. | Idem |

## Openstaande posten

| Id | Controle | Logica en status | Zonder analyse |
|---|---|---|---|
| `debiteuren` / `crediteuren` | Open posten en aansluiting | Open posten (Status 20/30), ouderdom tegenover het einde van de maand, DSO/DPO = open / stroom laatste twaalf maanden maal 365, grootboeksaldo type 20/22 tegenover openstaand. Aandacht bij een verschil vanaf 1 euro of meer dan 90 dagen vervallen voor minimaal 1.000 euro. | Ja: `Bulk/Cashflow/Receivables` en `Payments` (select verplicht), `AgingReceivablesList`, `AgingPayablesList` |

## Rekenregels

- Saldo einde maand = cumulatief per rekening over alle jaren, min alle mutaties ná de
  maand (ook toekomstboekingen zoals een leaseschema).
- Boekingstype 310 (jaarafsluiting) wordt overal uitgesloten.
- Periode = `FinancialPeriod`. Een administratie met dertien periodes per jaar
  (vierwekenadministratie) past niet op "maand": meld dat en overleg.
- Open posten zijn een momentopname van vandaag; het grootboek staat op het einde van de
  maand. Een verschil kan dus ook door boekingen na de maand komen; de toelichting zegt
  dat.
