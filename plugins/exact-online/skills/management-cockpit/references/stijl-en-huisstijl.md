# Stijl en huisstijl

De cockpit levert een afgemaakte, gevalideerde stijl. Titel, maker en logo stel je in via
`build_cockpit.py` (`--title`, `--maker`, `--logo`); daarvoor hoef je niets in `assets/` te wijzigen.

## De tokens

CSS-variabelen bovenin `assets/styles.css`, voor licht én donker (drie thema-standen: systeem, licht,
donker; de knop in de merkbalk schakelt en onthoudt de keuze per kijker).

| Rol | Token | Licht | Donker |
|---|---|---|---|
| Merkbalk | `--brand` | `#40687b` | `#40687b` |
| Accentlijn onder de balk en op meldingen | `--accent` | `#fbae3e` | `#fbae3e` |
| Kaartvlak / paginavlak | `--surface-1` / `--page` | `#ffffff` / `#f3f5f6` | `#1a1e21` / `#101315` |
| Kaarttitels | `--brand-ink` | `#40687b` | `#8fb4c4` |
| Seriekleuren 1–7 | `--s1` … `--s7` | zie stylesheet | zie stylesheet |
| Positief / negatief (divergerend) | `--pos` / `--neg` | `#1baf7a` / `#eb6834` | `#199e70` / `#d95926` |
| Delta-tekst goed / slecht | `--good` / `--bad` | `#006300` / `#c0392b` | `#0ca30c` / `#e66767` |

## Wat vrij aanpasbaar is

- **Merkbalk en accent**: pas `--brand` en `--accent` aan de huisstijl van het kantoor of de klant aan,
  in beide modi. Houd het accent decoratief; het is nooit tekstkleur, want lichte accenten halen op wit
  geen leesbaar contrast.
- **`--brand-ink`** (kaarttitels): in de lichte modus een donkere variant van de merkkleur met minimaal
  4,5:1 contrast op wit, in de donkere modus een lichte variant.
- **Logo**: een kleine, lichte of witte variant werkt het best op de donkere merkbalk. Zonder logo toont
  de balk alleen de titel; dat is een volwaardige standaard.

## Wat niet los aanpasbaar is: de zeven seriekleuren

`--s1` … `--s7` (en `--pos`/`--neg`, uit dezelfde reeks) zijn als één set gevalideerd met de
palettevalidator: lichtheidsband, chroma, kleurenblind-onderscheid tussen buren
(CVD ΔE ≥ 9 in beide modi) en het normaalzicht-minimum. Eén hex wijzigen breekt die garanties
onzichtbaar. Wil een klant eigen grafiekkleuren, toets dan de hele reeks opnieuw op contrast en
kleurenblindheid, in licht én donker.

Vaste kleurtoewijzing per grootheid (kleur volgt de grootheid, nooit de rang): omzet `--s1`, kostprijs
`--s2`, personeel `--s5`, overige kosten `--s4`, afschrijvingen `--s6`, financieel `--s7`, vergelijking
en budget in de gedempte tekstkleuren.

## Vormregels die de cockpit al naleeft

Staven maximaal 24px met afgeronde datakop en vierkante voet op de nullijn; lijnen 2px met ronde
uiteinden; eindpunten ≥ 8px met een ring in de vlakkleur; 2px tussenruimte in stapels; rasterlijnen als
doorgetrokken haarlijnen; tekst draagt tekstkleuren en nooit de seriekleur; labels selectief (eindpunt,
uitschieter), nooit een getal op elk punt; één filterrij boven alles; elke grafiek heeft een
tabelweergave (knop "Tabel") zodat elke tooltipwaarde ook zonder muis bereikbaar is; namen uit de
administratie gaan met `textContent` de DOM in.
