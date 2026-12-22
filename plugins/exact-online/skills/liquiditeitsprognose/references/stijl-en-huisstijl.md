# Stijl en huisstijl

De template levert een afgemaakte, geteste stijl. Titel en maker stel je in via
`build_dashboard.py` (`--title`, `--maker`); daarvoor hoef je niets aan de template te
wijzigen. Er wordt geen logo meegeleverd en geen afbeelding geladen: de merkbalk toont
de titel.

## De tokens

De stijl is opgebouwd uit CSS-variabelen bovenin `assets/dashboard-template.html`,
voor licht en donker (drie standen: systeem, licht, donker; de knop in de merkbalk
schakelt).

| Rol | Token | Licht | Donker |
|---|---|---|---|
| Merkbalk | `--brand` | `#40687b` | `#40687b` |
| Accentlijn (3px onder de balk, notitierand) | `--accent` | `#fbae3e` | `#fbae3e` |
| Kaartvlak / paginavlak | `--surface-1` / `--page` | `#ffffff` / `#f3f5f6` | `#1a1e21` / `#101315` |
| Kaarttitels | `--brand-ink` | `#40687b` | `#8fb4c4` |
| Seriekleuren 1 tot en met 7 | `--s1` ... `--s7` | zie template | zie template |
| Positief / negatief (divergerend) | `--pos` / `--neg` | `#1baf7a` / `#eb6834` | `#199e70` / `#d95926` |
| Deltatekst goed/slecht | `--good` / `--bad` | `#006300` / `#c0392b` | `#0ca30c` / `#e66767` |

## Wat vrij aanpasbaar is

- **Merkbalk (`--brand`) en accent (`--accent`)**: pas ze gerust aan een huisstijl aan
  (beide modi). Houd de accentkleur puur decoratief; hij is bewust nooit tekstkleur,
  want lichte accenten halen op wit geen leesbaar contrast.
- **`--brand-ink`** (kaarttitels): kies in de lichte modus een donkere variant van de
  merkkleur met minimaal 4,5:1 contrast op wit, en in de donkere modus een lichte.

## Wat niet los aanpasbaar is: de zeven seriekleuren

`--s1` ... `--s7` (en `--pos`/`--neg`, die uit dezelfde reeks komen) zijn als één set
gekozen op lichtheid, verzadiging en onderscheid voor kleurenblinden tussen buren, in
beide modi. Eén kleur wijzigen breekt dat ongemerkt. Wil iemand eigen grafiekkleuren,
toets dan de hele reeks opnieuw op contrast en kleurenblind-onderscheid (licht en
donker) voordat je hem gebruikt.

Drie lichte kleuren zitten onder 3:1 contrast met het kaartvlak. Dat mag omdat elk
diagram zichtbare labels en een tabelweergave heeft; haal die weg en de kleurkeuze is
niet langer geldig.

## Vormregels die de template al naleeft (niet ongedaan maken)

Staven maximaal 24px met afgeronde kop en vierkante voet op de nullijn; lijnen 2px
met ronde uiteinden; eindpunten minimaal 8px met een ring in de vlakkleur; 2px
tussenruimte in de vlakkleur tussen gestapelde segmenten; rasterlijnen als
doorgetrokken haarlijnen; tekst draagt tekstkleuren en nooit de seriekleur; labels
selectief (het eindpunt, de uitschieter), nooit een getal op elk punt; één filterrij
boven alles; elke tooltipwaarde ook bereikbaar via label of tabelweergave; namen uit
de administratie gaan met `textContent` de DOM in.
