---
description: Ouderdomsanalyse openstaande debiteuren uit Exact Online
allowed-tools: ["mcp__plugin_exact-online-ai-connect_exact-online__get_started", "mcp__plugin_exact-online-ai-connect_exact-online__read_operation"]
---
Roep eerst `get_started` aan. Zijn er meerdere administraties, laat de gebruiker er dan één kiezen, en stuur daarna bij elke aanroep het administratienummer expliciet mee in `division`.
Haal de ouderdomsanalyse op via `read_operation` met service `Read`, entity
`AgingReceivablesList`. Eén aanroep geeft hooguit 180 klanten (drie pagina's van 60): pagineer met
`page_token` uit `next_page.page_token` tot `next_page` ontbreekt, controleer het aantal rijen tegen
`data_completeness.total_available` en meld het als het overzicht niet compleet is. Toon per
ouderdomsbucket (0-30, 31-60, 61-90, 90+ dagen, geteld vanaf de factuurdatum en niet vanaf de
vervaldatum) het totale openstaande bedrag en de klanten met de grootste bedragen. De totalen per
bucket moeten gelijk zijn aan `Read/AgingOverview` (vijf rijen, altijd compleet). Een negatief
bedrag is een creditnota of een ontvangst die nog niet aan een factuur is gekoppeld. Optioneel
argument (peildatum): $ARGUMENTS
