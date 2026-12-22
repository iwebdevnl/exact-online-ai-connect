#!/usr/bin/env python3
"""Maandafsluiting: controles op Exact Online-data -> <werkmap>/dashboard_data.json

Gebruik:
    python3 analyse.py <werkmap> [--periode JJJJ-MM] [--btw-tijdvak kwartaal|maand]

De werkmap bevat admins.json en data/<prefix>_*.json. Zonder --periode is de te sluiten
maand de maand vóór vandaag. Alle controles werken op rekeningtype (GLAccount.Type,
BalanceType, BalanceSide); trefwoorden in de omschrijving worden alleen gebruikt waar
Exact geen eigen type heeft (tussenrekeningen, rekening-courant, voorzieningen), en
altijd binnen balansrekeningen. Nooit vaste grootboeknummers.
"""
import argparse, json, datetime, collections, re, statistics, os, sys

_ap = argparse.ArgumentParser(description="Controles maandafsluiting")
_ap.add_argument("werkmap", nargs="?", default=os.getcwd())
_ap.add_argument("--periode", help="te sluiten maand als JJJJ-MM (standaard: de maand vóór vandaag)")
_ap.add_argument("--btw-tijdvak", choices=["kwartaal", "maand"], default="kwartaal",
                 help="aangiftetijdvak voor de btw-controle (standaard kwartaal)")
_ARGS = _ap.parse_args()

WORK = _ARGS.werkmap
DATA = os.path.join(WORK, "data")
TODAY = datetime.date.today()
if _ARGS.periode:
    _m = re.fullmatch(r"(\d{4})-(\d{1,2})", _ARGS.periode)
    if not _m or not 1 <= int(_m.group(2)) <= 12:
        sys.exit("FOUT: --periode verwacht JJJJ-MM, bijvoorbeeld 2026-03")
    CY, CP = int(_m.group(1)), int(_m.group(2))
elif TODAY.month > 1:
    CY, CP = TODAY.year, TODAY.month - 1
else:
    CY, CP = TODAY.year - 1, 12
PY = CY - 1
BTW_TIJDVAK = _ARGS.btw_tijdvak
BTW_LABEL = "het lopende aangiftekwartaal" if BTW_TIJDVAK == "kwartaal" else "de lopende aangiftemaand"
MAAND = ["januari", "februari", "maart", "april", "mei", "juni", "juli", "augustus",
         "september", "oktober", "november", "december"]
MAAND_K = ["jan", "feb", "mrt", "apr", "mei", "jun", "jul", "aug", "sep", "okt", "nov", "dec"]

def prev_months(y, p, n=3):
    out = []
    for _ in range(n):
        p -= 1
        if p == 0:
            y, p = y - 1, 12
        out.append((y, p))
    return out

HIST = prev_months(CY, CP, 3)              # [jul, jun, mei]
HIST_ASC = list(reversed(HIST))            # [mei, jun, jul]
CLOSE_LABEL = f"{MAAND[CP-1]} {CY}"
HIST_LABEL = f"{MAAND_K[HIST_ASC[0][1]-1]}–{MAAND_K[HIST_ASC[-1][1]-1]}"
LAST13 = list(reversed(prev_months(CY, CP, 12))) + [(CY, CP)]   # 13 maanden t/m close

KEEP_KEYS = {"amt", "n"}

def snake(k):
    """'GLAccountCode' -> 'gl_account_code', 't0.FinancialYear' -> 'financial_year'."""
    k = re.sub(r"^t[0-9][._]", "", k)
    k = re.sub(r"([A-Z]+)([A-Z][a-z])", r"\1_\2", k)
    k = re.sub(r"([a-z0-9])([A-Z])", r"\1_\2", k)
    return k.lower()

def jl(path):
    """Lees JSON-array, JSON Lines of een volledige tool-respons (analyze_data: results.rows,
    read_operation: data). Sleutels worden snake_case, zodat zowel analyse-rijen en exports
    (snake_case) als REST-records (CamelCase) werken."""
    p = os.path.join(DATA, path)
    if not os.path.exists(p):
        return []
    with open(p, encoding="utf-8") as fh:
        txt = fh.read().strip()
    if not txt:
        return []
    if txt.startswith("[") or txt.startswith("{"):
        try:
            obj = json.loads(txt)
        except json.JSONDecodeError:
            obj = [json.loads(l) for l in txt.splitlines() if l.strip()]
    else:
        obj = [json.loads(l) for l in txt.splitlines() if l.strip()]
    if isinstance(obj, dict):
        if obj.get("success") is False:
            sys.exit(f"FOUT: {path} bevat een mislukte aanroep (success: false). Verwijder het bestand of haal de data opnieuw op.")
        res = obj.get("results")
        if isinstance(res, dict):          # volledige analyze_data-respons
            obj = res.get("rows") or []
        else:
            for key in ("rows", "data", "results"):
                if isinstance(obj.get(key), list):
                    obj = obj[key]
                    break
            else:
                obj = [obj]
    return [{(k if k in KEEP_KEYS else snake(k)): v for k, v in r.items() if k != "__metadata"}
            for r in obj if isinstance(r, dict)]

def f(x):
    try:
        return float(x)
    except (TypeError, ValueError):
        return 0.0

def eur(v, dec=2):
    """€ 1.234,56 (NL-notatie)."""
    if v is None:
        return "–"
    t = f"{abs(v):,.{dec}f}".replace(",", "X").replace(".", ",").replace("X", ".")
    return ("-€ " if v < 0 else "€ ") + t

def yp(r):
    return int(r["financial_year"]), int(r["financial_period"])

def clean(s):
    return (s or "").strip()

def method_months(method):
    """Afschrijvingsduur in maanden uit de methode-omschrijving: '60 maanden', 'Lineair - 24 maanden', '5 jaar lineair'."""
    t = (method or "").lower()
    m = re.search(r"(\d+)\s*(maanden|maand|mnd|months|month)", t)
    if m:
        return int(m.group(1))
    m = re.search(r"(\d+)\s*(jaren|jaar|years|year)", t)
    return int(m.group(1)) * 12 if m else None

# ------------------------------------------------------------------ laden
LIMITS = {"glaccounts": 2000, "gl_period": 10000, "gl_total": 5000, "lines": 10000,
          "rev_rel": 10000, "cost_rel": 10000, "recv": 10000, "pay": 10000}

def truncated(prefix):
    """Bestanden met precies het rijmaximum van de query: analyze_data kapt stil af op `limit`."""
    out = []
    for key, lim in LIMITS.items():
        if len(jl(f"{prefix}_{key}.json")) == lim:
            out.append(key)
    return out

