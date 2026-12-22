---
name: handelscockpit
description: >
  Deze skill moet gebruikt worden bij vragen om een dashboard voor een handelsbedrijf of groothandel
  op Exact Online (Handelscockpit) dat verkoop, inkoop en voorraad in één beeld brengt: orderintake
  tegenover gefactureerde omzet, openstaande orderportefeuille en backorders, leverbetrouwbaarheid,
  inkooporders en verwachte ontvangsten, voorraadwaarde, negatieve en dode voorraad, omloopsnelheid,
  verwacht tekort en besteladvies, en het werkkapitaal (DSO, DIO, DPO). Vereist verkooporders en
  voorraad in Exact. Triggers: 'handelscockpit', 'groothandel dashboard', 'orderportefeuille',
  'backorders', 'voorraadwaarde', 'dode voorraad', 'besteladvies', 'leverbetrouwbaarheid',
  'werkkapitaal handel'. Kanalen, klantgedrag en retouren van een webshop horen bij
  ecommerce-cockpit; marge per artikel, korting en prijsrealisatie bij prijs-marge-cockpit;
  winst-en-verlies, balans en budget bij management-cockpit; alleen openstaande posten bij
  debiteuren-cockpit.
---

# Handelscockpit

Een interactief dashboard voor een handelsbedrijf op Exact Online. Vier tabs: Verkoop, Inkoop, Voorraad,
Keten & werkkapitaal, met filters op periode, artikelgroep en magazijn en een signalenbalk die naar de
juiste tab springt. Klikken op een artikel, klant of leverancier opent een detail met een link naar
Exact. Deze skill leest alleen; hij boekt niets.

## Wat je nodig hebt

- **Analyse** (`analyze_data`): bij Trial en Analytics, en alleen als analyse voor de gekozen
  administratie aanstaat. Zonder analyse kan deze cockpit niet. Zeg dat, en geef wat wel kan: omzet,
  kosten en resultaat via `Read/ProfitLossOverview` (zie de skill `management-cockpit`) en openstaande
  posten via `Bulk/Cashflow/Receivables` en `Bulk/Cashflow/Payments`.
- **Code-uitvoering** (`python3`, geen extra pakketten) en `curl` voor de downloads. Zonder code-uitvoering
  bouw je de pagina niet met de hand na; geef dan losse cijfers in de chat.

## Past deze cockpit

De cockpit leunt op verkooporders en voorraadposities. Kijk in `list_available_tables`:

| Wat ontbreekt | Wat je doet |
|---|---|
| `Financial/TransactionLines` of `Logistics/Items` | Stop: de cockpit kan niet. Een nieuwe koppeling synchroniseert tot 24 uur |
| `Salesorder/...` én `Inventory/Stockpositions` (geen handelspakket) | Bouw deze cockpit niet: drie van de vier tabs blijven leeg. Stel `ecommerce-cockpit` of `prijs-marge-cockpit` voor, die op de facturen werken |
| Alleen inkooporders of leveringen | Bouw wel; laat de bestanden weg. De pagina meldt ze als niet opgehaald |

Een tabel die bestaat maar leeg is, is iets anders: sla dan een leeg bestand op, zodat de pagina
"geen orders" toont en niet "niet opgehaald".

## Stap 0: administratie en beschikbaarheid

1. Roep `get_started` aan. Zijn er meer administraties, laat de gebruiker kiezen. Stuur daarna bij
   **elke** aanroep het nummer mee in `division`, en bij `analyze_data` ook `"ignore_context": true`.
2. Controleer de analyse: Essentials heeft die niet. Staat analyse alleen voor deze administratie uit
   (`ADMINISTRATION_TIER_RESTRICTED`, of `analytics: false` in `get_divisions`), stel dan geen upgrade
   voor: de eigenaar zet het per administratie aan.
3. Loop de tabel hierboven langs. Staat een tabel op `syncing`, wacht dan of meld dat de cijfers
   onvolledig kunnen zijn.
4. De periode hoef je niet te vragen: de pagina heeft een periodefilter en krijgt alle maanden mee.

## Stap 1: data ophalen

Volg `references/data-ophalen.md` letterlijk; daar staat elke query. In het kort:

- Exporteer met `"export": true, "format": "json"` en **zonder `limit`**. Met een `limit` kapt het
  antwoord stil af op 10.000 rijen; bij artikelen, prijzen en voorraadposities gebeurt dat snel.
- Sla elk bestand ongewijzigd op in `exports/` onder de naam uit de referentie. Vat niets samen en tel
  niets zelf op. Een bestand dat ontbreekt toont de pagina als "niet opgehaald"; dat is iets anders
  dan nul.
- Inkooporderregels komen via `read_operation` (de analyse heeft alleen de koppen).
- Sluit af met de omvangstoets (`exports/controls_server.json`) en `Read/ProfitLossOverview`.

