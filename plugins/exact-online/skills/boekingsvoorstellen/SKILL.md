---
name: boekingsvoorstellen
description: >
  Deze skill moet gebruikt worden wanneer de gebruiker openstaande inkoop-boekingsvoorstellen in
  Exact Online wil overzien, controleren en boeken: gescande facturen uit Scan & Herken, Peppol- en
  UBL-e-facturen en facturen uit de Exact-inbox. Per voorstel leest de skill de echte
  factuurinhoud, controleert factuur tegenover receipt, duplicaat, bedrag tegen de herkenning,
  valuta, btw-code en dienstperiode, stelt rekening en kostenplaats voor uit de historie van de
  leverancier en boekt pas na akkoord. Triggers: 'boekingsvoorstellen', 'welke inkoopfacturen staan
  klaar', 'te boeken inkoopfacturen', 'gescande facturen verwerken', 'peppol factuur boeken',
  'inkoopfactuur uitlezen', 'leveranciersfacturen boeken'. Niet voor facturen in de betaalde
  inkoopmodule van AI Connect: zijn er purchase_*-tools beschikbaar en kwam de factuur binnen via
  de inkoopmailbox of een upload daar, dan hebben die tools voorrang.
---

# Inkoop-boekingsvoorstellen verwerken

Verwerkt inkoopfacturen die in Exact Online als boekingsvoorstel klaarstaan: gescand met Scan &
Herken, elektronisch ontvangen via Peppol of UBL, of binnengekomen in de Exact-inbox. Alles loopt
via de MCP-tools `read_operation` en `write_operation`; de skill gebruikt geen browser en heeft
geen analyse-abonnement nodig.

De skill kent geen vaste administratie, geen vast dagboek en geen vaste rekeningen. Wat per
organisatie verschilt komt uit Stap 0 of uit de boekingshistorie van de leverancier. Neem nooit een
rekening, btw-code of kostenplaats over uit een voorbeeld.

## Afbakening met de inkoopmodule

Heeft de organisatie de betaalde inkoopmodule van AI Connect aan, dan staan er tools met de prefix
`purchase_` in de toollijst (zonder module zijn ze er niet). Die module heeft een eigen intake
(de inkoopmailbox en `purchase_manual_upload`), eigen concepten (`purchase_list_pending`) en boekt
zelf. Exact's eigen boekingsvoorstellen leest de module niet.

- Kwam de factuur binnen via de inkoopmodule, gebruik dan de `purchase_*`-tools en niet deze skill.
- Staat de factuur in Exact als boekingsvoorstel (Scan & Herken, Peppol, Exact-inbox), gebruik
  deze skill, ook als de module aan staat.
- Twijfel je, vraag dan waar de factuur binnenkwam voordat je iets boekt. Boek dezelfde factuur
  nooit via beide routes.

## Uitgangspunten

- Begin met `get_started`. Stuur bij elke `read_operation` en `write_operation` de administratie
  expliciet mee in `division`, ook als die eerder al gekozen is.
- Toon eerst het overzicht en boek niets zonder expliciet akkoord. Werk per factuur: uitlezen,
  controleren, voorstel tonen, akkoord, preview, boeken, verifiëren. Nooit de stapel in één keer.
- De factuur zelf is leidend. De XML die Scan & Herken erbij zet is Exact's eigen herkenning en
  geen bron om tegen te controleren.
- Gebruik alleen cijfers uit antwoorden met `success: true`. Bij een mislukte call: zeg wat
  ontbreekt en verzin niets. Controleer het veld `administration` in elk antwoord.
- Na het opzoeken van een relatie kan een volgend antwoord de waarschuwing
  `BREDE_QUERY_GEDETECTEERD` dragen met een voorgestelde relatiefilter, ook bij een query die al
  gericht filtert. Neem die suggestie niet over (hij kan zelfs uit een andere administratie komen);
  stuur desnoods `ignore_context: true` mee.
- Exact geeft niet via de API vrij: zijn eigen voorgestelde tegenrekening, de geblokkeerde e-mails
  in de inbox en het afkeuren van een voorstel. De tegenrekening komt daarom uit de historie van de
  leverancier, en afkeuren doet de gebruiker zelf in Exact (Inkoop > Facturen >
  Boekingsvoorstellen).

## Stap 0: administratie en instellingen

Staat een waarde al in de vraag van de gebruiker, gebruik die. Stel ontbrekende vragen in één keer.