def load(prefix, name, division):
    gl = {}
    for r in jl(f"{prefix}_glaccounts.json"):
        gl[r["code"]] = {"desc": r["description"], "type": int(r["type"]), "tdesc": r.get("type_description", ""),
                         "bt": r.get("balance_type", ""), "side": r.get("balance_side", ""), "id": r["id"]}
    per = collections.defaultdict(lambda: collections.defaultdict(float))
    per50 = collections.defaultdict(lambda: collections.defaultdict(float))   # btw-aangifteboekingen (boekingstype 50)
    nper = collections.defaultdict(lambda: collections.defaultdict(int))
    for r in jl(f"{prefix}_gl_period.json"):
        if int(r.get("type") or 0) == 310:
            continue
        per[r["gl_account_code"]][yp(r)] += f(r["amt"])
        if int(r.get("type") or 0) == 50:
            per50[r["gl_account_code"]][yp(r)] += f(r["amt"])
        nper[r["gl_account_code"]][yp(r)] += int(r["n"])
    total = {r["gl_account_code"]: f(r["amt"]) for r in jl(f"{prefix}_gl_total.json")}
    lines = jl(f"{prefix}_lines.json")
    journals = []
    for j in jl(f"{prefix}_journals.json"):   # eigen vorm {code,desc,gl,cur,iban} of ruwe Financial/Journals-record
        journals.append({"code": j.get("code"), "desc": j.get("desc") or j.get("description") or "",
                         "gl": j.get("gl") or j.get("gl_account_code"), "cur": j.get("cur") or j.get("currency") or "EUR",
                         "iban": j.get("iban") or j.get("bank_account_iban")})
    assets = []
    for a in jl(f"{prefix}_assets.json"):     # eigen vorm of ruwe Assets/Assets-record
        method = a.get("method") or a.get("primary_method_description") or ""
        life = int(a["years"]) * 12 if a.get("years") else method_months(method)
        assets.append({"id": a.get("id"), "code": a.get("code"), "description": a.get("description") or "",
                       "group": a.get("group") or a.get("asset_group_description"),
                       "investment": a.get("investment") if a.get("investment") is not None else a.get("investment_amount_dc"),
                       "start_date": a.get("start_date") or a.get("investment_date") or "",
                       "method": method, "life_months": life,
                       "depreciated_amount": a.get("depreciated_amount"), "depreciated_periods": a.get("depreciated_periods"),
                       "residual": a.get("residual") if a.get("residual") is not None else a.get("residual_value"),
                       "status": a.get("status", 1)})
    return {"prefix": prefix, "name": name, "division": division, "gl": gl, "per": per, "per50": per50, "nper": nper,
            "total": total, "lines": lines,
            "rev_rel": jl(f"{prefix}_rev_rel.json"), "cost_rel": jl(f"{prefix}_cost_rel.json"),
            "bankentries": jl(f"{prefix}_bankentries.json"), "journals": journals,
            "journalstatus": jl(f"{prefix}_journalstatus.json"),
            "recv": jl(f"{prefix}_recv.json"), "pay": jl(f"{prefix}_pay.json"),
            "assets": assets, "pnl": (jl(f"{prefix}_pnl.json") or [{}])[0]}

def saldo(adm, code, y=CY, p=CP):
    """Saldo einde periode = all-time cumulatief minus mutaties ná (y, p) (ook toekomstboekingen)."""
    tot = adm["total"].get(code, 0.0)
    for k, v in adm["per"].get(code, {}).items():
        if k > (y, p):
            tot -= v
    return round(tot, 2)

def mut(adm, code, y, p):
    return adm["per"].get(code, {}).get((y, p), 0.0)

def codes(adm, types=None, kw=None, bt=None):
    out = []
    for c, m in adm["gl"].items():
        if types and m["type"] not in types:
            continue
        if bt and m["bt"] != bt:
            continue
        if kw and not any(k in m["desc"].lower() for k in kw):
            continue
        out.append(c)
    return sorted(out)

def series(adm, cs, keys):
    return [round(sum(mut(adm, c, y, p) for c in cs), 2) for (y, p) in keys]

def glref(adm, code, pfrom=None, pto=None, year=None):
    m = adm["gl"].get(code, {})
    return {"code": code, "desc": m.get("desc", "?"), "id": m.get("id", ""),
            "pfrom": pfrom or CP, "pto": pto or CP, "year": year or CY}

def st_amount(v, warn=1.0, err=2500.0):
    a = abs(v)
    return "ok" if a < warn else ("warn" if a < err else "err")

def dev_pct(cur, avg):
    if abs(avg) < 0.005:
        return 100.0 if abs(cur) > 0.005 else 0.0
    return (cur - avg) / abs(avg) * 100

REV_T = {110}
W_T = {111, 120, 121, 122, 123, 125, 126, 130, 140, 150, 160}   # alleen terugval als BalanceType ontbreekt

def pl_codes(adm):
    """Alle resultatenrekeningen (BalanceType W). Een rekeningschema kan resultatenrekeningen van
    het type 90 (General) hebben; die tellen mee, anders sluit het resultaat niet aan."""
    return sorted(c for c, m in adm["gl"].items()
                  if m["bt"] == "W" or (not m["bt"] and m["type"] in (REV_T | W_T)))

def cost_codes(adm):
    """Kosten en overige resultaatposten: alle resultatenrekeningen behalve omzet (type 110)."""
    return [c for c in pl_codes(adm) if adm["gl"][c]["type"] not in REV_T]

# ------------------------------------------------------------------ checks
def check_consistentie_gl(adm):
    rows = []
    for c in pl_codes(adm):
        sg = -1 if adm["gl"][c]["side"] == "C" else 1   # creditrekeningen (omzet) positief tonen
        cur = sg * mut(adm, c, CY, CP)
        hist = [sg * mut(adm, c, y, p) for (y, p) in HIST]
        avg = sum(hist) / 3
        if abs(avg) < 50 and abs(cur) < 50:
            continue
        d = dev_pct(cur, avg)
        flag = abs(d) >= 25 and abs(cur - avg) >= 250
        rows.append({"gl": glref(adm, c, 1, CP), "type": adm["gl"][c]["tdesc"],
                     "hist": [round(h, 2) for h in reversed(hist)], "avg": round(avg, 2),
                     "close": round(cur, 2), "dev": round(d, 1), "flag": flag,
                     "kind": "ontbreekt" if abs(cur) < 0.005 and abs(avg) >= 50 else
                             ("nieuw" if abs(avg) < 0.005 else "afwijking")})
    rows.sort(key=lambda r: (not r["flag"], -abs(r["dev"])))
    flagged = [r for r in rows if r["flag"]]
    missing = [r for r in flagged if r["kind"] == "ontbreekt"]
    st = "err" if missing else ("warn" if flagged else ("ok" if rows else "na"))
    return {"id": "cons_gl", "cat": "consistentie", "status": st,
            "title": "Consistentie per grootboekrekening",
            "detail": (f"{len(flagged)} van {len(rows)} actieve W&V-rekeningen wijken ≥ 25% en ≥ € 250 af van het gemiddelde {HIST_LABEL}"
                       + (f"; op {len(missing)} rekening(en) ontbreekt de boeking in {MAAND[CP-1]} volledig" if missing else "")
                       if rows else "Geen W&V-mutaties gevonden"),
            "rows": rows, "n_flag": len(flagged)}

def _rel_matrix(rows, sign=1):
    """account -> {name, id, code, per (y,p) -> amt}"""
    m = {}
    for r in rows:
        key = r.get("account") or "__none__"
        e = m.setdefault(key, {"id": r.get("account") or "", "name": clean(r.get("account_name")) or "Zonder relatie (memoriaal/handmatig)",
                               "code": clean(r.get("account_code")), "per": collections.defaultdict(float)})
        e["per"][yp(r)] += sign * f(r["amt"])
    return m

