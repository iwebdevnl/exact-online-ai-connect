# Rekenmodel: hoe de cockpit uit de datasets rekent

Alles staat in `assets/model.js`; dit is de leesbare bron ernaast, zodat je vragen van een gebruiker
("hoe komt die EBITDA tot stand?") direct kunt beantwoorden.

## Classificatie op rekeningtype, nooit op grootboeknummer

Grootboeknummers verschillen per administratie; het veld `Type` van de grootboekrekening is in elke
Exact Online-administratie gelijk. De W&V-categorieën:

| Rekeningtype | Categorie | Teken in de cockpit |
|---|---|---|
| 110 | Omzet | −mutatie (credit wordt positief) |
| 111 | Kostprijs van de omzet | +mutatie |
| 125 | Personeelskosten (lonen, sociale lasten, pensioen) | +mutatie |
| 120, 121, 123, 126 | Overige bedrijfskosten (126 heet in de API "Employment costs", maar bevat huisvesting, kantoor en vervoer) | +mutatie |
| 122 | Afschrijvingen | +mutatie |
| 160 | Financiële baten en lasten (netto) | +mutatie (rentebaten maken het negatief) |
| 130, 140 | Bijzondere baten en lasten (netto) | +mutatie |
| 150 | Belastingen | +mutatie |
| 90 en overig W (300-302, onbekend) | Niet geclassificeerd (W&V), zichtbaar als aparte regel; op type 90 kan ook omzet staan | +mutatie |

Afgeleiden: brutomarge = omzet − kostprijs; EBITDA = brutomarge − personeel − overige kosten −
niet geclassificeerd; EBIT = EBITDA − afschrijvingen; resultaat voor belasting = EBIT − financieel −
bijzonder; nettoresultaat = resultaat voor belasting − belastingen. Het nettoresultaat is per constructie
gelijk aan −(som van alle W&V-mutaties), dus de W&V sluit altijd op het grootboek.

## Balans

Balansstand per maandeinde = beginstand (dataset 3) + cumulatieve matrix + cumulatieve
jaarafsluitingsregels. Doordat de jaarafsluiting meetelt, staat het resultaat van een afgesloten jaar in
de winstreserve en is de som van de W&V-rekeningen alleen nog het resultaat van de open boekjaren; dat
verschijnt als "Onverdeeld resultaat" onder het eigen vermogen. Zo sluiten activa en passiva ook zonder
kennis van de afsluitstatus.

| Rekeningtype | Balanspost |
|---|---|
| 30, 32, 35 | Vaste activa (netto, cumulatieve afschrijving erin) |
| 40 | Voorraad |
| 20, 21 | Debiteuren |
| 26 | Overige vorderingen |
| 24 | Btw: vordering als het saldo debet is, schuld als het credit is |
| 10, 12, 14, 16 | Liquide middelen |
| 50 / 52 | Aandelenkapitaal / reserves |
| 45 | Voorzieningen |
| 55 / 60 | Langlopende schulden / kortlopend deel |
| 22 / 25 / 27 / 29, 100 | Crediteuren / personeel te betalen / overlopende passiva / belastingen |
| 90 (B) en onbekend | Overige activa of passiva, afhankelijk van het teken |

Ratio's: werkkapitaal = vlottende activa (excl. liquide middelen) − kortlopende schulden; current ratio =
(vlottende activa + liquide middelen) / kortlopende schulden; quick ratio idem zonder voorraad;
solvabiliteit = eigen vermogen / balanstotaal.

## DSO en DPO

DSO = openstaande debiteuren (incl. btw, uit Cashflow/Receivables) / omzet aan relaties over de laatste
drie volledige maanden × het aantal dagen in die maanden. "Omzet aan relaties" is de omzet met een
relatie uit dataset 4; kas- en pinomzet zonder relatie telt niet mee, anders wordt de DSO van een winkel
met wat zakelijke klanten onzinnig laag. Is er geen omzet met relatie, dan de totale omzet. DPO idem met
crediteuren tegenover kostprijs en overige bedrijfskosten. Beide zijn indicatief (btw en periodekeuze)
en zo benoemd in de cockpit.

## Ouderdomsanalyse

Open posten zijn status 20, 30 en 40 (40 = verwerkt in een incasso-opdracht, nog niet ontvangen).
Creditnota's tellen als aftrek. Op vervaldatum ten opzichte van de stand-datum: niet vervallen, 1–30, 31–60, 61–90, > 90 dagen. Per
relatie: totaal, vervallen, aantal posten, oudste factuur in dagen. Betaalgedrag uit de afgeletterde
historie zit hier bewust niet in (daarvoor zijn andere datasets nodig); de cockpit toont wat de open
posten zelf zeggen.

## Klanten, artikelen, kostenplaatsen

- Actieve klanten: relaties met omzet > € 0,50 in de periode. Nieuw: wel omzet nu, niet in de
  vergelijkingsperiode; verloren: omgekeerd. Groeiers en dalers op absoluut verschil.
- Concentratie: top 5, plaats 6–10, overige relaties, en omzet zonder relatie als eigen segment.
- Artikelmarge: omzet − geboekte kostprijs per artikel(groep); "Zonder artikel" vangt kostprijs zonder
  artikel op, zodat het totaal op de W&V aansluit.
- Kostenplaatsen: dezelfde categorie-indeling als de W&V; "Geen kostenplaats" is de rest, de som sluit
  op de W&V. Kostendragers alleen voor omzet en marge.

## Vergelijkingsperiode

"Vorig jaar" = dezelfde maanden twaalf maanden eerder; "vorige periode" = het even lange blok direct
ervoor. Ontbreekt een maand in de data, dan toont de cockpit "geen volledige gegevens" in plaats van
een halve vergelijking. De vaste periodevergelijking (MoM, QoQ, YoY) rekent altijd vanaf de laatste
volledige maand, los van het periodefilter.

## Lopende maand

De maand van de stand-datum is onvolledig. De presets nemen hem niet mee; wie hem via een aangepast
bereik wél kiest, ziet hem lichter gemarkeerd met een melding "voorlopig". De prognose extrapoleert de
lopende maand naar een volle maand op basis van de dag van de maand.

## Prognose en what-if

Jaareindeprognose per categorie = gerealiseerde volledige maanden + geëxtrapoleerde lopende maand +
voor elke resterende maand dezelfde maand van vorig jaar × de groeifactor van het lopende jaar (YTD
dit jaar / YTD vorig jaar, per categorie). Zonder vorig jaar: het gemiddelde van de gerealiseerde
maanden. Dit volgt het seizoenspatroon en is transparant; het kent geen eenmalige posten, en dat zegt
de cockpit erbij. De what-if schuiven (omzet %, brutomarge in procentpunten, personeel %, overige
kosten %) werken alleen op de nog niet gerealiseerde maanden.

## Budget

Budgetten worden gelezen zoals Exact ze levert, per grootboekrekening per periode, en via het
rekeningtype in dezelfde categorieën gezet. De tekenconventie wordt bepaald op de omzetregels: zijn die
overwegend negatief, dan geldt het grootboekteken; anders worden bedragen absoluut genomen (omzet
positief, kosten positief). Vergelijking alleen over maanden mét budget, anders is de afwijking
misleidend. Meerdere scenario's: het eerste wordt getoond en de cockpit meldt de andere.
