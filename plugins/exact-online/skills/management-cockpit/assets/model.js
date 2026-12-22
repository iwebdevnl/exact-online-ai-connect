/* Adapters (connector-responses → genormaliseerde datasets) en het rekenmodel.
   De adapters accepteren de responsevormen van Exact Online AI Connect:
   - analyze_data: { success, results: { rows: [...] } } met groupBy-kolommen in snake_case en aggregatie-aliassen zoals opgegeven
   - read_operation: { success, data: [ { __metadata, ...velden } ], data_completeness, next_page? }
   - list_administrations: { administrations: [...] }
   Tekens volgen Exact: debet positief, credit negatief. */

const Adapters = (() => {
  const pick = (row, keys, dflt = null) => { for (const k of keys) if (row[k] !== undefined && row[k] !== null) return row[k]; return dflt; };
  const trim = v => (v == null ? null : String(v).trim());
  const num = v => (v == null || v === '' ? 0 : +v);
  const monthKey = v => { if (!v) return null; const s = String(v); return s.slice(0, 7); };
  const dateOnly = v => { if (!v) return null; return String(v).slice(0, 10); };
  const rowsOf = resp => {   // één response, of een lijst van responses (bijvoorbeeld opgesplitst per boekjaar)
    if (Array.isArray(resp)) return resp.flatMap(p => (p && p.results) ? rowsOf(p) : (p ? [p] : []));
    return (resp && resp.results && Array.isArray(resp.results.rows)) ? resp.results.rows : [];
  };
  const dataOf = resp => {
    if (Array.isArray(resp)) return resp.flatMap(p => (p && (p.data || p.results)) ? dataOf(p) : (Array.isArray(p) ? p : []));
    if (resp && Array.isArray(resp.data)) return resp.data;
    return rowsOf(resp);   // open posten via analyze_data of export
  };
  function assertOk(resp, name) {
    if (Array.isArray(resp)) { resp.forEach(p => assertOk(p, name)); return; }
    if (resp && resp.success === false) throw new Error(`${name}: ${resp.error || resp.message || 'mislukt'}`);
  }
  return {
    glMatrix(resp) {
      assertOk(resp, 'grootboekmatrix');
      return rowsOf(resp).map(r => ({
        month: monthKey(pick(r, ['Maand', 'maand'])),
        code: trim(pick(r, ['code', 'Code', 'gl_account_code', 'GLAccountCode'])),
        description: pick(r, ['description', 'Description', 'gl_account_description'], ''),
        type: +pick(r, ['type', 'Type'], 0),
        balanceType: pick(r, ['balance_type', 'BalanceType'], 'B'),
        amount: num(pick(r, ['Mutatie', 'mutatie', 'Beginstand', 'beginstand'])),
      })).filter(r => r.code);
    },
    revenueByCustomer(resp) {
      assertOk(resp, 'omzet per klant');
      return rowsOf(resp).map(r => ({
        month: monthKey(pick(r, ['Maand', 'maand'])),
        id: pick(r, ['account', 'Account']),
        code: trim(pick(r, ['account_code', 'AccountCode'])),
        name: pick(r, ['account_name', 'AccountName']),
        omzet: num(pick(r, ['Omzet', 'omzet'])),
      }));
    },
    itemMargin(resp) {
      assertOk(resp, 'marge per artikel');
      return rowsOf(resp).map(r => ({
        month: monthKey(pick(r, ['Maand', 'maand'])),
        code: trim(pick(r, ['item_code', 'ItemCode'])),
        desc: pick(r, ['item_description', 'ItemDescription']),
        group: trim(pick(r, ['item_group_code', 'ItemGroupCode'])),
        groupDesc: pick(r, ['item_group_description', 'ItemGroupDescription']),
        omzet: num(pick(r, ['Omzet', 'omzet'])),
        kostprijs: num(pick(r, ['Kostprijs', 'kostprijs'])),
        aantal: num(pick(r, ['Aantal', 'aantal'])),
      }));
    },
    costCenterPL(resp) {
      assertOk(resp, 'kostenplaatsen');
      return rowsOf(resp).map(r => ({
        month: monthKey(pick(r, ['Maand', 'maand'])),
        cc: trim(pick(r, ['cost_center', 'CostCenter'])),
        ccDesc: pick(r, ['cost_center_description', 'CostCenterDescription']),
        cu: trim(pick(r, ['cost_unit', 'CostUnit'])),
        cuDesc: pick(r, ['cost_unit_description', 'CostUnitDescription']),
        type: +pick(r, ['type', 'Type'], 0),
        amount: num(pick(r, ['Mutatie', 'mutatie'])),
      }));
    },
    budgets(resp) {
      assertOk(resp, 'budgetten');
      return dataOf(resp).map(r => ({
        year: +pick(r, ['ReportingYear', 'reporting_year'], 0),
        period: +pick(r, ['ReportingPeriod', 'reporting_period'], 0),
        code: trim(pick(r, ['GLAccountCode', 'gl_account_code'])),
        desc: pick(r, ['GLAccountDescription', 'gl_account_description'], ''),
        amount: num(pick(r, ['AmountDC', 'amount_dc'])),
        scenario: pick(r, ['BudgetScenarioCode', 'budget_scenario_code'], ''),
        scenarioDesc: pick(r, ['BudgetScenarioDescription', 'budget_scenario_description'], ''),
        costcenter: trim(pick(r, ['Costcenter', 'costcenter'])),
        item: trim(pick(r, ['ItemCode', 'item_code'])),
      })).filter(r => r.code && r.year && r.period);
    },
    // sign: -1 voor debiteuren (factuur staat negatief), +1 voor crediteuren; een creditnota wordt zo negatief en verlaagt het saldo
    openItems(resp, sign = 1) {
      assertOk(resp, 'openstaande posten');
      return dataOf(resp).map(r => ({
        id: pick(r, ['Account', 'account']),
        code: trim(pick(r, ['AccountCode', 'account_code'])),
        name: pick(r, ['AccountName', 'account_name'], 'Onbekend'),
        amount: sign * num(pick(r, ['AmountDC', 'amount_dc'])),
        signed: num(pick(r, ['AmountDC', 'amount_dc'])),
        invoiceDate: dateOnly(pick(r, ['InvoiceDate', 'invoice_date'])),
        dueDate: dateOnly(pick(r, ['DueDate', 'due_date'])),
        invoiceNumber: pick(r, ['InvoiceNumber', 'invoice_number']),
        description: pick(r, ['Description', 'description'], ''),
        status: +pick(r, ['Status', 'status'], 20),
      }));
    },
    administrations(resp) {
      const list = (resp && resp.administrations) || [];
      return list.map(a => ({
        code: +a.code, name: a.name, accountId: a.account_id, isCurrent: !!a.is_current, analytics: !!a.analytics, active: a.is_active !== false,
      })).filter(a => a.code);
    },
  };
})();

