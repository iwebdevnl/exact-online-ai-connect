# Changelog

All notable changes to this repository are documented here. The format is based on
Keep a Changelog, and this project follows Semantic Versioning.

## [Unreleased]

### Changed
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
