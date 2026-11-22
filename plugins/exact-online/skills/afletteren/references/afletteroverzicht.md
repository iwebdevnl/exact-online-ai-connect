# Optioneel: afletteroverzicht als artifact

Aanvulling op SKILL.md. Een interactieve pagina met de voorstellen uit Stap 5, voor wanneer de
gebruiker om een dashboard of afletterdesk vraagt of het overzicht te groot is voor de chat. Het is
een extra uitvoer: de skill werkt volledig zonder.

## Twee varianten

| Variant | Wanneer | Uitvoeren |
|---------|---------|-----------|
| **Overzicht** (standaard) | Elke client die HTML-artifacts toont | In de chat. De pagina toont voorstellen met nummers; de gebruiker vinkt aan en kopieert de keuze ("voer uit: 1, 2, 5, 7") terug naar de chat. |
| **Live** | Alleen als de client artifacts aanbiedt die zelf MCP-tools mogen aanroepen, en de gebruiker daarom vraagt | Vanuit de pagina, per voorstel na een bevestigingsdialoog met de Exact-preview. |

Begin altijd met het overzicht. De live variant is een aanvulling, geen voorwaarde; is die
mogelijkheid er niet, dan zeg je dat en lever je het overzicht. Bouw geen namaak van een live desk
met knoppen die niets doen.

## Inhoud van de pagina

- Kop: "Afletteroverzicht {naam administratie}", subregel met administratie, gevonden rekeningen
  (debiteuren, crediteuren, tussenrekeningen) en het moment van ophalen.
- Vier tegels: zekere voorstellen (A), te beoordelen (B en C), bedrag in voorstellen, regels op
  tussenrekeningen zonder voorstel.
- Tabs: Debiteuren, Crediteuren, Tussenrekeningen (per rekening een sectie), Betaalprovider (alleen
  als dat onderdeel is gedraaid), Verwerk in Exact.
- Per voorstel: nummer, klasse als label ("A · zeker", "B · sterk", "C · beoordelen"), datum,
  bedrag, relatie, omschrijving, tegenpost(en), verschil, afboeking, redenen, een selectievakje.
- Onder elke tab "Zonder voorstel" met de openstaande posten van die relatie.
- Een kopieerknop die de selectie als tekst geeft ("Voer uit: 1, 2, 5. Afboeking akkoord voor 5.").
- Een vaste regel: "Afletteren gebeurt pas na bevestiging en is niet vanuit de API ongedaan te
  maken."
- Deeplinks per boekstuk: `{exactBase}/docs/FinTransaction.aspx?EntryID=%7B{EntryID}%7D&_Division_={division}`.
  `exactBase` is de Exact-omgeving van de gebruiker (`https://start.exactonline.nl`, of `.be`,
  `.de`, `.co.uk`, `.fr`, `.es`, `.com`). Regels uit `Financialtransaction/TransactionLines` dragen
  deze link al in `_exactonline_url`; neem die over als hij er is.

Alle inhoud komt uit de gekozen administratie. Geen voorbeeldcijfers, geen gegevens van andere
administraties.

## Live variant: extra regels

- Elke knop doet eerst `write_operation` zonder `confirmed` en toont de preview (regels, rekening,
  relatie, verschil) in een dialoog. Pas na "Bevestigen" volgt de aanroep met `confirmed: true`.
- Een groepsknop ("alle A afletteren") werkt in batches van maximaal 5, met een pauze van een
  minuut tussen batches, en stopt bij `RATE_LIMITED` zonder herhaling.
- Vóór elke batch de betrokken open posten opnieuw lezen.
- Fouten per code apart tonen (`AMOUNT_MISMATCH`, `GL_MISMATCH`, `ACCOUNT_MISMATCH`,
  `RECONCILE_FAILED`, verbinding verlopen), nooit één generieke melding.
- Tijdens het bouwen voert Claude zelf niets uit met `confirmed: true`; testen gebeurt met
  previews.

## Stijl

Licht en donker via tokens op `:root`, systeemlettertype, cijfers tabulair en rechts uitgelijnd,
tabellen horizontaal scrollbaar binnen hun kaart, geen horizontale scroll op telefoonbreedte.

```css
:root{--page:#f3f5f6;--card:#fff;--card-2:#e9eef1;--ink:#1c2328;--ink-2:#4f6371;--ink-3:#7d8f9b;
--rule:#d6dee3;--brand:#40687b;--accent:#fbae3e;--good:#0f7a54;--good-soft:#dcf3ea;
--warn:#cf8700;--warn-soft:#fbefd6;--crit:#c2412d;--crit-soft:#f8e0dc;--info:#006e93;--info-soft:#dcedf3;
--sans:system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;
--mono:ui-monospace,Menlo,Consolas,"Courier New",monospace}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){--page:#101315;--card:#1a1e21;
--card-2:#232a2f;--ink:#e6ebee;--ink-2:#a9b8c2;--ink-3:#7f909b;--rule:#2e373d;--brand:#2f4f5e;
--good:#8fe3c2;--good-soft:#153327;--warn:#e9ac3a;--warn-soft:#33270f;--crit:#ef7a68;
--crit-soft:#3a1d19;--info:#6fbfe0;--info-soft:#15303a}}
body{margin:0;background:var(--page);color:var(--ink);font:14px/1.5 var(--sans)}
.pA{background:var(--good-soft);color:var(--good)}.pB{background:var(--info-soft);color:var(--info)}
.pC{background:var(--warn-soft);color:var(--warn)}
td.num{font-family:var(--mono);font-variant-numeric:tabular-nums;text-align:right;white-space:nowrap}
```

Herhaal het donkere blok onder `:root[data-theme="dark"]` als de client een themakeuze doorgeeft.