def check_consistentie_relaties(adm, which):
    src = adm["rev_rel"] if which == "omzet" else adm["cost_rel"]
    m = _rel_matrix(src)
    rows = []
    for key, e in m.items():
        cur = e["per"].get((CY, CP), 0.0)
        hist = [e["per"].get(k, 0.0) for k in HIST_ASC]
        prev_active = sum(1 for h in hist if abs(h) >= 1)
        avg = sum(hist) / 3
        ytd_prev = sum(v for (y, p), v in e["per"].items() if y == PY)
        if abs(cur) < 1 and prev_active == 0:
            continue
        d = dev_pct(cur, avg)
        if key == "__none__":
            kind, flag = "zonder relatie", False
        elif abs(cur) < 1 and prev_active >= 2:
            kind, flag = "verdwenen", True
        elif prev_active >= 2 and abs(d) >= 40 and abs(cur - avg) >= 250:
            kind, flag = "afwijking", True
        elif prev_active == 0 and abs(cur) >= 1:
            kind, flag = "nieuw", False
        elif prev_active == 1:
            kind, flag = "incidenteel", False
        else:
            kind, flag = "stabiel", False
        rows.append({"id": e["id"], "name": e["name"], "code": e["code"],
                     "hist": [round(h, 2) for h in hist], "avg": round(avg, 2), "close": round(cur, 2),
                     "dev": round(d, 1), "prev_year": round(ytd_prev, 2), "kind": kind, "flag": flag})
    order = {"verdwenen": 0, "afwijking": 1, "nieuw": 2, "incidenteel": 3, "stabiel": 4, "zonder relatie": 5}
    rows.sort(key=lambda r: (order[r["kind"]], -abs(r["avg"]) if r["kind"] == "verdwenen" else -abs(r["dev"])))
    gone = [r for r in rows if r["kind"] == "verdwenen"]
    dev = [r for r in rows if r["kind"] == "afwijking"]
    new = [r for r in rows if r["kind"] == "nieuw"]
    label = "klanten" if which == "omzet" else "crediteuren"
    st = "err" if gone else ("warn" if dev else ("ok" if rows else "na"))
    parts = []
    if gone:
        parts.append(f"{len(gone)} terugkerende {label} ontbreken in {MAAND[CP-1]} (samen gemiddeld {eur(sum(abs(r['avg']) for r in gone),0)} per maand)")
    if dev:
        parts.append(f"{len(dev)} met een afwijking ≥ 40%")
    if new:
        parts.append(f"{len(new)} nieuw in {MAAND[CP-1]}")
    none = next((r for r in rows if r["kind"] == "zonder relatie"), None)
    if none and (abs(none["close"]) >= 1 or abs(none["avg"]) >= 1):
        parts.append(f"boekingen zonder relatie: {eur(none['close'],0)} in {MAAND[CP-1]} tegenover gemiddeld {eur(none['avg'],0)}")
    detail = "; ".join(parts) if parts else (f"Alle {len(rows)} actieve {label} boeken in lijn met {HIST_LABEL}" if rows else f"Geen {label} met mutaties in de laatste 4 maanden")
    return {"id": f"cons_rel_{which}", "cat": "consistentie", "status": st,
            "title": "Consistentie per klant (omzet)" if which == "omzet" else "Crediteuren-check (inkoop per leverancier)",
            "detail": detail, "rows": rows, "n_gone": len(gone), "n_dev": len(dev), "n_new": len(new),
            "totals": {"close": round(sum(r["close"] for r in rows), 2), "avg": round(sum(r["avg"] for r in rows), 2)}}

def check_verloop(adm):
    rev = codes(adm, REV_T); cost = cost_codes(adm)
    keys = LAST13
    rev_s = [0.0 - v for v in series(adm, rev, keys)]
    cost_s = series(adm, cost, keys)
    res_s = [round(a - b, 2) for a, b in zip(rev_s, cost_s)]
    labels = [f"{MAAND_K[p-1]} {str(y)[2:]}" for (y, p) in keys]
    prev_year_same = [0.0 - v for v in series(adm, rev, [(y - 1, p) for (y, p) in keys])]
    cost_py = series(adm, cost, [(y - 1, p) for (y, p) in keys])
    cur_rev, cur_cost = rev_s[-1], cost_s[-1]
    avg_rev = sum(rev_s[-4:-1]) / 3; avg_cost = sum(cost_s[-4:-1]) / 3
    d_rev, d_cost = dev_pct(cur_rev, avg_rev), dev_pct(cur_cost, avg_cost)
    yoy = dev_pct(cur_rev, prev_year_same[-1]) if abs(prev_year_same[-1]) > 0.005 else None
    flags = []
    if abs(d_rev) >= 25 and abs(cur_rev - avg_rev) >= 250:
        flags.append(f"omzet {d_rev:+.0f}% t.o.v. gemiddelde {HIST_LABEL}")
    if abs(d_cost) >= 25 and abs(cur_cost - avg_cost) >= 250:
        flags.append(f"kosten {d_cost:+.0f}% t.o.v. gemiddelde {HIST_LABEL}")
    margin = [(r / v * 100 if abs(v) > 0.005 else None) for r, v in zip(res_s, rev_s)]
    st = "warn" if flags else ("ok" if any(abs(v) > 0 for v in rev_s + cost_s) else "na")
    detail = ("; ".join(flags) if flags else f"Omzet en kosten van {MAAND[CP-1]} liggen binnen 25% van het gemiddelde {HIST_LABEL}")
    if yoy is not None:
        detail += f"; omzet {yoy:+.0f}% t.o.v. {MAAND[CP-1]} {PY}"
    return {"id": "verloop", "cat": "consistentie", "status": st, "title": "Logisch maandverloop omzet, kosten en resultaat",
            "detail": detail, "labels": labels, "rev": rev_s, "cost": cost_s, "res": res_s,
            "rev_py": prev_year_same, "cost_py": cost_py, "margin": margin,
            "kpi": {"rev": cur_rev, "cost": cur_cost, "res": res_s[-1], "d_rev": round(d_rev, 1), "d_cost": round(d_cost, 1),
                    "yoy": None if yoy is None else round(yoy, 1)}}

