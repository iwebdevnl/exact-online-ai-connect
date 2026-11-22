---
description: Balans / grootboeksaldi uit Exact Online
argument-hint: "[periode]"
allowed-tools: ["mcp__plugin_exact-online-ai-connect_exact-online__get_started", "mcp__plugin_exact-online-ai-connect_exact-online__read_operation"]
---
Roep eerst `get_started` aan. Zijn er meerdere administraties, laat de gebruiker er dan één kiezen, en stuur daarna bij elke aanroep het administratienummer expliciet mee in `division`.
Haal de balans op via `read_operation` (service `Financial`, entity `ReportingBalance`)
met `select` `GLAccountCode,GLAccountDescription,BalanceType,ReportingYear,ReportingPeriod,Amount`,
gefilterd op `ReportingYear` en `BalanceType` `B`. Let op: `Amount` is de mutatie per periode,
geen eindsaldo. Tel voor een stand per datum de perioden van het boekjaar op tot en met de
gevraagde periode (periode 0 is de openingsbalans). Gebruik hiervoor geen `analyze_data`: de
analysekopie van ReportingBalance kan perioden dubbel bevatten. Pagineer met `page_token` tot
`next_page` ontbreekt. Toon per grootboekrekening het saldo, gegroepeerd naar balanspost.
Optioneel argument (periode): $ARGUMENTS
