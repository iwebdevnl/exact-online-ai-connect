---
name: liquiditeitsprognose
description: >
  Deze skill moet gebruikt worden wanneer de gebruiker een interactief liquiditeits- of
  cashflowdashboard uit Exact Online wil, als artifact of HTML-pagina: liquiditeitsverloop,
  kasprojectie en scenario's met what-if schuiven, kasstroom per activiteit (directe en
  indirecte methode, waterval), werkkapitaal en ouderdom van open posten, omzet- en
  kostenopbouw, vergelijking met vorig jaar en budget tegenover realisatie, voor een of meer
  administraties. Zonder analyse geeft hij een korte-termijnprognose op banksaldo en open
  posten in de chat. Triggers: 'liquiditeitsprognose', 'liquiditeitsdashboard',
  'cashflow dashboard', 'kasstroom dashboard', 'kasprojectie', 'halen we de komende maanden',
  'scenario's liquiditeit', 'budget versus realisatie dashboard'. Wil de gebruiker een
  Excel-werkmap met het kasstroomoverzicht, gebruik dan cashflow-analyse.
---

# Liquiditeitsprognose: interactief dashboard met kasprojectie

Deze skill bouwt uit een of meer Exact Online-administraties één zelfstandig
HTML-dashboard en publiceert dat als artifact. Al het rekenwerk zit in de meegeleverde
template; jouw werk is: de juiste data ophalen, het datamodel vullen, valideren, bouwen
en overdragen. Volg die volgorde strikt: een dashboard met verkeerde cijfers is erger
dan geen dashboard.

Afbakening: `cashflow-analyse` levert een Excel-werkmap met het kasstroomoverzicht.
Deze skill levert een interactief dashboard met scenario's en een vooruitblik. Vraagt
iemand alleen "hoe staan we ervoor met de liquiditeit" zonder vorm, bied dan beide
kort aan.

## Waarom dit in elke administratie werkt

Grootboeknummers en -namen verschillen per administratie: 8000 is niet overal omzet.
Het veld `Type` op de grootboekrekening (`GLAccount.Type`) is wél platform-breed
identiek. Alle classificatie gebeurt daarop; de volledige lijst staat in
`references/rekeningtype-classificatie.md`. Typen buiten de standaardlijst verdwijnen
nooit stilletjes: de template zet hun kaseffect in een zichtbare regel "Niet
geclassificeerd" en markeert de controle geel.

Het rekenhart is de dubbele boekhouding zelf: per periode is de mutatie op de liquide
rekeningen precies de netto kasstroom, en het kaseffect van elke andere rekening is het
omgekeerde van zijn mutatie. Daardoor sluiten de directe en indirecte methode per
definitie op elkaar aan, en het dashboard controleert en toont dat per maand.

## Wat je nodig hebt

- **Analyse** voor het dashboard: `analyze_data` werkt bij Trial en Analytics, en alleen
  als analyse voor de gekozen administratie aanstaat. Zonder analyse volg je
  `references/terugval-zonder-analyse.md` (korte-termijnprognose in de chat).
- **Code-uitvoering** voor de scripts (valideren en bouwen). Zeg dat vooraf. Zonder
  code-uitvoering bouw je het dashboard niet met de hand na; geef dan de kerncijfers en
  de prognosetabel in de chat (zie "Zonder code-uitvoering").
- Alleen de MCP-tools van Exact AI Connect. Nooit een browser of de Exact-webinterface.
  De verouderde tool `execute_operation` gebruik je niet; lezen gaat via
  `read_operation`, analyse via `analyze_data`.
- Deze skill schrijft niets naar Exact. Er is geen `write_operation` in de werkwijze.

## Werkwijze

### Stap 0: verbinden, administratie en abonnement

1. Roep `get_started` aan. Dat regelt inlog en geeft het abonnement en de gekoppelde
   administraties.
2. Laat de gebruiker de administratie(s) kiezen als er meer dan één is (het dashboard
   heeft een administratiefilter; meerdere kan dus). Noteer per administratie het
   nummer en stuur het vanaf nu bij **elke** `read_operation` en `analyze_data`
   expliciet mee in `division`.
3. Controleer de analyse per administratie: Essentials heeft geen analyse; bij Trial of
   Analytics kan analyse per administratie uitstaan (`analytics_info.status` bij
   `select_division`, of `analytics: false` in `get_divisions`). Staat analyse uit,
   stel dan geen upgrade voor: het abonnement heeft het al, de eigenaar zet het per
   administratie aan. Ga voor die administratie naar de terugval.
4. Bepaal met de gebruiker de periode (standaard: vorig boekjaar plus lopend jaar) en
   of budget gewenst is (standaard aan; het budgetblok toont vanzelf een nette lege
   staat als Exact geen budget bevat). Scenario's staan altijd aan.