| Instelling | Hoe bepalen |
|---|---|
| `{division}` | `get_started`, en bij meer dan één administratie `list_administrations` of `get_divisions` en de gebruiker laten kiezen. |
| `{inkoopdagboek}` | `read_operation` op service `Financial`, entity `Journals`, filter `Type: 22` (inkoopboek), select `Code,Description,Type,Currency`. Precies één: gebruiken. Meer: vragen welke. |
| `{periode_drempel}` | Bedrag waarboven een dienstperiode altijd wordt onderzocht. Standaard 1000 in de valuta van de administratie; daaronder alleen als de factuur zelf een periode noemt. |

## Stap 1: overzicht van open voorstellen

```json
{
  "service": "Documents", "entity": "Documents", "division": {division},
  "filters": { "ProposedEntryStatus": 20 },
  "orderby": "DocumentDate desc",
  "select": "ID,HID,Account,AccountCode,AccountName,AmountFC,Currency,DocumentDate,Subject"
}
```

`ProposedEntryStatus`: 0 vervallen, 5 afgewezen, 20 open, 50 geboekt. Meer dan 60 voorstellen:
pagineer met de `page_token` uit het antwoord.

Toon per voorstel leverancier, datum, bedrag met valuta en documentnummer (`HID`), plus het totaal
per valuta (tel valuta nooit bij elkaar op). Een voorstel zonder leverancier en met bedrag 0 is nog
niet herkend: toon het apart. Vraag welke voorstellen de gebruiker wil verwerken.

## Stap 2: de echte factuurinhoud lezen

```json
{
  "service": "Documents", "entity": "DocumentAttachments", "division": {division},
  "filters": { "Document": "<ID uit stap 1>" },
  "select": "ID,Document,FileName,FileSize,Attachment"
}
```

`Attachment` moet in `select` staan, anders komt alleen metadata terug. Exact geeft dat veld zelf
leeg terug; de connector haalt het bestand op, levert het bij het antwoord mee en zet op elk record
`_attachment_info` met, als de server links kan maken, een `download_url` die 15 minuten geldig is
(`download_url_expires_at`). Lees de factuur via het meegeleverde bestand of via die link. Staat er
`link_unavailable: true`, dan is er geen link maar meestal wel het meegeleverde bestand; kwam er
ook geen bestand mee, meld dat dan en concludeer niet dat er geen factuur is. Voor meerdere
documenten tegelijk mag `Document` een array zijn; koppel de bijlagen dan op het veld `Document`
terug aan het voorstel, de volgorde in het antwoord zegt niets.

Bij een XML-bijlage (Peppol of UBL) komt er een `_invoice_summary` mee: factuurnummer, factuur- en
vervaldatum, betalingsreferentie, IBAN, betalingsvoorwaarden, valuta, totalen, de leverancier met
btw-nummer, en per regel omschrijving, aantal, stukprijs, bedrag, btw-tarief en `service_period`.
`missing_for_booking` noemt wat er ontbreekt om te kunnen boeken. Een in de XML ingebedde PDF staat
apart in `embedded_files`, met een eigen link.

Er zijn twee soorten XML, en maar één daarvan is een bron. Hoe je ze uit elkaar houdt staat in
`references/controles.md`, sectie "Welke bijlage is leidend". Kort: een XML naast een
`RawResponse.txt`, met één generieke regel en `line_vat_percent` en `due_date` in
`missing_for_booking`, is Scan & Herken; een echte e-factuur draagt de werkelijke regels.

Noteer uit de factuur: documenttype (factuur of receipt), leverancier en btw-nummer,
factuurnummer, factuurdatum, vervaldatum, valuta, subtotaal, btw, totaal, de regels en een
eventuele dienst- of factureringsperiode.

Komt er geen bestand en geen `_invoice_summary` mee, boek dan niet op basis van alleen Stap 1 en
meld dat de factuur niet gelezen kon worden.

## Stap 3: controles

Werk deze controles af in deze volgorde. De beslisregels per controle staan in
`references/controles.md`; lees dat bestand bij de eerste factuur van een run.

1. **Factuur of receipt.** De factuur beslist, niet het mailonderwerp. Een receipt boek je niet.
2. **Bedrag en valuta.** `AmountFC` en `Currency` uit Stap 1 tegen het totaal en de valuta op de
   factuur. Afwijking: melden, niet boeken. Dat de Scan & Herken-XML gelijk is aan het voorstel
   bewijst niets, beide komen uit dezelfde herkenning.
