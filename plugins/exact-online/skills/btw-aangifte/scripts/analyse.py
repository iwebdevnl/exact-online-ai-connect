#!/usr/bin/env python3
"""BTW-aangiftecontrole voor Exact Online: berekent per tijdvak de aangifte-opbouw en de controles.

Gebruik: python3 analyse.py <werkmap> [--tijdvak 2026Q3 | 2026M9] [--aantal 4] [--peildatum JJJJ-MM-DD]

Leest <werkmap>/admins.json en <werkmap>/data/<prefix>_*.json (JSON Lines, snake_case zoals de
analyze_data-export ze teruggeeft) en schrijft <werkmap>/dashboard_data.json.
Een bron in delen heet <prefix>_<naam>-1.json, <prefix>_<naam>-2.json, ...; de delen worden samengevoegd
en op id ontdubbeld. Een deel met precies 10.000 rijen is afgekapt en wordt geweigerd. lines, glaccounts
en vatcodes zijn verplicht; accounts en gl_total mogen ontbreken, maar de controles die erop steunen
melden dan "niet beoordeeld" in plaats van een uitkomst.
Zonder --tijdvak is het tijdvak het laatste afgesloten kwartaal vóór vandaag. --aantal bepaalt hoeveel
tijdvakken (het gekozen plus de voorgaande) worden berekend; het dashboard krijgt een tijdvakkiezer.

Alle classificaties lopen op rekeningtype (GLAccount.Type 24 = BTW), op eigenschappen van de btw-code
(percentage, EU-listing, verlegd, trefwoorden in de omschrijving) en op relatiegegevens (land,
btw-nummer); nooit op vaste grootboeknummers of btw-codenummers. Een optioneel
<werkmap>/vatmap.json {"<code>": {"rubriek_verkoop": "3b", "rubriek_inkoop": "4b", "dienst": true}}
overschrijft de afgeleide rubriek per code.
"""
import json, os, re, sys, glob, calendar
from collections import defaultdict
from datetime import date, datetime, timedelta

EU = {"AT","BE","BG","HR","CY","CZ","DK","EE","FI","FR","DE","GR","EL","HU","IE","IT","LV","LT","LU","MT","NL","PL","PT","RO","SK","SI","ES","SE"}
VAT_RE = {
 "NL": r"^NL\d{9}B\d{2}$", "BE": r"^BE[01]\d{9}$", "DE": r"^DE\d{9}$", "FR": r"^FR[A-Z0-9]{2}\d{9}$",
 "IE": r"^IE(\d{7}[A-Z]{1,2}|\d[A-Z+*]\d{5}[A-Z])$", "IT": r"^IT\d{11}$", "ES": r"^ES[A-Z0-9]\d{7}[A-Z0-9]$",
 "LU": r"^LU\d{8}$", "AT": r"^ATU\d{8}$", "DK": r"^DK\d{8}$", "SE": r"^SE\d{12}$", "FI": r"^FI\d{8}$",
 "PL": r"^PL\d{10}$", "PT": r"^PT\d{9}$", "CZ": r"^CZ\d{8,10}$", "HU": r"^HU\d{8}$", "RO": r"^RO\d{2,10}$",
 "SK": r"^SK\d{10}$", "SI": r"^SI\d{8}$", "BG": r"^BG\d{9,10}$", "HR": r"^HR\d{11}$", "EE": r"^EE\d{9}$",
 "LV": r"^LV\d{11}$", "LT": r"^LT(\d{9}|\d{12})$", "GR": r"^EL\d{9}$", "EL": r"^EL\d{9}$", "CY": r"^CY\d{8}[A-Z]$", "MT": r"^MT\d{8}$",
}
MONTHS = ['jan','feb','mrt','apr','mei','jun','jul','aug','sep','okt','nov','dec']
MONTHS_FULL = ['januari','februari','maart','april','mei','juni','juli','augustus','september','oktober','november','december']
RUBRIEKEN = [
 ("1a","Leveringen/diensten belast met hoog tarief", True),
 ("1b","Leveringen/diensten belast met laag tarief", True),
 ("1c","Leveringen/diensten belast met overige tarieven, behalve 0%", True),
 ("1d","Privégebruik", True),
 ("1e","Leveringen/diensten belast met 0% of niet bij u belast", False),
 ("2a","Leveringen/diensten waarbij de omzetbelasting naar u is verlegd", True),
 ("3a","Leveringen naar landen buiten de EU (uitvoer)", False),
 ("3b","Leveringen naar of diensten in landen binnen de EU", False),
 ("3c","Installatie/afstandsverkopen binnen de EU", False),
 ("4a","Leveringen/diensten uit landen buiten de EU", True),
 ("4b","Leveringen/diensten uit landen binnen de EU", True),
 ("5a","Verschuldigde omzetbelasting (rubrieken 1a t/m 4b)", True),
 ("5b","Voorbelasting", True),
 ("5c","Subtotaal (rubriek 5a min 5b)", True),
]
SALES_TYPES = {"V","A","X","Z"}      # V/X grondslag verkoop (X = creditnota), A/Z btw verkoop
PURCH_TYPES = {"I","O","P"}          # I grondslag inkoop, O voorbelasting, P verlegde btw (af te dragen)
BASE_TYPES = {"V","X","I"}
VAT_TYPES = {"A","Z","O","P"}
# trefwoorden voor een signaal, geen oordeel: "koffie" en "drank" staan er bewust niet in (kantoorkoffie en
# handelsvoorraad zijn gewoon aftrekbaar); kantineverstrekkingen vallen onder het BUA, niet onder horeca
HORECA = ("horeca","restaurant","lunch","diner","eten en drinken","eten & drinken","catering","borrel","cafe","café")
REPRESENTATIE = ("representatie","relatiegeschenk","relatie geschenk","kerstpakket","personeelsfeest","personeelsuitje","kantine","cadeau")
ROW_LIMIT = 10000   # analyze_data levert nooit meer rijen per aanroep, ook niet als export
TODAY = date.today()
BRON_LABEL = {"accounts": "relaties", "gl_total": "grootboeksaldi", "vies": "VIES-uitkomsten", "division": "administratiegegevens"}
NIET_HORECA = ("hotel","overnacht","verblijf")


def fnum(v):
    if v is None or v == "": return 0.0
    try: return float(v)
    except Exception: return 0.0

def fint(v):
    try: return int(float(v))
    except Exception: return 0

def _parse(path):
    """JSON Lines (export), een JSON-array, of een bewaard inline-antwoord met results.rows."""
    txt = open(path, encoding="utf-8").read().strip()
    if not txt: return []
    if txt[0] == "[": return json.loads(txt)
    try:
        obj = json.loads(txt)
    except json.JSONDecodeError:
        return [json.loads(l) for l in txt.splitlines() if l.strip()]
    if isinstance(obj.get("results"), dict) and isinstance(obj["results"].get("rows"), list): return obj["results"]["rows"]
    return [obj]

def load(datadir, prefix, name):
    """Alle delen van een bron; None als de bron niet is opgehaald (iets anders dan een leeg bestand)."""
    paths = sorted(set(glob.glob(os.path.join(datadir, f"{prefix}_{name}.json")) + glob.glob(os.path.join(datadir, f"{prefix}_{name}-*.json"))))
    if not paths: return None
    out = []; seen = set()
    for path in paths:
        rows = _parse(path)
        if len(rows) >= ROW_LIMIT:
            sys.exit(f"FOUT: {os.path.basename(path)} bevat {len(rows)} rijen. Dat is de bovengrens per aanroep: het bestand is "
                     f"afgekapt en de uitkomst zou te laag zijn. Splits de query (per boekjaar of per periode) en bewaar de delen "
                     f"als {prefix}_{name}-1.json, {prefix}_{name}-2.json, ...")
        for r in rows:
            k = r.get("id") if isinstance(r, dict) else None
            if k is not None:
                if k in seen: continue
                seen.add(k)
            out.append(r)
    return out

def r2(v):
    v = round((v or 0.0) + 0.0, 2)
    return 0.0 if abs(v) < 0.005 else v
def s(v): return (v or "").strip()


# ------------------------------------------------------------------ tijdvakken
def last_closed_quarter(today):
    q = (today.month - 1) // 3  # 0..3 huidig kwartaal
    if q == 0: return today.year - 1, 4
    return today.year, q

def make_tijdvak(year, nr, mode):
    if mode == "Q":
        periods = [3 * (nr - 1) + 1, 3 * (nr - 1) + 2, 3 * nr]
        label = f"Q{nr} {year}"; key = f"{year}Q{nr}"
    else:
        periods = [nr]; label = f"{MONTHS_FULL[nr-1]} {year}"; key = f"{year}M{nr}"
    start = date(year, periods[0], 1)
    end = date(year, periods[-1], calendar.monthrange(year, periods[-1])[1])
    dl_month = end.month + 1 if end.month < 12 else 1
    dl_year = end.year if end.month < 12 else end.year + 1
    deadline = date(dl_year, dl_month, calendar.monthrange(dl_year, dl_month)[1])
    return {"key": key, "label": label, "year": year, "nr": nr, "mode": mode, "periods": periods,
            "start": start.isoformat(), "end": end.isoformat(), "deadline": deadline.isoformat(),
            "months": [MONTHS[p-1] for p in periods]}

