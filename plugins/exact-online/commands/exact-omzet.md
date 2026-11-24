---
description: Omzet per klant per maand uit Exact Online
argument-hint: "[jaar]"
allowed-tools: ["mcp__plugin_exact-online-ai-connect_exact-online__get_started", "mcp__plugin_exact-online-ai-connect_exact-online__analyze_data", "mcp__plugin_exact-online-ai-connect_exact-online__read_operation"]
---
Roep eerst `get_started` aan. Zijn er meerdere administraties, laat de gebruiker er dan één kiezen, en stuur daarna bij elke aanroep het administratienummer expliciet mee in `division`.
Gebruik `analyze_data` op `Financial/TransactionLines` met een JOIN naar
`Financial/GLAccounts` op `GLAccountCode` = `Code`. Filter op `t1.BalanceType = 'W'` en op
`t1.Type = 110` (omzetrekeningen); zonder die tweede filter tel je de hele resultatenrekening op.
Loopt de periode over meerdere boekjaren, voeg dan `t0.Type != 310` toe: de jaarafsluiting boekt
de resultatenrekening van een afgesloten jaar weg. Sommeer `AmountDC` met `sign: -1` (omzet staat
credit), groepeer op `AccountName` en maand via `dateGroupBy`. Stuur `ignore_context: true` mee,
anders filtert de analyse stil op een klant die eerder in het gesprek is opgezocht. Toon de
top-resultaten als tabel; het jaartotaal sluit aan op `RevenueCurrentYear` uit
`Read/ProfitLossOverview`. Is `analyze_data` niet beschikbaar (Essentials, analyse staat voor deze
administratie uit, of de analyse-omgeving wordt nog ingericht), zeg dan dat omzet per klant per
maand alleen met analyse kan, en geef als alternatief de totale omzet uit
`Read/ProfitLossOverview`: dat endpoint kent alleen de lopende periode en het lopende jaar, en
dezelfde twee van vorig jaar. Optioneel argument (jaar): $ARGUMENTS