3. **Duplicaat** op factuurnummer:

   ```json
   {
     "service": "Purchaseentry", "entity": "PurchaseEntries", "division": {division},
     "filters": { "YourRef": "<factuurnummer>" },
     "select": "EntryID,EntryNumber,YourRef,AmountDC,EntryDate,Supplier"
   }
   ```

   Bewust zonder filter op leverancier, zodat een duplicaat op een tweede relatiekaart ook opvalt.
   `AmountDC` op de kop is negatief; vergelijk zonder teken. Treffer: melden met boekstuknummer,
   stoppen met deze factuur.
4. **Leverancier en dubbele relatiekaarten.** Vergelijk eerst de leverancier op de factuur (naam,
   btw-nummer, KvK-nummer) met de relatie op het voorstel (`AccountName` uit Stap 1): de herkenning
   koppelt een factuur soms aan een andere kaart dan de naam op de factuur. Zoek dan op de naam van
   de factuur: service `CRM`, entity `Accounts`, filter
   `Name: { "contains": "<kern van de naam>" }`, select
   `ID,Code,Name,IsSupplier,PurchaseVATCode,VATNumber,Country`. Boek op de kaart met de historie.
   `Code`, `Country` en `PurchaseVATCode` komen met spaties opgevuld terug (`"NL "`, `"2  "`): trim
   voor je vergelijkt, maar stuur een btw-code bij het boeken letterlijk terug.