5. Meld kort wat je gaat bouwen; vraag alleen door waar de keuze echt open is.

### Stap 1: data ophalen per administratie

Volg `references/data-ophalen.md`; daar staat elke query letterlijk, met het
datamodel waarin het resultaat moet landen. Per administratie haal je op:

1. De bewegingsmatrix: mutatie per rekeningtype per maand (`analyze_data`), met
   uitsluiting van openings- en jaarafsluitingsboekingen (die haal je apart op als
   `tech`-regels).
2. Het beginsaldo: som van de liquide mutaties vóór de periode.
3. Grootboekdetail van de W&V-rekeningen per maand (voor omzet- en kostenopbouw).
4. Openstaande debiteuren en crediteuren (subadministratie).
5. Budgetten (`Budget/Budgets`); als die bestaan, aggregeer ze per maand naar omzet en
   kosten via de rekeningtype-koppeling.
6. De controletotalen (marginalen per type, per grootboekrekening, en som en aantal
   van de open posten); die gaan in het `controls`-blok van het datamodel.

Schrijf elk tool-resultaat meteen en letterlijk naar een bestand; vat nooit samen en
tel nooit zelf handmatig op. Gebruik alleen resultaten met `success: true`; faalt een
aanroep, meld dan welk onderdeel ontbreekt.

### Stap 2: valideren (verplicht, vóór het bouwen)

```bash
python3 ${CLAUDE_SKILL_DIR}/scripts/validate_data.py data.json
```

Alles moet op OK staan. Bij FOUT: herstel de data (meestal een vergeten pagina, een
verschoven maand of een niet-overgenomen rij) en valideer opnieuw. Bouw nooit op data
die hier niet doorheen komt. `[LET OP]`-regels over onbekende typen zijn geen
blokkade: die worden zichtbaar in het dashboard zelf. Het script accepteert
kolomnamen in CamelCase en in snake_case, en open posten met de veldnamen van de
koppeling of met de Nederlandse namen uit het datamodel.

### Stap 3: bouwen

```bash
python3 ${CLAUDE_SKILL_DIR}/scripts/build_dashboard.py data.json dashboard.html \
  --title "Liquiditeitsprognose" --maker "Naam van het bedrijf"
```

Het buildscript draait zelf nog harde controles en weigert te bouwen bij afwijkingen.
Bouw de HTML altijd via dit script; schrijf de dashboard-HTML nooit zelf uit, want dan
vervallen de garanties van de geteste template.

Testen zonder Exact kan met het synthetische voorbeeld:
`python3 ${CLAUDE_SKILL_DIR}/scripts/build_dashboard.py ${CLAUDE_SKILL_DIR}/fixtures/voorbeeld-data.json test.html`.

### Stap 4: publiceren en overdragen

Publiceer `dashboard.html` als artifact, of lever het bestand als de omgeving geen
artifacts kent. Open het en controleer zelf: de drie rekenchecks onderaan (dubbel
boekhouden, aansluiting, methode) staan groen, en het eindsaldo en de omzet in de
KPI-tegels zijn gelijk aan de kerncijfers die `validate_data.py` printte.

Vat daarna in een paar zinnen de drie tot vijf belangrijkste bevindingen samen
(eindsaldo en richting, grootste kasstroombewegingen, DSO en DPO, of het basisscenario
onder de buffer komt) en vraag of het beginsaldo klopt met de werkelijke beginstand van
de bank. Presenteer alles als "stand per [datum]" en noem de vooruitblik indicatief.

## Zonder code-uitvoering

Haal dezelfde controletotalen op (data-ophalen, stap 8: per rekeningtype en de open
posten, server-side opgeteld) en geef in de chat:

- liquide middelen begin en einde periode (som van type 10, 12, 14, 16 uit de
  controletotalen plus het beginsaldo);
- omzet en resultaat per jaar (type 110 en alle W-typen, met omgekeerd teken);
- open debiteuren en crediteuren met aantal en totaal;
- de korte-termijnprognose uit `references/terugval-zonder-analyse.md`, stap 5.

Zeg erbij dat het interactieve dashboard code-uitvoering nodig heeft.

## Keuzes die al gemaakt zijn (niet opnieuw uitvinden)

- **DSO en DPO komen uit de openstaande posten**, niet uit de grootboekstand. De
  grootboekstand van debiteuren kan negatief lopen (bijvoorbeeld na een grote
  ontvangst op een tussenrekening) en geeft dan onzinnige dagen. De
  werkkapitaal-trendgrafiek gebruikt wel de grootboekstanden, want alleen daarvan
  bestaat historie; de kaarttekst legt dat uit.
