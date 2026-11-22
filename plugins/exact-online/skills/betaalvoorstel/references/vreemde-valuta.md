# Vreemde valuta en bankspecifieke eisen

Aanvulling op SKILL.md, voor betalingen die geen SEPA-overboeking zijn: een andere valuta dan de
euro, of een begunstigde zonder IBAN. Geen hoofdroute: de meeste betaalvoorstellen bestaan uit
SEPA-betalingen in euro.

## Openstaande posten in vreemde valuta

`Bulk/Cashflow/Payments` geeft per post `Currency`, `AmountFC` (openstaand bedrag in de
factuurvaluta) en `AmountDC` (in de valuta van de administratie, tegen de boekkoers). Betaal altijd
`AmountFC` in `Currency`; `AmountDC` is alleen voor totalen en sortering. Op `Currency` kan het
endpoint niet filteren: haal alles op en splits zelf op `Currency` tegen de valuta van de
administratie.

Wil de gebruiker weten wat de betaling ongeveer kost in euro, gebruik dan `fx_rates` voor een
actuele koers en zeg erbij dat de bank zijn eigen koers hanteert. Een verschil tussen boekkoers en
betaalkoers wordt een koersverschil bij het afletteren van de betaling, niet in dit voorstel.

## Bankgegevens van de begunstigde

Een internationale overboeking identificeert de bank met een **BIC** of, als die er niet is, met
een lokale **clearingcode** (bijvoorbeeld een Amerikaans ABA routing number van negen cijfers).

1. **Rekening en BIC.** `read_operation` op `CRM/BankAccounts` met het `AccountBankAccountID` uit
   de post (of `Account` voor alle rekeningen van de relatie):

   ```json
   {
     "service": "CRM",
     "entity": "BankAccounts",
     "division": 123456,
     "filters": {"ID": ["{AccountBankAccountID-1}", "{AccountBankAccountID-2}"]},
     "select": "ID,Account,AccountName,IBAN,BankAccount,BICCode,BankName,BankAccountHolderName,Main,Blocked,Modified"
   }
   ```

   Maximaal ongeveer 20 GUID's per aanroep.
2. **Clearingcode.** Het veld `BICCode` in Exact accepteert alleen geldige BIC's (8 of 11 tekens),
   dus een routing number past er niet in. Administraties die met zulke begunstigden werken
   leggen de code vaak elders vast, bijvoorbeeld in een apart, herkenbaar adres van de relatie
   (`CRM/Addresses` met filter `Account`) of in een notitie. Vraag de gebruiker waar die staat;
   raad hem nooit.
3. **Adres.** Voor grensoverschrijdende betalingen is minimaal het land van de begunstigde nodig
   (`Cdtr/PstlAdr/Ctry`), liefst ook straat, postcode en plaats: het hoofdadres van de relatie
   (`CRM/Addresses`, `Main = true`). Bij betaling via een clearingcode ook naam en adres van de bank.

| Situatie | Bank in het bestand |
|----------|---------------------|
| BIC bekend | `CdtrAgt/FinInstnId/BIC` |
| Geen BIC, wel clearingcode | `ClrSysMmbId/MmbId` plus naam en adres van de bank |
| Geen van beide | niet betaalbaar: meld als ontbrekend, neem niet op |

## Bestand: wat het script doet

`scripts/pain001.py` zet betalingen die geen SEPA zijn in een eigen `PmtInf`-blok per valuta, met
de kostenverdeling uit de batch (`SHAR` gedeeld, `DEBT` alles voor de betaler, `CRED` alles voor de
begunstigde), `BtchBookg` standaard `false`, een gestructureerd postadres met `Ctry` als laatste
adresveld, en de BIC of de clearingcode. Het rekeningnummer gaat als `IBAN` of als
`Othr/Id` (lokaal nummer).

## Bekende bankeisen

Banken valideren pain.001 verschillend. Wat in de praktijk vaak misgaat:

- **Adresvolgorde.** Binnen `PstlAdr` is de volgorde vast: `StrtNm, BldgNb, PstCd, TwnNm,
  CtrySubDvsn, Ctry`. Een bank die strikt valideert weigert `Ctry` vooraan of een losse
  `AdrLine` gevolgd door `Ctry` ("The element 'Ctry' is not expected here").
- **Batchboeking bij internationaal.** Sommige banken (waaronder ABN AMRO) accepteren voor
  niet-SEPA-betalingen alleen `BtchBookg=false`. Daarom is dat de standaard voor deze blokken.
- **Velden die worden genegeerd.** `Dbtr/Nm` en `DbtrAcct/Ccy` worden door een aantal banken
  genegeerd (de tenaamstelling hoort bij de rekening); dat geeft een waarschuwing, geen fout.
  Een `ClrSysId/Cd` naast de `MmbId` wordt soms genegeerd; het script laat hem weg.
- **Versie.** Veel Nederlandse banken accepteren `pain.001.001.03` en `pain.001.001.09`. Vraag bij
  twijfel welke versie de bank verwacht en geef die mee in `version`.
- **Validator.** De meeste banken hebben een testomgeving of validator voor betaalbestanden. Raad
  de gebruiker aan een eerste bestand daar te controleren voordat hij het inleest.

## Veldlengtes en tekens

- `EndToEndId`: maximaal 35 tekens, geen spaties; zonder referentie `NOTPROVIDED`.
- `RmtInf/Ustrd`: maximaal 140 tekens. Namen maximaal 70.
- Tekenset: letters zonder accenten, cijfers en `/ - ? : ( ) . , ' +` en spatie. Het script zet
  accenten om (é wordt e) en vervangt `&` door `+`.
- Bedragen met een punt en twee decimalen (`7425.00`).
- `ReqdExctnDt`: `JJJJ-MM-DD`, een werkdag, niet in het verleden.