def check_outliers(adm):
    """Boekingsregels close-maand die > 3× stdev van het rekeninggemiddelde (close-jaar) liggen."""
    gl = adm["gl"]
    by_gl = collections.defaultdict(list)
    for r in adm["lines"]:
        if str(r["financial_year"]) == str(CY) and int(r.get("type") or 0) not in (310, 50):
            by_gl[r["gl_account_code"]].append(r)
    BANK_T = {10, 12, 14, 16}
    TRANSFER_KW = ("overboeking", "interne", "spaar", "eigen rekening", "transfer", "sweep")
    hits = []
    for c, rs in by_gl.items():
        amts = [f(r["amount_dc"]) for r in rs]
        if len(amts) < 3:
            continue
        avg = statistics.fmean(amts); sd = statistics.pstdev(amts)
        for r in rs:
            if int(r["financial_period"]) != CP:
                continue
            a = f(r["amount_dc"])
            if gl.get(c, {}).get("type") in BANK_T and any(k in (r.get("description") or "").lower() for k in TRANSFER_KW):
                continue
            if abs(avg) < 50 and sd < 50:
                if abs(a) < 10000:
                    continue
                reason = "≥ € 10.000 op een rekening met gemiddelde ≈ 0"
            else:
                if not (sd > 0 and abs(a - avg) > 3 * sd and abs(a - avg) >= 250):
                    continue
                reason = "> 3× standaarddeviatie van het rekeninggemiddelde"
            hits.append({"date": r["date"][:10], "amount": round(a, 2), "gl": glref(adm, c),
                         "description": (r.get("description") or "")[:70], "relation": clean(r.get("account_name")),
                         "entry": r.get("entry_number"), "journal": r.get("journal_code"),
                         "avg": round(avg, 2), "sd": round(sd, 2), "reason": reason})
    hits.sort(key=lambda h: -abs(h["amount"]))
    return {"id": "outliers", "cat": "consistentie", "status": "warn" if hits else ("ok" if by_gl else "na"),
            "title": f"Opvallende boekingen in {MAAND[CP-1]} (outliers)",
            "detail": (f"{len(hits)} boekingsregel(s) vallen statistisch buiten het normale patroon van hun rekening" if hits
                       else ("Geen boekingsregels buiten het normale patroon per rekening" if by_gl
                             else f"Niet te controleren: de boekingsregels van {CY} zijn niet opgehaald (bestand lines)")), "rows": hits[:25]}

def check_banksaldi(adm):
    rows = []
    for j in adm["journals"]:
        if not j.get("gl"):
            continue
        glc = j["gl"]; t = adm["gl"].get(glc, {}).get("type")
        if t not in (10, 12, 14, 16):
            continue
        ents = [e for e in adm["bankentries"] if str(e["journal_code"]) == str(j["code"]) and yp(e) <= (CY, CP)]
        gl_saldo = saldo(adm, glc)
        if not ents:
            rows.append({"journal": j["desc"], "code": j["code"], "iban": j.get("iban"), "cur": j["cur"], "gl": glref(adm, glc, 1, CP),
                         "gl_saldo": gl_saldo, "stmt_saldo": None, "stmt_period": None, "stmt_nr": None, "diff": None,
                         "status": "na" if abs(gl_saldo) < 1 and t == 10 else ("warn" if abs(gl_saldo) >= 1 else "na"),
                         "note": "Geen bankafschrift geboekt" + (" terwijl de grootboekrekening wel een saldo heeft" if abs(gl_saldo) >= 1 else "")})
            continue
        ents.sort(key=lambda e: (yp(e), int(e["entry_number"])))
        last = ents[-1]
        stmt = f(last["closing_balance_fc"])
        in_close = yp(last) == (CY, CP)
        if j["cur"] != "EUR":
            status, diff, note = "warn", None, f"Vreemde valuta ({j['cur']}): afschriftsaldo {eur(stmt)[2:]} {j['cur']} niet één-op-één te vergelijken met het EUR-grootboeksaldo; controleer koersherwaardering"
        else:
            diff = round(gl_saldo - stmt, 2)
            status = "ok" if abs(diff) < 1 else ("warn" if abs(diff) < 2500 else "err")
            note = ("Grootboek sluit aan op het laatste afschrift" if abs(diff) < 1
                    else f"Grootboeksaldo wijkt {eur(abs(diff))} af van het laatste afschrift")
            if not in_close:
                note += f"; laatste afschrift is van periode {last['financial_period']}/{last['financial_year']}, geen afschrift in {MAAND[CP-1]}"
                if status == "ok" and (abs(gl_saldo) >= 1 or abs(stmt) >= 1):
                    status = "warn"
        rows.append({"journal": j["desc"], "code": j["code"], "iban": j.get("iban"), "cur": j["cur"], "gl": glref(adm, glc, 1, CP),
                     "gl_saldo": gl_saldo, "stmt_saldo": round(stmt, 2), "stmt_period": f"{last['financial_period']}/{last['financial_year']}",
                     "stmt_nr": last["entry_number"], "diff": diff, "status": status, "note": note})
    order = {"err": 0, "warn": 1, "ok": 2, "na": 3}
    rows.sort(key=lambda r: order[r["status"]])
    worst = min((order[r["status"]] for r in rows), default=3)
    st = [k for k, v in order.items() if v == worst][0]
    n_bad = sum(1 for r in rows if r["status"] in ("err", "warn"))
    return {"id": "bank", "cat": "balans", "status": st, "title": "Banksaldi versus balans",
            "detail": (f"{n_bad} van {len(rows)} bank-/kasdagboeken sluiten niet aan of missen een afschrift in {MAAND[CP-1]}" if n_bad
                       else f"Alle {len(rows)} bankdagboeken sluiten aan op het laatste afschrift"), "rows": rows}

def check_tussenrekeningen(adm):
    # Exact heeft geen eigen type voor tussenrekeningen: trefwoorden, alleen binnen balansrekeningen
    # van het type General (90) of Other assets (32), plus rekeningen die er expliciet zo heten.
    KW = ("kruispost", "tussenrek", "uitzoek", "vraagpost", "nog te ontvangen", "nog te betalen", "suspense",
          "clearing", "mollie", "stripe", "paypal", "adyen", "buckaroo", "psp", "incasso",
          "betalingen onderweg", "gelden onderweg")
    STRUCT_KW = ("overlopend", "overloop", "transitoria", "uitgesteld", "vooruit", "deferred", "accrued",
                 "goederen onderweg", "prepaid", "onderhanden", "wip")
    BAL = {r for r in codes(adm, bt="B")}
    # Een rekening die op beide lijsten past ("tussenrekening uitgestelde omzet") is een
    # overlooprekening: uitgestelde omzet en kosten mogen bewust een saldo hebben.
    kw_struct = set(codes(adm, kw=STRUCT_KW, bt="B"))
    cs = set(codes(adm, kw=KW, bt="B")) - set(codes(adm, types={10, 12, 14, 16, 20, 22, 24})) - kw_struct
    # 26 (Prepaid expenses) en 27 (Accrued expenses) mogen structureel een saldo hebben
    struct = (kw_struct | set(codes(adm, types={26, 27}))) & BAL
    struct -= cs
    rows = []
    for group, cset in (("tussen", cs), ("overloop", struct)):
        for c in sorted(cset):
            s = saldo(adm, c)
            hist = [saldo(adm, c, y, p) for (y, p) in HIST_ASC]
            m = mut(adm, c, CY, CP)
            if abs(s) < 0.005 and all(abs(h) < 0.005 for h in hist) and abs(m) < 0.005:
                continue
            if group == "tussen":
                status = st_amount(s, 1.0, 2500.0)
                note = "Saldo loopt af naar nul" if status == "ok" else f"Saldo op einde {MAAND[CP-1]} niet nul"
            else:
                jump = abs(s - hist[-1]) if hist else 0
                base = max(abs(hist[-1]), 1.0)
                status = "warn" if (jump / base >= 0.5 and jump >= 2500) else "ok"
                note = "Structurele overlooprekening; alleen sprongen worden gemeld" if status == "ok" else f"Sprong van {eur(jump,0)} t.o.v. vorige maand"
            rows.append({"gl": glref(adm, c), "group": group, "hist": hist, "close": s, "mut": round(m, 2), "status": status, "note": note})
    order = {"err": 0, "warn": 1, "ok": 2, "na": 3}
    rows.sort(key=lambda r: (order[r["status"]], r["group"] != "tussen", -abs(r["close"])))
    bad = [r for r in rows if r["status"] != "ok"]
    st = "err" if any(r["status"] == "err" for r in rows) else ("warn" if bad else ("ok" if rows else "na"))
    return {"id": "tussen", "cat": "balans", "status": st, "title": "Tussenrekeningen en overlooprekeningen",
            "detail": (f"{len(bad)} rekening(en) met een saldo dat niet naar nul loopt of een onverwachte sprong maakt" if bad
                       else ("Alle tussenrekeningen staan op nul; overlooprekeningen zonder sprongen" if rows else "Geen tussenrekeningen met saldo of mutaties")),
            "rows": rows}