def prev_tijdvak(tv):
    if tv["mode"] == "Q":
        return make_tijdvak(tv["year"] - 1, 4, "Q") if tv["nr"] == 1 else make_tijdvak(tv["year"], tv["nr"] - 1, "Q")
    return make_tijdvak(tv["year"] - 1, 12, "M") if tv["nr"] == 1 else make_tijdvak(tv["year"], tv["nr"] - 1, "M")

def ym(year, period): return year * 100 + period


# ------------------------------------------------------------------ btw-code → rubriek
def classify_code(c, override):
    d = s(c.get("description")).lower()
    pct = fnum(c.get("percentage"))
    if pct > 1: pct = pct / 100.0
    listing = s(c.get("eu_sales_listing")).upper() == "L"
    charged = bool(c.get("charged"))
    typ = s(c.get("type")).upper()
    oss = bool(s(c.get("oss_country")))
    dienst = any(k in d for k in ("dienst", "service"))
    # verkoop
    if typ == "N" or "geen btw" in d or "buiten de aangifte" in d or "niet belast" in d:
        sales = None
    elif "priv" in d: sales = "1d"
    # 3c vóór 3b: "installatie/afstandsverkopen binnen de EU" bevat ook "binnen de eu"
    elif oss or "installatie" in d or "afstandsverk" in d or "televerkoop" in d or re.search(r"\boss\b", d): sales = "3c"
    elif listing or "binnen de eu" in d or "binnen eu" in d or "intracommunautair" in d or re.search(r"(^|[^a-z])ic(p|l|-)", d): sales = "3b"
    elif "buiten de eu" in d or "buiten eu" in d or "export" in d or "uitvoer" in d: sales = "3a"
    elif charged or "verlegd" in d: sales = "1e"
    elif pct >= 0.15: sales = "1a"
    elif 0 < pct <= 0.10: sales = "1b"
    elif pct > 0: sales = "1c"
    else: sales = "1e"
    # inkoop
    if typ == "N" or "geen btw" in d:
        purch = None
    elif charged or "verlegd" in d:
        if ("binnen de eu" in d or "binnen eu" in d or "intracommunautair" in d or ("verwerving" in d and "buiten" not in d)): purch = "4b"
        elif "buiten" in d or "invoer" in d or "import" in d: purch = "4a"
        else: purch = "2a"
    else:
        purch = "5b"
    o = override.get(s(c.get("code")), {})
    return {"code": s(c.get("code")), "desc": s(c.get("description")), "pct": pct, "charged": charged, "listing": listing,
            "rubriek_verkoop": o.get("rubriek_verkoop", sales), "rubriek_inkoop": o.get("rubriek_inkoop", purch),
            "dienst": o.get("dienst", dienst), "gl_pay": s(c.get("gl_to_pay_code")), "gl_claim": s(c.get("gl_to_claim_code"))}


