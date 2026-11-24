---
description: Balans / grootboeksaldi uit Exact Online
argument-hint: "[periode]"
allowed-tools: ["mcp__plugin_exact-online-ai-connect_exact-online__get_started", "mcp__plugin_exact-online-ai-connect_exact-online__read_operation"]
---
Roep eerst `get_started` aan. Zijn er meerdere administraties, laat de gebruiker er dan één kiezen, en stuur daarna bij elke aanroep het administratienummer expliciet mee in `division`.
Haal de balans op via `read_operation` (service `Financial`, entity `ReportingBalance`)
met `select` `GLAccountCode,GLAccountDescription,BalanceType,ReportingYear,ReportingPeriod,Amount`,
gefilterd op `ReportingYear` en `BalanceType` `B`. Let op: `Amount` is de mutatie per periode,
geen eindsaldo, en er kunnen meerdere rijen per rekening en periode zijn (per kostenplaats en
kostendrager): tel ze op. De openingsbalans staat niet in ReportingBalance (er is geen periode 0).
Haal die apart op via `read_operation` met service `Openingbalance`, entity `CurrentYear/AfterEntry`
(select `GLAccountCode,GLAccountDescription,Amount`). De stand per rekening is de openingsbalans
plus de mutaties van het boekjaar tot en met de gevraagde periode. Controle: de som van alle
balansmutaties van het jaar is gelijk aan `ResultCurrentYear` uit `Read/ProfitLossOverview`.
Gebruik hiervoor geen `analyze_data`: de analysekopie van ReportingBalance kan perioden dubbel
bevatten. Pagineer met `page_token` tot `next_page` ontbreekt. Toon per grootboekrekening het
saldo, gegroepeerd naar balanspost.
Optioneel argument (periode): $ARGUMENTS