def check_rc(adm, all_adms):
    # Type 65 (Intercompany) is het eigen Exact-type; daarnaast trefwoorden, want veel
    # rekeningschema's zetten rekening-courant op type 32 of 90. Betaalproviders ("rekening courant
    # <provider>") horen bij de tussenrekeningen, niet hier.
    KW = ("rekening courant", "rekening-courant", "r/c", "rc ", "intercompany", "current account", "groepsmaatschapp")
    PSP = ("paypal", "mollie", "stripe", "adyen", "buckaroo", "psp")
    def rc_codes(a):
        found = set(codes(a, kw=KW, bt="B")) | set(codes(a, types={65}))
        return sorted(c for c in found if not any(k in a["gl"][c]["desc"].lower() for k in PSP))
    def token(name):
        t = (name or "").split()
        return t[0].lower() if t and len(t[0]) >= 3 else None
    cs = rc_codes(adm)
    rows = []
    for c in cs:
        s = saldo(adm, c)
        if abs(s) < 0.005 and all(abs(saldo(adm, c, y, p)) < 0.005 for (y, p) in HIST_ASC):
            continue
        # spiegel zoeken in de andere administraties: de tegenrekening noemt deze administratie,
        # of deze rekening noemt de andere administratie en die heeft precies een RC-rekening met saldo
        mirror = None
        me, desc = token(adm["name"]), adm["gl"][c]["desc"].lower()
        for o in all_adms:
            if o is adm:
                continue
            other, cands = token(o["name"]), rc_codes(o)
            named = [oc for oc in cands if me and me in o["gl"][oc]["desc"].lower()]
            if other and other in desc and named:
                pick = min(named, key=lambda oc: abs(saldo(o, oc) + s))
            elif other and other in desc:
                live = [oc for oc in cands if abs(saldo(o, oc)) >= 0.005]
                pick = live[0] if len(live) == 1 else None
            else:
                pick = None
            if pick:
                mirror = {"admin": o["name"], "division": o["division"], "gl": glref(o, pick), "saldo": saldo(o, pick)}
        diff = None if not mirror else round(s + mirror["saldo"], 2)
        status = "warn" if mirror is None else ("ok" if abs(diff) < 1 else "err")
        rows.append({"gl": glref(adm, c), "close": s, "mirror": mirror, "diff": diff, "status": status,
                     "note": "Geen spiegelrekening in de gekoppelde administraties gevonden" if mirror is None else
                             ("Spiegelt met tegenpartij (som = 0)" if status == "ok" else f"Som van beide posities is {eur(diff)}, hoort 0 te zijn")})
    st = ("err" if any(r["status"] == "err" for r in rows) else "warn" if any(r["status"] == "warn" for r in rows) else "ok") if rows else "na"
    return {"id": "rc", "cat": "balans", "status": st, "title": "Rekening-courantposities (ook tussen administraties)",
            "detail": (f"{len(rows)} RC-positie(s) gevonden" if rows else
                       "Geen rekening-courantrekeningen met saldo in deze administratie (gezocht op type Intercompany en op omschrijving: rekening-courant, R/C, intercompany)"),
            "rows": rows}

def check_voorzieningen(adm, recv_rows):
    KW = ("voorzien", "provision", "garantie", "dubieu")
    cs = codes(adm, kw=KW, bt="B")
    rev = codes(adm, REV_T)
    rows = []
    for c in cs:
        s = saldo(adm, c)
        if abs(s) < 0.005 and not adm["per"].get(c):
            continue
        dot = -mut(adm, c, CY, CP)
        omz = -sum(mut(adm, r, CY, CP) for r in rev)
        ratio = dot / omz * 100 if abs(omz) > 0.005 else None
        hr = []
        for (y, p) in HIST_ASC:
            d = -sum(mut(adm, c, y, p) for _ in [0]); o = -sum(mut(adm, r, y, p) for r in rev)
            hr.append(d / o * 100 if abs(o) > 0.005 else None)
        avg_ratio = statistics.fmean([h for h in hr if h is not None]) if any(h is not None for h in hr) else None
        status = "ok"
        if abs(omz) > 0.005 and abs(dot) < 0.005:
            status = "warn"
        elif ratio is not None and avg_ratio is not None and abs(avg_ratio) > 0.005 and abs(ratio - avg_ratio) / abs(avg_ratio) >= 0.25:
            status = "warn"
        rows.append({"gl": glref(adm, c), "saldo": s, "dotatie": round(dot, 2), "omzet": round(omz, 2),
                     "ratio": None if ratio is None else round(ratio, 2), "avg_ratio": None if avg_ratio is None else round(avg_ratio, 2), "status": status})
    # Debiteurenrisico: vervallen > 90 dagen zonder voorziening dubieuze debiteuren
    overdue90 = round(sum(r["amt"] for r in recv_rows if r["days"] > 90), 2)
    has_dd = any("dubieu" in adm["gl"][c]["desc"].lower() for c in cs)
    risk = {"overdue90": overdue90, "has_provision": has_dd}
    if rows:
        st = "warn" if any(r["status"] == "warn" for r in rows) else "ok"
        detail = f"{len(rows)} voorzieningsrekening(en); dotatie {MAAND[CP-1]} vergeleken met omzet en het gemiddelde percentage {HIST_LABEL}"
    else:
        st = "na"; detail = "Geen voorzieningsrekeningen in het rekeningschema (gezocht op voorziening, garantie, dubieuze debiteuren)"
    if overdue90 >= 1000 and not has_dd:
        st = "warn" if st in ("ok", "na") else st
        detail += f". Wel {eur(overdue90,0)} aan debiteuren > 90 dagen vervallen zonder voorziening dubieuze debiteuren"
    return {"id": "voorz", "cat": "balans", "status": st, "title": "Voorzieningen in verhouding tot de omzet", "detail": detail, "rows": rows, "risk": risk}

