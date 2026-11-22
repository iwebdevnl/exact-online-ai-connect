---
description: Toon de openstaande debiteuren uit Exact Online
argument-hint: "[administratie]"
allowed-tools: ["mcp__plugin_exact-online-ai-connect_exact-online__get_started", "mcp__plugin_exact-online-ai-connect_exact-online__read_operation"]
---
Roep eerst `get_started` aan. Zijn er meerdere administraties, laat de gebruiker er dan één kiezen, en stuur daarna bij elke aanroep het administratienummer expliciet mee in `division`.
Haal de openstaande debiteuren op via `read_operation` met service `Bulk`, entity
`Cashflow/Receivables`, filter `Status` in `[20, 30]` en een `select` (verplicht op Bulk), bijvoorbeeld
`AccountCode,AccountName,InvoiceNumber,InvoiceDate,DueDate,AmountDC,Currency,Status`.
Bulk-endpoints accepteren geen `skip`: pagineer met `page_token` uit `next_page.page_token` tot je
alles hebt. Haal daarnaast `Read/ReceivablesList` op met filter `InvoiceNumber` = 0: dat is ontvangen
geld dat nog niet aan een factuur is gekoppeld en dat in Cashflow/Receivables niet voorkomt. Noem
dat bedrag apart, zodat niemand een herinnering stuurt voor iets dat al betaald is.
Vat samen als tabel: klant, factuurnummer, bedrag, vervaldatum, dagen open.
Optioneel argument (administratie): $ARGUMENTS
