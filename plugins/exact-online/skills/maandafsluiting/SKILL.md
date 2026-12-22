---
name: maandafsluiting
description: >
  Deze skill moet gebruikt worden wanneer de gebruiker een maand-, kwartaal- of
  periodeafsluiting in Exact Online wil voorbereiden of controleren, voor een of meer
  administraties: dagboekstatus, banksaldi tegenover afschriften, tussenrekeningen en
  overlooprekeningen, rekening-courant tussen administraties, voorzieningen, afschrijvingen
  en activaregister, loonjournaal, btw-positie, open posten met DSO/DPO, consistentie per
  grootboekrekening, per klant en per leverancier, maandverloop en opvallende boekingen.
  Geeft de checklist met bevindingen in de chat en bouwt op verzoek een dashboard met
  afvinklijst. Triggers: 'maandafsluiting', 'periodeafsluiting', 'kwartaalafsluiting',
  'month-end close', 'afsluitcontrole', 'maandcheck', 'welke klanten missen deze maand',
  'sluiten de banksaldi aan', 'wat moet ik nog doen voor de afsluiting'. Voor een
  volledige btw-aangifte: btw-aangifte-assistent. Het sluiten zelf doet de gebruiker in
  Exact.
---

# Maandafsluiting

Controleert of een maand (of kwartaal) klaar is om af te sluiten, met controles op vier
niveaus: consistentie en verloop, aansluitingen op de balans, periodeboekingen en
openstaande posten. Het resultaat is altijd een checklist met bevindingen in de chat;
op verzoek ook een dashboard (artifact) met per controle de onderbouwing, grafieken,
deeplinks naar Exact en een afvinklijst.

De volledige lijst controles, met drempels, staat in `references/controles.md`.

## Vaste afspraken

- **Te sluiten maand = de maand vóór vandaag**, tenzij de gebruiker een andere maand of
  een kwartaal noemt. Nooit de lopende maand beoordelen.
- **Classificeren op rekeningtype** (`GLAccount.Type`, `BalanceType`, `BalanceSide`),
  nooit op vaste grootboeknummers of dagboeknummers. Alleen voor tussenrekeningen,
  rekening-courant en voorzieningen, waarvoor Exact geen eigen type heeft of waarvoor
  het type (65, Intercompany) vaak niet wordt gebruikt, zoek je aanvullend op
  trefwoorden in de omschrijving van balansrekeningen; toon die lijst ter bevestiging.
- **Alleen lezen.** Deze skill doet geen `write_operation`. Correctieboekingen benoem je
  hoogstens als voorstel; concept-e-mails geef je als tekst in de chat.
- **Periodes sluiten doet de gebruiker zelf in Exact.** De koppeling heeft daar geen
  endpoint voor. Bied nooit aan het "voor" de gebruiker te doen.
- Alleen de MCP-tools van Exact AI Connect, nooit een browser of de Exact-webinterface.
  De verouderde tool `execute_operation` gebruik je niet.
- Cijfers alleen uit antwoorden met `success: true`. Faalt een aanroep, zeg dan welk
  onderdeel ontbreekt en verzin niets.
- Dagboeken en rekeningen noem je zoals ze in déze administratie heten.

## Stap 0: verbinden, administratie, abonnement

1. Roep `get_started` aan; dat regelt inlog en toont het abonnement en de gekoppelde
   administraties.
2. Vraag welke administratie(s) worden afgesloten als dat niet uit de vraag blijkt.
   Noteer per administratie het nummer en stuur het bij **elke** `read_operation` en
   `analyze_data` expliciet mee in `division`.
3. Bepaal de route per administratie:
   - **Analyseroute**: Trial of Analytics, analyse staat voor deze administratie aan
     (`analytics_info.status: active` bij `select_division`, of `analytics: true` in
     `get_divisions`), en de omgeving kan code uitvoeren. Alle controles.
   - **REST-route**: Essentials, analyse staat voor deze administratie uit, of geen
     code-uitvoering. Volg `references/rest-route.md`. Consistentie per klant en per
     leverancier en de opvallende boekingen zijn dan "Niet te controleren zonder
     analyse"; zeg dat met naam. Staat analyse alleen voor deze administratie uit, stel
     dan geen upgrade voor: de eigenaar zet het per administratie aan.
4. Zeg in één zin welke route je volgt en waarom, en dat de analyseroute scripts
   draait (code-uitvoering).

## Stap 1: data ophalen (analyseroute)

Werk in een eigen werkmap (bijvoorbeeld `afsluiting/`) met `admins.json` en `data/`:

```json
[{"prefix": "a1", "name": "<naam administratie>", "division": <administratienummer>,
  "base_url": "https://start.exactonline.nl"}]
```

`base_url` is het Exact-startdomein van het land van de administratie (bijvoorbeeld
`https://start.exactonline.be`); weglaten geeft het Nederlandse domein. Het wordt alleen
gebruikt voor de deeplinks in het dashboard.

Haal per administratie de bestanden op volgens `references/queries.md` (Q0 eerst, dan
`glaccounts`, `gl_period`, `gl_total`, `lines`, `rev_rel`, `cost_rel`, `recv`, `pay`,
`bankentries`, `journals`, `assets`, `journalstatus`, `pnl`). Schrijf elk resultaat
letterlijk weg; omzetten van kolomnamen is niet nodig. Let op de rijlimiet:
`analyze_data` kapt stil af op `limit`, zie de afspraken bovenaan `queries.md`.