## Stap 2: datablok bouwen en valideren (verplicht)

```bash
python3 ${CLAUDE_SKILL_DIR}/scripts/build_data.py --exports exports/ --division <nummer> \
  --name "Naam administratie" --snapshot JJJJ-MM-DD --out data.json
python3 ${CLAUDE_SKILL_DIR}/scripts/validate_data.py data.json --server exports/controls_server.json
```

`--snapshot` is de dag van ophalen: ouderdom en "te laat" rekenen daarvandaan. Opties: `--notes notes.json`
(eigen toelichtingen), `--maker "Naam bedrijf"`, `--current-year`.

Bij `[FOUT]`: herstel de data en valideer opnieuw; bouw nooit op data die hier niet doorheen komt.
`build_data.py` weigert een bestand van precies 10.000 rijen: haal het opnieuw op zonder `limit`, of
splits in `naam-1.json`, `naam-2.json`. `[LET OP]` blokkeert niet, maar noem die punten in de overdracht.

Leg de omzet van het lopende boekjaar naast `RevenueCurrentYear` uit `Read/ProfitLossOverview`; ze horen
gelijk te zijn. Zoek een verschil uit voor je verdergaat.

## Stap 3: bouwen

```bash
python3 ${CLAUDE_SKILL_DIR}/scripts/build_dashboard.py data.json out/
```

Levert `out/handelscockpit.html` (om als artifact te publiceren) en `out/Handelscockpit-standalone.html`
(los bestand). Schrijf de pagina nooit zelf uit. Een eigen logo kan met `--logo`, een andere titel met
`--title`.

Uitproberen zonder Exact: `python3 ${CLAUDE_SKILL_DIR}/scripts/make_fixture.py voorbeeld-data.json`
maakt een fictieve groothandel; valideer en bouw die op dezelfde manier.

## Stap 4: controleren en overdragen

Open de pagina, loop de vier tabs langs en vergelijk de tegels met de kerncijfers die
`validate_data.py` print. Vat daarna in een paar zinnen samen: orderintake tegenover omzet en marge, de
orderportefeuille en wat te laat is, de voorraadwaarde met negatieve en dode voorraad, en het
werkkapitaal. Noem de `[LET OP]`-punten en wat niet is opgehaald. Schrijf "stand per [datum]". De
cijfers staan in de pagina: deel hem alleen met wie ze mag zien.

## Rekenkeuzes die vastliggen

- **Omzet, kostprijs en marge uit het grootboek**, op rekeningtype 110 en 111, nooit op
  grootboeknummer. De jaarafsluiting (boekingstype 310) telt niet mee. De marge in de orderregels is
  vaak leeg en wordt niet gebruikt.
- **Twee omzetbegrippen naast elkaar.** Orderintake (verkooporders op orderdatum, exclusief btw) en
  gefactureerde omzet. Het gat is de portefeuille die nog gefactureerd moet worden.
- **Onverwerkte verkoopfacturen** staan nog niet in het grootboek en worden apart geteld.
- **Voorraadwaarde op de kostprijs van het artikel**, alleen positieve posities. Negatieve posities
  staan apart als signaal.
- **Backorders en besteladvies zijn standen** op de peildatum, los van het periodefilter.
- **Verwacht tekort** is de verwachte voorraad onder het bestelpunt; zonder bestelpunt geldt nul.
- **Open posten zijn status 20, 30 en 40.** Een openstaande creditnota verlaagt het saldo.
- **DSO, DIO en DPO** rekenen met de stand op de peildatum tegen omzet en kostprijs over de gekozen
  periode; bij een korte periode zwaaien ze mee.

Alle definities staan in `references/kengetallen.md`.

## Bekende beperkingen

- De analyse kan tot 24 uur achterlopen op Exact.
- Grootboekperiodes worden als kalendermaanden gelezen; bij een vierwekenindeling verschuift de maandas.
- Omzet op een niet-ingedeelde rekening (type 90) telt niet mee.
- Zonder kostprijsboekingen (rekeningtype 111) is de marge 100% en dus geen echte marge. De validatie
  meldt een jaar met omzet maar zonder kostprijs; per artikel zie je het alleen in de pagina zelf.
- Eén administratie per pagina. Voor inkooporders is er geen link naar Exact.

## Bestanden

| Bestand | Rol |
|---|---|
| `references/data-ophalen.md` | Alle queries, de 10.000-rijengrens en de omvangstoets |
| `references/kengetallen.md` | Definitie van elk cijfer en elke kaart |
| `references/datamodel.md` | Structuur van `data.json` |
| `references/stijl.md` | Kleuren, logo en naam aanpassen |
| `scripts/` | Bouwen van het datablok, valideren, de pagina bouwen en een fictieve dataset maken |
| `assets/` | De pagina zelf |
