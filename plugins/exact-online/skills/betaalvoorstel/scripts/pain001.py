#!/usr/bin/env python3
"""
Bouw een ISO 20022 pain.001 betaalbestand (credit transfer) uit een batch.json.

Gebruik:
    python3 pain001.py batch.json uitvoer.xml

Bank-neutraal. Euro-betalingen naar een IBAN worden SEPA-overboekingen (SvcLvl SEPA,
ChrgBr SLEV). Betalingen in een andere valuta, of zonder IBAN, worden gewone
internationale overboekingen met de kostenverdeling uit de batch (SHAR/DEBT/CRED) en
een BIC of een lokale clearingcode (bijvoorbeeld een US ABA routing number).

Per combinatie van valuta en soort (SEPA of internationaal) komt er een eigen
<PmtInf>-blok met eigen aantal en controletotaal. Het script controleert IBAN's
(mod 97), BIC's, bedragen, veldlengtes en tekens, schrijft het bestand alleen als er
minstens een geldige betaling is, en print een samenvatting met waarschuwingen.

Schema van batch.json:
{
  "version": "03",                       # "03" (pain.001.001.03, standaard) of "09"
  "debtor": {"name": "Voorbeeld B.V.", "iban": "NL..", "bic": "ABCDNL2A"},   # bic optioneel
  "execution_date": "2026-11-27",        # optioneel, standaard eerstvolgende werkdag
  "batch_booking": true,                 # optioneel, SEPA-blokken, standaard true (een afschrijvingsregel)
  "batch_booking_international": false,  # optioneel, niet-SEPA-blokken, standaard false
  "charge_bearer": "SHAR",               # alleen voor niet-SEPA: SHAR | DEBT | CRED
  "message_id_prefix": "BETAAL",         # optioneel
  "payments": [
    {
      "end_to_end_id": "F2026-0142",     # meestal het factuurnummer van de leverancier
      "currency": "EUR",
      "amount": "1210.00",
      "remittance": "Factuur F2026-0142",
      "creditor_name": "Leverancier B.V.",
      "creditor_account": {"iban": "NL..", "other": null},
      "creditor_agent": {"bic": null, "clearing_id": null, "name": null, "address": null},
      "creditor_address": {"street": "", "building": "", "postcode": "", "town": "",
                           "subdivision": "", "country": "NL"}
    }
  ]
}
Per betaling: creditor_account.iban OF .other. Voor niet-SEPA ook creditor_agent.bic
OF .clearing_id. Adresvelden zijn optioneel; voor internationale betalingen is minimaal
het land aan te raden.
"""

import datetime
import json
import re
import sys
import unicodedata
from collections import OrderedDict
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from xml.dom import minidom
from xml.sax.saxutils import escape

ALLOWED = re.compile(r"[^A-Za-z0-9/\-?:().,'+ ]")
BIC_RE = re.compile(r"^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$")
IBAN_RE = re.compile(r"^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$")
SEPA_COUNTRIES = {
    "AT", "BE", "BG", "CH", "CY", "CZ", "DE", "DK", "EE", "ES", "FI", "FR", "GB", "GI",
    "GR", "HR", "HU", "IE", "IS", "IT", "LI", "LT", "LU", "LV", "MC", "MT", "NL", "NO",
    "PL", "PT", "RO", "SE", "SI", "SK", "SM", "VA", "AD", "AL", "MD", "ME", "MK",
}


