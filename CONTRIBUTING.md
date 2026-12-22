# Contributing

Thanks for your interest. This repository holds the plugin files, slash commands
and skills for the hosted Exact Online AI Connect MCP server. The server itself is
proprietary and hosted by iWebDevelopment.

## Reporting issues

- Bugs and connection help: open an issue using the templates.
- Security vulnerabilities: do not open an issue. See `SECURITY.md` and email
  support@iwebdevelopment.com.

## License of contributions

By opening a pull request you confirm that you have the right to submit its
contents, and that your contribution is offered under the same license as this
repository. See `LICENSE` and `NOTICE` for what that license covers.

## The lite plugin

`plugins/exact-online-lite` is the edition submitted to the Claude plugin directory. It is built
from `plugins/exact-online` and holds only Markdown, JSON and the icon. After changing a command,
one of its skills, `plugin.json` or `.mcp.json`, run `./scripts/sync-lite.sh` and commit the
result; CI fails when the two are out of sync. Its `README.md` is maintained by hand.
