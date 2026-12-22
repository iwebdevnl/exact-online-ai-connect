<script>
/* Intercompany Cockpit: adapter. Zet de antwoorden van de Exact Online-koppeling (list_administrations, read_operation,
   analyze_data) om naar één genormaliseerd model. DOM-vrij, zodat dezelfde code op live antwoorden kan draaien. */
(function (root) {
  const IC = root.IC || (root.IC = {});

  const snake = (s) => s.replace(/([a-z0-9])([A-Z])/g, '$1_$2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2').toLowerCase();
  function f(row, key) {
    if (!row) return null;
    for (const k of [key, snake(key), key.toLowerCase()]) {
      if (row[k] !== undefined && row[k] !== null) return row[k];
    }
    return null;
  }
  function num(v) { if (v === null || v === undefined || v === '') return 0; const n = typeof v === 'number' ? v : parseFloat(String(v).replace(',', '.')); return isFinite(n) ? n : 0; }
  function str(v) { return v === null || v === undefined ? '' : String(v); }
  function parseDate(v) {
    if (!v) return null;
    if (v instanceof Date) return v;
    const s = String(v);
    let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
    if (m) return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    m = /\/Date\((-?\d+)\)\//.exec(s);
    if (m) { const d = new Date(+m[1]); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())); }
    const d = new Date(s);
    return isNaN(d) ? null : new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  }
  const norm = (s) => str(s).toLowerCase().replace(/\b(b\.?\s?v\.?|n\.?\s?v\.?|v\.?o\.?f\.?|bvba|gmbh|ltd)\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
  const normVat = (s) => str(s).toUpperCase().replace(/[^A-Z0-9]/g, '');

  IC.util = { f, num, str, parseDate, norm, normVat, snake };

  /* ---------------------------------------------------------------- 1. calls -> ruwe buckets */
  IC.collect = function (fixture) {
    const raw = { meta: fixture.meta || {}, admins: [], divisionsRaw: [], rel: {}, gl: {}, rgs: {}, rb: {}, wv: {}, lines: {}, recv: {}, pay: {}, sales: {}, purch: {}, sources: [], failures: [], missing: {} };
    for (const c of fixture.calls || []) {
      const r = c.response || {};
      const p = c.params || {};
      const div = p.division;
      if (r.success === false) {
        const q0 = p.query || {}; const t0 = q0.table || '';
        const b0 = c.tool === 'read_operation' ? { Accounts: 'rel', GLAccounts: 'gl', GLAccountClassificationMappings: 'rgs', 'Cashflow/Receivables': 'recv', 'Cashflow/Payments': 'pay' }[p.entity]
          : /ReportingBalance/i.test(t0) ? 'rb' : /TransactionLines/i.test(t0) ? ((q0.aggregations && q0.aggregations.length) ? 'wv' : 'lines') : /SalesInvoices/i.test(t0) ? 'sales' : /PurchaseInvoices/i.test(t0) ? 'purch' : null;
        if (b0 && div) { raw.missing[div] = raw.missing[div] || {}; raw.missing[div][b0] = true; }
        raw.failures.push({ tool: c.tool, division: div, bucket: b0, entity: p.entity || t0, error: r.error || r.message || r.error_code });
        continue;
      }
      if (c.tool === 'list_administrations') { raw.admins = r.administrations || []; raw.sources.push({ division: null, tool: c.tool, what: 'administraties', count: raw.admins.length }); continue; }
      if (c.tool === 'read_operation') {
        const data = r.data || [];
        const ent = p.entity;
        const bucket = { Divisions: 'divisionsRaw', Accounts: 'rel', GLAccounts: 'gl', GLAccountClassificationMappings: 'rgs', 'Cashflow/Receivables': 'recv', 'Cashflow/Payments': 'pay' }[ent];
        if (bucket === 'divisionsRaw') raw.divisionsRaw = data; else if (bucket) raw[bucket][div] = (raw[bucket][div] || []).concat(data);
        raw.sources.push({ division: div, tool: c.tool, what: `${p.service}/${ent}`, count: data.length, id: r._response_id });
        continue;
      }
      if (c.tool === 'analyze_data') {
        const rows = (r.results && r.results.rows) || [];
        const q = p.query || {};
        const t = q.table || '';
        let bucket = null;
        if (/ReportingBalance/i.test(t)) bucket = 'rb';
        else if (/TransactionLines/i.test(t)) bucket = (q.aggregations && q.aggregations.length) ? 'wv' : 'lines';
        else if (/SalesInvoices/i.test(t)) bucket = 'sales';
        else if (/PurchaseInvoices/i.test(t)) bucket = 'purch';
        if (bucket) raw[bucket][div] = (raw[bucket][div] || []).concat(rows);
        raw.sources.push({ division: div, tool: c.tool, what: t + (bucket === 'wv' ? ' (W&V per periode)' : bucket === 'lines' ? ' (detailregels)' : ''), count: rows.length, id: r._response_id });
      }
    }
    return raw;
  };

  /* ---------------------------------------------------------------- 2. normaliseren */
  const RC_RGS = [['BVorVog', 'rc'], ['BSchSag', 'rc'], ['BVorVop', 'rc'], ['BSchSap', 'rc'], ['BFvaVog', 'loan'], ['BLasSag', 'loan'], ['BFvaVop', 'loan'], ['BLasSap', 'loan']];
  const RC_RX = /rekening[\s-]?courant|\br\.?c\.?\b|groepsmaatschapp|intercompany|\bic\b|lening\s+(u\/g|o\/g)|geldlening/i;
  const LOAN_RX = /lening|geldlening/i;

  function shortNames(divs) {
    const toks = divs.map((d) => norm(d.name).split(' ').filter(Boolean));
    const common = new Set();
    if (toks.length > 1) {
      for (const t of toks[0]) if (toks.every((ts) => ts.includes(t))) common.add(t);
    }
    return divs.map((d, i) => {
      const rest = toks[i].filter((t) => !common.has(t));
      const s = rest.length ? rest.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ') : d.name;
      return s;
    });
  }

  IC.normalize = function (raw) {
    const M = { meta: raw.meta, sources: raw.sources, failures: raw.failures, missing: raw.missing };
    M.baseUrl = /^https:\/\/start\.exactonline\.[a-z.]+$/.test(String(raw.meta.base_url || '')) ? raw.meta.base_url : 'https://start.exactonline.nl';
    M.asof = parseDate(raw.meta.asof) || new Date(Date.UTC(new Date().getFullYear(), new Date().getMonth(), new Date().getDate()));
    // administraties
    const byCode = {};
    const divs = [];
    const adminCodes = new Set((raw.admins || []).map((a) => num(f(a, 'code'))));
    for (const d of raw.divisionsRaw) {
      const code = num(f(d, 'Code'));
      if (!code) continue;
      const rec = { code, hid: f(d, 'HID'), name: str(f(d, 'Description')), currency: str(f(d, 'Currency')) || 'EUR', country: str(f(d, 'Country')).trim() || 'NL', vat: str(f(d, 'VATNumber')), main: !!f(d, 'Main'), inConnector: adminCodes.has(code) };
      byCode[code] = rec; divs.push(rec);
    }
    for (const a of raw.admins || []) {
      const code = num(f(a, 'code'));
      if (code && !byCode[code]) { const rec = { code, hid: null, name: str(f(a, 'name')), currency: 'EUR', country: str(f(a, 'country')).trim() || 'NL', vat: '', main: false, inConnector: true }; byCode[code] = rec; divs.push(rec); }
    }
    // alleen administraties waarvoor data is opgehaald tellen mee als groepsmaatschappij
    const withData = divs.filter((d) => raw.gl[d.code] || raw.rel[d.code] || raw.rb[d.code] || raw.lines[d.code] || raw.missing[d.code]);
    M.divisions = (withData.length ? withData : divs).sort((a, b) => a.code - b.code);
    const shorts = shortNames(M.divisions);
    M.divisions.forEach((d, i) => { d.short = shorts[i]; });
    M.byCode = {}; M.divisions.forEach((d) => { M.byCode[d.code] = d; });

    // relaties -> tegenpartij
    M.rel = {}; M.relById = {}; M.relIssues = [];
    for (const d of M.divisions) {
      const list = [];
      for (const r of raw.rel[d.code] || []) {
        const rec = { div: d.code, id: str(f(r, 'ID')), code: str(f(r, 'Code')).trim(), name: str(f(r, 'Name')), type: str(f(r, 'Type')), vat: str(f(r, 'VATNumber')), kvk: str(f(r, 'ChamberOfCommerce')), isSupplier: !!f(r, 'IsSupplier'), isSales: !!f(r, 'IsSales'), counterparty: null, via: null };
        let cp = M.divisions.find((x) => x.code !== d.code && x.vat && rec.vat && normVat(x.vat) === normVat(rec.vat));
        if (cp) rec.via = 'btw-nummer';
        if (!cp) { cp = M.divisions.find((x) => x.code !== d.code && norm(x.name) && norm(x.name) === norm(rec.name)); if (cp) rec.via = 'naam'; }
        if (!cp && rec.type === 'D') { cp = M.divisions.find((x) => x.code !== d.code && norm(rec.name).includes(norm(x.short))); if (cp) rec.via = 'type D en naam'; }
        if (cp) {
          rec.counterparty = cp.code;
          if (rec.type !== 'D') M.relIssues.push({ div: d.code, rel: rec, kind: 'type' });
        }
        list.push(rec);
        M.relById[d.code + '|' + rec.id] = rec;
      }
      M.rel[d.code] = list;
    }
    M.cp = (div, relId) => { const r = M.relById[div + '|' + relId]; return r ? r.counterparty : null; };

    // grootboek en RGS
    M.gl = {}; M.rgs = {};
    for (const d of M.divisions) {
      const acc = {};
      for (const g of raw.gl[d.code] || []) {
        const code = str(f(g, 'Code'));
        acc[code] = { code, description: str(f(g, 'Description')), type: num(f(g, 'Type')), balanceType: str(f(g, 'BalanceType')), balanceSide: str(f(g, 'BalanceSide')), id: str(f(g, 'ID')), rgs: null, rgsDesc: null };
      }
      for (const m of raw.rgs[d.code] || []) {
        const code = str(f(m, 'GLAccountCode'));
        const scheme = str(f(m, 'GLSchemeCode'));
        if (!/rgs/i.test(scheme) && !/^[BW][A-Z][a-z]{2}/.test(str(f(m, 'ClassificationCode')))) continue;
        if (!acc[code]) acc[code] = { code, description: str(f(m, 'GLAccountDescription')), type: 0, balanceType: 'B', balanceSide: '', id: str(f(m, 'GLAccount')), rgs: null, rgsDesc: null };
        acc[code].rgs = str(f(m, 'ClassificationCode'));
        acc[code].rgsDesc = str(f(m, 'ClassificationDescription'));
      }
      M.gl[d.code] = acc;
    }
    // saldi, W&V, regels, open posten, facturen
    M.rb = {}; M.wv = {}; M.lines = {}; M.recv = {}; M.pay = {}; M.sales = {}; M.purch = {}; M.salesDraft = {};
    for (const d of M.divisions) {
      const c = d.code;
      M.rb[c] = (raw.rb[c] || []).map((r) => ({ gl: str(f(r, 'GLAccountCode')), glDesc: str(f(r, 'GLAccountDescription')), year: num(f(r, 'ReportingYear')), period: num(f(r, 'ReportingPeriod')),
        saldo: num(r.Saldo !== undefined ? r.Saldo : (f(r, 'Amount') !== null ? f(r, 'Amount') : num(f(r, 'AmountDebit')) - num(f(r, 'AmountCredit')))), debit: num(r.Debet !== undefined ? r.Debet : f(r, 'AmountDebit')), credit: num(r.Credit !== undefined ? r.Credit : f(r, 'AmountCredit')), count: num(r.Aantal !== undefined ? r.Aantal : f(r, 'Count')) }));
      M.wv[c] = (raw.wv[c] || []).map((r) => ({ year: num(f(r, 'FinancialYear')), period: num(f(r, 'FinancialPeriod')), gl: str(f(r, 'GLAccountCode')), glDesc: str(f(r, 'GLAccountDescription')), account: str(f(r, 'Account')), accountName: str(f(r, 'AccountName')),
        amount: num(r.Bedrag !== undefined ? r.Bedrag : f(r, 'AmountDC')), count: num(r.Aantal !== undefined ? r.Aantal : f(r, 'Count')) }));
      const seenLine = new Set();
      M.lines[c] = (raw.lines[c] || []).filter((r) => { const id = f(r, 'ID'); if (id === null || id === undefined || id === '') return true; if (seenLine.has(id)) return false; seenLine.add(id); return true; }).map((r, i) => ({ i, div: c, date: parseDate(f(r, 'Date')), year: num(f(r, 'FinancialYear')), period: num(f(r, 'FinancialPeriod')), entry: num(f(r, 'EntryNumber')), invoice: f(r, 'InvoiceNumber') ? str(f(r, 'InvoiceNumber')) : '', yourRef: str(f(r, 'YourRef')), description: str(f(r, 'Description')),
        gl: str(f(r, 'GLAccountCode')), glDesc: str(f(r, 'GLAccountDescription')), account: str(f(r, 'Account')), accountName: str(f(r, 'AccountName')), amount: num(f(r, 'AmountDC')), type: num(f(r, 'Type')), journal: str(f(r, 'JournalCode')), journalDesc: str(f(r, 'JournalDescription')), status: num(f(r, 'Status')) }));
      M.recv[c] = (raw.recv[c] || []).filter((r) => [20, 30, 40].includes(num(f(r, 'Status'))) || f(r, 'Status') === null).map((r) => ({ div: c, id: str(f(r, 'ID')), account: str(f(r, 'Account')), accountName: str(f(r, 'AccountName')), amount: -num(f(r, 'AmountDC')), due: parseDate(f(r, 'DueDate')), date: parseDate(f(r, 'InvoiceDate')), invoice: str(f(r, 'InvoiceNumber')), yourRef: str(f(r, 'YourRef')), status: num(f(r, 'Status')), entry: num(f(r, 'EntryNumber')), description: str(f(r, 'Description')), side: 'recv' }));
      M.pay[c] = (raw.pay[c] || []).filter((r) => [20, 30, 40].includes(num(f(r, 'Status'))) || f(r, 'Status') === null).map((r) => ({ div: c, id: str(f(r, 'ID')), account: str(f(r, 'Account')), accountName: str(f(r, 'AccountName')), amount: num(f(r, 'AmountDC')), due: parseDate(f(r, 'DueDate')), date: parseDate(f(r, 'InvoiceDate')), invoice: str(f(r, 'InvoiceNumber')), yourRef: str(f(r, 'YourRef')), status: num(f(r, 'Status')), entry: num(f(r, 'EntryNumber')), description: str(f(r, 'Description')), side: 'pay' }));
      M.sales[c] = (raw.sales[c] || []).map((r) => ({ div: c, id: str(f(r, 'InvoiceID') || f(r, 'ID')), invoice: str(f(r, 'InvoiceNumber')), entry: num(f(r, 'EntryNumber')), date: parseDate(f(r, 'InvoiceDate')), due: parseDate(f(r, 'DueDate')), to: str(f(r, 'InvoiceTo')), toName: str(f(r, 'InvoiceToName')), amount: num(f(r, 'AmountDC')), vat: num(f(r, 'VATAmountDC')), type: num(f(r, 'Type')), status: num(f(r, 'Status')), description: str(f(r, 'Description')), yourRef: str(f(r, 'YourRef')) }));
      M.purch[c] = (raw.purch[c] || []).map((r) => ({ div: c, id: str(f(r, 'ID')), entry: num(f(r, 'EntryNumber')), date: parseDate(f(r, 'InvoiceDate')), due: parseDate(f(r, 'DueDate')), supplier: str(f(r, 'Supplier')), supplierName: str(f(r, 'SupplierName') || f(r, 'Name') || f(r, 't1_name')), yourRef: str(f(r, 'YourRef')).trim(), amount: num(f(r, 'AmountDC') !== null ? f(r, 'AmountDC') : f(r, 'Amount')), vat: num(f(r, 'VATAmount')), type: num(f(r, 'Type')), status: num(f(r, 'Status')), description: str(f(r, 'Description')), year: num(f(r, 'FinancialYear')), period: num(f(r, 'FinancialPeriod')) }));
      // Verkoopfacturen zonder factuurnummer zijn concepten: nog niet geboekt, dus geen spiegel om te eisen. Apart bewaren.
      M.salesDraft[c] = M.sales[c].filter((x) => !x.invoice || x.invoice === '0');
      M.sales[c] = M.sales[c].filter((x) => x.invoice && x.invoice !== '0');
      // Aanvullen uit de detailregels: een verkoop- of inkoopboeking die direct in het dagboek is ingevoerd staat niet in
      // SalesInvoices of PurchaseInvoices. Zonder deze aanvulling lijkt elke factuur bij de tegenpartij te ontbreken.
      const glT = (code) => (M.gl[c] && M.gl[c][code] ? M.gl[c][code].type : 0);
      const byEntry = {}; for (const l of M.lines[c]) (byEntry[l.entry] = byEntry[l.entry] || []).push(l);
      const haveSale = new Set(M.sales[c].map((x) => String(x.invoice).replace(/^0+(?=\d)/, '')));
      const havePurch = new Set(M.purch[c].map((x) => x.entry));
      for (const [entry, ls] of Object.entries(byEntry)) {
        const cpLine = ls.find((l) => M.cp(c, l.account));
        if (!cpLine) continue;
        const kind = ls[0].type;
        const vatSum = ls.filter((l) => glT(l.gl) === 24).reduce((t, l) => t + l.amount, 0);
        if (kind === 20 || kind === 21) {
          const ar = ls.filter((l) => glT(l.gl) === 20 && M.cp(c, l.account));
          const inv = ar.length ? String(ar[0].invoice || entry).replace(/^0+(?=\d)/, '') : '';
          if (!ar.length || haveSale.has(inv)) continue;
          const tot = ar.reduce((t, l) => t + l.amount, 0);
          M.sales[c].push({ div: c, id: `line:${entry}`, invoice: inv, entry: num(entry), date: ar[0].date, due: null, to: ar[0].account, toName: ar[0].accountName, amount: Math.round(tot * 100) / 100, vat: Math.round(-vatSum * 100) / 100, type: tot < 0 ? 8021 : 8020, status: 50, description: ar[0].description, yourRef: ar[0].yourRef, fromLines: true });
          haveSale.add(inv);
        } else if (kind === 30 || kind === 31) {
          const ap = ls.filter((l) => glT(l.gl) === 22 && M.cp(c, l.account));
          if (!ap.length || havePurch.has(num(entry))) continue;
          const tot = ap.reduce((t, l) => t - l.amount, 0);
          M.purch[c].push({ div: c, id: `line:${entry}`, entry: num(entry), date: ap[0].date, due: null, supplier: ap[0].account, supplierName: ap[0].accountName, yourRef: String(ap[0].yourRef || '').trim(), amount: Math.round(tot * 100) / 100, vat: Math.round(vatSum * 100) / 100, type: tot < 0 ? 8031 : 8030, status: 50, description: ap[0].description, year: ap[0].year, period: ap[0].period, fromLines: true });
          havePurch.add(num(entry));
        }
      }
    }

    // RC- en leningrekeningen herkennen (RGS eerst, dan omschrijving), tegenpartij bepalen
    M.rc = {};
    for (const d of M.divisions) {
      const list = [];
      for (const g of Object.values(M.gl[d.code])) {
        if (g.balanceType && g.balanceType !== 'B') continue;
        let kind = null, source = null;
        if (g.rgs) { const hit = RC_RGS.find(([p]) => g.rgs.startsWith(p)); if (hit) { kind = hit[1]; source = 'RGS ' + g.rgs; } }
        if (!kind && RC_RX.test(g.description)) { kind = LOAN_RX.test(g.description) ? 'loan' : 'rc'; source = 'omschrijving'; }
        if (!kind) continue;
        // tegenpartij: meeste regels op deze rekening met een gekoppelde groepsrelatie, anders naam in de omschrijving
        const votes = {};
        for (const l of M.lines[d.code]) if (l.gl === g.code && l.account) { const cp = M.cp(d.code, l.account); if (cp) votes[cp] = (votes[cp] || 0) + 1; }
        let cp = null, via = null;
        const best = Object.entries(votes).sort((a, b) => b[1] - a[1])[0];
        if (best) { cp = +best[0]; via = 'relatie op de boekingen'; }
        if (!cp) {
          const nd = ' ' + norm(g.description) + ' ';
          const others = M.divisions.filter((x) => x.code !== d.code);
          const byLen = (a, b) => b.length - a.length;
          const fullHits = others.filter((x) => norm(x.name) && nd.includes(' ' + norm(x.name) + ' ')).sort((a, b) => byLen(norm(a.name), norm(b.name)));
          const shortHits = others.filter((x) => norm(x.short) && nd.includes(' ' + norm(x.short) + ' ')).sort((a, b) => byLen(norm(a.short), norm(b.short)));
          const hit = fullHits[0] || shortHits[0];
          if (hit) { cp = hit.code; via = 'naam in omschrijving'; }
        }
        list.push({ div: d.code, code: g.code, description: g.description, kind, source, counterparty: cp, via });
      }
      M.rc[d.code] = list;
    }
    return M;
  };

  IC.adapt = (fixture) => IC.normalize(IC.collect(fixture));
})(typeof window !== 'undefined' ? window : globalThis);
</script>