def check_afschrijvingen(adm):
    # Vaste activa = type 30. Type 32 (Other assets) bevat ook deelnemingen, leningen en kruisposten
    # en telt hier dus niet mee.
    dep = codes(adm, types={122}); acc = codes(adm, types={35}); fa = codes(adm, types={30})
    booked_close = round(sum(mut(adm, c, CY, CP) for c in dep), 2)
    ser = series(adm, dep, [(CY, p) for p in range(1, CP + 1)])
    fa_saldo = round(sum(saldo(adm, c) for c in fa), 2)
    acc_saldo = round(sum(saldo(adm, c) for c in acc), 2)
    close_end = datetime.date(CY, CP, 1)
    arows = []; expected_month = 0.0; expected_cum = 0.0
    # Boekt de administratie de afschrijving buiten de activamodule (memoriaal), dan blijven
    # DepreciatedAmount en DepreciatedPeriods voor elk activum 0: per activum valt er dan niets te toetsen.
    reg_tracks = any(f(a.get("depreciated_amount")) or int(a.get("depreciated_periods") or 0)
                     for a in adm["assets"] if int(a.get("status") or 1) == 1)
    for a in adm["assets"]:
        try:
            if int(a.get("status") or 1) != 1:
                continue
            start = datetime.date.fromisoformat(str(a["start_date"])[:10])
        except (TypeError, ValueError, KeyError):
            continue   # geen bruikbare startdatum: niet te toetsen
        life = int(a.get("life_months") or 0)   # afschrijvingsduur in maanden; 0 = methode niet herkend
        months = (CY - start.year) * 12 + (CP - start.month) + 1 if start <= datetime.date(CY, CP, 28) else 0
        per_month = (f(a["investment"]) - f(a.get("residual") or 0)) / life if life else 0
        exp_cum = round(min(months, life) * per_month, 2) if months > 0 and life else 0
        expected_month += per_month if life and 0 < months <= life else 0
        expected_cum += exp_cum
        gap = round(exp_cum - f(a.get("depreciated_amount") or 0), 2) if (life and reg_tracks) else 0.0
        arows.append({"id": a["id"], "code": a["code"], "desc": a["description"], "group": a.get("group"), "investment": f(a["investment"]),
                      "start": a["start_date"][:10], "method": a.get("method"), "months_due": months, "per_month": round(per_month, 2),
                      "expected_cum": exp_cum, "depreciated": f(a.get("depreciated_amount") or 0), "periods": int(a.get("depreciated_periods") or 0),
                      "gap": gap, "status": "na" if not (life and reg_tracks) else
                                            ("ok" if abs(gap) < 1 else ("warn" if abs(gap) < 500 else "err"))})
    arows.sort(key=lambda r: -abs(r["gap"]))
    glrows = [{"gl": glref(adm, c, 1, CP), "ytd": round(sum(mut(adm, c, CY, p) for p in range(1, CP + 1)), 2), "close": round(mut(adm, c, CY, CP), 2),
               "missing": [MAAND_K[p - 1] for p in range(1, CP + 1) if abs(mut(adm, c, CY, p)) < 0.005]}
              for c in dep if adm["per"].get(c) or any(abs(mut(adm, c, PY, p)) > 0 for p in range(1, 13))]
    all_known = bool(arows) and all(a.get("life_months") for a in adm["assets"] if int(a.get("status") or 1) == 1)
    book_value = round(fa_saldo + acc_saldo, 2)   # aanschafwaarde min cumulatieve afschrijving (credit)
    if not arows and abs(fa_saldo) < 1:
        st, detail = "na", "Geen vaste activa en geen activaregister; afschrijving niet van toepassing"
    elif abs(booked_close) < 0.005 and all_known and expected_month < 0.005:
        st, detail = "ok", f"Alle {len(arows)} actieve activa in het register zijn volledig afgeschreven; geen afschrijving verwacht in {MAAND[CP-1]}"
    elif arows and abs(booked_close) < 0.005:
        st = "err"
        detail = (f"{len(arows)} activa in het register (aanschaf {eur(sum(r['investment'] for r in arows),0)}), verwachte afschrijving ≈ {eur(expected_month)} per maand, "
                  f"maar in {MAAND[CP-1]} is niets afgeschreven" + (f"; achterstand {eur(sum(r['gap'] for r in arows))}" if reg_tracks else ""))
    elif abs(fa_saldo) >= 1 and abs(booked_close) < 0.005 and book_value < 1:
        st, detail = "ok", f"Vaste activa ({eur(fa_saldo,0)}) zijn volledig afgeschreven; geen afschrijving verwacht in {MAAND[CP-1]}"
    elif abs(fa_saldo) >= 1 and abs(booked_close) < 0.005:
        st, detail = "err", f"Vaste activa op de balans ({eur(fa_saldo,0)}, boekwaarde {eur(book_value,0)}) maar geen afschrijving geboekt in {MAAND[CP-1]}"
    else:
        prev = [sum(mut(adm, c, y, p) for c in dep) for (y, p) in HIST]
        avg = sum(prev) / 3
        st = "warn" if (abs(avg) > 0.005 and abs(dev_pct(booked_close, avg)) >= 10) else "ok"
        detail = f"Afschrijving {MAAND[CP-1]}: {eur(booked_close)} (gemiddelde {HIST_LABEL}: {eur(avg)})"
        if all_known and expected_month >= 0.005:
            detail += f"; verwacht uit het activaregister: {eur(expected_month)}"
            if abs(booked_close - expected_month) >= max(1.0, 0.1 * expected_month):
                st = "warn"
    reg_total = round(sum(r["investment"] for r in arows), 2)
    if arows and abs(fa_saldo) >= 1 and reg_total < 0.9 * abs(fa_saldo):
        detail += f". Let op: het activaregister dekt {eur(reg_total,0)} van {eur(fa_saldo,0)} vaste activa op de balans; de afschrijving loopt dus grotendeels buiten het register (handmatig memoriaal)"
    if arows and not reg_tracks:
        detail += ". Het activaregister houdt geen afgeschreven bedrag bij (afschrijving loopt via memoriaal); per activum is alleen de verwachte afschrijving berekend"
    unknown = [a for a in adm["assets"] if int(a.get("status") or 1) == 1 and not a.get("life_months")]
    if unknown:
        detail += f". Van {len(unknown)} activa is de afschrijvingsduur niet uit de methode-omschrijving af te leiden; die zijn niet getoetst"
    return {"id": "afschr", "cat": "periode", "status": st, "title": "Afschrijvingen en aansluiting activaregister", "detail": detail,
            "assets": arows, "glrows": glrows, "series": ser, "fa_saldo": fa_saldo, "acc_saldo": acc_saldo,
            "booked_close": booked_close, "expected_month": round(expected_month, 2)}

