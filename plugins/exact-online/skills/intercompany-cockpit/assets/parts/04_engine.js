<script>
/* Intercompany Cockpit: rekenkern. Werkt op het genormaliseerde model van de adapter en levert paren, richtingen,
   factuurspiegel, open posten, RC-verloop, W&V-aansluiting, eliminaties, bevindingen en KPI's. DOM-vrij. */
(function (root) {
  const IC = root.IC;
  const { num, str } = IC.util;
  const REV_TYPES = new Set([110, 140, 160]);
  const COST_TYPES = new Set([111, 120, 121, 122, 123, 125, 126, 130, 150]);
  const MONTHS = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
  const MONTHS_LONG = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
  const ymOf = (y, p) => y * 12 + (p > 0 ? Math.min(p, 12) - 1 : 0);
  const ymDate = (d) => (d ? d.getUTCFullYear() * 12 + d.getUTCMonth() : null);
  const ymLabel = (ym) => (ym === null || ym === undefined ? '' : MONTHS[ym % 12] + ' ' + Math.floor(ym / 12));
  const ymLong = (ym) => (ym === null || ym === undefined ? '' : MONTHS_LONG[ym % 12] + ' ' + Math.floor(ym / 12));
  const r2 = (x) => Math.round((x + Number.EPSILON) * 100) / 100;
  const eq = (a, b, tol = 0.011) => Math.abs(a - b) <= tol;
  const days = (a, b) => (a && b ? Math.round((b - a) / 86400000) : null);
  const fmtDate = (d) => (d ? `${String(d.getUTCDate()).padStart(2, '0')}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${d.getUTCFullYear()}` : '');
  const refKey = (s) => str(s).trim().replace(/^0+(?=\d)/, '');
  const money = (v) => new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR' }).format(v || 0);
  IC.fmt = { ymLabel, ymLong, fmtDate, money, ymOf, ymDate, MONTHS, MONTHS_LONG };

  const TYPES = {
    missing_buyer: { label: 'Ontbreekt bij koper', action: 'Inkoopfactuur alsnog boeken bij de koper, of nagaan of de factuur wel is verstuurd.' },
    missing_seller: { label: 'Ontbreekt bij verkoper', action: 'Controleren of de inkoopfactuur terecht is: verkoopfactuur bij de verkoper zoeken of de inkoopboeking terugdraaien.' },
    credit_missing: { label: 'Creditnota niet verwerkt', action: 'Creditnota bij de koper boeken en verrekenen met de openstaande facturen.' },
    duplicate: { label: 'Dubbel geboekt', action: 'Dubbele inkoopboeking bij de koper tegenboeken en de openstaande post afletteren.' },
    wrong_party: { label: 'Verkeerde tegenpartij', action: 'Vaststellen welke groepsmaatschappij de prestatie afnam; factuur crediteren en opnieuw factureren, of de inkoopboeking overzetten.' },
    amount: { label: 'Bedragverschil', action: 'Beide boekingen naast de factuur leggen en de afwijkende zijde corrigeren.' },
    period: { label: 'Periodeverschil', action: 'Bij de maandafsluiting een overlopende post opnemen, of de boekperiode bij de koper aanpassen.' },
    in_transit: { label: 'Betaling onderweg', action: 'Bankafschrift van de verkoper afwachten en de ontvangst afletteren; geen correctie nodig.' },
    paid_not_received: { label: 'Betaald, niet ontvangen', action: 'Betaling bij de koper nakijken (bankrekening, uitvoerdatum) en de ontvangst bij de verkoper afletteren.' },
    received_not_paid: { label: 'Ontvangen, koper toont nog open', action: 'Bankboeking van de betaling bij de koper verwerken en afletteren.' },
    settled_rc_oneside: { label: 'Afwikkeling via RC eenzijdig', action: 'Bij de andere zijde dezelfde post via de rekening-courant afwikkelen, zodat debiteuren en RC weer sporen.' },
    open_seller_only: { label: 'Alleen open bij verkoper', action: 'Nagaan hoe de koper de post heeft afgewikkeld en de verkoper laten volgen.' },
    open_buyer_only: { label: 'Alleen open bij koper', action: 'Nagaan hoe de verkoper de post heeft afgewikkeld en de koper laten volgen.' },
    open_amount: { label: 'Open bedragen verschillen', action: 'Deelbetaling of creditering bij één zijde nalopen.' },
    aged: { label: 'Langdurig open', action: 'Verrekenen via de rekening-courant of het geschil oplossen voor de periodeafsluiting.' },
    rc_onesided: { label: 'RC-boeking zonder spiegel', action: 'Tegenboeking bij de andere groepsmaatschappij controleren en alsnog boeken.' },
    rc_amount: { label: 'RC-bedrag verschilt', action: 'RC-boekingen met dezelfde referentie gelijk trekken.' },
    rc_opening: { label: 'RC-verschil uit eerdere periode', action: 'Verschil dateert van vóór de detailperiode; oudere boekjaren erbij halen om het te herleiden.' },
    loan_diff: { label: 'Leningsaldo verschilt', action: 'Aflossingen en hoofdsom in beide administraties vergelijken.' },
    vat_not_split: { label: 'Btw niet gesplitst', action: 'Inkoopboeking corrigeren: btw apart boeken zodat de kosten gelijk zijn aan de omzet bij de verkoper.' },
    onesided_rev: { label: 'Omzet zonder kosten bij tegenpartij', action: 'Kostenboeking bij de tegenpartij controleren of alsnog boeken.' },
    onesided_cost: { label: 'Kosten zonder omzet bij tegenpartij', action: 'Omzetboeking bij de tegenpartij controleren of de kostenboeking herzien.' },
    draft_sales: { label: 'Verkoopfactuur nog niet verwerkt', action: 'Conceptfactuur bij de verkoper verwerken; pas daarna staat hij in de boeken en kan de koper hem spiegelen.' },
    config_reltype: { label: 'Relatie niet als groepsmaatschappij', action: 'Relatiekaart in Exact aanpassen naar type Divisie, zodat intercompany-boekingen herkenbaar blijven.' },
    config_rc_nocp: { label: 'RC-rekening zonder tegenpartij', action: 'Rekening hernoemen of de boekingen van een groepsrelatie voorzien, zodat de tegenpartij herleidbaar is.' },
    config_currency: { label: 'Andere valuta', action: 'Saldi in de administratievaluta vergelijken; koersverschillen apart houden.' },
  };
  IC.TYPES = TYPES;

  IC.analyse = function (M, opt) {
    const asof = M.asof;
    const ymAsof = ymDate(asof);
    const from = opt.from, to = opt.to;
    const thr = Math.max(0, num(opt.threshold));
    const divs = M.divisions;
    const codes = divs.map((d) => d.code);
    const nm = (c) => (M.byCode[c] ? M.byCode[c].short : String(c));
    const full = (c) => (M.byCode[c] ? M.byCode[c].name : String(c));
    const inRange = (ym) => ym !== null && ym !== undefined && ym >= from && ym <= to;
    const months = []; for (let m = from; m <= to; m++) months.push(m);
    const R = { asof, ymAsof, from, to, thr, months, findings: [], pairs: {}, pairList: [], dirs: {}, dirList: [], invoices: [], openItems: [], matrix: {}, rcSeries: {}, aging: null, kpi: {}, elim: [], sources: [], nm, full };

    const glOf = (div, gl) => M.gl[div][gl];
    const isW = (div, gl) => { const g = glOf(div, gl); return !!g && g.balanceType === 'W'; };
    const isRevenue = (div, gl) => { const g = glOf(div, gl); if (!g || g.balanceType !== 'W') return false; if (REV_TYPES.has(g.type)) return true; if (COST_TYPES.has(g.type)) return false; return g.balanceSide === 'C'; };
    const isCost = (div, gl) => isW(div, gl) && !isRevenue(div, gl);
    const isAR = (div, gl) => { const g = glOf(div, gl); return !!g && g.type === 20; };
    const isAP = (div, gl) => { const g = glOf(div, gl); return !!g && g.type === 22; };
    const rcCodes = (div, cp, kind) => new Set(M.rc[div].filter((a) => a.counterparty === cp && (!kind || a.kind === kind)).map((a) => a.code));
    const rcCum = (div, set, ymLimit) => { let s = 0; for (const r of M.rb[div]) if (set.has(r.gl) && ymOf(r.year, r.period) <= ymLimit) s += r.saldo; return r2(s); };
    const pairKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
    const lineYm = (l) => (l.year && l.period ? ymOf(l.year, l.period) : ymDate(l.date));
    const detailYears = new Set(); for (const c of codes) for (const l of M.lines[c]) if (l.year) detailYears.add(l.year);
    const hasDetail = (ym) => detailYears.has(Math.floor(ym / 12));

    /* ---------------- bevindingen */
    const findIdx = {};
    function addFinding(fd) {
      if (findIdx[fd.key]) return findIdx[fd.key];
      fd.effects = fd.effects || []; fd.wv = fd.wv || []; fd.refs = fd.refs || [];
      fd.label = TYPES[fd.type] ? TYPES[fd.type].label : fd.type;
      fd.action = fd.action || (TYPES[fd.type] ? TYPES[fd.type].action : '');
      findIdx[fd.key] = fd; R.findings.push(fd); return fd;
    }
    const explainedSale = new Set(), explainedPurch = new Set(), rcExplained = new Set();
    const saleRef = (S, inv) => `${S}:${refKey(inv)}`;
    const openRecv = (S, inv) => M.recv[S].find((r) => refKey(r.invoice) === refKey(inv));
    const openPayByEntry = (B, entry) => M.pay[B].find((p) => p.entry === entry);
    const excl = (inv) => r2(inv.amount - (inv.vat || 0));
    const refOf = (kind, div, o, label) => ({ kind, div, label, entry: o.entry, invoice: o.invoice || o.yourRef || '', date: o.date, amount: o.amount, description: o.description });

    /* ---------------- paren: posities per peildatum */
    for (let i = 0; i < codes.length; i++) for (let j = i + 1; j < codes.length; j++) {
      const A = codes[i], B = codes[j];
      const P = { key: `${A}|${B}`, A, B, an: nm(A), bn: nm(B) };
      P.rcSetA = rcCodes(A, B, 'rc'); P.rcSetB = rcCodes(B, A, 'rc'); P.loanSetA = rcCodes(A, B, 'loan'); P.loanSetB = rcCodes(B, A, 'loan');
      P.rcA = rcCum(A, P.rcSetA, ymAsof); P.rcB = rcCum(B, P.rcSetB, ymAsof);
      P.loanA = rcCum(A, P.loanSetA, ymAsof); P.loanB = rcCum(B, P.loanSetB, ymAsof);
      P.recvA = r2(M.recv[A].filter((r) => M.cp(A, r.account) === B).reduce((s, r) => s + r.amount, 0));
      P.payA = r2(M.pay[A].filter((r) => M.cp(A, r.account) === B).reduce((s, r) => s + r.amount, 0));
      P.recvB = r2(M.recv[B].filter((r) => M.cp(B, r.account) === A).reduce((s, r) => s + r.amount, 0));
      P.payB = r2(M.pay[B].filter((r) => M.cp(B, r.account) === A).reduce((s, r) => s + r.amount, 0));
      P.posA = r2(P.rcA + P.loanA + P.recvA - P.payA);
      P.posB = r2(P.rcB + P.loanB + P.recvB - P.payB);
      P.diff = r2(P.posA + P.posB);
      P.diffRC = r2(P.rcA + P.rcB); P.diffLoan = r2(P.loanA + P.loanB); P.diffAB = r2(P.recvA - P.payB); P.diffBA = r2(P.recvB - P.payA);
      P.hasRC = P.rcSetA.size > 0 || P.rcSetB.size > 0; P.hasLoan = P.loanSetA.size > 0 || P.loanSetB.size > 0;
      P.rcOnlyOneSide = (P.rcSetA.size > 0) !== (P.rcSetB.size > 0);
      R.pairs[P.key] = P; R.pairList.push(P);
    }

    /* ---------------- richtingen: omzet bij S tegenover kosten bij B per maand */
    for (const S of codes) for (const B of codes) {
      if (S === B) continue;
      const D = { key: `${S}>${B}`, S, B, sn: nm(S), bn: nm(B), pair: pairKey(S, B), rev: months.map(() => 0), cost: months.map(() => 0), diff: [], explained: months.map(() => 0), unexplained: [], revAll: 0, costAll: 0 };
      for (const w of M.wv[S]) if (M.cp(S, w.account) === B && isRevenue(S, w.gl)) { const ym = ymOf(w.year, w.period); D.revAll += -w.amount; const k = ym - from; if (k >= 0 && k < months.length) D.rev[k] += -w.amount; }
      for (const w of M.wv[B]) if (M.cp(B, w.account) === S && isCost(B, w.gl)) { const ym = ymOf(w.year, w.period); D.costAll += w.amount; const k = ym - from; if (k >= 0 && k < months.length) D.cost[k] += w.amount; }
      D.rev = D.rev.map(r2); D.cost = D.cost.map(r2);
      D.diff = months.map((_, k) => r2(D.rev[k] - D.cost[k]));
      D.totRev = r2(D.rev.reduce((a, b) => a + b, 0)); D.totCost = r2(D.cost.reduce((a, b) => a + b, 0)); D.totDiff = r2(D.totRev - D.totCost);
      D.active = Math.abs(D.revAll) > 0.005 || Math.abs(D.costAll) > 0.005;
      R.dirs[D.key] = D; R.dirList.push(D);
    }

    /* ---------------- factuurspiegel */
    for (const S of codes) for (const B of codes) {
      if (S === B) continue;
      const sales = M.sales[S].filter((s) => M.cp(S, s.to) === B);
      const purch = M.purch[B].filter((p) => M.cp(B, p.supplier) === S);
      const pIndex = {}; for (const p of purch) (pIndex[refKey(p.yourRef)] = pIndex[refKey(p.yourRef)] || []).push(p);
      const used = new Set();
      for (const s of sales) {
        const k = refKey(s.invoice);
        let cands = k ? (pIndex[k] || []) : [];
        let byAmount = false;
        if (!cands.length) {
          // de koper vulde geen referentie in: dan op gelijk bedrag en dichtstbijzijnde factuurdatum (hooguit 31 dagen)
          const near = purch.filter((p) => !used.has(p) && !refKey(p.yourRef) && eq(p.amount, s.amount) && s.date && p.date && Math.abs(days(s.date, p.date)) <= 31).sort((a, b) => Math.abs(days(s.date, a.date)) - Math.abs(days(s.date, b.date)))[0];
          if (near) { cands = [near]; byAmount = true; }
        }
        const rec = { S, B, pair: pairKey(S, B), sale: s, purchase: null, byAmount, status: 'match', month: ymDate(s.date), monthB: null, amountS: s.amount, amountB: null, diffAmt: 0, other: null };
        if (!cands.length) {
          let other = null;
          for (const C of codes) if (C !== B && C !== S) { const hit = M.purch[C].find((p) => M.cp(C, p.supplier) === S && refKey(p.yourRef) === k && eq(p.amount, s.amount)); if (hit) { other = { div: C, purchase: hit }; break; } }
          rec.diffAmt = r2(s.amount);
          if (other) { rec.status = 'wrong_party'; rec.other = other; }
          else if (s.amount < 0 || s.type === 8021 || s.type === 8024) rec.status = 'credit_missing';
          else rec.status = 'missing_buyer';
        } else {
          const p = cands[0]; used.add(p); rec.purchase = p; rec.amountB = p.amount; rec.monthB = p.year && p.period ? ymOf(p.year, p.period) : ymDate(p.date);
          if (!eq(p.amount, s.amount)) { rec.status = 'amount'; rec.diffAmt = r2(s.amount - p.amount); }
          else if (rec.monthB !== rec.month) rec.status = 'period';
          for (const dup of cands.slice(1)) { used.add(dup); R.invoices.push({ S, B, pair: pairKey(S, B), sale: s, purchase: dup, status: 'duplicate', month: ymDate(dup.date), monthB: dup.year && dup.period ? ymOf(dup.year, dup.period) : ymDate(dup.date), amountS: null, amountB: dup.amount, diffAmt: r2(-dup.amount), other: null }); }
        }
        R.invoices.push(rec);
      }
      for (const p of purch) if (!used.has(p)) {
        const k = refKey(p.yourRef);
        const hit = k ? M.sales[S].find((s) => refKey(s.invoice) === k && M.cp(S, s.to) && M.cp(S, s.to) !== B && eq(s.amount, p.amount)) : null;
        R.invoices.push({ S, B, pair: pairKey(S, B), sale: hit || null, purchase: p, status: hit ? 'wrong_party' : 'missing_seller', month: hit ? ymDate(hit.date) : ymDate(p.date), monthB: p.year && p.period ? ymOf(p.year, p.period) : ymDate(p.date), amountS: hit ? hit.amount : null, amountB: p.amount, diffAmt: r2((hit ? hit.amount : 0) - p.amount), other: hit ? { div: M.cp(S, hit.to), sale: hit } : null, buyerSide: true });
      }
    }
    // bevindingen uit de factuurspiegel
    for (const rec of R.invoices) {
      const { S, B, sale, purchase } = rec;
      const s = sale, p = purchase;
      if (rec.status === 'match') continue;
      if (rec.status === 'missing_buyer' || rec.status === 'credit_missing') {
        const open = openRecv(S, s.invoice); const age = days(s.date, asof);
        const credit = rec.status === 'credit_missing';
        const fd = addFinding({ key: `${rec.status}:${S}:${s.invoice}`, type: rec.status, sev: age !== null && age <= 7 ? 'warn' : 'err', S, B, pair: rec.pair, month: rec.month, date: s.date, amount: Math.abs(s.amount),
          title: `${credit ? 'Creditnota' : 'Verkoopfactuur'} ${s.invoice} van ${nm(S)} ontbreekt bij ${nm(B)}`,
          detail: `${fmtDate(s.date)}, ${s.description || 'zonder omschrijving'}, ${money(s.amount)} incl. btw. ${open ? `Staat bij ${nm(S)} nog open op debiteuren.` : `Bij ${nm(S)} al afgewikkeld.`}${age !== null && age <= 7 ? ' Recent gefactureerd, mogelijk nog in verwerking.' : ''}`,
          effects: open ? [{ pair: rec.pair, comp: 'open', amount: open.amount }] : [], wv: [{ dir: `${S}>${B}`, month: rec.month, amount: excl(s) }], refs: [refOf('sale', S, s, `Verkoopfactuur ${s.invoice} bij ${nm(S)}`)] });
        explainedSale.add(saleRef(S, s.invoice));
      } else if (rec.status === 'missing_seller') {
        const open = openPayByEntry(B, p.entry);
        addFinding({ key: `missing_seller:${B}:${p.entry}`, type: 'missing_seller', sev: 'err', S, B, pair: rec.pair, month: rec.monthB, date: p.date, amount: Math.abs(p.amount),
          title: `Inkoopfactuur ${p.yourRef || p.entry} bij ${nm(B)} zonder verkoopfactuur bij ${nm(S)}`,
          detail: `${fmtDate(p.date)}, ${p.description || 'zonder omschrijving'}, ${money(p.amount)} incl. btw, boekstuk ${p.entry}.${open ? ` Staat bij ${nm(B)} open op crediteuren.` : ''}`,
          effects: open ? [{ pair: rec.pair, comp: 'open', amount: -open.amount }] : [], wv: [{ dir: `${S}>${B}`, month: rec.monthB, amount: -excl(p) }], refs: [refOf('purchase', B, p, `Inkoopfactuur ${p.entry} bij ${nm(B)}`)] });
        explainedPurch.add(`${B}:${p.entry}`);
      } else if (rec.status === 'duplicate') {
        const open = openPayByEntry(B, p.entry);
        addFinding({ key: `duplicate:${B}:${p.entry}`, type: 'duplicate', sev: 'err', S, B, pair: rec.pair, month: rec.monthB, date: p.date, amount: Math.abs(p.amount),
          title: `Factuur ${s.invoice} van ${nm(S)} dubbel geboekt bij ${nm(B)}`,
          detail: `Tweede inkoopboeking ${p.entry} op ${fmtDate(p.date)}, ${money(p.amount)} incl. btw.${open ? ` De dubbele post staat bij ${nm(B)} nog open.` : ' De dubbele post is al afgewikkeld: controleer of er dubbel is betaald.'}`,
          effects: open ? [{ pair: rec.pair, comp: 'open', amount: -open.amount }] : [], wv: [{ dir: `${S}>${B}`, month: rec.monthB, amount: -excl(p) }], refs: [refOf('purchase', B, p, `Inkoopfactuur ${p.entry} bij ${nm(B)}`), refOf('sale', S, s, `Verkoopfactuur ${s.invoice} bij ${nm(S)}`)] });
        explainedPurch.add(`${B}:${p.entry}`);
      } else if (rec.status === 'wrong_party') {
        const X = rec.buyerSide ? rec.other.div : B;            // gefactureerde partij
        const Y = rec.buyerSide ? B : rec.other.div;            // partij die de inkoopfactuur boekte
        const sl = rec.buyerSide ? rec.other.sale : s;
        const pu = rec.buyerSide ? p : rec.other.purchase;
        const openS = openRecv(S, sl.invoice); const openP = openPayByEntry(Y, pu.entry);
        const fd = addFinding({ key: `wrong_party:${S}:${sl.invoice}`, type: 'wrong_party', sev: 'err', S, B: X, pair: pairKey(S, X), pairs: [pairKey(S, X), pairKey(S, Y)], month: ymDate(sl.date), date: sl.date, amount: Math.abs(sl.amount),
          title: `Factuur ${sl.invoice} van ${nm(S)} aan ${nm(X)}, maar geboekt bij ${nm(Y)}`,
          detail: `${fmtDate(sl.date)}, ${sl.description || ''}, ${money(sl.amount)} incl. btw. ${nm(X)} kent de factuur niet; ${nm(Y)} boekte hem als inkoopfactuur ${pu.entry}.`,
          effects: [], wv: [{ dir: `${S}>${X}`, month: ymDate(sl.date), amount: excl(sl) }, { dir: `${S}>${Y}`, month: pu.year && pu.period ? ymOf(pu.year, pu.period) : ymDate(pu.date), amount: -excl(pu) }],
          refs: [refOf('sale', S, sl, `Verkoopfactuur ${sl.invoice} bij ${nm(S)}`), refOf('purchase', Y, pu, `Inkoopfactuur ${pu.entry} bij ${nm(Y)}`)] });
        if (fd.effects.length === 0) { if (openS) fd.effects.push({ pair: pairKey(S, X), comp: 'open', amount: openS.amount }); if (openP) fd.effects.push({ pair: pairKey(S, Y), comp: 'open', amount: -openP.amount }); }
        explainedSale.add(saleRef(S, sl.invoice)); explainedPurch.add(`${Y}:${pu.entry}`);
      } else if (rec.status === 'amount') {
        const openS = openRecv(S, s.invoice), openP = openPayByEntry(B, p.entry);
        const effects = [];
        if (openS && openP) effects.push({ pair: rec.pair, comp: 'open', amount: r2(openS.amount - openP.amount) });
        else if (openS) effects.push({ pair: rec.pair, comp: 'open', amount: openS.amount });
        else if (openP) effects.push({ pair: rec.pair, comp: 'open', amount: -openP.amount });
        const wv = rec.month === rec.monthB ? [{ dir: `${S}>${B}`, month: rec.month, amount: r2(excl(s) - excl(p)) }] : [{ dir: `${S}>${B}`, month: rec.month, amount: excl(s) }, { dir: `${S}>${B}`, month: rec.monthB, amount: -excl(p) }];
        addFinding({ key: `amount:${S}:${s.invoice}`, type: 'amount', sev: 'err', S, B, pair: rec.pair, month: rec.month, date: s.date, amount: Math.abs(rec.diffAmt),
          title: `Factuur ${s.invoice}: ${nm(S)} ${money(s.amount)}, ${nm(B)} ${money(p.amount)}`,
          detail: `${fmtDate(s.date)}, ${s.description || ''}. Verschil ${money(rec.diffAmt)} incl. btw (${money(r2(excl(s) - excl(p)))} excl.). ${openS && openP ? 'Beide zijden staan nog open.' : !openS && !openP ? 'Beide zijden zijn al afgewikkeld; het verschil zit dan in de rekening-courant of de bank.' : openS ? `Alleen bij ${nm(S)} nog open.` : `Alleen bij ${nm(B)} nog open.`}`,
          effects, wv, refs: [refOf('sale', S, s, `Verkoopfactuur ${s.invoice} bij ${nm(S)}`), refOf('purchase', B, p, `Inkoopfactuur ${p.entry} bij ${nm(B)}`)] });
        explainedSale.add(saleRef(S, s.invoice)); explainedPurch.add(`${B}:${p.entry}`);
      } else if (rec.status === 'period') {
        addFinding({ key: `period:${S}:${s.invoice}`, type: 'period', sev: 'warn', S, B, pair: rec.pair, month: rec.month, date: s.date, amount: Math.abs(excl(s)),
          title: `Factuur ${s.invoice}: ${nm(S)} boekt in ${ymLong(rec.month)}, ${nm(B)} in ${ymLong(rec.monthB)}`,
          detail: `${s.description || ''}, ${money(s.amount)} incl. btw (${money(excl(s))} excl.). Omzet en kosten vallen in verschillende periodes; over de twee maanden samen sluit het.`,
          effects: [], wv: [{ dir: `${S}>${B}`, month: rec.month, amount: excl(s) }, { dir: `${S}>${B}`, month: rec.monthB, amount: -excl(p) }],
          refs: [refOf('sale', S, s, `Verkoopfactuur ${s.invoice} bij ${nm(S)}`), refOf('purchase', B, p, `Inkoopfactuur ${p.entry} bij ${nm(B)}`)] });
        explainedSale.add(saleRef(S, s.invoice)); explainedPurch.add(`${B}:${p.entry}`);
      }
    }

    /* ---------------- open posten: spiegel debiteuren tegenover crediteuren */
    const rcSetAll = (div) => new Set(M.rc[div].map((a) => a.code));
    const entryHasRC = (div, entry, cp) => M.lines[div].some((l) => l.entry === entry && rcCodes(div, cp).has(l.gl));
    for (const S of codes) for (const B of codes) {
      if (S === B) continue;
      const pk = pairKey(S, B);
      const recv = M.recv[S].filter((r) => M.cp(S, r.account) === B);
      const pays = M.pay[B].filter((p) => M.cp(B, p.account) === S);
      const usedPay = new Set();
      for (const r of recv) {
        const mate = pays.find((p) => !usedPay.has(p) && refKey(p.yourRef) && refKey(p.yourRef) === refKey(r.invoice))
          || pays.filter((p) => !usedPay.has(p) && !refKey(p.yourRef) && eq(p.amount, r.amount) && r.date && p.date && Math.abs(days(r.date, p.date)) <= 31).sort((a, b) => Math.abs(days(r.date, a.date)) - Math.abs(days(r.date, b.date)))[0];
        const row = { S, B, pair: pk, recv: r, pay: mate || null, status: 'both', days: r.due ? days(r.due, asof) : null, amount: r.amount, month: ymDate(r.date) };
        if (mate) {
          usedPay.add(mate);
          if (!eq(r.amount, mate.amount)) {
            row.status = 'both_amount';
            if (!findIdx[`amount:${S}:${r.invoice}`]) addFinding({ key: `open_amount:${S}:${r.invoice}`, type: 'open_amount', sev: 'err', S, B, pair: pk, month: row.month, date: r.date, amount: Math.abs(r2(r.amount - mate.amount)), title: `Open bedrag factuur ${r.invoice} verschilt: ${nm(S)} ${money(r.amount)}, ${nm(B)} ${money(mate.amount)}`, detail: `${r.description || ''}. Verschil ${money(r2(r.amount - mate.amount))}.`, effects: [{ pair: pk, comp: 'open', amount: r2(r.amount - mate.amount) }], refs: [refOf('recv', S, r, `Open post ${r.invoice} bij ${nm(S)}`), refOf('pay', B, mate, `Open post ${mate.entry} bij ${nm(B)}`)] });
          } else if (row.days !== null && row.days > 90) {
            row.status = 'aged';
            addFinding({ key: `aged:${S}:${r.invoice}`, type: 'aged', sev: 'warn', asof: true, S, B, pair: pk, month: row.month, date: r.date, amount: Math.abs(r.amount), title: `Factuur ${r.invoice} van ${nm(S)} aan ${nm(B)} staat ${row.days} dagen na vervaldatum open`, detail: `${fmtDate(r.date)}, ${r.description || ''}, ${money(r.amount)}. Beide zijden tonen de post; hij wordt alleen niet afgewikkeld.`, effects: [], refs: [refOf('recv', S, r, `Open post ${r.invoice} bij ${nm(S)}`), refOf('pay', B, mate, `Open post ${mate.entry} bij ${nm(B)}`)] });
          }
        } else if (explainedSale.has(saleRef(S, r.invoice))) {
          row.status = 'explained';
        } else {
          const settle = M.lines[B].filter((l) => M.cp(B, l.account) === S && refKey(r.invoice) && refKey(l.yourRef) === refKey(r.invoice) && isAP(B, l.gl) && l.amount > 0);
          const bank = settle.find((l) => l.type === 40 || /bank/i.test(l.journalDesc));
          const memo = settle.find((l) => l.type === 90 && entryHasRC(B, l.entry, S));
          if (bank) {
            const dd = days(bank.date, asof);
            row.status = dd !== null && dd <= 7 ? 'in_transit' : 'paid_not_received';
            addFinding({ key: `${row.status}:${S}:${r.invoice}`, type: row.status, sev: row.status === 'in_transit' ? 'info' : 'err', S, B, pair: pk, month: row.month, date: bank.date, amount: Math.abs(r.amount), title: `${nm(B)} betaalde factuur ${r.invoice} op ${fmtDate(bank.date)}, ${nm(S)} toont hem nog open`, detail: `${r.description || ''}, ${money(r.amount)}. Bankboeking ${bank.entry} bij ${nm(B)}${dd !== null && dd <= 7 ? `, ${dd} dag${dd === 1 ? '' : 'en'} geleden: de ontvangst is waarschijnlijk nog niet geboekt.` : '.'}`, effects: [{ pair: pk, comp: 'open', amount: r.amount }], refs: [refOf('recv', S, r, `Open post ${r.invoice} bij ${nm(S)}`), refOf('line', B, bank, `Bankboeking ${bank.entry} bij ${nm(B)}`)] });
          } else if (memo) {
            row.status = 'settled_rc_oneside';
            const rcLine = M.lines[B].find((l) => l.entry === memo.entry && rcCodes(B, S).has(l.gl));
            addFinding({ key: `settled_rc_oneside:${S}:${r.invoice}`, type: 'settled_rc_oneside', sev: 'warn', S, B, pair: pk, month: row.month, date: memo.date, amount: Math.abs(r.amount), title: `Factuur ${r.invoice}: ${nm(B)} verrekende via rekening-courant, ${nm(S)} houdt hem open op debiteuren`, detail: `${r.description || ''}, ${money(r.amount)}. Memoriaal ${memo.entry} van ${fmtDate(memo.date)} bij ${nm(B)}. Netto sluit het paar, maar debiteuren en RC lopen uiteen.`, effects: [{ pair: pk, comp: 'open', amount: r.amount }, rcLine ? { pair: pk, comp: 'rc', amount: rcLine.amount } : null].filter(Boolean), refs: [refOf('recv', S, r, `Open post ${r.invoice} bij ${nm(S)}`), refOf('line', B, memo, `Memoriaal ${memo.entry} bij ${nm(B)}`)] });
            if (rcLine) rcExplained.add(`${B}:${rcLine.entry}:${rcLine.gl}:${rcLine.i}`);
          } else {
            row.status = 'open_seller_only';
            addFinding({ key: `open_seller_only:${S}:${r.invoice}`, type: 'open_seller_only', sev: 'err', S, B, pair: pk, month: row.month, date: r.date, amount: Math.abs(r.amount), title: `Factuur ${r.invoice} staat alleen bij ${nm(S)} nog open`, detail: `${fmtDate(r.date)}, ${r.description || ''}, ${money(r.amount)}. ${nm(B)} heeft de post niet meer open en er is geen bank- of RC-boeking gevonden.`, effects: [{ pair: pk, comp: 'open', amount: r.amount }], refs: [refOf('recv', S, r, `Open post ${r.invoice} bij ${nm(S)}`)] });
          }
        }
        R.openItems.push(row);
      }
      for (const p of pays) {
        if (usedPay.has(p)) continue;
        const row = { S, B, pair: pk, recv: null, pay: p, status: 'buyer_only', days: p.due ? days(p.due, asof) : null, amount: p.amount, month: ymDate(p.date) };
        if (explainedPurch.has(`${B}:${p.entry}`)) row.status = 'explained';
        else {
          const settle = M.lines[S].filter((l) => M.cp(S, l.account) === B && refKey(p.yourRef) && refKey(l.invoice) === refKey(p.yourRef) && isAR(S, l.gl) && l.amount < 0);
          const bank = settle.find((l) => l.type === 40 || /bank/i.test(l.journalDesc));
          const memo = settle.find((l) => l.type === 90 && entryHasRC(S, l.entry, B));
          if (bank) { row.status = 'received_not_paid'; addFinding({ key: `received_not_paid:${B}:${p.entry}`, type: 'received_not_paid', sev: 'warn', S, B, pair: pk, month: row.month, date: bank.date, amount: Math.abs(p.amount), title: `${nm(S)} ontving factuur ${p.yourRef} op ${fmtDate(bank.date)}, ${nm(B)} toont hem nog open`, detail: `${p.description || ''}, ${money(p.amount)}.`, effects: [{ pair: pk, comp: 'open', amount: -p.amount }], refs: [refOf('pay', B, p, `Open post ${p.entry} bij ${nm(B)}`), refOf('line', S, bank, `Bankboeking ${bank.entry} bij ${nm(S)}`)] }); }
          else if (memo) { row.status = 'settled_rc_oneside'; const rcLine = M.lines[S].find((l) => l.entry === memo.entry && rcCodes(S, B).has(l.gl)); addFinding({ key: `settled_rc_oneside:${B}:${p.entry}`, type: 'settled_rc_oneside', sev: 'warn', S, B, pair: pk, month: row.month, date: memo.date, amount: Math.abs(p.amount), title: `Factuur ${p.yourRef}: ${nm(S)} verrekende via rekening-courant, ${nm(B)} houdt hem open op crediteuren`, detail: `${p.description || ''}, ${money(p.amount)}. Memoriaal ${memo.entry} bij ${nm(S)}.`, effects: [{ pair: pk, comp: 'open', amount: -p.amount }, rcLine ? { pair: pk, comp: 'rc', amount: rcLine.amount } : null].filter(Boolean), refs: [refOf('pay', B, p, `Open post ${p.entry} bij ${nm(B)}`), refOf('line', S, memo, `Memoriaal ${memo.entry} bij ${nm(S)}`)] }); if (rcLine) rcExplained.add(`${S}:${rcLine.entry}:${rcLine.gl}:${rcLine.i}`); }
          else { row.status = 'open_buyer_only'; addFinding({ key: `open_buyer_only:${B}:${p.entry}`, type: 'open_buyer_only', sev: 'err', S, B, pair: pk, month: row.month, date: p.date, amount: Math.abs(p.amount), title: `Inkoopfactuur ${p.yourRef || p.entry} staat alleen bij ${nm(B)} nog open`, detail: `${fmtDate(p.date)}, ${p.description || ''}, ${money(p.amount)}. ${nm(S)} heeft de post niet meer open.`, effects: [{ pair: pk, comp: 'open', amount: -p.amount }], refs: [refOf('pay', B, p, `Open post ${p.entry} bij ${nm(B)}`)] }); }
        }
        R.openItems.push(row);
      }
    }

    /* ---------------- rekening-courant: regels spiegelen */
    for (const P of R.pairList) {
      const { A, B } = P;
      const take = (div, set, other) => M.lines[div].filter((l) => set.has(l.gl) && !rcExplained.has(`${div}:${l.entry}:${l.gl}:${l.i}`)).map((l) => ({ div, other, l, amt: l.amount, ref: refKey(l.yourRef || l.invoice || ''), used: false }));
      const la = take(A, P.rcSetA, B), lb = take(B, P.rcSetB, A);
      // 1. op referentie
      for (const a of la) if (a.ref) for (const b of lb) if (!b.used && b.ref === a.ref && Math.sign(b.amt) === -Math.sign(a.amt)) {
        a.used = b.used = true;
        if (!eq(a.amt, -b.amt)) {
          const inv = a.ref; const S = a.amt > 0 ? A : B; // de vorderende zijde is de verkoper
          const ex = findIdx[`amount:${S}:${inv}`];
          const eff = { pair: P.key, comp: 'rc', amount: r2(a.amt + b.amt) };
          if (ex) { ex.effects.push(eff); ex.detail += ` In de rekening-courant is ${money(Math.abs(eff.amount))} verschil verwerkt.`; ex.refs.push(refOf('line', A, a.l, `RC-boeking ${a.l.entry} bij ${nm(A)}`), refOf('line', B, b.l, `RC-boeking ${b.l.entry} bij ${nm(B)}`)); }
          else addFinding({ key: `rc_amount:${P.key}:${inv}`, type: 'rc_amount', sev: 'err', S: A, B, pair: P.key, month: lineYm(a.l), date: a.l.date, amount: Math.abs(eff.amount), title: `RC-boeking ${inv}: ${nm(A)} ${money(a.amt)}, ${nm(B)} ${money(b.amt)}`, detail: `${a.l.description || ''}. Verschil ${money(eff.amount)}.`, effects: [eff], refs: [refOf('line', A, a.l, `RC-boeking ${a.l.entry} bij ${nm(A)}`), refOf('line', B, b.l, `RC-boeking ${b.l.entry} bij ${nm(B)}`)] });
        }
        break;
      }
      // 2. op bedrag, dichtstbijzijnde datum
      for (const a of la) if (!a.used) {
        let best = null, bd = Infinity;
        for (const b of lb) if (!b.used && eq(a.amt, -b.amt)) { const d = Math.abs(days(a.l.date, b.l.date) || 0); if (d < bd) { bd = d; best = b; } }
        if (best) { a.used = best.used = true; }
      }
      for (const x of la.concat(lb)) if (!x.used) {
        const other = x.other;
        addFinding({ key: `rc_onesided:${x.div}:${x.l.entry}:${x.l.gl}:${x.l.i}`, type: 'rc_onesided', sev: Math.abs(x.amt) >= thr ? 'err' : 'info', S: x.div, B: other, pair: P.key, month: lineYm(x.l), date: x.l.date, amount: Math.abs(x.amt),
          title: `RC-boeking bij ${nm(x.div)} zonder spiegel bij ${nm(other)}: ${x.l.description || x.l.entry}`,
          detail: `${fmtDate(x.l.date)}, ${x.l.glDesc || x.l.gl}, ${money(x.amt)}${x.l.journalDesc ? `, dagboek ${x.l.journalDesc}` : ''}, boekstuk ${x.l.entry}. Bij ${nm(other)} is geen tegenboeking van dit bedrag gevonden.`,
          effects: [{ pair: P.key, comp: 'rc', amount: x.amt }], refs: [refOf('line', x.div, x.l, `RC-boeking ${x.l.entry} bij ${nm(x.div)}`)] });
      }
      // verschil van vóór de detailperiode
      if (detailYears.size) {
        const firstDetailYear = Math.min(...detailYears);
        const ymBefore = firstDetailYear * 12 - 1;
        const before = r2(rcCum(A, P.rcSetA, ymBefore) + rcCum(B, P.rcSetB, ymBefore));
        P.rcDiffBefore = before;
        if (Math.abs(before) > thr) addFinding({ key: `rc_opening:${P.key}`, type: 'rc_opening', sev: 'warn', S: A, B, pair: P.key, month: null, amount: Math.abs(before), title: `Rekening-courant ${nm(A)} en ${nm(B)}: ${money(before)} verschil van vóór ${firstDetailYear}`, detail: 'Het verschil bestond al voordat de detailregels beginnen en is met de opgehaalde gegevens niet tot boekingen te herleiden.', effects: [{ pair: P.key, comp: 'rc', amount: before }] });
      }
      if (P.hasLoan && Math.abs(P.diffLoan) > thr) addFinding({ key: `loan_diff:${P.key}`, type: 'loan_diff', sev: 'err', S: A, B, pair: P.key, month: null, amount: Math.abs(P.diffLoan), title: `Lening ${nm(A)} en ${nm(B)}: saldi verschillen ${money(P.diffLoan)}`, detail: `${nm(A)} ${money(P.loanA)}, ${nm(B)} ${money(P.loanB)}.`, effects: [{ pair: P.key, comp: 'loan', amount: P.diffLoan }] });
    }

    /* ---------------- W&V op regelniveau: omzet bij S tegenover kosten bij B per maand */
    for (const D of R.dirList) {
      if (!D.active) continue;
      const { S, B } = D;
      for (let k = 0; k < months.length; k++) {
        const m = months[k];
        if (!hasDetail(m)) continue;
        const rev = M.lines[S].filter((l) => M.cp(S, l.account) === B && isRevenue(S, l.gl) && lineYm(l) === m && !explainedSale.has(saleRef(S, l.invoice || '\u0000'))).map((l) => ({ l, amt: r2(-l.amount), ref: refKey(l.invoice), used: false }));
        const cost = M.lines[B].filter((l) => M.cp(B, l.account) === S && isCost(B, l.gl) && lineYm(l) === m && !explainedPurch.has(`${B}:${l.entry}`)).map((l) => ({ l, amt: r2(l.amount), ref: refKey(l.yourRef), used: false }));
        // 1. referentie
        const vatFinding = (a, b, rate) => addFinding({ key: `vat_not_split:${B}:${b.l.entry}`, type: 'vat_not_split', sev: 'err', S, B, pair: D.pair, month: m, date: b.l.date, amount: Math.abs(r2(b.amt - a.amt)), title: `${nm(B)} boekte ${money(b.amt)} als kosten, ${nm(S)} ${money(a.amt)} als omzet: ${Math.round(rate * 100)}% btw zit in de kosten`, detail: `${b.l.description || ''}, boekstuk ${b.l.entry} bij ${nm(B)}. Het verschil van ${money(r2(b.amt - a.amt))} is precies de btw over ${money(a.amt)}.`, effects: [], wv: [{ dir: D.key, month: m, amount: r2(a.amt - b.amt) }], refs: [refOf('line', B, b.l, `Kostenregel ${b.l.entry} bij ${nm(B)}`), refOf('line', S, a.l, `Omzetregel ${a.l.entry} bij ${nm(S)}`)] });
        const vatRate = (a, b) => [0.21, 0.09].find((rate) => eq(b.amt, r2(a.amt * (1 + rate)), 0.03));
        for (const a of rev) if (a.ref) { const b = cost.find((c) => !c.used && c.ref === a.ref); if (b) { a.used = b.used = true; if (!eq(a.amt, b.amt)) { const rate = vatRate(a, b); if (rate) vatFinding(a, b, rate); else { const ex = findIdx[`amount:${S}:${a.ref}`]; if (!ex) addFinding({ key: `wv_amount:${S}:${a.ref}`, type: 'amount', sev: 'err', S, B, pair: D.pair, month: m, date: a.l.date, amount: Math.abs(r2(a.amt - b.amt)), title: `Boeking ${a.ref}: omzet ${nm(S)} ${money(a.amt)}, kosten ${nm(B)} ${money(b.amt)}`, detail: `${a.l.description || ''}. Verschil ${money(r2(a.amt - b.amt))} excl. btw.`, effects: [], wv: [{ dir: D.key, month: m, amount: r2(a.amt - b.amt) }], refs: [refOf('line', S, a.l, `Omzetregel ${a.l.entry} bij ${nm(S)}`), refOf('line', B, b.l, `Kostenregel ${b.l.entry} bij ${nm(B)}`)] }); } } } }
        // 2. gelijk bedrag
        for (const a of rev) if (!a.used) { const b = cost.find((c) => !c.used && eq(c.amt, a.amt)); if (b) a.used = b.used = true; }
        // 3. btw niet gesplitst
        for (const a of rev) if (!a.used) for (const rate of [0.21, 0.09]) { const b = cost.find((c) => !c.used && eq(c.amt, r2(a.amt * (1 + rate)), 0.03)); if (b) { a.used = b.used = true; vatFinding(a, b, rate); break; } }
        // 4. eenzijdig
        const mergeRc = (div, l, w, other) => { const k = Object.keys(findIdx).find((x) => x.startsWith(`rc_onesided:${div}:${l.entry}:`)); if (!k) return false; const fd = findIdx[k]; fd.wv.push(w); fd.detail += ` Hetzelfde boekstuk raakt ook de resultatenrekening: ${l.glDesc || l.gl} ${money(Math.abs(w.amount))} zonder tegenregel bij ${nm(other)}.`; fd.refs.push(refOf('line', div, l, `${l.glDesc || l.gl}, boekstuk ${l.entry} bij ${nm(div)}`)); return true; };
        for (const a of rev) if (!a.used && !mergeRc(S, a.l, { dir: D.key, month: m, amount: a.amt }, B)) addFinding({ key: `onesided_rev:${S}:${a.l.entry}:${a.l.gl}:${a.l.i}`, type: 'onesided_rev', sev: Math.abs(a.amt) >= thr ? 'err' : 'info', S, B, pair: D.pair, month: m, date: a.l.date, amount: Math.abs(a.amt), title: `Omzet bij ${nm(S)} zonder kostenboeking bij ${nm(B)}: ${a.l.description || a.l.entry}`, detail: `${fmtDate(a.l.date)}, ${a.l.glDesc || a.l.gl}, ${money(a.amt)}, boekstuk ${a.l.entry}. In ${ymLong(m)} staat hier bij ${nm(B)} geen kostenregel tegenover.`, effects: [], wv: [{ dir: D.key, month: m, amount: a.amt }], refs: [refOf('line', S, a.l, `Omzetregel ${a.l.entry} bij ${nm(S)}`)] });
        for (const c of cost) if (!c.used && !mergeRc(B, c.l, { dir: D.key, month: m, amount: -c.amt }, S)) addFinding({ key: `onesided_cost:${B}:${c.l.entry}:${c.l.gl}:${c.l.i}`, type: 'onesided_cost', sev: Math.abs(c.amt) >= thr ? 'err' : 'info', S, B, pair: D.pair, month: m, date: c.l.date, amount: Math.abs(c.amt), title: `Kosten bij ${nm(B)} zonder omzet bij ${nm(S)}: ${c.l.description || c.l.entry}`, detail: `${fmtDate(c.l.date)}, ${c.l.glDesc || c.l.gl}, ${money(c.amt)}, boekstuk ${c.l.entry}.`, effects: [], wv: [{ dir: D.key, month: m, amount: -c.amt }], refs: [refOf('line', B, c.l, `Kostenregel ${c.l.entry} bij ${nm(B)}`)] });
      }
    }

    /* ---------------- inrichting */
    for (const S of codes) {
      const byB = {};
      for (const x of (M.salesDraft && M.salesDraft[S]) || []) { const B = M.cp(S, x.to); if (B) (byB[B] = byB[B] || []).push(x); }
      for (const [Bs, list] of Object.entries(byB)) { const B = Number(Bs); const tot = r2(list.reduce((t, x) => t + x.amount, 0));
        addFinding({ key: `draft_sales:${S}:${B}`, type: 'draft_sales', sev: 'info', S, B, pair: pairKey(S, B), month: null, amount: Math.abs(tot), title: `${nm(S)} heeft ${list.length} ${list.length === 1 ? 'conceptfactuur' : 'conceptfacturen'} aan ${nm(B)} die nog niet ${list.length === 1 ? 'is' : 'zijn'} verwerkt`, detail: `Samen ${money(tot)} incl. btw. Een concept staat niet in de boeken van ${nm(S)}; heeft ${nm(B)} de factuur al geboekt, dan verklaart dit een inkoopfactuur zonder verkoopfactuur.`, effects: [] }); }
    }
    for (const iss of M.relIssues) addFinding({ key: `config_reltype:${iss.div}:${iss.rel.id}`, type: 'config_reltype', sev: 'info', S: iss.div, B: iss.rel.counterparty, pair: pairKey(iss.div, iss.rel.counterparty), month: null, amount: 0, title: `${full(iss.rel.counterparty)} staat bij ${nm(iss.div)} als relatietype ${iss.rel.type || 'onbekend'} in plaats van D (divisie)`, detail: `De cockpit herkent de relatie via ${iss.rel.via} en rekent er gewoon mee; Exact zelf herkent de boekingen zo niet als intercompany.`, effects: [] });
    for (const c of codes) for (const a of M.rc[c]) if (!a.counterparty) addFinding({ key: `config_rc_nocp:${c}:${a.code}`, type: 'config_rc_nocp', sev: 'warn', S: c, B: null, pair: null, month: null, amount: Math.abs(rcCum(c, new Set([a.code]), ymAsof)), title: `${nm(c)}: rekening ${a.code} ${a.description} is als RC herkend maar heeft geen herkenbare tegenpartij`, detail: `Herkend via ${a.source}. Saldo ${money(rcCum(c, new Set([a.code]), ymAsof))} telt niet mee in de paren.`, effects: [] });
    const cur0 = divs[0] ? divs[0].currency : 'EUR';
    for (const d of divs) if (d.currency && d.currency !== cur0) addFinding({ key: `config_currency:${d.code}`, type: 'config_currency', sev: 'info', S: d.code, B: null, pair: null, month: null, amount: 0, title: `${d.short} voert de administratie in ${d.currency}`, detail: `De andere administraties gebruiken ${cur0}. Vergelijk in één valuta.`, effects: [] });

    /* ---------------- verklaard tegenover onverklaard, status per paar */
    for (const P of R.pairList) {
      P.findings = R.findings.filter((fd) => fd.pair === P.key || (fd.pairs && fd.pairs.includes(P.key)) || fd.effects.some((e) => e.pair === P.key));
      const eff = (comp) => r2(R.findings.reduce((s, fd) => s + fd.effects.filter((e) => e.pair === P.key && (!comp || e.comp === comp)).reduce((t, e) => t + e.amount, 0), 0));
      P.explained = eff(null); P.explainedRC = eff('rc'); P.explainedOpen = eff('open'); P.explainedLoan = eff('loan');
      P.unexplained = r2(P.diff - P.explained);
      P.unexplainedRC = r2(P.diffRC - P.explainedRC); P.unexplainedOpen = r2(P.diffAB + P.diffBA - P.explainedOpen);
      const comps = [P.diffRC, P.diffLoan, P.diffAB, P.diffBA];
      if (comps.every((x) => Math.abs(x) <= thr)) P.status = 'ok';
      else if (Math.abs(P.diff) <= thr) P.status = 'netok';
      else P.status = P.findings.some((fd) => fd.sev === 'err') ? 'err' : 'warn';
      // niet opgehaald is niet nul: zonder saldi, open posten, relaties of grootboek aan een van beide zijden is het paar niet te beoordelen
      const LBL = { rel: 'groepsrelaties', gl: 'grootboek', rb: 'saldi', recv: 'open debiteuren', pay: 'open crediteuren', wv: 'omzet en kosten', lines: 'detailregels', sales: 'verkoopfacturen', purch: 'inkoopfacturen' };
      const miss = (c) => Object.keys(LBL).filter((k) => M.missing && M.missing[c] && M.missing[c][k]);
      P.unchecked = [P.A, P.B].flatMap((c) => miss(c).map((k) => ({ div: c, name: nm(c), key: k, label: LBL[k], core: ['rel', 'gl', 'rb', 'recv', 'pay'].includes(k) })));
      if (P.unchecked.some((u) => u.core)) P.status = 'unknown';
      P.nErr = P.findings.filter((fd) => fd.sev === 'err').length; P.nWarn = P.findings.filter((fd) => fd.sev === 'warn').length;
    }
    // matrix
    for (const X of codes) { R.matrix[X] = {}; for (const Y of codes) { if (X === Y) { R.matrix[X][Y] = null; continue; } const P = R.pairs[pairKey(X, Y)]; const pos = X < Y ? P.posA : P.posB; const mirror = -(X < Y ? P.posB : P.posA); R.matrix[X][Y] = { pos, mirror, diff: r2(pos - mirror), status: P.status, pair: P.key }; } }

    /* ---------------- W&V verklaring per richting en maand */
    for (const D of R.dirList) {
      for (const fd of R.findings) for (const w of fd.wv) if (w.dir === D.key) { const k = w.month - from; if (k >= 0 && k < months.length) D.explained[k] = r2(D.explained[k] + w.amount); }
      D.unexplained = months.map((_, k) => r2(D.diff[k] - D.explained[k]));
      D.totExplained = r2(D.explained.reduce((a, b) => a + b, 0)); D.totUnexplained = r2(D.totDiff - D.totExplained);
      D.detailMonths = months.filter(hasDetail).length;
    }

    /* ---------------- RC-verloop per paar */
    for (const P of R.pairList) {
      const a = months.map((m) => rcCum(P.A, P.rcSetA, m)), b = months.map((m) => rcCum(P.B, P.rcSetB, m));
      R.rcSeries[P.key] = { months, a, bMirror: b.map((x) => r2(-x)), diff: months.map((_, k) => r2(a[k] + b[k])) };
    }
    const rcDiffTotal = months.map((_, k) => r2(R.pairList.reduce((s, P) => s + Math.abs(R.rcSeries[P.key].diff[k]), 0)));

    /* ---------------- ouderdom intercompany open posten (verkoopzijde) */
    const buckets = [{ k: 'Niet vervallen', min: -Infinity, max: 0 }, { k: '1 tot 30 dagen', min: 1, max: 30 }, { k: '31 tot 60 dagen', min: 31, max: 60 }, { k: '61 tot 90 dagen', min: 61, max: 90 }, { k: 'Meer dan 90 dagen', min: 91, max: Infinity }];
    const ag = buckets.map((b) => ({ ...b, amount: 0, count: 0 }));
    let agedTotal = 0, agedCount = 0;
    for (const row of R.openItems) if (row.recv) { const d = row.days === null ? 0 : row.days; const b = ag.find((x) => d >= x.min && d <= x.max) || ag[0]; b.amount = r2(b.amount + row.recv.amount); b.count++; if (d > 60) { agedTotal = r2(agedTotal + row.recv.amount); agedCount++; } }
    R.aging = { buckets: ag, total: r2(ag.reduce((s, b) => s + b.amount, 0)), agedTotal, agedCount };

    /* ---------------- zichtbaarheid per bevinding en KPI's */
    for (const fd of R.findings) {
      fd.hasBalance = fd.effects.some((e) => Math.abs(e.amount) > 0.005);
      fd.show = !!fd.asof || fd.month === null || fd.month === undefined || inRange(fd.month) || fd.hasBalance;
      fd.material = fd.type.startsWith('config_') || fd.amount >= thr;
    }
    const shown = R.findings.filter((fd) => fd.show && fd.material);
    const claims = r2(R.pairList.reduce((s, P) => s + Math.max(P.posA, 0) + Math.max(P.posB, 0), 0));
    const totDiff = r2(R.pairList.filter((P) => P.status !== 'unknown').reduce((s, P) => s + Math.abs(P.diff), 0));
    const totRev = r2(R.dirList.reduce((s, D) => s + D.totRev, 0)), totCost = r2(R.dirList.reduce((s, D) => s + D.totCost, 0));
    const invRange = R.invoices.filter((r) => inRange(r.month) || inRange(r.monthB));
    const mirrorIssues = invRange.filter((r) => ['missing_buyer', 'missing_seller', 'credit_missing', 'duplicate', 'wrong_party'].includes(r.status));
    R.kpi = {
      claims, totDiff, pairsWithDiff: R.pairList.filter((P) => P.status !== 'unknown' && Math.abs(P.diff) > thr).length, pairsOk: R.pairList.filter((P) => P.status === 'ok').length, pairsNetOk: R.pairList.filter((P) => P.status === 'netok').length, pairsTotal: R.pairList.length,
      openIssues: r2(shown.filter((fd) => fd.sev !== 'info').reduce((s, fd) => s + fd.amount, 0)), openIssuesCount: shown.filter((fd) => fd.sev !== 'info').length, infoCount: shown.filter((fd) => fd.sev === 'info').length,
      totRev, totCost, wvDiff: r2(totRev - totCost), wvUnexplained: r2(R.dirList.reduce((s, D) => s + Math.abs(D.totUnexplained), 0)),
      mirrorIssues: mirrorIssues.length, invoicesInRange: invRange.length, agedTotal, agedCount, rcDiffTotal, consolBalance: totDiff, consolWv: Math.abs(r2(totRev - totCost)),
      unexplainedBalance: r2(R.pairList.reduce((s, P) => s + Math.abs(P.unexplained), 0)),
    };

    /* ---------------- eliminaties per paar */
    for (const P of R.pairList) {
      const dAB = R.dirs[`${P.A}>${P.B}`], dBA = R.dirs[`${P.B}>${P.A}`];
      R.elim.push({ pair: P.key, an: P.an, bn: P.bn, revAB: dAB.totRev, costAB: dAB.totCost, diffAB: dAB.totDiff, revBA: dBA.totRev, costBA: dBA.totCost, diffBA: dBA.totDiff, revTot: r2(dAB.totRev + dBA.totRev), costTot: r2(dAB.totCost + dBA.totCost), wvDiff: r2(dAB.totDiff + dBA.totDiff), posA: P.posA, posBmirror: r2(-P.posB), balDiff: P.diff, status: P.status });
    }

    /* ---------------- bronnen en interne aansluiting per administratie */
    for (const d of divs) {
      const c = d.code;
      const rcAll = M.rc[c];
      const checks = rcAll.map((a) => { const y = detailYears.size ? Math.max(...detailYears) : null; const rb = y ? r2(M.rb[c].filter((r) => r.gl === a.code && r.year === y).reduce((s, r) => s + r.saldo, 0)) : 0; const ln = y ? r2(M.lines[c].filter((l) => l.gl === a.code && l.year === y).reduce((s, l) => s + l.amount, 0)) : 0; return { code: a.code, description: a.description, kind: a.kind, source: a.source, counterparty: a.counterparty ? nm(a.counterparty) : null, via: a.via, year: y, rb, ln, ok: eq(rb, ln) }; });
      R.sources.push({ div: c, name: d.name, short: d.short, currency: d.currency, vat: d.vat, relations: M.rel[c].length, mapped: M.rel[c].filter((r) => r.counterparty).length, typeD: M.rel[c].filter((r) => r.type === 'D').length, gl: Object.keys(M.gl[c]).length, rgs: Object.values(M.gl[c]).filter((g) => g.rgs).length, rc: checks, rb: M.rb[c].length, wv: M.wv[c].length, lines: M.lines[c].length, recv: M.recv[c].length, pay: M.pay[c].length, sales: M.sales[c].length, purch: M.purch[c].length, calls: M.sources.filter((s) => s.division === c) });
    }
    R.failures = M.failures; R.missing = M.missing || {};
    R.kpi.pairsUnknown = R.pairList.filter((P) => P.status === 'unknown').length;
    return R;
  };
})(typeof window !== 'undefined' ? window : globalThis);
</script>