/* ------------------------------------------------------------------ rekenmodel */
const Model = (() => {
  const CAT_OF_TYPE = t => (t === 110 ? 'omzet' : t === 111 ? 'kostprijs' : t === 125 ? 'personeel'
    : (t === 120 || t === 121 || t === 123 || t === 126) ? 'overig' : t === 122 ? 'afschrijving' : t === 160 ? 'financieel'
    : (t === 130 || t === 140) ? 'bijzonder' : t === 150 ? 'belasting' : 'overigW');
  const CATS = ['omzet', 'kostprijs', 'personeel', 'overig', 'afschrijving', 'financieel', 'bijzonder', 'belasting', 'overigW'];
  const CAT_LABEL = { omzet: 'Omzet', kostprijs: 'Kostprijs van de omzet', personeel: 'Personeelskosten', overig: 'Overige bedrijfskosten',
    afschrijving: 'Afschrijvingen', financieel: 'Financiële baten en lasten', bijzonder: 'Bijzondere baten en lasten', belasting: 'Belastingen', overigW: 'Niet geclassificeerd (W&V)' };
  const TYPE_LABEL = { 10: 'Kas', 12: 'Bank', 14: 'Creditcard', 16: 'Betaaldiensten', 20: 'Debiteuren', 21: 'Vooruitbetaald debiteuren', 22: 'Crediteuren', 24: 'Btw', 25: 'Personeel te betalen', 26: 'Vooruitbetaalde kosten', 27: 'Nog te betalen kosten', 29: 'Vpb te betalen', 30: 'Vaste activa', 32: 'Overige activa', 35: 'Cumulatieve afschrijving', 40: 'Voorraad', 45: 'Voorzieningen', 50: 'Aandelenkapitaal', 52: 'Winstreserve', 55: 'Langlopende schulden', 60: 'Kortlopend deel schulden', 90: 'Algemeen', 100: 'Belasting te betalen',
    110: 'Omzet', 111: 'Kostprijs', 120: 'Overige kosten', 121: 'Verkoop-, algemene en beheerkosten', 122: 'Afschrijvingskosten', 123: 'R&D', 125: 'Personeelskosten', 126: 'Bedrijfskosten', 130: 'Bijzondere lasten', 140: 'Bijzondere baten', 150: 'Winstbelasting', 160: 'Rente' };

  const emptyPL = () => { const o = {}; for (const c of CATS) o[c] = 0; return o; };
  function derive(p) {
    p.brutomarge = p.omzet - p.kostprijs;
    p.ebitda = p.brutomarge - p.personeel - p.overig - p.overigW;
    p.ebit = p.ebitda - p.afschrijving;
    p.rvb = p.ebit - p.financieel - p.bijzonder;
    p.netto = p.rvb - p.belasting;
    p.kosten = p.kostprijs + p.personeel + p.overig + p.overigW + p.afschrijving + p.financieel + p.bijzonder + p.belasting;
    p.margePct = p.omzet ? p.brutomarge / p.omzet * 100 : null;
    p.ebitdaPct = p.omzet ? p.ebitda / p.omzet * 100 : null;
    p.nettoPct = p.omzet ? p.netto / p.omzet * 100 : null;
    return p;
  }
  // voeg een grootboekmutatie toe aan een W&V-bak met de juiste sign per categorie
  function addToPL(p, type, amount) {
    const c = CAT_OF_TYPE(type);
    if (c === 'omzet') p.omzet += -amount; else p[c] += amount;
  }

  function addMonths(key, n) { let [y, m] = key.split('-').map(Number); m += n; while (m > 12) { m -= 12; y++; } while (m < 1) { m += 12; y--; } return `${y}-${String(m).padStart(2, '0')}`; }
  function monthRange(from, to) { const out = []; let k = from; while (k <= to) { out.push(k); k = addMonths(k, 1); if (out.length > 400) break; } return out; }
  function daysInMonth(key) { const [y, m] = key.split('-').map(Number); return new Date(y, m, 0).getDate(); }

  function build(raw, opts) {
    const stand = opts.stand;                       // 'YYYY-MM-DD'
    const standMonth = stand.slice(0, 7);
    const gl = {};
    const matrix = {};                              // month → code → amount (excl. jaarafsluiting)
    let months = new Set();
    for (const r of raw.glMatrix) {
      gl[r.code] = { code: r.code, description: r.description, type: r.type, balanceType: r.balanceType };
      if (!r.month || r.month > standMonth) continue; // toekomstige boekingen (bijv. vooruit geboekte rente) buiten beschouwing
      months.add(r.month);
      (matrix[r.month] ||= {})[r.code] = (matrix[r.month][r.code] || 0) + r.amount;
    }
    const closing = {};                             // month → code → amount (jaarafsluiting, alleen balans)
    for (const r of raw.closing310 || []) {
      gl[r.code] ||= { code: r.code, description: r.description, type: r.type, balanceType: r.balanceType };
      if (!r.month || r.month > standMonth) continue;
      (closing[r.month] ||= {})[r.code] = (closing[r.month][r.code] || 0) + r.amount;
    }
    const opening = {};
    for (const r of raw.glOpening || []) { gl[r.code] ||= { code: r.code, description: r.description, type: r.type, balanceType: r.balanceType }; opening[r.code] = (opening[r.code] || 0) + r.amount; }
    months = [...months].sort();
    if (!months.length) throw new Error('Geen boekingen gevonden in de gekozen jaren.');
    const first = months[0], last = months[months.length - 1];
    const allMonths = monthRange(first, last);
    const lastComplete = standMonth === last ? addMonths(last, -1) : last;   // laatste volledige maand
    const partialMonth = standMonth === last ? last : null;

    // W&V per maand
    const plByMonth = {};
    const accByMonth = {};
    for (const m of allMonths) {
      const p = emptyPL();
      const rows = matrix[m] || {};
      for (const code in rows) {
        const a = gl[code]; if (!a || a.balanceType !== 'W') continue;
        addToPL(p, a.type, rows[code]);
      }
      plByMonth[m] = derive(p);
      accByMonth[m] = rows;
    }
    // balansstanden per maandeinde (cumulatief incl. beginstand en jaarafsluiting)
    const balByMonth = {};
    const run = Object.assign({}, opening);
    for (const m of allMonths) {
      for (const code in (matrix[m] || {})) run[code] = (run[code] || 0) + matrix[m][code];
      for (const code in (closing[m] || {})) run[code] = (run[code] || 0) + closing[m][code];
      balByMonth[m] = Object.assign({}, run);
    }

    // ---------- klanten, artikelen, kostenplaatsen (per maand, gefilterd op stand)
    const cust = (raw.revenueByCustomer || []).filter(r => r.month && r.month <= standMonth);
    const items = (raw.itemMargin || []).filter(r => r.month && r.month <= standMonth);
    const ccRows = (raw.costCenterPL || []).filter(r => r.month && r.month <= standMonth);

    // ---------- budget: tekenconventie bepalen
    const budRaw = raw.budgets || [];
    const revRows = budRaw.filter(b => gl[b.code] && gl[b.code].type === 110);
    const glConvention = revRows.length ? revRows.filter(b => b.amount < 0).length >= revRows.length / 2 : true;
    const budgets = budRaw.map(b => {
      const a = gl[b.code];
      let amt = b.amount;
      if (!glConvention) { const t = a ? a.type : 0; amt = (t === 110 || t === 140) ? -Math.abs(b.amount) : Math.abs(b.amount); }
      return Object.assign({}, b, { amount: amt, month: `${b.year}-${String(b.period).padStart(2, '0')}`, type: a ? a.type : 0 });
    }).filter(b => b.period >= 1 && b.period <= 12 && (!b.costcenter) && (!b.item));
    const scenarios = [...new Set(budgets.map(b => b.scenario))];
    const budgetByMonth = {};
    for (const b of budgets) {
      if (scenarios.length > 1 && b.scenario !== (opts.scenario || scenarios[0])) continue;
      const p = (budgetByMonth[b.month] ||= emptyPL());
      addToPL(p, b.type, b.amount);
      (p.byAccount ||= {})[b.code] = (p.byAccount[b.code] || 0) + b.amount;
    }
    for (const m in budgetByMonth) derive(budgetByMonth[m]);
    const budgetMonths = Object.keys(budgetByMonth).sort();

    const receivables = raw.receivables || [];
    const payables = raw.payables || [];

    const M = { stand, standMonth, gl, months: allMonths, first, last, lastComplete, partialMonth, matrix, closing, plByMonth, accByMonth, balByMonth,
      cust, items, ccRows, budgetByMonth, budgetMonths, budgetScenarios: scenarios, budgetConvention: glConvention ? 'grootboekteken' : 'absoluut',
      receivables, payables, CATS, CAT_LABEL, TYPE_LABEL, CAT_OF_TYPE, addMonths, monthRange, daysInMonth };

    /* ------ W&V over een reeks maanden */
    M.sumPL = function (ms) {
      const p = emptyPL(); const byAccount = {};
      for (const m of ms) {
        const rows = matrix[m] || {};
        for (const code in rows) { const a = gl[code]; if (!a || a.balanceType !== 'W') continue; addToPL(p, a.type, rows[code]); byAccount[code] = (byAccount[code] || 0) + rows[code]; }
      }
      p.byAccount = byAccount; p.months = ms.length;
      return derive(p);
    };
    M.sumBudget = function (ms) {
      const p = emptyPL(); const byAccount = {}; let n = 0;
      for (const m of ms) { const b = budgetByMonth[m]; if (!b) continue; n++; for (const c of CATS) p[c] += b[c]; for (const code in (b.byAccount || {})) byAccount[code] = (byAccount[code] || 0) + b.byAccount[code]; }
      p.byAccount = byAccount; p.months = n;
      return derive(p);
    };
    M.hasData = m => m >= first && m <= last;

    /* ------ balans op maandeinde */
    M.balanceSheet = function (m) {
      const bal = balByMonth[m] || balByMonth[last] || {};
      const S = { vasteActiva: 0, voorraad: 0, debiteuren: 0, overigeVorderingen: 0, btwVordering: 0, liquide: 0, overigeActiva: 0,
        kapitaal: 0, reserves: 0, resultaat: 0, voorzieningen: 0, langlopend: 0, crediteuren: 0, btwSchuld: 0, belastingen: 0, personeelSchuld: 0, overlopend: 0, kortlopendLening: 0, overigePassiva: 0,
        liquideDetail: [], vasteDetail: [] };
      let btw = 0, gen = 0, cumW = 0;
      for (const code in bal) {
        const a = gl[code]; const v = bal[code]; if (!a || Math.abs(v) < 0.005) continue;
        if (a.balanceType === 'W') { cumW += v; continue; }
        switch (a.type) {
          case 30: case 32: case 35: S.vasteActiva += v; S.vasteDetail.push({ code, description: a.description, value: v }); break;
          case 40: S.voorraad += v; break;
          case 20: case 21: S.debiteuren += v; break;
          case 26: S.overigeVorderingen += v; break;
          case 10: case 12: case 14: case 16: S.liquide += v; S.liquideDetail.push({ code, description: a.description, value: v }); break;
          case 24: btw += v; break;
          case 50: S.kapitaal += -v; break;
          case 52: S.reserves += -v; break;
          case 45: S.voorzieningen += -v; break;
          case 55: S.langlopend += -v; break;
          case 60: S.kortlopendLening += -v; break;
          case 22: S.crediteuren += -v; break;
          case 25: S.personeelSchuld += -v; break;
          case 27: S.overlopend += -v; break;
          case 29: case 100: S.belastingen += -v; break;
          default: gen += v;
        }
      }
      if (btw > 0) S.btwVordering = btw; else S.btwSchuld = -btw;
      if (gen > 0) S.overigeActiva = gen; else S.overigePassiva = -gen;
      S.resultaat = -cumW;   // onverdeeld resultaat lopend (nog niet afgesloten) boekjaar/boekjaren
      S.vlottend = S.voorraad + S.debiteuren + S.overigeVorderingen + S.btwVordering + S.overigeActiva;
      S.totaalActiva = S.vasteActiva + S.vlottend + S.liquide;
      S.eigenVermogen = S.kapitaal + S.reserves + S.resultaat;
      S.kortlopend = S.crediteuren + S.btwSchuld + S.belastingen + S.personeelSchuld + S.overlopend + S.kortlopendLening + S.overigePassiva;
      S.totaalPassiva = S.eigenVermogen + S.voorzieningen + S.langlopend + S.kortlopend;
      S.verschil = S.totaalActiva - S.totaalPassiva;
      S.werkkapitaal = S.vlottend - S.kortlopend;
      S.currentRatio = S.kortlopend ? (S.vlottend + S.liquide) / S.kortlopend : null;
      S.quickRatio = S.kortlopend ? (S.vlottend - S.voorraad + S.liquide) / S.kortlopend : null;
      S.solvabiliteit = S.totaalActiva ? S.eigenVermogen / S.totaalActiva * 100 : null;
      S.nettoSchuld = S.langlopend + S.kortlopendLening - S.liquide;
      return S;
    };
    M.series = function (ms, fn) { return ms.map(m => M.hasData(m) ? fn(m) : null); };

    /* ------ ouderdomsanalyse */
    M.aging = function (list) {
      const standD = new Date(stand + 'T00:00:00Z');
      const buckets = [{ key: 'nvt', label: 'Niet vervallen', value: 0 }, { key: 'b30', label: '1–30 dagen', value: 0 }, { key: 'b60', label: '31–60 dagen', value: 0 }, { key: 'b90', label: '61–90 dagen', value: 0 }, { key: 'b90p', label: '> 90 dagen', value: 0 }];
      const per = {};
      let total = 0, overdue = 0;
      for (const it of list) {
        const due = it.dueDate ? new Date(it.dueDate + 'T00:00:00Z') : standD;
        const days = Math.floor((standD - due) / 86400000);
        const bk = days <= 0 ? 0 : days <= 30 ? 1 : days <= 60 ? 2 : days <= 90 ? 3 : 4;
        buckets[bk].value += it.amount; total += it.amount; if (bk > 0) overdue += it.amount;
        const key = it.id || it.name;
        const p = (per[key] ||= { id: it.id, code: it.code, name: it.name, total: 0, overdue: 0, count: 0, oldest: 0, buckets: [0, 0, 0, 0, 0], items: [] });
        p.total += it.amount; p.count++; p.buckets[bk] += it.amount; if (bk > 0) p.overdue += it.amount;
        const age = it.invoiceDate ? Math.floor((standD - new Date(it.invoiceDate + 'T00:00:00Z')) / 86400000) : 0;
        p.oldest = Math.max(p.oldest, age);
        p.items.push(Object.assign({}, it, { daysOverdue: Math.max(0, days) }));
      }
      const perList = Object.values(per).sort((a, b) => b.total - a.total);
      return { buckets, total, overdue, per: perList, count: list.length };
    };
    /* ------ DSO / DPO op basis van open posten en de laatste drie volledige maanden */
    M.dsoDpo = function () {
      const ms = [lastComplete, addMonths(lastComplete, -1), addMonths(lastComplete, -2)].filter(M.hasData);
      const days = ms.reduce((a, m) => a + daysInMonth(m), 0);
      const pl = M.sumPL(ms);
      const recv = receivables.reduce((a, r) => a + r.amount, 0);
      const pay = payables.reduce((a, r) => a + r.amount, 0);
      const inkoop = pl.kostprijs + pl.overig + pl.overigW;
      // omzet aan relaties (gefactureerd) als basis voor DSO; kas-/pinomzet zonder relatie telt niet mee
      const inMs = new Set(ms);
      const relOmzet = cust.filter(r => inMs.has(r.month) && (r.id || r.name)).reduce((a, r) => a + r.omzet, 0);
      const basis = relOmzet > 0 ? relOmzet : pl.omzet;
      return { dso: basis > 0 ? recv / basis * days : null, dpo: inkoop > 0 ? pay / inkoop * days : null, months: ms, recv, pay, relBasis: relOmzet > 0 };
    };

    /* ------ klanten */
    M.customers = function (ms, cmpMs) {
      const inP = new Set(ms), inC = new Set(cmpMs || []);
      const per = {};
      for (const r of cust) {
        const key = r.id || (r.name ? r.name : '__none');
        const p = (per[key] ||= { id: r.id, code: r.code, name: r.name || 'Winkelverkoop / zonder relatie', noAccount: !r.id && !r.name, cur: 0, cmp: 0, byMonth: {} });
        if (inP.has(r.month)) { p.cur += r.omzet; p.byMonth[r.month] = (p.byMonth[r.month] || 0) + r.omzet; }
        if (inC.has(r.month)) { p.cmp += r.omzet; p.byMonth[r.month] = (p.byMonth[r.month] || 0) + r.omzet; }
      }
      const list = Object.values(per);
      const named = list.filter(c => !c.noAccount);
      const totalCur = list.reduce((a, c) => a + c.cur, 0);
      const namedCur = named.reduce((a, c) => a + c.cur, 0);
      const active = named.filter(c => c.cur > 0.5);
      const sorted = [...active].sort((a, b) => b.cur - a.cur);
      const top5 = sorted.slice(0, 5).reduce((a, c) => a + c.cur, 0);
      const top10 = sorted.slice(0, 10).reduce((a, c) => a + c.cur, 0);
      const hasCmp = cmpMs && cmpMs.length && cmpMs.every(M.hasData);
      const nieuw = hasCmp ? named.filter(c => c.cur > 0.5 && c.cmp <= 0.5) : [];
      const verloren = hasCmp ? named.filter(c => c.cmp > 0.5 && c.cur <= 0.5) : [];
      const groei = hasCmp ? named.filter(c => c.cmp > 0.5 || c.cur > 0.5).map(c => Object.assign({}, c, { delta: c.cur - c.cmp, pct: c.cmp > 0.5 ? (c.cur - c.cmp) / c.cmp * 100 : null })).sort((a, b) => b.delta - a.delta) : [];
      return { list, named, sorted, active, totalCur, namedCur, top5, top10, nieuw, verloren, groei, hasCmp,
        noAccount: list.find(c => c.noAccount) || null };
    };
    /* ------ artikelen / artikelgroepen */
    M.itemsAgg = function (ms, cmpMs) {
      const inP = new Set(ms), inC = new Set(cmpMs || []);
      const groups = {}, its = {};
      for (const r of items) {
        const gk = r.group || '__none';
        const g = (groups[gk] ||= { code: r.group, name: r.groupDesc || (r.group ? r.group : 'Zonder artikel'), none: !r.group, cur: emptyLine(), cmp: emptyLine(), byMonth: {} });
        const ik = r.code || '__none';
        const it = (its[ik] ||= { code: r.code, name: r.desc || (r.code ? r.code : 'Zonder artikel'), group: gk, cur: emptyLine(), cmp: emptyLine() });
        if (inP.has(r.month)) { addLine(g.cur, r); addLine(it.cur, r); const bm = (g.byMonth[r.month] ||= emptyLine()); addLine(bm, r); }
        if (inC.has(r.month)) { addLine(g.cmp, r); addLine(it.cmp, r); }
      }
      function emptyLine() { return { omzet: 0, kostprijs: 0, aantal: 0 }; }
      function addLine(l, r) { l.omzet += r.omzet; l.kostprijs += r.kostprijs; l.aantal += r.aantal; }
      const glist = Object.values(groups).sort((a, b) => b.cur.omzet - a.cur.omzet);
      const ilist = Object.values(its).sort((a, b) => b.cur.omzet - a.cur.omzet);
      return { groups: glist, items: ilist, hasCmp: cmpMs && cmpMs.length && cmpMs.every(M.hasData) };
    };
    /* ------ kostenplaatsen en kostendragers */
    M.costCenters = function (ms) {
      const inP = new Set(ms);
      const ccs = {}, cus = {};
      for (const r of ccRows) {
        if (!inP.has(r.month)) continue;
        const ck = r.cc || '__none';
        const c = (ccs[ck] ||= { code: r.cc, name: r.ccDesc || (r.cc ? r.cc : 'Geen kostenplaats'), none: !r.cc, pl: emptyPL() });
        addToPL(c.pl, r.type, r.amount);
        const uk = r.cu || '__none';
        const u = (cus[uk] ||= { code: r.cu, name: r.cuDesc || (r.cu ? r.cu : 'Geen kostendrager'), none: !r.cu, pl: emptyPL() });
        addToPL(u.pl, r.type, r.amount);
      }
      const list = Object.values(ccs).map(c => { derive(c.pl); return c; }).sort((a, b) => (a.none ? 1 : 0) - (b.none ? 1 : 0) || b.pl.omzet - a.pl.omzet);
      const units = Object.values(cus).map(c => { derive(c.pl); return c; }).sort((a, b) => (a.none ? 1 : 0) - (b.none ? 1 : 0) || b.pl.omzet - a.pl.omzet);
      const hasCC = list.some(c => !c.none);
      return { list, units, hasCC, hasCU: units.some(u => !u.none) };
    };

    /* ------ prognose jaareinde voor boekjaar `year` (kalenderjaar), met what-if */
    M.forecast = function (year, adj) {
      adj = Object.assign({ omzet: 0, marge: 0, personeel: 0, overig: 0 }, adj || {});
      const yMonths = monthRange(`${year}-01`, `${year}-12`);
      const realized = yMonths.filter(m => M.hasData(m) && m < (partialMonth || '9999'));
      const prevOf = m => addMonths(m, -12);
      const ytd = M.sumPL(realized);
      const ytdPrev = M.sumPL(realized.map(prevOf).filter(M.hasData));
      const growth = c => (ytdPrev[c] > 0 && ytd[c] > 0 && realized.length && realized.map(prevOf).every(M.hasData)) ? ytd[c] / ytdPrev[c] : null;
      const avg = c => realized.length ? ytd[c] / realized.length : 0;
      const rows = [];
      for (const m of yMonths) {
        let p, kind;
        if (realized.includes(m)) { p = Object.assign({}, plByMonth[m]); kind = 'realisatie'; }
        else if (m === partialMonth) {
          const frac = Math.min(1, Math.max(0.15, (+stand.slice(8, 10)) / daysInMonth(m)));
          const part = plByMonth[m]; p = emptyPL(); for (const c of CATS) p[c] = part[c] / frac; kind = 'lopend';
        } else {
          p = emptyPL(); const pm = prevOf(m); const base = M.hasData(pm) ? plByMonth[pm] : null;
          for (const c of CATS) { const g = growth(c); p[c] = base && g != null ? base[c] * g : avg(c); }
          kind = 'prognose';
        }
        if (kind !== 'realisatie') {
          p.omzet *= (1 + adj.omzet / 100);
          const margePct = p.omzet ? (p.omzet - p.kostprijs) / p.omzet : 0;
          p.kostprijs = p.omzet * (1 - (margePct + adj.marge / 100));
          p.personeel *= (1 + adj.personeel / 100);
          p.overig *= (1 + adj.overig / 100);
        }
        rows.push({ month: m, kind, pl: derive(p) });
      }
      const total = emptyPL(); for (const r of rows) for (const c of CATS) total[c] += r.pl[c];
      derive(total);
      const budget = M.sumBudget(yMonths);
      const prev = M.sumPL(yMonths.map(prevOf).filter(M.hasData));
      return { year, rows, total, budget, prev, realized, growth: { omzet: growth('omzet'), kosten: growth('kostprijs') } };
    };
    return M;
  }
  return { build };
})();