def clean(text, maxlen):
    """Zet tekst om naar de beperkte SEPA-tekenset en kap af op maxlen."""
    if text is None:
        return ""
    s = str(text).replace("&", "+")
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode("ascii")
    s = ALLOWED.sub(" ", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s[:maxlen]


def iban_ok(iban):
    iban = (iban or "").replace(" ", "").upper()
    if not IBAN_RE.match(iban):
        return False
    rearranged = iban[4:] + iban[:4]
    digits = "".join(str(int(c, 36)) for c in rearranged)
    return int(digits) % 97 == 1


def money(value):
    try:
        d = Decimal(str(value).replace(",", ".")).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    except (InvalidOperation, ValueError):
        return None
    return d


def next_business_day(d):
    d = d + datetime.timedelta(days=1)
    while d.weekday() >= 5:
        d = d + datetime.timedelta(days=1)
    return d


def pstladr(adr):
    """PstlAdr in schemavolgorde: StrtNm, BldgNb, PstCd, TwnNm, CtrySubDvsn, Ctry."""
    if not adr:
        return ""
    order = [("street", "StrtNm", 70), ("building", "BldgNb", 16), ("postcode", "PstCd", 16),
             ("town", "TwnNm", 35), ("subdivision", "CtrySubDvsn", 35)]
    parts = []
    for key, tag, n in order:
        val = clean(adr.get(key), n)
        if val:
            parts.append("<%s>%s</%s>" % (tag, escape(val), tag))
    ctry = (adr.get("country") or "").strip().upper()
    if re.match(r"^[A-Z]{2}$", ctry):
        parts.append("<Ctry>%s</Ctry>" % ctry)
    return "<PstlAdr>" + "".join(parts) + "</PstlAdr>" if parts else ""


def main():
    if len(sys.argv) < 3:
        print("Gebruik: python3 pain001.py batch.json uitvoer.xml")
        sys.exit(2)

    with open(sys.argv[1], encoding="utf-8") as fh:
        cfg = json.load(fh)
    out_path = sys.argv[2]
    warnings = []

    version = str(cfg.get("version", "03"))
    if version not in ("03", "09"):
        warnings.append("Onbekende versie '%s'; pain.001.001.03 gebruikt." % version)
        version = "03"
    bic_tag = "BICFI" if version == "09" else "BIC"

    debtor = cfg.get("debtor") or {}
    debtor_iban = (debtor.get("iban") or "").replace(" ", "").upper()
    if not iban_ok(debtor_iban):
        print("Eigen IBAN ontbreekt of is ongeldig: geen bestand gemaakt.")
        sys.exit(1)
    debtor_bic = (debtor.get("bic") or "").replace(" ", "").upper()
    if debtor_bic and not BIC_RE.match(debtor_bic):
        warnings.append("Eigen BIC '%s' is ongeldig en weggelaten." % debtor_bic)
        debtor_bic = ""
    debtor_name = clean(debtor.get("name"), 70)

    chrg = str(cfg.get("charge_bearer", "SHAR")).upper()
    if chrg not in ("SHAR", "DEBT", "CRED"):
        warnings.append("Onbekende kostencode '%s'; SHAR gebruikt." % chrg)
        chrg = "SHAR"

    today = datetime.date.today()
    exec_date = cfg.get("execution_date") or next_business_day(today).isoformat()
    try:
        ed = datetime.date.fromisoformat(exec_date)
        if ed < today:
            warnings.append("Uitvoerdatum %s ligt in het verleden." % exec_date)
        if ed.weekday() >= 5:
            warnings.append("Uitvoerdatum %s valt in het weekend." % exec_date)
    except ValueError:
        print("Uitvoerdatum '%s' is geen geldige datum (JJJJ-MM-DD)." % exec_date)
        sys.exit(1)

    bb_sepa = cfg.get("batch_booking", True)
    bb_intl = cfg.get("batch_booking_international", False)
    now = datetime.datetime.now().replace(microsecond=0)
    prefix = clean(cfg.get("message_id_prefix", "BETAAL"), 12).replace(" ", "") or "BETAAL"
    msgid = "%s-%s" % (prefix, now.strftime("%Y%m%d%H%M%S"))

    groups = OrderedDict()
    seen_e2e = set()
    for p in cfg.get("payments", []):
        name = clean(p.get("creditor_name"), 70)
        label = name or "(naam ontbreekt)"
        amount = money(p.get("amount"))
        if amount is None or amount <= 0:
            warnings.append("Overgeslagen (bedrag ongeldig of niet positief): %s" % label)
            continue
        if not name:
            warnings.append("Overgeslagen (naam begunstigde ontbreekt).")
            continue
        ccy = (p.get("currency") or "EUR").upper()
        acct = p.get("creditor_account") or {}
        iban = (acct.get("iban") or "").replace(" ", "").upper()
        other = clean(acct.get("other"), 34).replace(" ", "")
        if iban and not iban_ok(iban):
            warnings.append("Overgeslagen (IBAN ongeldig): %s" % label)
            continue
        if not iban and not other:
            warnings.append("Overgeslagen (geen rekeningnummer): %s" % label)
            continue
        agent = p.get("creditor_agent") or {}
        bic = (agent.get("bic") or "").replace(" ", "").upper()
        if bic and not BIC_RE.match(bic):
            warnings.append("BIC '%s' ongeldig, weggelaten: %s" % (bic, label))
            bic = ""
        clearing = clean(agent.get("clearing_id"), 35).replace(" ", "")
        sepa = ccy == "EUR" and bool(iban) and iban[:2] in SEPA_COUNTRIES
        if not sepa and not (bic or clearing):
            warnings.append("Overgeslagen (internationaal zonder BIC of clearingcode): %s" % label)
            continue
        cdtr_adr = p.get("creditor_address") or {}
        if not sepa and not cdtr_adr.get("country"):
            warnings.append("Internationale betaling zonder land van de begunstigde: %s" % label)
        e2e = clean(p.get("end_to_end_id"), 35).replace(" ", "") or "NOTPROVIDED"
        if e2e != "NOTPROVIDED" and e2e in seen_e2e:
            warnings.append("Dubbele referentie %s: controleer of deze factuur twee keer in de batch staat." % e2e)
        seen_e2e.add(e2e)
        p2 = dict(p, _amount=amount, _iban=iban, _other=other, _bic=bic, _clearing=clearing,
                  _e2e=e2e, _name=name, _ccy=ccy)
        groups.setdefault((ccy, sepa), []).append(p2)

    valid = [p for plist in groups.values() for p in plist]
    if not valid:
        print("Geen geldige betalingen om te verwerken.")
        for w in warnings:
            print("  - " + w)
        sys.exit(1)

    total = sum((p["_amount"] for p in valid), Decimal("0.00"))

    def agent_xml(p, sepa):
        if p["_bic"]:
            return "<CdtrAgt><FinInstnId><%s>%s</%s></FinInstnId></CdtrAgt>" % (bic_tag, p["_bic"], bic_tag)
        if sepa:
            return ""
        agent = p.get("creditor_agent") or {}
        inner = "<ClrSysMmbId><MmbId>%s</MmbId></ClrSysMmbId>" % escape(p["_clearing"])
        if agent.get("name"):
            inner += "<Nm>%s</Nm>" % escape(clean(agent["name"], 70))
        inner += pstladr(agent.get("address"))
        return "<CdtrAgt><FinInstnId>%s</FinInstnId></CdtrAgt>" % inner

    def acct_xml(p):
        if p["_iban"]:
            return "<CdtrAcct><Id><IBAN>%s</IBAN></Id></CdtrAcct>" % p["_iban"]
        return "<CdtrAcct><Id><Othr><Id>%s</Id></Othr></Id></CdtrAcct>" % escape(p["_other"])

    lines = []
    a = lines.append
    a('<?xml version="1.0" encoding="UTF-8"?>')
    a('<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pain.001.001.%s" '
      'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' % version)
    a("  <CstmrCdtTrfInitn>")
    a("    <GrpHdr>")
    a("      <MsgId>%s</MsgId>" % msgid)
    a("      <CreDtTm>%s</CreDtTm>" % now.isoformat())
    a("      <NbOfTxs>%d</NbOfTxs>" % len(valid))
    a("      <CtrlSum>%s</CtrlSum>" % total)
    a("      <InitgPty><Nm>%s</Nm></InitgPty>" % escape(debtor_name))
    a("    </GrpHdr>")

    for (ccy, sepa), plist in groups.items():
        cs = sum((p["_amount"] for p in plist), Decimal("0.00"))
        a("    <PmtInf>")
        a("      <PmtInfId>%s-%s-%s</PmtInfId>" % (msgid, ccy, "S" if sepa else "X"))
        a("      <PmtMtd>TRF</PmtMtd>")
        bb = bb_sepa if sepa else bb_intl
        if bb is not None:
            a("      <BtchBookg>%s</BtchBookg>" % ("true" if bb else "false"))
        a("      <NbOfTxs>%d</NbOfTxs>" % len(plist))
        a("      <CtrlSum>%s</CtrlSum>" % cs)
        if sepa:
            a("      <PmtTpInf><SvcLvl><Cd>SEPA</Cd></SvcLvl></PmtTpInf>")
        if version == "09":
            a("      <ReqdExctnDt><Dt>%s</Dt></ReqdExctnDt>" % exec_date)
        else:
            a("      <ReqdExctnDt>%s</ReqdExctnDt>" % exec_date)
        a("      <Dbtr><Nm>%s</Nm></Dbtr>" % escape(debtor_name))
        a("      <DbtrAcct><Id><IBAN>%s</IBAN></Id></DbtrAcct>" % debtor_iban)
        if debtor_bic:
            a("      <DbtrAgt><FinInstnId><%s>%s</%s></FinInstnId></DbtrAgt>" % (bic_tag, debtor_bic, bic_tag))
        else:
            a("      <DbtrAgt><FinInstnId><Othr><Id>NOTPROVIDED</Id></Othr></FinInstnId></DbtrAgt>")
        a("      <ChrgBr>%s</ChrgBr>" % ("SLEV" if sepa else chrg))
        for p in plist:
            a("      <CdtTrfTxInf>")
            a("        <PmtId><EndToEndId>%s</EndToEndId></PmtId>" % escape(p["_e2e"]))
            a('        <Amt><InstdAmt Ccy="%s">%s</InstdAmt></Amt>' % (ccy, p["_amount"]))
            agent = agent_xml(p, sepa)
            if agent:
                a("        " + agent)
            a("        <Cdtr><Nm>%s</Nm>%s</Cdtr>" % (escape(p["_name"]), pstladr(p.get("creditor_address"))))
            a("        " + acct_xml(p))
            rmt = clean(p.get("remittance"), 140)
            if rmt:
                a("        <RmtInf><Ustrd>%s</Ustrd></RmtInf>" % escape(rmt))
            a("      </CdtTrfTxInf>")
        a("    </PmtInf>")

    a("  </CstmrCdtTrfInitn>")
    a("</Document>")
    xml = "\n".join(lines) + "\n"

    minidom.parseString(xml.encode("utf-8"))  # faalt luid bij niet-well-formed XML

    with open(out_path, "w", encoding="utf-8") as fh:
        fh.write(xml)

    print("pain.001.001.%s geschreven naar: %s" % (version, out_path))
    print("Bericht-ID: %s | uitvoerdatum: %s" % (msgid, exec_date))
    print("Betalingen: %d" % len(valid))
    for (ccy, sepa), plist in groups.items():
        cs = sum((p["_amount"] for p in plist), Decimal("0.00"))
        print("  %s %s: %d betaling(en), totaal %s" % (ccy, "SEPA" if sepa else "internationaal", len(plist), cs))
    if warnings:
        print("\nWaarschuwingen:")
        for w in warnings:
            print("  - " + w)


if __name__ == "__main__":
    main()
