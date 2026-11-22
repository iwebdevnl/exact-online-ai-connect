---
description: Ouderdomsanalyse openstaande debiteuren uit Exact Online
allowed-tools: ["mcp__plugin_exact-online-ai-connect_exact-online__get_started", "mcp__plugin_exact-online-ai-connect_exact-online__read_operation"]
---
Roep eerst `get_started` aan. Zijn er meerdere administraties, laat de gebruiker er dan één kiezen, en stuur daarna bij elke aanroep het administratienummer expliciet mee in `division`.
Haal de ouderdomsanalyse op via `read_operation` met service `Read`, entity
`AgingReceivablesList`. `read_operation` geeft 60 rijen per pagina: pagineer met `page_token` tot
`next_page` ontbreekt, en meld het als het overzicht niet compleet is. Toon per ouderdomsbucket
(0-30, 31-60, 61-90, 90+ dagen) het totale openstaande bedrag en de grootste posten. Optioneel
argument (peildatum): $ARGUMENTS
