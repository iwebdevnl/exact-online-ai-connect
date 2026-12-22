# Exact Online AI Connect (Claude plugin)

Connects Claude to your Exact Online administration through the hosted MCP server at
`https://mcp-exactonline.iwebdevelopment.com`. You authorize in your browser on first use (OAuth),
so there are no tokens to paste into a config file.

```
/plugin marketplace add iwebdevnl/exact-online-ai-connect
/plugin install exact-online-ai-connect@iwebdevnl-exact
/reload-plugins
/mcp
```

The last command signs you in. The plugin contains instructions only: no scripts, no hooks and no
local programs. Full documentation and the client compatibility matrix are in the
[repository README](https://github.com/iwebdevnl/exact-online-ai-connect).

## What is in this plugin

| Component | Contents |
|---|---|
| MCP server | One hosted HTTP server (`.mcp.json`), OAuth in the browser |
| Commands | 4 slash commands, prefixed `exact-` |
| Skills | 2 skills that load automatically when the question matches |

The plugin ships `defaultEnabled: false`, so it stays off until you enable it. That is deliberate:
the MCP server is a paid subscription and the tools reach your live administration.

## What it runs, sends and fetches

- It runs nothing on your machine. There are no scripts, hooks or bundled programs.
- It connects to one host, `mcp-exactonline.iwebdevelopment.com`, operated by iWebDevelopment.
  Your questions to the tools and the Exact Online data they return travel over that connection.
- It reads no files, environment variables or credentials from your machine.
- Writing to Exact Online (creating, changing or deleting a record) always goes in two steps: the
  server returns a preview first and only executes after you confirm.

How the service handles your data is described in the
[privacy policy](https://www.iwebdevelopment.com/privacybeleid).

## Commands

| Command | Does |
|---|---|
| `/exact-balans [periode]` | Balance sheet and general ledger totals |
| `/exact-omzet [jaar]` | Revenue per customer per month |
| `/exact-openstaande-debiteuren [administratie]` | Outstanding receivables |
| `/exact-ouderdomsanalyse` | Aging analysis of receivables |

## Skills

Skills are instructions Claude loads by itself when your question matches. All skill content is in
Dutch, matching the accounting vocabulary of Exact Online.

| Skill | Loads for |
|---|---|
| `creditcard-aflettering` | Processing a credit card or PSP statement end to end (writes after confirmation) |
| `mollie-afletteren` | Booking and matching Mollie settlements (writes after confirmation; needs the Mollie connector) |

## Example questions

- "Welke debiteuren staan langer dan 60 dagen open, en voor welk bedrag?"
- "Wat was de omzet per klant per maand in 2026?"
- "Verwerk dit creditcardafschrift en stel de aflettering voor."

## Dashboard skills

Version 1.1 shipped nine dashboard skills (management, receivables, liquidity, month close, VAT
return, trade, intercompany, e-commerce, price and margin). They run bundled Python scripts, which
the Claude plugin directory does not accept from every publisher, so they are not part of this
version. They return once that is possible.

## Requirements

An Exact Online AI Connect subscription. Trial and Analytics plans include the analysis tools
(`analyze_data`); the Essentials plan does not, and the commands say so where it matters.

## Support

Questions about the product go to <support@iwebdevelopment.com>. Bugs in this plugin go to the
[issue tracker](https://github.com/iwebdevnl/exact-online-ai-connect/issues). Security reports:
see [SECURITY.md](https://github.com/iwebdevnl/exact-online-ai-connect/blob/main/SECURITY.md).

MIT licensed. Exact and Exact Online are trademarks of Exact Group B.V. This plugin is built by
iWebDevelopment and is not affiliated with or endorsed by Exact.
