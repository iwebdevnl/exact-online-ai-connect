---
name: debiteuren-cockpit
description: >
  Deze skill moet gebruikt worden wanneer de gebruiker openstaande debiteuren wil opvolgen of
  inzicht wil in betaalgedrag uit Exact Online, als antwoord in de chat of als interactief
  dashboard (Debiteurenbeheer Cockpit): ouderdomsanalyse, werklijst op prioriteit, DSO,
  betaalprofiel per klant, verwachte ontvangsten per week, storno's, en concepten voor
  herinneringen, aanmaningen en ingebrekestellingen met rente en incassokosten. Triggers:
  'debiteurenbeheer', 'debiteuren cockpit', 'wie moet nog betalen', 'openstaande facturen
  opvolgen', 'betalingsherinnering', 'aanmaning', 'achterstallige facturen', 'ouderdomsanalyse',
  'wanbetalers', 'betaalgedrag', 'DSO'. Alleen lezen en voorbereiden. Ontvangen betalingen aan
  facturen koppelen hoort bij afletteren; een kasprognose bij liquiditeitsprognose.
---

# Debiteurenbeheer Cockpit

Debiteurenbeheer uit Exact Online in twee vormen. Kies de kleinste die de vraag beantwoordt:

| De gebruiker wil | Route |
|---|---|
| Weten wie te laat is, een ouderdomsoverzicht, één herinneringsmail | **Antwoord in de chat**: volg `references/zonder-dashboard.md` |
| Een dashboard, werklijst of cockpit om mee te werken | **Cockpit bouwen**: de stappen hieronder |

De skill leest alleen. Hij verstuurt geen mail en boekt niets; herinneringen zijn concepten die de
gebruiker zelf nakijkt en verstuurt.

## Twee regels die altijd gelden

1. **Eerst afletteren, dan aanmanen.** Staat er ontvangen geld zonder factuur op een klant, dan is een
   "open" factuur misschien al betaald. Meld dat en stel voor die klant nog geen herinnering op.
2. **Geen herinnering voor een lopende incasso.** Posten met status 40 zitten in een incasso-opdracht. Ze
   tellen mee als openstaand, maar je maant ze niet aan.

## Wat je nodig hebt

- **Analyse** (`analyze_data`) voor de cockpit: bij Trial en Analytics, en alleen als analyse voor de
  gekozen administratie aanstaat. Zonder analyse: `references/zonder-dashboard.md`.
- **Code-uitvoering** (`python3`, geen extra pakketten). Zonder code-uitvoering: dezelfde chatroute.

## Stap 0: administratie en werkmap

1. Roep `get_started` aan. Zijn er meer administraties, vraag dan welke; meerdere mag, ze worden tabs.
   Stuur daarna bij **elke** aanroep het nummer mee in `division`, en bij `analyze_data` ook
   `"ignore_context": true`.
2. Controleer de analyse: Essentials heeft die niet. Staat analyse alleen voor deze administratie uit,
   stel dan geen upgrade voor: de eigenaar zet het per administratie aan.
3. Maak een werkmap met `raw/` en een `admins.json`:

   ```json
   [{"prefix": "a", "name": "<naam administratie>", "division": <nummer>, "base_url": "https://start.exactonline.nl"}]
   ```

   `prefix` is de bestandsprefix. `base_url` is het Exact-adres van het land (`.nl`, `.be`, `.de`). Optioneel:
   `"title"`, en `"from_date"` (JJJJ-MM-DD) om oude posten buiten de cockpit te houden.

## Stap 1: data ophalen

De aanroepen staan letterlijk in `references/queries.md`. Sla elk antwoord ongewijzigd op als
`raw/<prefix>_<naam>.json`; een JSON-export mag ook.

| Naam | Bron | Nodig voor |
|---|---|---|
| `recv` | `Cashflow/Receivables`, alle statussen | **Verplicht**: open posten en betaalhistorie |
| `receivables_list` | `Read/ReceivablesList` met `InvoiceNumber` 0 | **Verplicht voor herinneringen**: ontvangsten zonder factuur en storno's |
| `aging` | `Read/AgingReceivablesList` | Controle of het totaal aansluit op Exact |
| `accounts`, `contacts` | `CRM/Accounts`, `CRM/Contacts` | Adres, kredietlimiet, blokkade, aanhef |
| `rev_rel`, `revenue_month` | omzet per relatie en per maand | Omzet in het dossier, referentie-DSO |
| `ar_gl_period`, `payment_conditions`, `overview` | grootboek, condities, overzicht | Extra controle |