def check_loon(adm):
    loon = codes(adm, types={125}); bal = codes(adm, types={25, 27})
    close = round(sum(mut(adm, c, CY, CP) for c in loon), 2)
    ytd = round(sum(mut(adm, c, CY, p) for c in loon for p in range(1, CP + 1)), 2)
    prev_any = any(abs(mut(adm, c, PY, p)) > 0 for c in loon for p in range(1, 13))
    hist_active = sum(1 for (y, p) in HIST if abs(sum(mut(adm, c, y, p) for c in loon)) >= 1)
    brows = [{"gl": glref(adm, c, 1, CP), "close": saldo(adm, c), "prev": saldo(adm, c, *HIST[0])} for c in bal
             if abs(saldo(adm, c)) >= 1 or abs(saldo(adm, c, *HIST[0])) >= 1]
    if abs(ytd) < 0.005 and not prev_any:
        st, detail = "na", "Geen personeelskosten dit en vorig jaar; loonjournaal niet van toepassing"
    elif abs(close) < 0.005 and hist_active >= 2:
        st, detail = "err", f"Loonjournaal {MAAND[CP-1]} ontbreekt (YTD wel {eur(ytd,0)} aan personeelskosten)"
    elif abs(close) < 0.005:
        st, detail = "na", (f"Geen personeelskosten in {MAAND[CP-1]}; in {HIST_LABEL} ook niet of alleen incidenteel "
                            f"(YTD {eur(ytd,0)}), dus geen maandelijks loonjournaal verwacht")
    else:
        st, detail = ("warn" if any(abs(r["close"]) >= 2500 for r in brows) else "ok"), f"Loonjournaal geboekt: {eur(close)}"
    return {"id": "loon", "cat": "periode", "status": st, "title": "Loonjournaal en loonbalansrekeningen", "detail": detail, "rows": brows, "close": close, "ytd": ytd,
            "series": series(adm, loon, [(CY, p) for p in range(1, CP + 1)])}

