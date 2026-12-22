# Changelog

All notable changes to this repository are documented here. The format is based on
Keep a Changelog, and this project follows Semantic Versioning.

## [Unreleased]

### Changed
- Claude plugin 1.2.0: prepared for the Claude plugin directory. The nine dashboard skills are
  taken out for now, because the directory does not accept bundled scripts from every publisher;
  the last version with them is tagged `full-dashboards-1.1.1`. The slash commands no longer
  pre-approve tools (`allowed-tools`), and the plugin has an icon.
- Claude plugin 1.1.0: nine dashboard skills (management, debiteuren, liquiditeit,
  maandafsluiting, btw-aangifte, handel, intercompany, e-commerce, prijs en marge), each
  tested read-only on live administrations, plus two write skills (`creditcard-aflettering`,
  `mollie-afletteren`). Removed `afletteren`, `boekingsvoorstellen`, `betaalvoorstel`,
  `management-informatie`, `debiteurenbeheer` and `btw-aangifte-assistent`.

### Added
- Initial public release: Claude plugin and marketplace, MCP Registry entry
  (server.json), README with the client compatibility matrix, trust pack (TRUST,
  PRIVACY, SECURITY), example prompts, slash commands, a set of curated Dutch
  accounting skills, the MkDocs documentation site, and CI.

### Security
- No security-relevant changes yet.