# ------------------------------------------------------------------ hoofdanalyse per administratie
class Admin:
    def __init__(self, werkmap, spec, override):
        self.spec = spec; p = spec["prefix"]; d = os.path.join(werkmap, "data")
        self.missing = []; self.sources = {}
        def rd(n, required=False):
            rows = load(d, p, n)
            self.sources[n] = None if rows is None else len(rows)
            if rows is None:
                if required: sys.exit(f"FOUT: {p}_{n}.json ontbreekt in {d}. Zonder deze bron is er geen aangifte-opbouw te maken.")
                self.missing.append(n); return []
            return rows
        self.lines_raw = rd("lines", True)
        self.gl = {s(g.get("code")): g for g in rd("glaccounts", True)}
        self.gl_by_id = {g.get("id"): g for g in self.gl.values()}
        self.codes = {}
        for c in rd("vatcodes", True):
            cc = classify_code(c, override); self.codes[cc["code"]] = cc
        self.accounts = {a.get("id"): a for a in rd("accounts")}
        self.vies = {s(v.get("vat_number")).replace(" ", "").upper(): v for v in rd("vies")}
        self.vies_file = "vies" not in self.missing
        self.gl_total = {s(g.get("gl_account_code")): fnum(g.get("amt")) for g in rd("gl_total")}
        self.has_gl_total = "gl_total" not in self.missing
        dv = os.path.join(d, f"{p}_division.json")
        self.division = json.load(open(dv, encoding="utf-8")) if os.path.exists(dv) else {}
        if isinstance(self.division, list): self.division = self.division[0] if self.division else {}
        self.lines = [self._norm(l) for l in self.lines_raw]
        self.lines = [l for l in self.lines if l["year"]]
        self.by_entry = defaultdict(list)
        for l in self.lines: self.by_entry[l["entry"]].append(l)

    def _norm(self, l):
        g = self.gl.get(s(l.get("gl_account_code")), {})
        acc = self.accounts.get(l.get("account"), {})
        code = s(l.get("vat_code"))
        pct = fnum(l.get("vat_percentage"))
        if pct > 1: pct /= 100.0
        created = s(l.get("created"))[:10]
        return {
            "id": l.get("id"), "entry": l.get("entry_id") or f"{l.get('journal_code')}-{l.get('entry_number')}",
            "entry_nr": l.get("entry_number"), "date": s(l.get("date"))[:10], "created": created,
            "year": fint(l.get("financial_year")), "period": fint(l.get("financial_period")),
            "gl_code": s(l.get("gl_account_code")), "gl_desc": s(l.get("gl_account_description")) or s(g.get("description")),
            "gl_id": l.get("gl_account") or g.get("id"), "gl_type": fint(g.get("type")), "gl_bal": s(g.get("balance_type")),
            "amt": fnum(l.get("amount_dc")), "base": fnum(l.get("amount_vat_base_fc")), "vatamt": fnum(l.get("amount_vat_fc")),
            "code": code, "vt": s(l.get("vat_type")).upper(), "pct": pct,
            "desc": s(l.get("description")), "acc": l.get("account"), "acc_name": s(l.get("account_name")) or s(acc.get("name")),
            "acc_country": s(acc.get("country")).upper(), "acc_vat": s(acc.get("vat_number")).replace(" ", "").upper(),
            "journal": s(l.get("journal_code")), "journal_desc": s(l.get("journal_description")),
            "type": fint(l.get("type")), "invoice": l.get("invoice_number"),
        }

    # ---- hulpfuncties
    def is_btw_gl(self, code):
        g = self.gl.get(code)
        if not g: return False
        d = s(g.get("description")).lower()
        # hele woorden: "vat" zit ook in "private", en een tussenrekening hoort er alleen bij als hij zo heet
        return fint(g.get("type")) == 24 or (s(g.get("balance_type")) == "B" and bool(re.search(r"\bbtw\b|\bvat\b|omzetbelasting", d)))

    def glref(self, code, tv):
        g = self.gl.get(code, {})
        return {"code": code, "desc": s(g.get("description")) or code, "id": g.get("id"), "pfrom": tv["periods"][0], "pto": tv["periods"][-1], "year": tv["year"]}

    def relref(self, l):
        return {"id": l["acc"], "name": l["acc_name"] or "-", "country": l["acc_country"], "vat": l["acc_vat"]}

    def in_tv(self, l, tv):
        return l["year"] == tv["year"] and l["period"] in tv["periods"]

    def code_info(self, l):
        c = self.codes.get(l["code"])
        if c: return c
        if not l["code"]: return None
        # onbekende code: afleiden uit regel
        return {"code": l["code"], "desc": l["code"], "pct": l["pct"], "charged": l["vt"] == "P", "listing": False,
                "rubriek_verkoop": "1a" if l["pct"] >= 0.15 else ("1b" if l["pct"] > 0 else "1e"), "rubriek_inkoop": "5b", "dienst": False}

    def rubriek(self, l):
        c = self.code_info(l)
        if not c: return None
        if l["vt"] in SALES_TYPES: return c["rubriek_verkoop"]
        if l["vt"] in PURCH_TYPES:
            if l["vt"] == "O": return "5b"
            return c["rubriek_inkoop"]
        return None

    # ---- aangifte-opbouw
    def opbouw(self, tv, created_before=None):
        """Aangifte-opbouw; met created_before (ISO-datum) alleen regels die vóór die datum zijn ingevoerd:
        de positie zoals die op de aangiftedatum bekend was."""
        R = {k: {"grondslag": 0.0, "btw": 0.0, "n": 0} for k, _, _ in RUBRIEKEN}
        R["5b_grondslag"] = 0.0
        unmapped = []
        per_month = {p: {"5a": 0.0, "5b": 0.0, "omzet": 0.0} for p in tv["periods"]}
        for l in self.lines:
            if not self.in_tv(l, tv) or l["vt"] not in SALES_TYPES | PURCH_TYPES: continue
            if created_before and l["created"] and l["created"] > created_before: continue
            rb = self.rubriek(l)
            if rb is None:
                if l["code"] and l["vt"] in VAT_TYPES and abs(l["amt"]) > 0.005: unmapped.append(l)
                continue
            if l["vt"] in ("V", "X"):
                R[rb]["grondslag"] += -l["amt"]; R[rb]["n"] += 1; per_month[l["period"]]["omzet"] += -l["amt"]
            elif l["vt"] in ("A", "Z"):
                R[rb]["btw"] += -l["amt"]; per_month[l["period"]]["5a"] += -l["amt"]
            elif l["vt"] == "I":
                if rb == "5b": R["5b_grondslag"] += l["amt"]
                else: R[rb]["grondslag"] += l["amt"]; R[rb]["n"] += 1
            elif l["vt"] == "O":
                R["5b"]["btw"] += l["amt"]; R["5b"]["n"] += 1; per_month[l["period"]]["5b"] += l["amt"]
            elif l["vt"] == "P":
                R[rb]["btw"] += -l["amt"]; per_month[l["period"]]["5a"] += -l["amt"]
        R["5a"]["btw"] = sum(R[k]["btw"] for k in ("1a","1b","1c","1d","2a","4a","4b"))
        R["5c"]["btw"] = R["5a"]["btw"] - R["5b"]["btw"]
        return R, unmapped, per_month

    # ---- controles
    def analyse(self, tv, all_tvs):
        R, unmapped, per_month = self.opbouw(tv)
        checks = []
        div = self.spec["division"]
        lines_tv = [l for l in self.lines if self.in_tv(l, tv)]
        vat_lines_tv = [l for l in lines_tv if l["vt"] in SALES_TYPES | PURCH_TYPES]

        # 1. rubrieken ---------------------------------------------------------------------------
        rows = []
        for k, lab, has_vat in RUBRIEKEN:
            rows.append({"rubriek": k, "label": lab, "grondslag": r2(R[k]["grondslag"]) if k not in ("5a","5b","5c") else None,
                         "btw": r2(R[k]["btw"]) if has_vat else None, "n": R[k]["n"]})
        st = "warn" if unmapped else "ok"
        detail = (f"Verschuldigd {eur(R['5a']['btw'])}, voorbelasting {eur(R['5b']['btw'])}, saldo {eur(R['5c']['btw'])} "
                  + ("te betalen" if R["5c"]["btw"] >= 0 else "terug te vragen") + f". Opgebouwd uit {len(vat_lines_tv)} boekingsregels met een btw-code.")
        if unmapped: detail += f" {len(unmapped)} btw-regels hebben een code die niet aan een rubriek is toe te wijzen."
        checks.append({"id": "rubrieken", "cat": "aangifte", "status": st, "title": "Aangifte-opbouw per rubriek", "detail": detail,
                       "rows": rows, "unmapped": [self._row(l, tv) for l in unmapped[:50]],
                       "per_month": [{"m": MONTHS[p-1], **{k: r2(v) for k, v in per_month[p].items()}} for p in tv["periods"]],
                       "grondslag_5b": r2(R["5b_grondslag"]),
                       "advice": "Controleer de btw-codes zonder rubriek en leg ze vast in vatmap.json of in de code-instellingen van Exact." if unmapped else "Vergelijk deze opbouw met het BTW-aangifteoverzicht in Exact Online voordat de aangifte wordt ingediend."})

        # 2. rondrekening -------------------------------------------------------------------------
        agg = defaultdict(lambda: {"base": 0.0, "vat": 0.0, "n": 0, "pct": None})
        odd = []
        for e, ls in self.by_entry.items():
            if not any(self.in_tv(l, tv) for l in ls): continue
            per_code = defaultdict(lambda: {"base": 0.0, "vat_a": 0.0, "vat_o": 0.0, "vat_p": 0.0, "pct": 0.0, "side": None, "ls": []})
            for l in ls:
                if not self.in_tv(l, tv) or l["vt"] not in SALES_TYPES | PURCH_TYPES: continue
                c = self.code_info(l)
                if not c: continue
                pc = per_code[l["code"]]; pc["pct"] = c["pct"]; pc["ls"].append(l)
                if l["vt"] in ("V", "X"): pc["base"] += -l["amt"]; pc["side"] = "verkoop"
                elif l["vt"] == "I": pc["base"] += l["amt"]; pc["side"] = "inkoop"
                elif l["vt"] in ("A", "Z"): pc["vat_a"] += -l["amt"]
                elif l["vt"] == "O": pc["vat_o"] += l["amt"]
                elif l["vt"] == "P": pc["vat_p"] += -l["amt"]
            for code, pc in per_code.items():
                c = self.codes.get(code) or self.code_info(pc["ls"][0])
                if pc["side"] == "verkoop": rb = c["rubriek_verkoop"]
                else: rb = c["rubriek_inkoop"]
                if rb is None: continue
                exp = pc["base"] * pc["pct"]
                checks_ = []
                if pc["side"] == "verkoop" and rb in ("1a","1b","1c","1d"): checks_.append(("btw", pc["vat_a"], rb))
                if pc["side"] == "inkoop" and rb == "5b" and pc["pct"] > 0: checks_.append(("voorbelasting", pc["vat_o"], "5b"))
                if pc["side"] == "inkoop" and rb in ("2a","4a","4b"):
                    checks_.append(("verlegd af te dragen", pc["vat_p"], rb)); checks_.append(("voorbelasting verlegd", pc["vat_o"], rb + "·5b"))
                for what, got, key in checks_:
                    a = agg[(key, pc["pct"])]; a["base"] += pc["base"]; a["vat"] += got; a["n"] += 1; a["pct"] = pc["pct"]
                    tol = 0.05 + 0.005 * len(pc["ls"])
                    if abs(got - exp) > tol:
                        l0 = pc["ls"][0]
                        odd.append({"date": l0["date"], "entry": l0["entry_nr"], "journal": l0["journal"], "relation": self.relref(l0), "code": code, "code_desc": c["desc"], "rubriek": key,
                                    "what": what, "base": r2(pc["base"]), "pct": pc["pct"], "expected": r2(exp), "booked": r2(got), "diff": r2(got - exp), "desc": l0["desc"],
                                    "gl": self.glref(next((l["gl_code"] for l in pc["ls"] if l["vt"] in VAT_TYPES), l0["gl_code"]), tv)})
        rows = []
        tot_diff = 0.0
        order = ["1a","1b","1c","1d","2a","2a·5b","4a","4a·5b","4b","4b·5b","5b"]
        for (key, pct_) in sorted(agg.keys(), key=lambda k: (order.index(k[0]) if k[0] in order else 99, -(k[1] or 0))):
            a = agg[(key, pct_)]; exp = a["base"] * (a["pct"] or 0); diff = a["vat"] - exp; tot_diff += abs(diff)
            tol = 1.0 + 0.02 * a["n"]
            st_ = "ok" if abs(diff) <= tol else ("err" if abs(diff) >= 250 or (exp and abs(diff) / abs(exp) > 0.01) else "warn")
            rows.append({"rubriek": key, "pct": a["pct"], "base": r2(a["base"]), "expected": r2(exp), "booked": r2(a["vat"]), "diff": r2(diff), "n": a["n"], "status": st_})
        odd.sort(key=lambda o: -abs(o["diff"]))
        st = "ok"
        if any(r["status"] == "err" for r in rows): st = "err"
        elif any(r["status"] == "warn" for r in rows) or odd: st = "warn"
        if not rows: st = "na"
        detail = ("Geen btw-regels in dit tijdvak." if not rows else
                  f"Grondslag × tarief tegenover de geboekte btw per rubriek: verschil samen {eur(tot_diff)} over {sum(r['n'] for r in rows)} boekstuk-coderegels; {len(odd)} boekstukken wijken meer dan de afrondingstolerantie af.")
        checks.append({"id": "rondrekening", "cat": "aangifte", "status": st, "title": "BTW-rondrekening (grondslag × tarief)", "detail": detail, "rows": rows, "odd": odd[:80], "tot_diff": r2(tot_diff), "n_odd": len(odd),
                       "advice": {"err": "Open de afwijkende boekstukken: meestal is de btw handmatig overschreven of staat een regel op een verkeerde btw-code. Corrigeer vóór de aangifte.",
                                  "warn": "Beoordeel de afwijkende boekstukken; kleine verschillen zijn afronding per regel, grotere wijzen op een handmatig aangepast btw-bedrag.", "ok": "", "na": ""}[st]})

        # 3. aansluiting grootboek ----------------------------------------------------------------
        btw_gls = sorted([c for c in self.gl if self.is_btw_gl(c)])
        rows = []; unexplained = []
        for code in btw_gls:
            ls = [l for l in lines_tv if l["gl_code"] == code]
            se = self.saldo_end(code, tv)
            if not ls and (se is None or abs(se) < 0.005): continue
            mut_total = sum(l["amt"] for l in ls)
            mut_vat = sum(l["amt"] for l in ls if l["vt"] in VAT_TYPES)
            mut_50 = sum(l["amt"] for l in ls if l["type"] == 50)
            mut_bank = sum(l["amt"] for l in ls if l["type"] == 40 and l["vt"] not in VAT_TYPES)
            other = [l for l in ls if l["vt"] not in VAT_TYPES and l["type"] not in (40, 50)]
            mut_other = sum(l["amt"] for l in other)
            unexplained += other
            st_ = "ok" if abs(mut_other) < 1 else ("err" if abs(mut_other) >= 1000 else "warn")
            rows.append({"gl": self.glref(code, tv), "mut_total": r2(mut_total), "mut_vat": r2(mut_vat), "mut_50": r2(mut_50), "mut_bank": r2(mut_bank), "mut_other": r2(mut_other),
                         "saldo_end": None if se is None else r2(se), "status": st_})
        tot_other = sum(r["mut_other"] for r in rows)
        st = "na" if not rows else ("err" if any(r["status"] == "err" for r in rows) else ("warn" if any(r["status"] == "warn" for r in rows) else "ok"))
        detail = ("Geen btw-rekeningen met mutaties of saldo." if not rows else
                  f"{len(rows)} btw-rekeningen; {eur(abs(tot_other))} aan mutaties zonder btw-code uit memoriaal of andere dagboeken ({len(unexplained)} regels). Die bedragen staan wel in het grootboek maar niet in de aangifte-opbouw.")
        checks.append({"id": "aansluiting", "cat": "aangifte", "status": st, "title": "Aansluiting btw-rekeningen op de aangifte", "detail": detail, "rows": rows,
                       "unexplained": [self._row(l, tv) for l in sorted(unexplained, key=lambda l: -abs(l["amt"]))[:60]], "tot_other": r2(tot_other),
                       "advice": {"err": "Memoriaalboekingen rechtstreeks op een btw-rekening komen niet in de aangifte terecht. Boek ze via een btw-code of neem ze bewust als correctie mee in de aangifte.",
                                  "warn": "Beoordeel de memoriaalregels op de btw-rekeningen; neem bewuste correcties handmatig in de aangifte op.", "ok": "", "na": ""}[st]})

        # 4. saldi en oude tijdvakken --------------------------------------------------------------
        rows = []; start_net = 0.0; end_net = 0.0; q_mut = 0.0
        for code in (btw_gls if self.has_gl_total else []):
            end_s = self.saldo_end(code, tv)
            mut = sum(l["amt"] for l in lines_tv if l["gl_code"] == code)
            start_s = end_s - mut
            if abs(end_s) < 0.005 and abs(mut) < 0.005: continue
            rows.append({"gl": self.glref(code, tv), "start": r2(start_s), "mut": r2(mut), "end": r2(end_s)})
            start_net += start_s; end_net += end_s; q_mut += mut
        hist = []
        for t in all_tvs:
            if ym(t["year"], t["periods"][-1]) > ym(tv["year"], tv["periods"][-1]): continue
            Rt, _, _ = self.opbouw(t, created_before=t["deadline"])
            Rall, _, _ = self.opbouw(t)
            clear = self.clearing(t)
            hist.append({"key": t["key"], "label": t["label"], "pos": r2(Rt["5c"]["btw"]), "pos_now": r2(Rall["5c"]["btw"]), "deadline": t["deadline"], **clear})
        rest = -end_net - R["5c"]["btw"]  # te betalen positief; wat na aftrek van dit tijdvak overblijft komt uit eerdere tijdvakken
        st = "na" if not rows else ("ok" if abs(rest) < 250 else ("warn" if abs(rest) < 5000 else "err"))
        detail = ("Niet beoordeeld: de grootboeksaldi (gl_total) zijn niet opgehaald, dus het saldo van de btw-rekeningen is onbekend. Dat is iets anders dan een saldo van nul." if not self.has_gl_total else "Geen saldi op btw-rekeningen." if not rows else
                  f"Netto saldo btw-rekeningen einde {tv['label']}: {eur(-end_net)} " + ("te betalen" if -end_net >= 0 else "te vorderen") +
                  f", waarvan {eur(R['5c']['btw'])} uit dit tijdvak. Het restant van {eur(rest)} komt uit eerdere tijdvakken: nog niet afgedragen of verrekende aangiften, niet afgeboekte betalingen of nagekomen correcties. Dat restant hoort (vrijwel) nul te zijn.")
        checks.append({"id": "saldi", "cat": "aangifte", "status": st, "title": "BTW-saldi en openstaande tijdvakken", "detail": detail, "rows": rows, "start_net": r2(-start_net), "end_net": r2(-end_net), "q_mut": r2(-q_mut), "rest": r2(rest), "pos_tv": r2(R["5c"]["btw"]), "hist": hist,
                       "advice": {"err": "Er staat btw uit eerdere tijdvakken op de balans. Controleer of die aangiften zijn ingediend en betaald, en boek de afdracht af op de btw-rekeningen (of verwerk de aangifte in Exact); nagekomen correcties horen in een suppletie of in deze aangifte.",
                                  "warn": "Restsaldo uit eerdere tijdvakken: een nog niet afgeboekte betaling, een afrondingsverschil of een nagekomen correctie. Boek het weg of neem het mee in deze aangifte.", "ok": "", "na": ""}[st]})

        # 5. afdracht vorig tijdvak ----------------------------------------------------------------
        ptv = prev_tijdvak(tv)
        Rp, _, _ = self.opbouw(ptv, created_before=ptv["deadline"])
        has_prev = any(self.in_tv(l, ptv) for l in self.lines)
        clear = self.clearing(ptv)
        if not has_prev:
            st = "na"; detail = f"Geen boekingen in {ptv['label']}; de afdracht over het vorige tijdvak is niet te beoordelen."
        else:
            pos = Rp["5c"]["btw"]
            paid = clear["bank"]; proc = clear["type50"]
            if paid is None and not proc and TODAY <= date.fromisoformat(ptv["deadline"]):
                st = "na"; detail = f"De termijn voor de aangifte {ptv['label']} loopt nog tot en met {nl_date(ptv['deadline'])}; er is nog geen afdracht of aangifteboeking geboekt. Berekende positie tot nu toe: {eur(pos)}."
            elif abs(pos) < 1: st = "ok"; detail = f"Aangifte {ptv['label']} sloot op {eur(pos)} (positie zoals bekend op de aangiftedatum); er was niets af te dragen."
            elif paid is None and not proc: st = "err"; detail = f"Aangifte {ptv['label']}: {eur(abs(pos))} " + ("te betalen" if pos > 0 else "terug te vragen") + f" (uiterlijk {nl_date(ptv['deadline'])}), maar er is geen betaling aan of ontvangst van de Belastingdienst op de btw-rekeningen gevonden en geen aangifteboeking in Exact."
            elif paid is not None and abs(abs(paid) - abs(pos)) > 1: st = "warn"; detail = f"Aangifte {ptv['label']}: {eur(abs(pos))} volgens de boekingen die op {nl_date(ptv['deadline'])} bekend waren; gevonden afdracht/ontvangst {eur(abs(paid))}, verschil {eur(abs(abs(paid) - abs(pos)))} (afronding op hele euro's verklaart hooguit € 1)."
            elif paid is None and proc is not None and abs(abs(proc) - abs(pos)) > 1: st = "warn"; detail = f"Aangifte {ptv['label']} is in Exact verwerkt voor {eur(abs(proc))}, maar de berekende positie op de aangiftedatum was {eur(abs(pos))}; er is nog geen bankbetaling gevonden."
            else: st = "ok"; detail = f"Aangifte {ptv['label']}: {eur(abs(pos))} " + ("afgedragen" if pos > 0 else "ontvangen") + (f" ({eur(abs(paid))} op de bank)" if paid is not None else " en als aangifte verwerkt in Exact") + "."
        checks.append({"id": "afdracht", "cat": "aangifte", "status": st, "title": f"Afdracht of teruggaaf vorig tijdvak ({ptv['label']})", "detail": detail, "prev": ptv, "pos": r2(Rp["5c"]["btw"]), "paid": clear["bank"], "type50": clear["type50"], "rows": clear["rows"],
                       "advice": {"err": "Zoek de betaling aan de Belastingdienst op in het bankboek en boek hem op de btw-rekening(en); staat hij er niet, controleer dan of de aangifte is ingediend en betaald.",
                                  "warn": "Het afgedragen bedrag wijkt af van de berekende positie. Controleer de ingediende aangifte; een verschil groter dan € 1 wijst op een correctie of een suppletie.", "ok": "", "na": ""}[st]})

        # 6. nagekomen boekingen in afgesloten tijdvakken ---------------------------------------------
        late = defaultdict(lambda: {"btw": 0.0, "n": 0, "rows": []})
        tv_end = ym(tv["year"], tv["periods"][-1])
        for l in self.lines:
            if l["vt"] not in VAT_TYPES or not l["created"]: continue
            lt = self.tv_of(l, tv["mode"])
            if ym(lt["year"], lt["periods"][-1]) >= tv_end: continue
            if l["created"] > lt["deadline"]:
                k = lt["key"]; late[k]["label"] = lt["label"]; late[k]["deadline"] = lt["deadline"]
                eff = -l["amt"]  # effect op de te betalen btw: credit op een btw-rekening (A, P) is meer betalen, debet (O, Z) minder
                late[k]["btw"] += eff; late[k]["n"] += 1
                if len(late[k]["rows"]) < 40: late[k]["rows"].append(self._row(l, lt))
        rows = [{"key": k, "label": v["label"], "deadline": v["deadline"], "btw": r2(v["btw"]), "n": v["n"], "rows": v["rows"]} for k, v in sorted(late.items())]
        st = "ok" if not rows else ("err" if any(abs(r["btw"]) >= 1000 for r in rows) else "warn")
        detail = ("Geen btw-boekingen aangetroffen die ná de aangiftetermijn in een eerder tijdvak zijn ingevoerd." if not rows else
                  f"In {len(rows)} eerder tijdvak(ken) zijn na de aangiftetermijn nog btw-regels geboekt, samen {eur(sum(r['btw'] for r in rows))} effect op de te betalen btw. Boven € 1.000 per tijdvak is een suppletie verplicht; daaronder mag de correctie in de eerstvolgende aangifte.")
        checks.append({"id": "nagekomen", "cat": "aangifte", "status": st, "title": "Nagekomen boekingen in eerdere tijdvakken (suppletie)", "detail": detail, "rows": rows,
                       "advice": {"err": "Dien een suppletie in voor het tijdvak met meer dan € 1.000 verschil, of controleer eerst of de aangifte over dat tijdvak al met deze boekingen is ingediend.",
                                  "warn": "Neem het verschil mee in deze aangifte (toegestaan tot € 1.000 per tijdvak) en leg vast waarom de boekingen laat zijn verwerkt.", "ok": ""}[st]})

        # 7. ICP ------------------------------------------------------------------------------------
        icp = defaultdict(lambda: {"amt": 0.0, "dienst": 0.0, "goed": 0.0, "n": 0, "rel": None, "codes": set()})
        for l in lines_tv:
            if l["vt"] in ("V", "X") and self.rubriek(l) == "3b":
                c = self.code_info(l); k = l["acc"] or l["acc_name"]
                icp[k]["amt"] += -l["amt"]; icp[k]["n"] += 1; icp[k]["rel"] = self.relref(l); icp[k]["codes"].add(l["code"])
                if c and c.get("dienst"): icp[k]["dienst"] += -l["amt"]
                else: icp[k]["goed"] += -l["amt"]
        rows = []
        for k, v in icp.items():
            rel = v["rel"]; cc = rel["country"]; vat = rel["vat"]; issues = []
            if cc in ("NL", ""): issues.append("Nederlandse relatie in de ICP: hoort met Nederlandse btw in rubriek 1" if cc == "NL" else "land van de relatie ontbreekt")
            elif cc not in EU: issues.append("relatie buiten de EU: hoort in rubriek 3a (uitvoer), niet in de ICP")
            if cc in EU and cc != "NL" and not vat: issues.append("geen btw-nummer vastgelegd: zonder geldig btw-nummer van de afnemer geldt het 0%-tarief niet")
            elif vat and cc in EU and cc != "NL":
                if not vat.startswith(cc) and not (cc == "GR" and vat.startswith("EL")): issues.append("btw-nummer past niet bij het land van de relatie")
                elif not re.match(VAT_RE.get(cc, r"^[A-Z]{2}[A-Z0-9]{2,12}$"), vat): issues.append("btw-nummer heeft niet het juiste formaat")
                vv = self.vies.get(vat)
                if vv is not None and vv.get("valid") is False: issues.append("btw-nummer is volgens VIES ongeldig")
            st_ = "err" if issues else "ok"
            rows.append({"rel": rel, "country": cc, "vat": vat, "amt": r2(v["amt"]), "goed": r2(v["goed"]), "dienst": r2(v["dienst"]), "n": v["n"], "codes": sorted(v["codes"]), "issues": issues, "status": st_})
        rows.sort(key=lambda r: (r["status"] != "err", -r["amt"]))
        tot = sum(r["amt"] for r in rows); n_err = sum(1 for r in rows if r["status"] == "err")
        # maandopgaaf-plicht: meer dan € 50.000 aan leveringen van goederen (diensten tellen niet mee) in dit of een van de vier voorgaande kwartalen
        over50 = sum(r["goed"] for r in rows) > 50000
        monthly_note = ""
        if tv["mode"] == "Q":
            prevs = []
            t = tv
            for _ in range(4):
                t = prev_tijdvak(t); prevs.append((t["label"], self.icp_goederen(t)))
            hit = [p for p in prevs if p[1] > 50000]
            if over50 or hit: monthly_note = f"De drempel van € 50.000 aan intracommunautaire leveringen van goederen per kwartaal is overschreden in {', '.join([tv['label']] if over50 else []) + (', ' if over50 and hit else '') + ', '.join(h[0] for h in hit)}: de opgaaf ICP moet dan per maand worden ingediend."
        if not rows: st = "na"; detail = "Geen intracommunautaire leveringen of diensten (rubriek 3b) in dit tijdvak; er hoeft geen opgaaf ICP te worden gedaan." + (" " + monthly_note if monthly_note else "")
        else:
            st = "err" if n_err else ("warn" if monthly_note else "ok")
            detail = f"Rubriek 3b: {eur(tot)} aan {len(rows)} afnemers, waarvan {eur(sum(r['goed'] for r in rows))} leveringen en {eur(sum(r['dienst'] for r in rows))} diensten. {n_err} afnemer(s) voldoen niet aan de voorwaarden voor de ICP. " + monthly_note
        checks.append({"id": "icp", "cat": "buitenland", "status": st, "title": "Opgaaf ICP (rubriek 3b)", "detail": detail.strip(), "rows": rows, "total": r2(tot), "n_err": n_err, "monthly": bool(monthly_note), "r3b": r2(R["3b"]["grondslag"]),
                       "advice": {"err": "Corrigeer de boekingen op de gemarkeerde afnemers: Nederlandse klanten met Nederlandse btw (rubriek 1a/1b), klanten buiten de EU als uitvoer (3a), en EU-klanten zonder geldig btw-nummer met Nederlandse btw of via OSS. Pas daarna de ICP opstellen.",
                                  "warn": "Dien de opgaaf ICP maandelijks in zolang de kwartaaldrempel van € 50.000 is overschreden.", "ok": "", "na": ""}[st]})

        # 8. VIES ----------------------------------------------------------------------------------
        active_accs = {}
        for l in self.lines:
            if l["acc"] and l["vt"] in SALES_TYPES | PURCH_TYPES: active_accs[l["acc"]] = max(active_accs.get(l["acc"], ""), l["date"])
        rows = []
        for aid, a in self.accounts.items():
            vat = s(a.get("vat_number")).replace(" ", "").upper(); cc = s(a.get("country")).upper()
            icp_cust = any(r["rel"]["id"] == aid for r in checks[-1]["rows"])
            if not vat and not (icp_cust and cc in EU and cc != "NL"): continue
            if not vat:
                rows.append({"rel": {"id": aid, "name": s(a.get("name")), "country": cc, "vat": ""}, "vat": "", "country": cc, "format_ok": False, "valid": None, "registered": "", "address": "", "checked": "", "status": "err", "note": "ICP-afnemer zonder btw-nummer", "last": active_accs.get(aid, "")})
                continue
            fmt_ok = bool(re.match(VAT_RE.get(vat[:2], r"^[A-Z]{2}[A-Z0-9]{2,12}$"), vat))
            vv = self.vies.get(vat)
            if vv is None: valid = None; note = "niet gecontroleerd in VIES" if fmt_ok else "ongeldig formaat"; st_ = "warn" if (aid in active_accs) else "na"
            elif vv.get("error"): valid = None; note = "VIES-controle mislukt: " + s(vv.get("error")); st_ = "warn"
            else:
                valid = bool(vv.get("valid")); note = "geldig" if valid else "ONGELDIG volgens VIES"; st_ = "ok" if valid else "err"
            if not fmt_ok: st_ = "err"; note = "ongeldig formaat voor " + vat[:2] + ("" if vv is None else "; " + note)
            if cc and cc in EU and not vat.startswith(cc) and not (cc == "GR" and vat.startswith("EL")): st_ = "err"; note += "; landcode wijkt af van het land van de relatie"
            rows.append({"rel": {"id": aid, "name": s(a.get("name")), "country": cc, "vat": vat}, "vat": vat, "country": cc, "format_ok": fmt_ok, "valid": valid,
                         "registered": s((vv or {}).get("registered_name")), "address": s((vv or {}).get("registered_address")), "checked": s((vv or {}).get("checked_at")), "status": st_, "note": note, "last": active_accs.get(aid, "")})
        rows.sort(key=lambda r: ({"err": 0, "warn": 1, "ok": 2, "na": 3}[r["status"]], r["rel"]["name"]))
        n_inv = sum(1 for r in rows if r["status"] == "err"); n_unc = sum(1 for r in rows if r["status"] == "warn"); n_ok = sum(1 for r in rows if r["status"] == "ok")
        st = "na" if not rows else ("err" if n_inv else ("warn" if n_unc else "ok"))
        detail = ("Geen relaties met een btw-nummer." if not rows else
                  f"{len(rows)} btw-nummers beoordeeld: {n_ok} geldig volgens VIES, {n_inv} ongeldig of ontbrekend, {n_unc} niet (recent) gecontroleerd." + ("" if self.vies_file else " Er is geen VIES-bestand aangeleverd; alleen het formaat is gecontroleerd."))
        checks.append({"id": "vies", "cat": "buitenland", "status": st, "title": "VIES-controle btw-nummers", "detail": detail, "rows": rows, "n_ok": n_ok, "n_err": n_inv, "n_unchecked": n_unc,
                       "advice": {"err": "Vraag de afnemer om een geldig btw-nummer of breng alsnog Nederlandse btw in rekening; bewaar de VIES-bevestiging als bewijs bij de ICP.",
                                  "warn": "Laat de niet-gecontroleerde nummers door VIES lopen (company_verify_vat) en bewaar de uitkomst bij het tijdvak.", "ok": "", "na": ""}[st]})

        # 9. verlegd -------------------------------------------------------------------------------
        rows = []; foreign_nl = []
        for e, ls in self.by_entry.items():
            tls = [l for l in ls if self.in_tv(l, tv) and l["vt"] in PURCH_TYPES]
            if not tls: continue
            p = [l for l in tls if l["vt"] == "P"]
            ch_codes = {l["code"] for l in tls if (self.code_info(l) or {}).get("charged")}
            if not p and not ch_codes:
                # buitenlandse leverancier met gewone (Nederlandse) btw-code
                for l in tls:
                    c = self.code_info(l)
                    if l["vt"] == "I" and c and c["pct"] > 0 and l["acc_country"] and l["acc_country"] != "NL":
                        foreign_nl.append(self._row(l, tv) | {"pct": c["pct"], "country": l["acc_country"]})
                continue
            l0 = tls[0]; cc = l0["acc_country"]
            base = sum(l["amt"] for l in tls if l["vt"] == "I" and (self.code_info(l) or {}).get("charged"))
            vat_p = sum(-l["amt"] for l in p); vat_o = sum(l["amt"] for l in tls if l["vt"] == "O" and (self.code_info(l) or {}).get("charged"))
            rb = next((self.code_info(l)["rubriek_inkoop"] for l in tls if (self.code_info(l) or {}).get("charged")), "2a")
            issues = []
            if rb == "2a" and cc and cc != "NL": issues.append("binnenlandse verlegging toegepast op een buitenlandse leverancier: hoort in rubriek " + ("4b" if cc in EU else "4a"))
            if rb == "4b" and cc and cc not in EU: issues.append("rubriek 4b (EU) terwijl de leverancier buiten de EU zit: hoort in 4a")
            if rb == "4a" and cc in EU and cc != "NL": issues.append("rubriek 4a (buiten EU) terwijl de leverancier in de EU zit: hoort in 4b")
            if rb in ("2a","4a","4b") and cc == "NL" and rb != "2a": issues.append("Nederlandse leverancier met een buitenlandse verleggingscode")
            if abs(vat_p - vat_o) > 0.05 + 0.01 * len(tls): issues.append(f"af te dragen ({eur(vat_p)}) en voorbelasting ({eur(vat_o)}) zijn niet gelijk")
            if abs(vat_p) < 0.005 and base: issues.append("geen verlegde btw berekend over de grondslag")
            rows.append({"date": l0["date"], "entry": l0["entry_nr"], "journal": l0["journal"], "rel": self.relref(l0), "country": cc, "rubriek": rb, "base": r2(base), "vat_p": r2(vat_p), "vat_o": r2(vat_o), "desc": l0["desc"], "issues": issues, "status": "err" if issues else "ok",
                         "gl": self.glref(next((l["gl_code"] for l in tls if l["vt"] == "P"), l0["gl_code"]), tv)})
        rows.sort(key=lambda r: (r["status"] != "err", -abs(r["base"])))
        n_err = sum(1 for r in rows if r["status"] == "err")
        st = "na" if not rows and not foreign_nl else ("err" if n_err else ("warn" if foreign_nl else "ok"))
        tot_base = sum(r["base"] for r in rows)
        detail = ("Geen verlegde btw en geen buitenlandse inkoopfacturen in dit tijdvak." if st == "na" else
                  f"{len(rows)} boekstukken met verlegde btw (rubriek 2a, 4a, 4b), grondslag samen {eur(tot_base)}; {n_err} met een verkeerde rubriek of een niet-sluitende verlegging." + (f" Daarnaast {len(foreign_nl)} inkoopregels van buitenlandse leveranciers met Nederlandse btw." if foreign_nl else ""))
        checks.append({"id": "verlegd", "cat": "buitenland", "status": st, "title": "Verlegde btw en buitenlandse inkoop (2a, 4a, 4b)", "detail": detail, "rows": rows[:80], "foreign_nl": foreign_nl[:40], "n_err": n_err, "tot_base": r2(tot_base),
                       "r2a": r2(R["2a"]["btw"]), "r4a": r2(R["4a"]["btw"]), "r4b": r2(R["4b"]["btw"]),
                       "advice": {"err": "Zet de gemarkeerde facturen op de juiste verleggingscode (binnenlands verlegd 2a, buiten de EU 4a, binnen de EU 4b); het saldo verandert niet, de rubrieken wel.",
                                  "warn": "Controleer of de buitenlandse leverancier terecht Nederlandse btw berekende (Nederlands btw-nummer); zo niet, dan hoort de factuur verlegd te worden geboekt en is de btw niet aftrekbaar.", "ok": "", "na": ""}[st]})

        # 10. afstandsverkopen / OSS ------------------------------------------------------------------
        b2c = defaultdict(lambda: {"tv": 0.0, "ytd": 0.0, "n": 0, "codes": defaultdict(float)})
        for l in self.lines:
            if l["vt"] not in ("V", "X") or not l["acc_country"] or l["acc_country"] == "NL" or l["acc_country"] not in EU or l["acc_vat"]: continue
            if l["year"] != tv["year"]: continue
            cc = l["acc_country"]
            if l["period"] <= tv["periods"][-1]:
                b2c[cc]["ytd"] += -l["amt"]
                if l["period"] in tv["periods"]: b2c[cc]["tv"] += -l["amt"]; b2c[cc]["n"] += 1; b2c[cc]["codes"][(l["code"], (self.code_info(l) or {}).get("desc", ""))] += -l["amt"]
        rows = [{"country": cc, "tv": r2(v["tv"]), "ytd": r2(v["ytd"]), "n": v["n"], "codes": [{"code": k[0], "desc": k[1], "amt": r2(a)} for k, a in v["codes"].items()]} for cc, v in b2c.items()]
        rows.sort(key=lambda r: -r["ytd"])
        ytd = sum(r["ytd"] for r in rows)
        prev_year = sum(-l["amt"] for l in self.lines if l["vt"] in ("V", "X") and l["year"] == tv["year"] - 1 and l["acc_country"] in EU and l["acc_country"] != "NL" and not l["acc_vat"])
        st = "na" if not rows and prev_year <= 10000 else ("warn" if ytd > 10000 or prev_year > 10000 else "ok")
        detail = ("Geen verkopen aan EU-afnemers zonder btw-nummer (particulieren) in dit jaar." if not rows else
                  f"Verkopen aan EU-afnemers zonder btw-nummer: {eur(sum(r['tv'] for r in rows))} in {tv['label']}, {eur(ytd)} in {tv['year']} tot en met dit tijdvak. De EU-drempel voor afstandsverkopen is € 10.000 per kalenderjaar en geldt ook als hij in het vorige jaar is overschreden (in de geladen regels van {tv['year'] - 1}: {eur(prev_year)}); daarboven is btw van het land van de klant verschuldigd (via OSS of lokale registratie). Het land is dat van de relatie, niet het afleveradres.")
        checks.append({"id": "afstand", "cat": "buitenland", "status": st, "title": "EU-afstandsverkopen en OSS-drempel", "detail": detail, "rows": rows, "ytd": r2(ytd), "prev_year": r2(prev_year), "threshold": 10000,
                       "advice": {"warn": "De drempel is overschreden: meld aan voor de Unieregeling (OSS) en bereken het btw-tarief van het land van de afnemer; de omzet hoort dan in de OSS-melding en in rubriek 3c.", "ok": "", "na": ""}[st]})

        # 11. regels zonder btw-code -----------------------------------------------------------------
        no_code = [l for l in lines_tv if l["gl_bal"] == "W" and l["type"] in (20, 21, 30, 31) and not l["code"] and abs(l["amt"]) >= 0.005]
        bank_cost = [l for l in lines_tv if l["gl_bal"] == "W" and l["gl_type"] not in (110,) and l["type"] == 40 and not l["code"] and abs(l["amt"]) >= 25]
        omzet_nc = sum(-l["amt"] for l in no_code if l["gl_type"] == 110)
        kosten_nc = sum(l["amt"] for l in no_code if l["gl_type"] != 110)
        st = "ok" if not no_code and not bank_cost else ("err" if omzet_nc >= 1000 else "warn")
        detail = ("Alle omzet- en kostenregels in verkoop- en inkoopboekingen dragen een btw-code." if st == "ok" else
                  f"{len(no_code)} regels in verkoop- of inkoopboekingen zonder btw-code: omzet {eur(omzet_nc)}, kosten {eur(kosten_nc)}. Zonder code telt de regel niet mee in de aangifte." + (f" Daarnaast {len(bank_cost)} bank- of kasregels rechtstreeks op kostenrekeningen zonder btw ({eur(sum(l['amt'] for l in bank_cost))}): mogelijk gemiste voorbelasting." if bank_cost else ""))
        checks.append({"id": "zonder_code", "cat": "kwaliteit", "status": st, "title": "Omzet- en kostenregels zonder btw-code", "detail": detail, "rows": [self._row(l, tv) for l in sorted(no_code, key=lambda l: -abs(l["amt"]))[:80]], "bank": [self._row(l, tv) for l in sorted(bank_cost, key=lambda l: -abs(l["amt"]))[:60]],
                       "omzet": r2(omzet_nc), "kosten": r2(kosten_nc), "n": len(no_code), "n_bank": len(bank_cost),
                       "advice": {"err": "Omzet zonder btw-code is omzet waarover geen btw is berekend. Controleer per regel of het 0%, vrijgesteld of een vergeten code is, en corrigeer vóór de aangifte.",
                                  "warn": "Loop de regels na: een vergeten btw-code op kosten betekent gemiste voorbelasting, op omzet een te lage afdracht.", "ok": ""}[st]})

        # 12. btw-code past niet bij de rekening ----------------------------------------------------------
        freq = defaultdict(lambda: defaultdict(int))
        for l in self.lines:
            if l["gl_bal"] == "W" and l["vt"] in BASE_TYPES and l["code"]: freq[l["gl_code"]][l["code"]] += 1
        rows = []
        for l in lines_tv:
            if l["gl_bal"] != "W" or l["vt"] not in BASE_TYPES or not l["code"]: continue
            f = freq[l["gl_code"]]; tot_n = sum(f.values()); dom, dn = max(f.items(), key=lambda kv: kv[1])
            c = self.code_info(l) or {}; gd = l["gl_desc"].lower(); reasons = []
            gl_default = s(self.gl.get(l["gl_code"], {}).get("vat_code"))
            if gl_default and l["code"] != gl_default: reasons.append(f"rekening heeft standaardcode {gl_default}")
            if "laag" in gd and c.get("pct", 0) >= 0.15: reasons.append("rekening voor laag tarief, code hoog tarief")
            if "hoog" in gd and 0 < c.get("pct", 0) <= 0.10: reasons.append("rekening voor hoog tarief, code laag tarief")
            if ("intracommunautair" in gd or "binnen eu" in gd or "binnen de eu" in gd or "icp" in gd) and "buiten" not in gd and self.rubriek(l) not in ("3b", "4b"): reasons.append("EU-rekening met niet-EU code")
            if ("buiten eu" in gd or "buiten de eu" in gd or "export" in gd) and self.rubriek(l) not in ("3a", "4a"): reasons.append("export-/invoerrekening met andere code")
            if ("vrijgesteld" in gd or "0%" in gd) and c.get("pct", 0) > 0: reasons.append("rekening voor 0%/vrijgesteld met btw-tarief")
            if tot_n >= 5 and dn / tot_n >= 0.7 and l["code"] != dom and not reasons:
                dc = self.codes.get(dom) or {}
                same_kind = dc and (dc["rubriek_verkoop"] if l["vt"] in SALES_TYPES else dc["rubriek_inkoop"]) == self.rubriek(l) and abs(dc.get("pct", 0) - c.get("pct", 0)) < 0.001
                if not same_kind: reasons.append(f"afwijkend van gebruikelijke code {dom} ({round(dn/tot_n*100)}% van de regels)")
            if reasons: rows.append(self._row(l, tv) | {"reasons": reasons, "dom": dom, "share": round(dn / tot_n * 100)})
        rows.sort(key=lambda r: -abs(r["amount"]))
        st = "ok" if not rows else "warn"
        detail = ("Alle btw-codes passen bij de omzet- en kostenrekening waarop ze zijn geboekt." if not rows else
                  f"{len(rows)} regels dragen een btw-code die niet past bij de rekening (op basis van de rekeningomschrijving, de standaardcode van de rekening of de gebruikelijke code), samen {eur(sum(abs(r['amount']) for r in rows))}.")
        checks.append({"id": "code_rekening", "cat": "kwaliteit", "status": st, "title": "BTW-code past niet bij de rekening", "detail": detail, "rows": rows[:80], "n": len(rows),
                       "advice": {"warn": "Beoordeel per regel of de code of de rekening fout is: een 21%-code op de omzetrekening laag tarief verschuift btw tussen rubriek 1a en 1b en kan een tariefcorrectie betekenen.", "ok": ""}[st]})

        # 13. periode versus datum -----------------------------------------------------------------
        rows = []
        for l in self.lines:
            if not l["code"] or l["vt"] not in SALES_TYPES | PURCH_TYPES or not l["date"]: continue
            dt = self.tv_of_date(l["date"], tv["mode"])
            in_period = self.in_tv(l, tv); in_date = dt["key"] == tv["key"]
            if in_period != in_date:
                rows.append(self._row(l, tv) | {"date_tv": dt["label"], "period_tv": self.tv_of(l, tv["mode"])["label"], "kind": "datum buiten tijdvak, wel in de aangifte" if in_period else "datum in tijdvak, geboekt in ander tijdvak"})
        vat_eff = sum(abs(r["amount"]) for r in rows if r["vt"] in VAT_TYPES)
        st = "ok" if not rows else ("err" if vat_eff >= 1000 else "warn")
        detail = ("Factuurdatum en boekingsperiode liggen voor alle btw-regels in hetzelfde tijdvak." if not rows else
                  f"{len(rows)} btw-regels waarvan de factuurdatum in een ander tijdvak ligt dan de boekingsperiode; btw-effect {eur(vat_eff)}. De aangifte volgt de factuurdatum (factuurstelsel); een boeking in de verkeerde periode verschuift btw tussen tijdvakken.")
        checks.append({"id": "periode", "cat": "kwaliteit", "status": st, "title": "Factuurdatum buiten de boekingsperiode", "detail": detail, "rows": sorted(rows, key=lambda r: -abs(r["amount"]))[:80], "n": len(rows), "vat_eff": r2(vat_eff),
                       "advice": {"err": "Verplaats de boekingen naar de periode van de factuurdatum, of neem de btw bewust in dit tijdvak mee en leg dat vast.", "warn": "Controleer de regels; voor inkoopfacturen die laat binnenkomen mag de voorbelasting in het tijdvak van ontvangst, voor verkoopfacturen geldt de factuurdatum.", "ok": ""}[st]})

        # 14. niet-aftrekbare voorbelasting (horeca, BUA) -------------------------------------------------
        rows = []
        for e, ls in self.by_entry.items():
            tls = [l for l in ls if self.in_tv(l, tv) and l["vt"] in PURCH_TYPES]
            if not tls or not any(l["vt"] == "O" for l in tls): continue
            for l in tls:
                if l["vt"] != "I": continue
                txt = (l["gl_desc"] + " " + l["desc"]).lower()
                if any(k in txt for k in NIET_HORECA): continue
                kind = "horeca" if any(k in txt for k in HORECA) else ("representatie" if any(k in txt for k in REPRESENTATIE) else None)
                if not kind: continue
                vat_o = sum(x["amt"] for x in tls if x["vt"] == "O" and x["code"] == l["code"])
                base_c = sum(x["amt"] for x in tls if x["vt"] == "I" and x["code"] == l["code"]) or l["amt"]
                share = l["amt"] / base_c if base_c else 1
                rows.append(self._row(l, tv) | {"kind": kind, "vat_claimed": r2(vat_o * share)})
        horeca_vat = sum(r["vat_claimed"] for r in rows if r["kind"] == "horeca"); repr_vat = sum(r["vat_claimed"] for r in rows if r["kind"] == "representatie")
        st = "ok" if not rows else ("warn" if horeca_vat >= 1 else "ok")
        detail = ("Geen voorbelasting op horeca- of representatiekosten aangetroffen." if not rows else
                  f"Voorbelasting geclaimd op horeca {eur(horeca_vat)} (nooit aftrekbaar: eten en drinken in een horecagelegenheid) en op representatie/relatiegeschenken {eur(repr_vat)} (BUA: aftrek vervalt boven € 227 per persoon per jaar, te corrigeren in de laatste aangifte van het jaar).")
        checks.append({"id": "bua", "cat": "kwaliteit", "status": st, "title": "Niet-aftrekbare voorbelasting (horeca, BUA)", "detail": detail, "rows": sorted(rows, key=lambda r: -r["vat_claimed"])[:60], "horeca": r2(horeca_vat), "repr": r2(repr_vat),
                       "advice": {"warn": "Boek de horeca-btw terug naar de kosten (geen aftrek) en houd de representatiekosten per persoon bij voor de BUA-correctie in de laatste aangifte van het jaar.", "ok": ""}[st]})

        # handmatige stappen --------------------------------------------------------------------------
        man = [
            ("man_aangifte", f"Aangifte omzetbelasting {tv['label']} indienen vóór {nl_date(tv['deadline'])}", "Via Mijn Belastingdienst Zakelijk of vanuit Exact Online; bedragen in hele euro's (afronden in eigen voordeel is toegestaan)."),
            ("man_betaling", f"Betaling of teruggaaf regelen vóór {nl_date(tv['deadline'])}", "Betaal met het betalingskenmerk van de aangifte; bij een teruggaaf controleren of het rekeningnummer bij de Belastingdienst klopt."),
        ]
        if R["3b"]["grondslag"] > 0.005: man.append(("man_icp", f"Opgaaf ICP {tv['label']} indienen vóór {nl_date(tv['deadline'])}", "Totaal van de opgaaf moet gelijk zijn aan rubriek 3b; per afnemer btw-nummer, bedrag en soort (leveringen, diensten)."))
        man.append(("man_exact", "Aangifte vergelijken met het BTW-overzicht in Exact en de periode blokkeren", "Vergelijk deze opbouw met Financieel › BTW-aangifte in Exact Online, verwerk de aangifte in Exact en sluit de periodes zodat er niets meer in het tijdvak kan worden geboekt."))
        if tv["mode"] == "Q" and tv["nr"] == 4 or tv["mode"] == "M" and tv["nr"] == 12:
            man.append(("man_jaar", "Jaarcorrecties in de laatste aangifte van het jaar", "Privégebruik auto (2,7% van de cataloguswaarde of werkelijk), BUA-correctie representatie en personeelsvoorzieningen, herziening voorbelasting bij gemengd gebruik, pro rata."))
        for mid, title, txt in man:
            checks.append({"id": mid, "cat": "handmatig", "status": "man", "title": title, "detail": txt, "rows": []})

        # kpi -------------------------------------------------------------------------------------------
        cnt = defaultdict(int)
        for c in checks: cnt[c["status"]] += 1
        today = TODAY
        dl = date.fromisoformat(tv["deadline"])
        kpi = {"r5a": r2(R["5a"]["btw"]), "r5b": r2(R["5b"]["btw"]), "r5c": r2(R["5c"]["btw"]), "r3b": r2(R["3b"]["grondslag"]),
               "omzet_belast": r2(sum(R[k]["grondslag"] for k in ("1a","1b","1c","1d","1e","3a","3b","3c"))),
               "n_lines": len(lines_tv), "n_vat_lines": len(vat_lines_tv), "deadline": tv["deadline"], "days_left": (dl - today).days,
               "n_err": cnt["err"], "n_warn": cnt["warn"], "n_ok": cnt["ok"], "n_na": cnt["na"], "n_man": cnt["man"]}
        # niet opgehaald is iets anders dan nul: controles die op een ontbrekende bron steunen geven geen oordeel
        if "accounts" in self.missing:
            for c in checks:
                if c["id"] in ("icp", "vies", "verlegd", "afstand"):
                    c["status"] = "na"; c["advice"] = ""
                    c["detail"] = "Niet beoordeeld: de relaties (accounts) zijn niet opgehaald, dus land en btw-nummer per relatie zijn onbekend. Haal de relaties op en draai de analyse opnieuw."
                    c["rows"] = [r for r in c["rows"] if c["id"] == "verlegd"]
                    for r in c["rows"]: r["issues"] = [i for i in r["issues"] if "rubriek" not in i and "leverancier" not in i]; r["status"] = "err" if r["issues"] else "ok"
                    if c["id"] == "verlegd": c["foreign_nl"] = []
                    if c["id"] == "icp": c["n_err"] = 0
            cnt = defaultdict(int)
            for c in checks: cnt[c["status"]] += 1
            kpi.update({"n_err": cnt["err"], "n_warn": cnt["warn"], "n_ok": cnt["ok"], "n_na": cnt["na"]})
        return {"kpi": kpi, "checks": checks}

    def icp_goederen(self, tv):
        return sum(-l["amt"] for l in self.lines if self.in_tv(l, tv) and l["vt"] in ("V", "X") and self.rubriek(l) == "3b" and not (self.code_info(l) or {}).get("dienst"))

    # ---- helpers voor saldi en afdracht
    def saldo_end(self, code, tv):
        """Saldo einde tijdvak; None als gl_total niet is opgehaald (de regels beginnen pas bij jaar-1, dus daaruit
        alleen is geen saldo te maken). Een rekening die niet in gl_total staat heeft geen enkele boeking: saldo nul."""
        if not self.has_gl_total: return None
        end = ym(tv["year"], tv["periods"][-1])
        # gl_total telt alle jaren: de mutaties ná het tijdvak gaan eraf (die zitten compleet in lines, ook toekomstige jaren)
        return self.gl_total.get(code, 0.0) - sum(l["amt"] for l in self.lines if l["gl_code"] == code and ym(l["year"], l["period"]) > end)

    def clearing(self, tv):
        """Betaling/ontvangst Belastingdienst en aangifteboekingen (type 50) op btw-rekeningen ná het tijdvak (tot 4 maanden erna)."""
        end = ym(tv["year"], tv["periods"][-1])
        y, p = tv["year"], tv["periods"][-1]
        for _ in range(len(tv["periods"])):  # venster: even lang als het tijdvak zelf, zodat de volgende afdracht erbuiten valt
            p += 1
            if p > 12: p = 1; y += 1
        limit = ym(y, p)
        if not hasattr(self, "_net_accounts"):
            coded = {l["gl_code"] for l in self.lines if l["vt"] in VAT_TYPES}
            self._net_accounts = {c for c in self.gl if self.is_btw_gl(c) and c not in coded}
        rows = []; bank = 0.0; t50 = 0.0; found_bank = False
        for l in self.lines:
            if not self.is_btw_gl(l["gl_code"]) or l["vt"] in VAT_TYPES: continue
            k = ym(l["year"], l["period"])
            if not (end < k <= limit): continue
            d = l["desc"].lower()
            if l["type"] == 50:
                if l["gl_code"] in self._net_accounts: t50 += -l["amt"]
                if l["gl_code"] in self._net_accounts or not rows or rows[-1]["entry"] != l["entry_nr"]: rows.append(self._row(l, tv))
            elif l["type"] == 40 or any(x in d for x in ("belastingdienst", "omzetbelasting", "btw aangifte", "btw-aangifte", "aangifte ob")):
                bank += l["amt"]; found_bank = True; rows.append(self._row(l, tv))
        return {"bank": r2(bank) if found_bank else None, "type50": r2(t50) if abs(t50) > 0.005 else None, "rows": rows[:40]}

    def tv_of(self, l, mode):
        return make_tijdvak(l["year"], (l["period"] - 1) // 3 + 1, "Q") if mode == "Q" else make_tijdvak(l["year"], l["period"], "M")

    def tv_of_date(self, d, mode):
        y, m = int(d[:4]), int(d[5:7])
        return make_tijdvak(y, (m - 1) // 3 + 1, "Q") if mode == "Q" else make_tijdvak(y, m, "M")

    def _row(self, l, tv):
        return {"date": l["date"], "created": l["created"], "entry": l["entry_nr"], "journal": l["journal"], "journal_desc": l["journal_desc"], "gl": self.glref(l["gl_code"], tv),
                "amount": r2(l["amt"]), "code": l["code"], "code_desc": (self.code_info(l) or {}).get("desc", ""), "vt": l["vt"], "rubriek": self.rubriek(l), "desc": l["desc"], "rel": self.relref(l), "type": l["type"], "period": f"{l['period']}/{l['year']}"}


def eur(v):
    v = v or 0.0
    s_ = f"{abs(v):,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")
    return ("-" if v < 0 else "") + "€ " + s_

def nl_date(iso):
    d = date.fromisoformat(iso); return f"{d.day} {MONTHS_FULL[d.month-1]} {d.year}"


def main():
    if len(sys.argv) < 2: print(__doc__); sys.exit(1)
    global TODAY
    werkmap = sys.argv[1]; args = sys.argv[2:]
    if "--peildatum" in args: TODAY = date.fromisoformat(args[args.index("--peildatum") + 1])
    mode, year, nr = "Q", None, None; aantal = 4
    if "--tijdvak" in args:
        t = args[args.index("--tijdvak") + 1].upper()
        m = re.match(r"^(\d{4})([QM])(\d{1,2})$", t)
        if not m: print("Tijdvak als 2026Q3 of 2026M9"); sys.exit(1)
        year, mode, nr = int(m.group(1)), m.group(2), int(m.group(3))
    if "--aantal" in args: aantal = int(args[args.index("--aantal") + 1])
    today = TODAY
    if year is None:
        if mode == "Q": year, nr = last_closed_quarter(today)
        else:
            year, nr = (today.year, today.month - 1) if today.month > 1 else (today.year - 1, 12)
    tvs = []
    tv = make_tijdvak(year, nr, mode)
    for _ in range(aantal):
        tvs.append(tv); tv = prev_tijdvak(tv)
    tvs = list(reversed(tvs))
    override_path = os.path.join(werkmap, "vatmap.json")
    override = json.load(open(override_path)) if os.path.exists(override_path) else {}
    admins = json.load(open(os.path.join(werkmap, "admins.json")))
    out = {"generated": today.isoformat(), "generated_label": nl_date(today.isoformat()), "mode": mode, "tijdvakken": tvs, "default_key": tvs[-1]["key"], "admins": []}
    for spec in admins:
        A = Admin(werkmap, spec, override)
        res = {}
        for t in tvs:
            res[t["key"]] = A.analyse(t, tvs)
            k = res[t["key"]]["kpi"]
            print(f"{spec['name']} {t['label']}: 5a {eur(k['r5a'])} 5b {eur(k['r5b'])} 5c {eur(k['r5c'])} | rood {k['n_err']} geel {k['n_warn']} groen {k['n_ok']} nvt {k['n_na']}")
            for c in res[t["key"]]["checks"]:
                if c["status"] in ("err", "warn"): print(f"   [{c['status']}] {c['title']}: {c['detail'][:140]}")
        codes = [{"code": c["code"], "desc": c["desc"], "pct": c["pct"], "verkoop": c["rubriek_verkoop"], "inkoop": c["rubriek_inkoop"], "charged": c["charged"], "listing": c["listing"]} for c in A.codes.values()]
        if A.missing: print(f"   LET OP {spec['name']}: niet opgehaald en dus niet beoordeeld: {', '.join(A.missing)}")
        out["admins"].append({"name": spec["name"], "division": spec["division"], "base_url": (spec.get("base_url") or "https://start.exactonline.nl").rstrip("/"),
                              "missing": [BRON_LABEL.get(m, m) for m in A.missing if m != "division"], "sources": A.sources, "vat_number": s(A.division.get("vat_number")), "codes": sorted(codes, key=lambda c: c["code"]), "tijdvakken": res, "n_lines_total": len(A.lines)})
    with open(os.path.join(werkmap, "dashboard_data.json"), "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False)
    print("geschreven:", os.path.join(werkmap, "dashboard_data.json"))


if __name__ == "__main__":
    main()