def check_btw(adm):
    cs = codes(adm, types={24})
    rows = []
    for c in cs:
        s = saldo(adm, c); m = mut(adm, c, CY, CP)
        if abs(s) < 0.005 and abs(m) < 0.005:
            continue
        rows.append({"gl": glref(adm, c, 1, CP), "close": s, "mut": round(m, 2), "prev": saldo(adm, c, *HIST[0])})
    net = round(sum(r["close"] for r in rows), 2)
    # saldo hoort ongeveer gelijk te zijn aan de mutaties van het lopende aangiftetijdvak
    q_start = ((CP - 1) // 3) * 3 + 1 if BTW_TIJDVAK == "kwartaal" else CP
    # De aangifte van het vorige tijdvak boekt Exact als boekingstype 50, in de eerste periode van
    # het lopende tijdvak. Die boeking ruimt het oude saldo op en hoort dus niet bij de mutaties
    # van het lopende tijdvak.
    q_mut = round(sum(mut(adm, c, CY, p) - adm["per50"].get(c, {}).get((CY, p), 0.0)
                      for c in cs for p in range(q_start, CP + 1)), 2)
    older = round(net - q_mut, 2)
    st = "na" if not rows else ("ok" if abs(older) < 250 else ("warn" if abs(older) < 5000 else "err"))
    return {"id": "btw", "cat": "periode", "status": st, "title": "Btw-positie",
            "detail": ("Geen btw-rekeningen (type 24) met saldo" if not rows else
                       (f"Netto btw-positie {eur(net)}; {eur(abs(older))} daarvan stamt van vóór {BTW_LABEL} (nog niet afgedragen of niet afgeletterd?)"
                        if abs(older) >= 250 else f"Netto btw-positie {eur(net)} sluit aan op {BTW_LABEL}")),
            "rows": rows, "net": net, "q_mut": q_mut, "older": older, "tijdvak": BTW_TIJDVAK}

def check_perioden(adm):
    """Dagboekstatus per periode (Read/JournalStatusList). Open dagboeken in de te sluiten maand zijn
    normaal (die sluit de gebruiker na de controle zelf); open dagboeken in eerdere maanden van het jaar niet."""
    rows = adm["journalstatus"]
    if not rows:
        return {"id": "perioden", "cat": "periode", "status": "na", "title": "Dagboekstatus per periode",
                "detail": "Dagboekstatus niet opgehaald (Read/JournalStatusList)", "rows": []}
    def is_closed(r):
        sd = str(r.get("status_description") or "").lower()
        if sd:
            return any(k in sd for k in ("gesloten", "closed", "afgesloten"))
        return str(r.get("status")) in ("1", "C", "c")
    out = []
    for r in rows:
        try:
            y, p = int(r.get("year")), int(r.get("period"))
        except (TypeError, ValueError):
            continue
        if y != CY or p > CP:
            continue
        out.append({"journal": str(r.get("journal") or ""), "desc": clean(r.get("journal_description")),
                    "period": p, "closed": is_closed(r), "status_text": clean(str(r.get("status_description") or r.get("status") or ""))})
    out.sort(key=lambda x: (x["period"], x["journal"]))
    earlier_open = [r for r in out if r["period"] < CP and not r["closed"]]
    close_open = [r for r in out if r["period"] == CP and not r["closed"]]
    st = "warn" if earlier_open else ("ok" if out else "na")
    if earlier_open:
        per = sorted({r["period"] for r in earlier_open})
        detail = f"{len(earlier_open)} dagboek(en) staan nog open in eerdere periodes ({', '.join(MAAND_K[p-1] for p in per)})"
    elif close_open:
        detail = f"Eerdere periodes zijn gesloten; in {MAAND[CP-1]} staan nog {len(close_open)} dagboek(en) open. Sluiten doe je zelf in Exact, na deze controles"
    else:
        detail = f"Alle dagboeken t/m {MAAND[CP-1]} zijn gesloten"
    return {"id": "perioden", "cat": "periode", "status": st, "title": "Dagboekstatus per periode",
            "detail": detail, "rows": [r for r in out if not r["closed"]][:60],
            "n_open_close": len(close_open), "n_open_earlier": len(earlier_open)}

def open_rows(items, close_end, sign):
    """sign = -1 voor debiteuren (Cashflow/Receivables: een factuur is negatief), +1 voor crediteuren.
    Een creditnota heeft het omgekeerde teken en telt dus negatief mee."""
    rows = []
    for r in items:
        dd = datetime.date.fromisoformat(r["due_date"][:10]) if r.get("due_date") else close_end
        days = (close_end - dd).days
        rows.append({"id": r.get("account") or "", "name": clean(r.get("account_name")), "amt": round(sign * f(r["amount_dc"]), 2),
                     "invoice": r.get("invoice_number"), "invoice_date": (r.get("invoice_date") or "")[:10], "due": (r.get("due_date") or "")[:10],
                     "days": max(days, 0), "description": (r.get("description") or "")[:50]})
    rows.sort(key=lambda x: (-x["days"], -x["amt"]))
    return rows

def buckets(rows):
    b = collections.OrderedDict([("nog niet vervallen", 0.0), ("1-30 dagen", 0.0), ("31-60 dagen", 0.0), ("61-90 dagen", 0.0), ("> 90 dagen", 0.0)])
    for r in rows:
        d = r["days"]
        k = "nog niet vervallen" if d <= 0 else "1-30 dagen" if d <= 30 else "31-60 dagen" if d <= 60 else "61-90 dagen" if d <= 90 else "> 90 dagen"
        b[k] += r["amt"]
    return {k: round(v, 2) for k, v in b.items()}

def check_openposten(adm, kind, rows, gl_types, flow_codes, flow_sign):
    gl_saldo = round(sum(saldo(adm, c) for c in codes(adm, types=gl_types)), 2)
    tot = round(sum(r["amt"] for r in rows), 2)
    # Open posten zijn een momentopname van nu. Vergelijk ze daarom met het grootboeksaldo van nu
    # (einde maand plus de boekingen daarna), anders is elk verschil alleen tijdsverschil.
    after = round(sum(mut(adm, c, y, p) for c in codes(adm, types=gl_types) for (y, p) in adm["per"].get(c, {}) if (y, p) > (CY, CP)), 2)
    gl_now = round(gl_saldo + after, 2)
    signed = gl_now if kind == "debiteuren" else -gl_now
    diff = round(signed - tot, 2)
    flow12 = abs(sum(mut(adm, c, y, p) for c in flow_codes for (y, p) in LAST13[1:]))
    dso = round(tot / flow12 * 365, 0) if flow12 > 0 else None
    b = buckets(rows)
    vervallen = round(sum(v for k, v in b.items() if k != "nog niet vervallen"), 2)
    st = "ok"
    if abs(diff) >= 1:
        st = "warn"
    if b["> 90 dagen"] >= 1000:
        st = "warn"
    if not rows and abs(gl_saldo) < 1:
        st = "na"
    label = "Debiteuren" if kind == "debiteuren" else "Crediteuren"
    return {"id": kind, "cat": "open", "status": st, "title": f"{label}: openstaande posten en aansluiting grootboek",
            "detail": (f"Open {eur(tot,0)} ({len(rows)} posten), waarvan {eur(vervallen,0)} vervallen en {eur(b['> 90 dagen'],0)} ouder dan 90 dagen; "
                       + ("grootboek sluit aan op de open posten" if abs(diff) < 1 else
                          f"grootboek (nu) wijkt {eur(diff)} af van de open posten: niet-gekoppelde ontvangsten of betalingen, of posten in een betaal- of incassobatch")),
            "rows": rows[:40], "total": tot, "gl_saldo": gl_saldo, "gl_now": gl_now, "diff": diff, "after_close": after, "buckets": b, "vervallen": vervallen,
            "dso": dso, "n": len(rows)}

def kpis(adm, checks):
    vl = next(c for c in checks if c["id"] == "verloop")
    bank_total = round(sum(saldo(adm, c) for c in codes(adm, types={10, 12, 14, 16})), 2)
    return {"omzet": vl["kpi"]["rev"], "kosten": vl["kpi"]["cost"], "resultaat": vl["kpi"]["res"],
            "d_omzet": vl["kpi"]["d_rev"], "d_kosten": vl["kpi"]["d_cost"], "yoy": vl["kpi"]["yoy"],
            "liquide": bank_total,
            "n_err": sum(1 for c in checks if c["status"] == "err"), "n_warn": sum(1 for c in checks if c["status"] == "warn"),
            "n_ok": sum(1 for c in checks if c["status"] == "ok"), "n_na": sum(1 for c in checks if c["status"] == "na"),
            "n_lines_close": sum(1 for r in adm["lines"] if str(r["financial_year"]) == str(CY) and int(r["financial_period"]) == CP)}

ALL_DEP = {"glaccounts", "gl_period", "gl_total"}
DEPENDS = {"cons_rel_omzet": ALL_DEP | {"rev_rel"}, "cons_rel_inkoop": ALL_DEP | {"cost_rel"},
           "outliers": ALL_DEP | {"lines"}, "debiteuren": ALL_DEP | {"recv"}, "crediteuren": ALL_DEP | {"pay"},
           "voorz": ALL_DEP | {"recv"}}

def analyse(adm, all_adms):
    close_end = datetime.date(CY + (CP // 12), CP % 12 + 1, 1) - datetime.timedelta(days=1)
    recv_rows = open_rows(adm["recv"], close_end, -1); pay_rows = open_rows(adm["pay"], close_end, 1)
    rev = codes(adm, REV_T); cost = cost_codes(adm)
    checks = [
        check_consistentie_gl(adm),
        check_consistentie_relaties(adm, "omzet"),
        check_consistentie_relaties(adm, "inkoop"),
        check_verloop(adm),
        check_outliers(adm),
        check_banksaldi(adm),
        check_tussenrekeningen(adm),
        check_rc(adm, all_adms),
        check_voorzieningen(adm, recv_rows),
        check_afschrijvingen(adm),
        check_loon(adm),
        check_btw(adm),
        check_perioden(adm),
        check_openposten(adm, "debiteuren", recv_rows, {20}, rev, -1),
        check_openposten(adm, "crediteuren", pay_rows, {22}, cost, 1),
    ]
    for c in checks:   # afgekapte bronbestanden maken de controle onbetrouwbaar
        hit = [k for k in adm.get("truncated", []) if k in DEPENDS.get(c["id"], ALL_DEP)]
        if hit:
            c["status"] = "na"
            c["detail"] = ("Niet te controleren: " + ", ".join(hit) + " is afgekapt op het rijmaximum van de query. "
                           "Haal het bestand opnieuw op via de export (zonder limit) of in delen.")
    return {"name": adm["name"], "division": adm["division"], "checks": checks, "kpi": kpis(adm, checks),
            "pnl": adm["pnl"], "gl_count": len(adm["gl"]), "base_url": adm.get("base_url") or "https://start.exactonline.nl"}

# admins.json: [{"prefix": "a1", "name": "<naam administratie>", "division": <administratienummer>,
#                "base_url": "https://start.exactonline.nl"}, ...]   (base_url optioneel, per land anders)
ADMS = []
for _a in json.load(open(os.path.join(WORK, "admins.json"), encoding="utf-8")):
    _adm = load(_a["prefix"], _a["name"], int(_a["division"]))
    _adm["truncated"] = truncated(_a["prefix"])
    for _k in _adm["truncated"]:
        print(f"WAARSCHUWING: {_a['prefix']}_{_k}.json heeft precies {LIMITS[_k]} rijen en is dus waarschijnlijk afgekapt.", file=sys.stderr)
    _base = str(_a.get("base_url") or "").rstrip("/")
    # alleen een Exact Online-startdomein (per land), anders de Nederlandse standaard
    _adm["base_url"] = _base if re.fullmatch(r"https://start\.exactonline\.[a-z]{2,3}(\.[a-z]{2})?", _base) else "https://start.exactonline.nl"
    ADMS.append(_adm)
out = {"generated": TODAY.isoformat(), "close_year": CY, "close_period": CP, "close_label": CLOSE_LABEL,
       "hist_label": HIST_LABEL, "hist_months": [MAAND_K[p - 1] for (y, p) in HIST_ASC], "close_month": MAAND_K[CP - 1],
       "admins": [analyse(a, ADMS) for a in ADMS]}
json.dump(out, open(os.path.join(WORK, "dashboard_data.json"), "w", encoding="utf-8"), indent=1, ensure_ascii=False, default=str)

for a in out["admins"]:
    print(f"== {a['name']} ({a['division']}) close {CLOSE_LABEL} ==")
    for c in a["checks"]:
        print(f"  [{c['status']:4}] {c['title']}: {c['detail'][:140]}")
    print("  KPI:", a["kpi"])