- **De scenario-run-rate is genormaliseerd**: mediaan van resultaat plus
  afschrijvingen over de laatste zes volledige maanden, werkkapitaalneutraal. Een
  run-rate op de kale operationele kasstroom trekt eenmalige timing (een incassogolf,
  een betalingsinhaalslag) door als structureel.
- **Budget wordt alleen vergeleken over maanden met budget**, anders is de afwijking
  misleidend.
- **Openings- en jaarafsluitingsboekingen zijn geen kasstroom.** Ze staan buiten de
  activiteiten, maar tellen mee in het saldoverloop en verschijnen als eigen regel in
  waterval en kasstroomoverzicht zodra ze in de periode vallen.
- **Alles wat de tooltip toont is ook zonder muis bereikbaar**: elke grafiek heeft een
  tabelweergave.

## Bekende eigenaardigheden van de koppeling

| Verwachting | Werkelijkheid | Oplossing |
|---|---|---|
| Kolomnamen in het antwoord zijn CamelCase | `analyze_data` geeft snake_case terug (`type`, `balance_type`, `gl_account_code`, `amount_dc`); alleen je eigen aliassen (`Mutatie`, `Maand`) blijven zoals opgegeven | Niets omzetten; de scripts accepteren beide |
| Elke boeking ligt in het verleden | Vooruitgeboekte posten (spreiding van jaarfacturen, transitoria) staan in maanden na vandaag | Datumfilter `Date < eerste dag van de volgende maand` in elke query; het buildscript weigert maanden na de stand-datum |
| `Date <= einddatum` neemt de einddag mee | De datumkolom is tekst met een tijdstempel; `<=` laat alle boekingen van de einddag weg | Filter met `<` en de dag erna |
| Lijst open posten en analysetotaal sluiten aan | De analyse-tabel loopt achter en kan posten bevatten die de REST-lijst niet toont | Lijst en controletotaal uit dezelfde bron (data-ophalen, stap 8) |
| De som van `ReportingBalance` over het boekjaar is het saldo | Het zijn alleen mutaties; de beginbalans staat in `Openingbalance` | Saldo = beginbalans plus mutaties (zie de terugval) |
| `part: "MONTH"` groepeert per maand | Voegt januari van twee jaren samen | Gebruik `grain: "month"` |
| Debiteurenbedrag (AmountDC) positief | Is negatief; een positieve post is een creditnota of vooruitbetaling | Zo laten; het buildscript rekent tekenvast en telt zo'n post als aftrek |
| Alle boekingen zijn kasstroom | Openingsbalans (boekingstype 10) en jaarafsluiting (310) niet | Uitsluiten in de matrix, apart ophalen als `tech` |
| Budgetten zijn schrijfbaar | `Budget/Budgets` is alleen-lezen | Geen budget? Lege staat; invoeren gebeurt in Exact zelf |
| Een analyse gaat over de hele administratie | Na een eerdere opzoeking filtert de koppeling stil op die relatie (`context_applied` in het antwoord) | Altijd `"ignore_context": true` meesturen bij `analyze_data` |
| Analyse is direct actueel | De synchronisatie kan tot 24 uur achterlopen | Bij "tabel niet gevonden" of verdacht lege maanden: melden en overleggen |
| Grootboekstand debiteuren is gelijk aan open posten | Kan afwijken en zelfs negatief zijn | Open posten voor DSO/DPO; grootboek alleen voor de trend |
| Laatste maand is compleet | De lopende maand mist vaak nog bankboekingen | Het buildscript markeert de lopende maand; het dashboard benoemt het |
| `Financial/TransactionLines` via `read_operation` | Die naam bestaat alleen in de analyse | REST: service `Financialtransaction`, entity `TransactionLines` |

## Aanpassen aan een huisstijl

Titel en maker gaan via de buildscript-parameters. Kleuren en stijlregels staan in
`references/stijl-en-huisstijl.md`: merkbalk en accent zijn vrij aan te passen, de zeven
seriekleuren alleen als hele reeks opnieuw getoetst.

## Bestanden

| Bestand | Rol |
|---|---|
| `references/data-ophalen.md` | Alle queries letterlijk, het datamodel en de controletotalen |
| `references/terugval-zonder-analyse.md` | Wat zonder analyse wel en niet kan, met de korte-termijnprognose |
| `references/rekeningtype-classificatie.md` | Officiële Type-lijst en kasstroomindeling |
| `references/stijl-en-huisstijl.md` | Stijltokens en aanpasregels |
| `scripts/validate_data.py` | Controleprotocol op het gevulde datamodel |
| `scripts/build_dashboard.py` | Bouwt het dashboard (en weigert bij foute data) |
| `assets/dashboard-template.html` + `assets/dashboard-app.js` | De geteste template, niet los aanpassen |
| `fixtures/voorbeeld-data.json` | Synthetisch voorbeeld (twee fictieve administraties) om de bouwstap te testen zonder Exact |