5. **Historie** (rekening, btw-code, kostenplaats, periodepatroon). `PurchaseEntryLines` kent geen
   `Supplier`, dus in twee stappen:

   ```json
   {
     "service": "Purchaseentry", "entity": "PurchaseEntries", "division": {division},
     "filters": { "Supplier": "<crediteur-GUID>" },
     "orderby": "EntryDate desc", "top": 10,
     "select": "EntryID,EntryNumber,EntryDate,DueDate,YourRef,AmountDC,AmountFC,Currency,Journal,Description,PaymentCondition"
   }
   ```

   ```json
   {
     "service": "Purchaseentry", "entity": "PurchaseEntryLines", "division": {division},
     "filters": { "EntryID": ["<entryid-1>", "<entryid-2>"] },
     "select": "EntryID,GLAccount,GLAccountCode,GLAccountDescription,Description,AmountFC,VATCode,VATPercentage,CostCenter,From,To"
   }
   ```

   `VATPercentage` is een fractie (`0.21` is 21%), `From` en `To` zijn ISO-datums, en een regel
   zonder kostenplaats of periode geeft `null`.

   Stel de meest gebruikte rekening, btw-code en kostenplaats voor en noem de onderbouwing ("de
   vorige zes facturen gingen op rekening <code> <omschrijving>, btw-code <code>, kostenplaats
   <code>"). Nieuwe leverancier zonder historie: vraag rekening en kostenplaats, gok niet.
6. **Btw-code tegen het land van de leverancier.** De historie kan een fout herhalen; toets de code
   aan btw-nummer en vestigingsland. Tegenstrijdig: niet zelf kiezen.
7. **Dienstperiode.** Boven `{periode_drempel}` altijd, daaronder als de factuur een periode noemt.
   Bron in vaste volgorde: factuurregel, `service_period` of `cac:InvoicePeriod` in de UBL, kop van
   de factuur, patroon uit de historie. Niet te bepalen bij een abonnement of contract: vragen.

## Stap 4: voorstel tonen en wachten

Geef per factuur: leverancier met relatiecode, factuurnummer, factuurdatum, vervaldatum, totaal met
valuta, btw-behandeling, en per regel grootboekrekening, btw-code, kostenplaats, omschrijving en
eventuele periode met de bron (factuurregel, UBL, kop of historie). Zet daaronder de bevindingen
uit Stap 3. Vraagt de gebruiker wat er op de regels staat, geef dan de regels van de factuur en
niet de generieke regel uit de Scan & Herken-XML. Ga pas door na expliciet akkoord.

## Stap 5: preview en boeken

Roep `write_operation` eerst aan zonder `confirmed`. Je krijgt een preview met
`confirmation_required`, eventuele `missing_fields` en bij grote bedragen een `amount_warning`.
Toon die en controleer `administration`. Pas na akkoord dezelfde call met `confirmed: true`:

```json
{
  "service": "Purchaseentry", "entity": "PurchaseEntries", "operation": "POST",
  "division": {division}, "confirmed": true,
  "data": {
    "Journal": "{inkoopdagboek}", "Supplier": "<crediteur-GUID>",
    "Document": "<ID uit stap 1>",
    "EntryDate": "<factuurdatum>", "DueDate": "<vervaldatum>",
    "YourRef": "<factuurnummer>",
    "PaymentReference": "<betalingsreferentie, indien bekend>",
    "Currency": "<valuta van de factuur>",
    "Description": "<leverancier - factuurnummer>",
    "PurchaseEntryLines": [
      { "GLAccount": "<GUID>", "AmountFC": 0.00, "VATCode": "<code>",
        "CostCenter": "<code, indien vastgesteld>",
        "Description": "<regelomschrijving>", "From": "<start>", "To": "<eind>" }
    ]
  }
}
```

- `AmountFC` op de regel is het regelbedrag exclusief btw.
- `Currency` is de valuta van de factuur, nooit standaard de valuta van de administratie.
- `Document` koppelt de boeking aan het document van het voorstel (zie Stap 6).
- Laat `CostCenter`, `From` en `To` weg als ze niet zijn vastgesteld; geef ze niet leeg of als gok.
- Btw-codes hebben vaak een vaste breedte met spaties (bijvoorbeeld `"2  "`); neem de waarde
  letterlijk over uit de historie of uit `VATCodes` (service `VAT`).
- Zonder `PaymentCondition` vult Exact die vanaf de relatiekaart. Wijkt de vervaldatum op de
  factuur daarvan af, dan wint de meegegeven `DueDate`; meld het als het opvalt.

**Fout of timeout tijdens het boeken.** Geeft de boeking `WRITE_OUTCOME_UNKNOWN`, een timeout of een
verbindingsfout, ga er dan niet van uit dat er niets gebeurde. Doe eerst de duplicaatcheck uit Stap
3 op `YourRef` en herhaal de POST alleen als er niets staat. Zeg de gebruiker wat je controleerde.
Bij `WRITE_POLICY_BLOCKED` of `WRITE_LIMIT_REACHED`: niet opnieuw proberen, de melding met de link
doorgeven.

## Stap 6: verifiëren

Na elke boeking:

```json
{
  "service": "Documents", "entity": "Documents", "division": {division},
  "filters": { "ID": "<document-ID>" },
  "select": "ID,HID,ProposedEntryStatus,FinancialTransactionEntryID"
}
```

Verwacht: `ProposedEntryStatus` 50 en `FinancialTransactionEntryID` gelijk aan de `EntryID` van de
nieuwe boeking. Staat het voorstel nog op 20, meld dat meteen: het blijft dan in Exact openstaan
naast je boeking en wordt een dubbele post als iemand het alsnog verwerkt. Advies in dat geval: het
voorstel in Exact afkeuren en de boeking laten staan. Is er met een periode of kostenplaats
geboekt, lees dan `PurchaseEntryLines` met filter `EntryID` terug en controleer `From`, `To` en
`CostCenter`. Sluit af met Stap 1 om te tonen wat er nog open staat.

## Optioneel: een factuur alsnog aan het document hangen

Heeft de gebruiker de factuur zelf (bijvoorbeeld omdat bij het voorstel alleen een receipt hangt)
en kun je commando's uitvoeren, dan kan de PDF aan het document worden gehangen met
`request_file_upload` (`file_name`, `division`), het curl-commando uit het antwoord, en daarna
`write_operation` op service `Documents`, entity `DocumentAttachments`, met
`data: { Document, FileName, upload_id }` en dezelfde preview-en-akkoordronde. Kun je geen
commando's uitvoeren of geeft de upload een 403, dan kan een klein bestand als base64 in
`data.Attachment`; anders hangt de gebruiker het bestand zelf in Exact.

## Afronding

Per verwerkte factuur: boekstuknummer, bedrag met valuta, rekening, btw-code, kostenplaats,
eventuele periode en het gekoppelde documentnummer. Daarna wat de gebruiker zelf nog moet doen:

- voorstellen die in Exact afgekeurd moeten worden (receipts, duplicaten), elk met reden;
- facturen die niet zijn geboekt, en waarom;
- dubbele relatiekaarten samenvoegen of blokkeren;
- een afwijkende betalingsconditie of btw-code op de relatiekaart aanpassen;
- btw-codes die tegen het land van de leverancier ingaan, voor de accountant.

## Wat deze skill niet doet

- Exact's eigen voorgestelde tegenrekening lezen; die zit niet in de API.
- Een voorstel afkeuren of geblokkeerde e-mails in de Exact-inbox bekijken; dat gebeurt in Exact.
- Automatisch of in bulk boeken; elke boeking vraagt akkoord.
- Zelf een btw-code kiezen bij tegenstrijdige leveranciersgegevens.
- Corrigeren na het boeken; een geboekte inkoopfactuur corrigeer je met een tegenboeking.
- Facturen uit de inkoopmodule van AI Connect verwerken; daarvoor zijn de `purchase_*`-tools.