## Stap 2: controles berekenen

```bash
python3 ${CLAUDE_SKILL_DIR}/scripts/analyse.py <werkmap> [--periode JJJJ-MM] [--btw-tijdvak kwartaal|maand]
```

Het script schrijft `<werkmap>/dashboard_data.json` en print per administratie de
status van elke controle. `--periode` alleen als de gebruiker een andere maand dan de
vorige wil; `--btw-tijdvak maand` voor maandaangevers (standaard kwartaal). Voer daarna
de ReportingBalance-verificatie uit (`references/queries.md`, laatste deel).

Bij een kwartaalafsluiting: draai het script voor de laatste maand van het kwartaal en
noem dat de consistentiecontroles over die maand gaan; de balansaansluitingen gelden
voor het einde van het kwartaal.

## Stap 3: checklist in de chat (altijd)

Per administratie, in deze volgorde, zonder emoji:

```
Maandafsluiting <maand jaar>, <naam administratie>
Stand per <datum>. Route: analyse / REST.

Samenvatting: <n> Actie, <n> Aandacht, <n> In orde, <n> niet van toepassing,
<n> niet te controleren.

Actie
- <controle>: <bevinding met bedrag en rekening of relatie>. Voorstel: <wat te doen>.
Aandacht
- ...
In orde
- <controles in één regel>
Niet van toepassing / niet te controleren
- <controle>: <waarom, bijvoorbeeld geen rekening-courantrekeningen of geen analyse>

Handmatig nog na te lopen
- Boekingsvoorstellen en inkoopfacturen die in deze maand thuishoren.
- Banksaldi tegenover de werkelijke bankstand.
- Periode sluiten in Exact (Financieel, Periodes) zodra alles in orde is; een gesloten
  periode kan zo nodig weer worden heropend.

Verificatie: omzet en kosten volgens ReportingBalance <wel/niet> gelijk aan de analyse.
```

Uitgestelde kosten en omzet mogen bewust een saldo hebben bij doorlopende contracten:
noem dat als Aandacht, niet als fout.

Sluit af met één regel: "Wil je dit ook als dashboard met afvinklijst?" (alleen in de
analyseroute; het dashboard bouwt op dezelfde data).

## Stap 4: dashboard (op verzoek)

```bash
python3 ${CLAUDE_SKILL_DIR}/scripts/build_dashboard.py <werkmap>
```

Dit schrijft `<werkmap>/maandafsluiting.html`. Publiceer dat als artifact (titel
"Maandafsluiting", beschrijving: maand en administraties). Bij een volgende maand:
publiceer naar hetzelfde artifact zodat de link gelijk blijft. Het bestand laadt geen
logo of afbeeldingen.

Opbouw per administratie-tab: KPI-tegels (omzet, kosten, resultaat tegenover het
driemaandsgemiddelde en vorig jaar, liquide middelen, tellers per status), een blok
Aandachtspunten met alleen Actie en Aandacht, negen grafieken, en de controles in vier
groepen met per regel een status, één zin toelichting, een afvinkhokje (bewaard in de
browser, per administratie en maand) en Details met de onderbouwing. Grootboekcodes en
relaties linken naar Exact; dat werkt alleen met een actieve Exact-sessie op dezelfde
administratie in dezelfde browser ("Geen toegang" bij een andere administratie is
Exact-gedrag, geen fout).

## Zonder de scripts

Zijn `scripts/` en `assets/` niet beschikbaar, volg dan de REST-route en geef de
checklist in de chat. Bouw het dashboard niet met de hand na.

## Bekende beperkingen

- Bankafschriften in vreemde valuta worden niet in euro vergeleken, alleen gesignaleerd.
- Open posten zijn een momentopname van vandaag, het grootboek staat op het einde van de
  maand.
- De analyse-database kan tot 24 uur achterlopen op Exact.
- De laatste bankstand per dagboek is het afschrift met de hoogste periode en daarbinnen
  het hoogste boekstuknummer. Zijn afschriften niet op volgorde geboekt, dan kan dat een
  ander afschrift zijn dan het laatste in de tijd.
- Periodes zijn `FinancialPeriod`; een vierwekenadministratie (dertien periodes) past
  niet op maanden: meld dat en overleg.
- Spiegelen van rekening-courant gebeurt op naam van de tegenpartij in de omschrijving;
  controleer een gevonden paar altijd zelf.

## Bestanden

| Bestand | Rol |
|---|---|
| `references/controles.md` | Alle controles met logica, drempels en wat zonder analyse kan |
| `references/queries.md` | Letterlijke queries per databestand, verificatie en de vorm van `dashboard_data.json` |
| `references/rest-route.md` | De checklist via `read_operation` en rapportage-endpoints |
| `scripts/analyse.py` | Rekent de controles uit en schrijft `dashboard_data.json` |
| `scripts/build_dashboard.py` | Zet template en data samen tot `maandafsluiting.html` |
| `assets/template.html` | De dashboardtemplate (geen externe bronnen: geen scripts, lettertypen of afbeeldingen) |