Ontbreekt een bestand, dan werkt de rest door. Zonder `receivables_list` zegt de cockpit dat ontvangsten niet
zijn gecontroleerd; stel dan geen herinneringen op.

## Stap 2: omzetten en rekenen

```bash
python3 ${CLAUDE_SKILL_DIR}/scripts/exact_raw_to_data.py <werkmap>
python3 ${CLAUDE_SKILL_DIR}/scripts/analyse.py <werkmap>
```

Vergelijk de aantallen met wat de tool meldde (`total_available`, `row_count_estimate`). Het tweede script
print de kerncijfers en **`aansluiting Exact: True`** als open facturen min ontvangsten plus losse
vorderingen gelijk is aan de ouderdomslijst van Exact, per klant en in totaal. Staat er `False`, zoek dan
eerst het verschil: meestal een gemiste pagina of een betaling van vandaag. `None` betekent dat `aging` ontbreekt.

## Stap 3: bouwen en publiceren

```bash
python3 ${CLAUDE_SKILL_DIR}/scripts/build_dashboard.py <werkmap>
```

Dat geeft `<werkmap>/debiteuren_cockpit.html`. Publiceer het als artifact, of bouw met `--standalone` een los
bestand. Schrijf de pagina nooit zelf uit. Uitproberen zonder Exact: `scripts/make_fixture.py <werkmap>` maakt
een fictieve groothandel; draai daarna `analyse.py` en `build_dashboard.py`.

**Concepten in Gmail (optioneel).** Wil de gebruiker dat de knop concepten klaarzet in de eigen mailbox,
publiceer dan met de capability uit `references/queries.md`. Zonder die koppeling zijn er knoppen om de tekst
te kopiëren of in het mailprogramma te openen.

Notities, toezeggingen en verstuurde herinneringen blijven in de browser van de gebruiker en staan niet in
Exact. Zeg dat erbij. De pagina bevat klantgegevens: deel hem alleen met wie ze mag zien.

## Stap 4: samenvatten in de chat

- openstaand en vervallen (aantal, bedrag, percentage), DSO en richting;
- of het aansluit op Exact, en hoeveel er ontvangen is zonder factuur;
- storno's en posten die via incasso lopen;
- de top 3 van de werklijst met fase en voorgestelde actie;
- wat niet is opgehaald en dus niet is gecontroleerd.

## Rekenregels die vastliggen

- **Ouderdom telt vanaf de vervaldatum.** De ouderdomslijst van Exact telt vanaf de factuurdatum; de groepen
  zijn dus niet hetzelfde, het totaal wel.
- **Fase** volgt de oudste vervallen post die niet via incasso loopt: 1-14 dagen eerste herinnering, 15-30
  tweede, 31-60 aanmaning, 61-90 ingebrekestelling, daarna incasso. De fase kijkt niet of er al een
  herinnering is verstuurd. Vraag dat na voor je een strengere brief opstelt.
- **Betaalprofiel** uit de afgeletterde verkoopfacturen: mediaan van afletterdatum min vervaldatum. Dagen
  waarop in één keer veel oude facturen zijn afgeletterd tellen niet mee.
- **Prioriteit** is het vervallen bedrag, zwaarder bij ouderdom en een slecht profiel.
- **Een positief bedrag zonder factuur** is een storno of losse vordering. De klant moet dat nog betalen,
  ook als de factuur zelf in Exact als betaald staat.
- **Rente en incassokosten** staan in `LEGAL` bovenin `scripts/analyse.py` en gelden voor Nederland. De
  tarieven wijzigen per 1 januari en 1 juli: controleer ze voor je een bedrag in een brief zet. Een consument
  krijgt eerst een aanmaning met veertien dagen. Dit is geen juridisch advies.

## Bekende beperkingen

- Een momentopname: verversen is opnieuw ophalen en bouwen.
- De analyse kan tot 24 uur achterlopen, terwijl de ouderdomslijst live is. Op een drukke dag kan de
  aansluiting daardoor verschillen.
- Bedragen staan in de valuta van de administratie.

## Bestanden

| Bestand | Rol |
|---|---|
| `references/zonder-dashboard.md` | Overzicht, escalatie en herinneringsmails in de chat, zonder analyse |
| `references/queries.md` | Alle aanroepen voor de cockpit, met splitsen bij grote administraties |
| `scripts/exact_raw_to_data.py` | Antwoorden omzetten; weigert afgekapte bestanden |
| `scripts/analyse.py` | Alle rekenregels en de tarieven |
| `scripts/build_dashboard.py` | Bouwt de pagina uit `assets/parts/` |
| `scripts/make_fixture.py` | Fictieve administratie om mee te testen |
