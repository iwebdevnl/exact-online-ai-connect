<script>
/* Intercompany Cockpit: weergave. Bouwt filters, KPI's, aandachtspunten, groepsmatrix, paarkaarten, grafieken,
   factuurspiegel, open posten, eliminaties, werklijst, bronnen en de dialogen. Alle namen en omschrijvingen gaan met
   textContent de DOM in. */
(function () {
  const IC = window.IC;
  const { money, ymLabel, ymLong, fmtDate, MONTHS_LONG } = IC.fmt;
  const fixture = JSON.parse(document.getElementById('data').textContent);
  const M = IC.adapt(fixture);
  const isDemo = !!(M.meta && M.meta.fixture);
  const asof = M.asof, asofY = asof.getUTCFullYear(), asofM = asof.getUTCMonth(), ymAsof = asofY * 12 + asofM;
  const nm = (c) => (M.byCode[c] ? M.byCode[c].short : String(c));
  const full = (c) => (M.byCode[c] ? M.byCode[c].name : String(c));
  const money0 = (v) => new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(Math.round(v || 0));
  const SEV = { err: 'Fout', warn: 'Let op', info: 'Info' };
  const STATUS_TXT = { ok: 'Sluit', netok: 'Netto sluitend', warn: 'Verschil, verklaard', err: 'Verschil', unknown: 'Niet gecontroleerd' };
  const STATUS_CLS = { ok: 'ok', netok: 'info', warn: 'warn', err: 'err', unknown: 'warn' };
  const INV_STATUS = { match: 'Gematcht', amount: 'Bedragverschil', period: 'Periodeverschil', missing_buyer: 'Ontbreekt bij koper', missing_seller: 'Ontbreekt bij verkoper', credit_missing: 'Creditnota niet verwerkt', duplicate: 'Dubbel geboekt', wrong_party: 'Verkeerde tegenpartij' };
  const OPEN_STATUS = { both: 'Beide zijden open', both_amount: 'Bedragen verschillen', aged: 'Langdurig open', explained: 'Zie factuurspiegel', in_transit: 'Betaling onderweg', paid_not_received: 'Betaald, niet ontvangen', received_not_paid: 'Ontvangen, koper toont open', settled_rc_oneside: 'Via RC bij één zijde', open_seller_only: 'Alleen open bij verkoper', open_buyer_only: 'Alleen open bij koper', buyer_only: 'Alleen bij koper' };

  /* ---------------- DOM-hulpjes */
  function h(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    if (attrs) for (const k in attrs) { const v = attrs[k]; if (v === null || v === undefined || v === false) continue; if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else if (k === 'on') for (const ev in v) e.addEventListener(ev, v[ev]); else if (k === 'style') e.style.cssText = v; else if (k === 'dataset') Object.assign(e.dataset, v); else if (k in e && typeof v !== 'string' && k !== 'value') e[k] = v; else e.setAttribute(k, v); }
    const add = (c) => { if (c === null || c === undefined || c === false) return; if (Array.isArray(c)) c.forEach(add); else if (c instanceof Node) e.appendChild(c); else e.appendChild(document.createTextNode(String(c))); };
    kids.forEach(add);
    return e;
  }
  const badge = (cls, text, sm) => h('span', { class: `badge ${cls}${sm ? ' sm' : ''}`, text });
  const sevBadge = (sev, sm) => badge(sev, SEV[sev] || sev, sm);
  const numCell = (v, cls) => h('td', { class: `n num${cls ? ' ' + cls : ''}`, text: v === null || v === undefined ? '' : money(v) });
  const diffCls = (v, thr) => (Math.abs(v) <= (thr || 0.005) ? 'pos' : 'neg');
  const dirTxt = (S, B) => h('span', { class: 'dir' }, nm(S), h('span', { class: 'arr', text: '→' }), nm(B));
  const toast = (msg) => { const t = document.getElementById('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2200); };
  const relLink = (div, cp) => { const r = (M.rel[div] || []).find((x) => x.counterparty === cp); return r ? `${M.baseUrl}/docs/CRMAccountCard.aspx?_Division_=${div}&AccountID=%7B${r.id}%7D` : null; };

  /* ---------------- opslag (alleen deze browser) */
  const STORE_KEY = 'ic_cockpit:' + ((M.meta && M.meta.group) || 'groep');
  const store = { load() { try { return JSON.parse(localStorage.getItem(STORE_KEY) || '{}'); } catch (e) { return {}; } }, save(o) { try { localStorage.setItem(STORE_KEY, JSON.stringify(o)); } catch (e) { /* geen opslag beschikbaar */ } } };
  const saved = store.load();
  const work = saved.work || {};
  const persist = () => store.save({ work, filters: state });

  /* ---------------- periodes en filters */
  const periods = [];
  periods.push({ id: 'fy', label: `Boekjaar ${asofY} t/m ${MONTHS_LONG[asofM]}`, from: asofY * 12, to: ymAsof });
  periods.push({ id: '12m', label: 'Laatste 12 maanden', from: ymAsof - 11, to: ymAsof });
  for (let q = Math.floor(asofM / 3) + 1; q >= 1; q--) periods.push({ id: 'q' + q, label: `Q${q} ${asofY}`, from: asofY * 12 + (q - 1) * 3, to: Math.min(asofY * 12 + q * 3 - 1, ymAsof) });
  periods.push({ id: 'prev', label: `Boekjaar ${asofY - 1}`, from: (asofY - 1) * 12, to: (asofY - 1) * 12 + 11 });
  periods.push({ id: 'all', label: `${asofY - 1} en ${asofY} samen`, from: (asofY - 1) * 12, to: ymAsof });
  const state = Object.assign({ period: 'fy', pair: 'all', thr: 1, only: false, q: '', invStatus: 'issues' }, saved.filters || {});
  if (!periods.find((p) => p.id === state.period)) state.period = 'fy';
  const $ = (id) => document.getElementById(id);
  const selPeriod = $('f-period'), selPair = $('f-pair'), inpThr = $('f-thr'), inpQ = $('f-q');
  periods.forEach((p) => selPeriod.appendChild(h('option', { value: p.id, text: p.label })));
  selPeriod.value = state.period; inpThr.value = String(state.thr).replace('.', ','); inpQ.value = state.q;
  let R = null;

  function run() {
    const p = periods.find((x) => x.id === state.period) || periods[0];
    R = IC.analyse(M, { from: p.from, to: p.to, threshold: state.thr });
    // paarfilter vullen (eenmalig)
    if (!selPair.options.length) { selPair.appendChild(h('option', { value: 'all', text: 'Alle paren' })); R.pairList.forEach((P) => selPair.appendChild(h('option', { value: P.key, text: `${P.an} en ${P.bn}` }))); if (!R.pairs[state.pair]) state.pair = 'all'; selPair.value = state.pair; }
    renderAll();
    persist();
  }
  const pairOk = (key) => state.pair === 'all' || state.pair === key;
  const fdPairOk = (fd) => state.pair === 'all' || fd.pair === state.pair || (fd.pairs && fd.pairs.includes(state.pair)) || fd.effects.some((e) => e.pair === state.pair) || (!fd.pair && fd.S && state.pair.split('|').map(Number).includes(fd.S));
  const qOk = (s) => !state.q || String(s).toLowerCase().includes(state.q.toLowerCase());
  const visibleFindings = () => R.findings.filter((fd) => fd.show && fd.material && fdPairOk(fd) && (!state.q || qOk(fd.title + ' ' + fd.detail + ' ' + fd.amount.toFixed(2) + ' ' + fd.label)));
  const sevRank = { err: 0, warn: 1, info: 2 };
  const sortFindings = (a, b) => sevRank[a.sev] - sevRank[b.sev] || b.amount - a.amount;

  selPeriod.addEventListener('change', () => { state.period = selPeriod.value; run(); });
  selPair.addEventListener('change', () => { state.pair = selPair.value; renderAll(); persist(); });
  inpThr.addEventListener('change', () => { const v = parseFloat(String(inpThr.value).replace(',', '.')); state.thr = isFinite(v) && v >= 0 ? v : 1; inpThr.value = String(state.thr).replace('.', ','); run(); });
  inpQ.addEventListener('input', () => { state.q = inpQ.value.trim(); renderAll(); persist(); });
  $('f-all').addEventListener('click', () => { state.only = false; renderAll(); persist(); });
  $('f-only').addEventListener('click', () => { state.only = true; renderAll(); persist(); });
  $('f-reset').addEventListener('click', () => { Object.assign(state, { period: 'fy', pair: 'all', thr: 1, only: false, q: '', invStatus: 'issues' }); selPeriod.value = 'fy'; selPair.value = 'all'; inpThr.value = '1'; inpQ.value = ''; run(); });

  /* ---------------- kop */
  $('period').textContent = `Peildatum ${fmtDate(asof)}`;
  if (isDemo) $('demo-chip').hidden = false;
  $('sub').textContent = `${(M.meta && M.meta.group) || 'Groep'}: ${M.divisions.length} administraties, ${M.divisions.map((d) => d.short).join(', ')}`;

  /* ---------------- alles renderen */
  function renderAll() {
    $('f-all').setAttribute('aria-pressed', String(!state.only)); $('f-only').setAttribute('aria-pressed', String(state.only));
    const vis = visibleFindings();
    $('f-count').textContent = `${vis.filter((f) => f.sev !== 'info').length} bevindingen, ${vis.filter((f) => f.sev === 'info').length} meldingen`;
    renderKpis();
    const main = $('main'); main.replaceChildren();
    main.append(renderAttention(), secTitle('Groepsmatrix: wie heeft wat van wie', 'positie per peildatum'), renderMatrix(), secTitle('Aansluiting per administratiepaar', `${R.pairList.filter((P) => pairOk(P.key)).length} paren`), renderPairs(),
      secTitle('Omzet bij de verkoper tegenover kosten bij de koper', periodLabel()), renderWv(), secTitle('Rekening-courant: eigen boeken tegenover spiegel', periodLabel()), renderRc(),
      secTitle('Factuurspiegel: verkoopfactuur tegenover inkoopfactuur', periodLabel()), renderInvoices(), secTitle('Open posten en ouderdom', 'per peildatum'), renderOpen(),
      secTitle('Eliminaties voor de consolidatie', periodLabel()), renderElim(), secTitle('Werklijst', `${vis.length} punten`), renderWorklist(vis), secTitle('Bronnen en interne aansluiting', 'per administratie'), renderSources());
    renderFooter();
  }
  const periodLabel = () => (periods.find((p) => p.id === state.period) || periods[0]).label.toLowerCase();
  const secTitle = (t, cnt) => h('h2', { class: 'sec' }, t, cnt ? h('span', { class: 'cnt', text: cnt }) : null);

  /* ---------------- KPI's */
  function renderKpis() {
    const k = R.kpi, thr = R.thr;
    const pairs = R.pairList.filter((P) => pairOk(P.key));
    const claims = pairs.reduce((s, P) => s + Math.max(P.posA, 0) + Math.max(P.posB, 0), 0);
    const known = pairs.filter((P) => P.status !== 'unknown'), nUnk = pairs.length - known.length;
    const totDiff = known.reduce((s, P) => s + Math.abs(P.diff), 0);
    const dirs = R.dirList.filter((D) => pairOk(D.pair));
    const totRev = dirs.reduce((s, D) => s + D.totRev, 0), totCost = dirs.reduce((s, D) => s + D.totCost, 0), unexpl = dirs.reduce((s, D) => s + Math.abs(D.totUnexplained), 0);
    const vis = visibleFindings();
    const issues = vis.filter((f) => f.sev !== 'info');
    const inv = R.invoices.filter((r) => pairOk(r.pair) && ((r.month >= R.from && r.month <= R.to) || (r.monthB >= R.from && r.monthB <= R.to)));
    const mirror = inv.filter((r) => ['missing_buyer', 'missing_seller', 'credit_missing', 'duplicate', 'wrong_party'].includes(r.status)).length;
    const aged = R.openItems.filter((r) => r.recv && pairOk(r.pair) && r.days > 60);
    const agedTot = aged.reduce((s, r) => s + r.recv.amount, 0);
    const rcSpark = R.months.map((_, i) => pairs.reduce((s, P) => s + Math.abs(R.rcSeries[P.key].diff[i]), 0));
    const tiles = [
      { lb: 'Vorderingen binnen de groep', v: money0(claims), d: 'volgens de vorderende administratie, rekening-courant, leningen en open facturen', i: 'Som van alle posities die een administratie op een groepsmaatschappij heeft, per peildatum. Alleen positieve posities tellen; de schuldzijde is de spiegel daarvan.' },
      { lb: 'Groepsverschil', v: money0(totDiff), cls: totDiff > thr ? 'err' : 'ok', d: `${known.filter((P) => Math.abs(P.diff) > thr).length} van ${known.length} gecontroleerde paren sluiten niet${nUnk ? `; ${nUnk} niet gecontroleerd en niet meegeteld` : ''}`, spark: rcSpark, i: 'Per paar: positie volgens A plus positie volgens B. Bij een sluitende rekening-courant is dat nul. De lijn toont het RC-verschil per maand over de periode.' },
      { lb: 'Paren sluitend', v: `${pairs.filter((P) => P.status === 'ok').length} van ${pairs.length}`, cls: pairs.every((P) => P.status === 'ok') ? 'ok' : pairs.some((P) => P.status === 'err') ? 'err' : 'warn', d: `${pairs.filter((P) => P.status === 'netok').length} netto sluitend met onderdelen die uiteenlopen${pairs.some((P) => P.status === 'unknown') ? `; ${pairs.filter((P) => P.status === 'unknown').length} niet gecontroleerd omdat gegevens ontbreken` : ''}`, i: 'Sluitend betekent dat rekening-courant, leningen en beide richtingen open facturen binnen de drempel spiegelen.' },
      { lb: 'Te onderzoeken', v: money0(issues.reduce((s, f) => s + f.amount, 0)), cls: issues.length ? (issues.some((f) => f.sev === 'err') ? 'err' : 'warn') : 'ok', d: `${issues.length} bevindingen, ${vis.length - issues.length} meldingen zonder actie`, i: 'Bedrag van alle bevindingen met de ernst Fout of Let op in de gekozen periode of met effect op de positie.' },
      { lb: 'Omzet intercompany', v: money0(totRev), d: `kosten bij de tegenpartij ${money0(totCost)} in de periode`, i: 'Omzet op W&V-rekeningen bij de verkoper met een groepsmaatschappij als relatie, tegenover de kosten die de koper op diezelfde groepsmaatschappij boekte.' },
      { lb: 'Verschil omzet en kosten', v: money0(totRev - totCost), cls: Math.abs(totRev - totCost) > thr ? (unexpl > thr ? 'err' : 'warn') : 'ok', d: unexpl > thr ? `waarvan ${money0(unexpl)} onverklaard` : 'volledig herleid tot bevindingen', i: 'Positief: meer omzet bij verkopers dan kosten bij kopers. Het verschil wordt maand voor maand herleid tot ontbrekende, dubbele of afwijkende boekingen.' },
      { lb: 'Facturen zonder spiegel', v: String(mirror), cls: mirror ? 'err' : 'ok', d: `van ${inv.length} intercompanyfacturen in de periode`, i: 'Verkoopfacturen zonder inkoopfactuur bij de koper, inkoopfacturen zonder verkoopfactuur, dubbele boekingen, niet-verwerkte creditnota’s en verkeerde tegenpartijen.' },
      { lb: 'Open posten ouder dan 60 dagen', v: money0(agedTot), cls: agedTot > 0 ? 'warn' : 'ok', d: `${aged.length} ${aged.length === 1 ? 'post' : 'posten'} na vervaldatum, gemeten aan de verkoopzijde`, i: 'Intercompany-facturen die meer dan 60 dagen na de vervaldatum nog open staan bij de verkoper.' },
    ];
    const box = $('kpis'); box.replaceChildren();
    for (const t of tiles) {
      const tile = h('div', { class: `kpi${t.cls ? ' ' + t.cls : ''}` }, h('div', { class: 'lb' }, t.lb, h('span', { class: 'i', text: 'i', title: t.i, 'aria-label': t.i })), h('div', { class: 'v' }, h('span', { class: 'txt', text: t.v }), t.spark && t.spark.some((x) => x > 0) ? h('span', { class: 'spark' }, IC.sparkline(t.spark, getComputedStyle(document.documentElement).getPropertyValue('--err').trim())) : null), h('div', { class: 'd', text: t.d }));
      box.appendChild(tile);
    }
  }

  /* ---------------- aandachtspunten */
  function renderAttention() {
    const vis = visibleFindings().sort(sortFindings);
    const card = h('div', { class: 'card attn' }, h('h3', {}, 'Aandachtspunten', h('span', { class: 'right', text: vis.length ? `${vis.length} in totaal, de belangrijkste eerst` : '' })));
    if (!vis.length) { card.appendChild(h('div', { class: 'note ok-note' }, h('b', { text: 'Geen bevindingen. ' }), 'Alle paren sluiten binnen de drempel en er zijn geen facturen zonder spiegel.')); return card; }
    const ul = h('ul');
    const top = vis.slice(0, 6);
    for (const fd of top) ul.appendChild(attentionItem(fd));
    card.appendChild(ul);
    if (vis.length > top.length) card.appendChild(h('div', { class: 'more' }, h('button', { class: 'btn link', text: `Alle ${vis.length} punten in de werklijst`, on: { click: () => document.getElementById('worklist').scrollIntoView({ behavior: 'smooth', block: 'start' }) } })));
    return card;
  }
  function attentionItem(fd) {
    const done = work[fd.key] && work[fd.key].done;
    return h('li', { style: done ? 'opacity:.55' : null }, sevBadge(fd.sev), h('div', {}, h('div', { class: 't', text: fd.title }), h('div', { class: 'x', text: fd.detail }), h('div', { class: 'adv' }, h('b', { text: 'Actie' }), fd.action)),
      h('div', { class: 'jump' }, fd.amount ? h('span', { class: 'amt', text: money(fd.amount) }) : null, h('button', { class: 'btn sm', text: 'Details', on: { click: () => openFinding(fd) } })));
  }

  /* ---------------- matrix */
  function renderMatrix() {
    const codes = M.divisions.map((d) => d.code).filter((c) => state.pair === 'all' || state.pair.split('|').map(Number).includes(c));
    const card = h('div', { class: 'card' }, h('h3', {}, 'Positie volgens de eigen boeken tegenover de spiegel bij de tegenpartij'), h('p', { class: 'sub', text: 'Rij: de administratie die boekt. Kolom: de groepsmaatschappij waarop zij een positie heeft. Positief is een vordering (rekening-courant, lening en open verkoopfacturen min open inkoopfacturen), negatief een schuld. Onder elk bedrag staat wat de tegenpartij zelf boekte, met omgekeerd teken. Klik op een cel voor het paar.' }));
    const tbl = h('table'); const thead = h('thead'); const hr = h('tr', {}, h('th', { class: 'rowh' }, 'Boeken van', h('small', { text: 'tegenpartij →' })));
    codes.forEach((c) => hr.appendChild(h('th', { text: nm(c) }))); thead.appendChild(hr); tbl.appendChild(thead);
    const tb = h('tbody');
    for (const X of codes) {
      const tr = h('tr', {}, h('th', { class: 'rowh' }, nm(X), h('small', { text: full(X) })));
      for (const Y of codes) {
        if (X === Y) { tr.appendChild(h('td', {}, h('div', { class: 'mcell self', text: '·' }))); continue; }
        const c = R.matrix[X][Y]; const P = R.pairs[c.pair];
        const cls = P.status === 'unknown' ? 'unk' : Math.abs(c.diff) <= R.thr ? (P.status === 'ok' ? 'ok' : 'netok') : P.status === 'warn' ? 'warn' : 'err';
        const cell = h('div', { class: `mcell ${cls}`, role: 'button', tabindex: 0, 'aria-label': `${nm(X)} op ${nm(Y)}: ${money(c.pos)} volgens ${nm(X)}, spiegel ${money(c.mirror)}, verschil ${money(c.diff)}`, on: { click: () => openPair(P), keydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openPair(P); } } } },
          h('span', { class: 'k', text: c.pos >= 0 ? 'vordering op' : 'schuld aan' }), h('span', { class: 'v', text: money(c.pos) }), h('span', { class: 'm', text: `spiegel ${money(c.mirror)}` }),
          Math.abs(c.diff) > 0.005 ? h('span', { class: 'df' }, 'verschil', h('b', { text: money(c.diff) })) : h('span', { class: 'df' }, h('span', { class: 'pos', text: 'sluit' })));
        tr.appendChild(h('td', {}, cell));
      }
      tb.appendChild(tr);
    }
    tbl.appendChild(tb);
    card.appendChild(h('div', { class: 'matrix' }, tbl));
    card.appendChild(h('div', { class: 'legend-cells' }, legendCell('ok', 'Sluit binnen de drempel'), ...(R.pairList.some((P) => P.status === 'unknown') ? [legendCell('unk', 'Niet gecontroleerd, gegevens ontbreken')] : []), legendCell('netok', 'Netto sluitend, onderdelen lopen uiteen'), legendCell('warn', 'Verschil, verklaard door meldingen'), legendCell('err', 'Verschil met fouten')));
    return card;
  }
  const legendCell = (cls, t) => h('span', {}, h('i', { class: `mcell ${cls}`, style: 'min-height:0;padding:0;display:inline-block' }), t);

  /* ---------------- paarkaarten */
  function renderPairs() {
    const grid = h('div', { class: 'grid3' });
    const list = R.pairList.filter((P) => pairOk(P.key) && (!state.only || P.status !== 'ok'));
    if (!list.length) grid.appendChild(h('div', { class: 'card empty', text: 'Geen paren met verschillen in deze selectie.' }));
    for (const P of list) grid.appendChild(pairCard(P));
    return grid;
  }
  function pairCard(P) {
    const rows = h('div', { class: 'rows' }, h('span', { class: 'h', text: 'Onderdeel' }), h('span', { class: 'h n', text: P.an }), h('span', { class: 'h n', text: `${P.bn} (spiegel)` }), h('span', { class: 'h n', text: 'verschil' }));
    const row = (label, a, b, d, tot) => { const cls = tot ? 'tot' : ''; rows.append(h('span', { class: `l ${cls}`, text: label }), h('span', { class: `n ${cls}`, text: money(a) }), h('span', { class: `n ${cls}`, text: money(b) }), h('span', { class: `n diff ${cls} ${Math.abs(d) <= R.thr ? 'good' : 'bad'}`, text: money(d) })); };
    if (P.hasRC) row('Rekening-courant', P.rcA, -P.rcB, P.diffRC);
    if (P.hasLoan) row('Lening', P.loanA, -P.loanB, P.diffLoan);
    row(`Open facturen ${P.an} aan ${P.bn}`, P.recvA, P.payB, P.diffAB);
    row(`Open facturen ${P.bn} aan ${P.an}`, -P.payA, -P.recvB, P.diffBA);
    row(`Positie van ${P.an} op ${P.bn}`, P.posA, -P.posB, P.diff, true);
    const unch = (P.unchecked || []).length ? ` Niet opgehaald: ${P.unchecked.map((u) => `${u.label} bij ${u.name}`).join(', ')}; wat daarop leunt is niet gecontroleerd.` : '';
    const meta = Math.abs(P.diff) <= R.thr && P.status === 'ok' ? `Alle onderdelen spiegelen.${unch}` : `${unch ? unch.trim() + ' ' : ''}Verklaard ${money(P.explained)}, onverklaard ${money(P.unexplained)}.${P.rcOnlyOneSide ? ' Slechts één zijde heeft een RC-rekening.' : ''}`;
    return h('div', { class: 'card pair' }, h('h3', {}, `${P.an} ↔ ${P.bn}`, h('span', { class: 'right' }, badge(STATUS_CLS[P.status], STATUS_TXT[P.status], true))), rows,
      h('div', { class: 'foot' }, h('span', { class: 'meta', text: meta }), h('button', { class: 'btn sm', text: `Details (${P.findings.filter((f) => f.material).length})`, on: { click: () => openPair(P) } })));
  }

  /* ---------------- omzet tegenover kosten */
  function wvSeries(dirs) {
    const n = R.months.length; const z = () => R.months.map(() => 0);
    const out = { labels: R.months.map(ymLabel), rev: z(), cost: z(), diff: z(), explained: z(), unexplained: z() };
    for (const D of dirs) for (let i = 0; i < n; i++) { out.rev[i] += D.rev[i]; out.cost[i] += D.cost[i]; out.diff[i] += D.diff[i]; out.explained[i] += D.explained[i]; out.unexplained[i] += D.unexplained[i]; }
    return out;
  }
  function renderWv() {
    const dirs = R.dirList.filter((D) => D.active && pairOk(D.pair));
    const wrap = h('div', { class: 'wv-row' });
    const groups = state.pair === 'all' ? [{ title: 'Alle richtingen samen', sub: 'Som van alle intercompany-omzet tegenover de som van alle intercompany-kosten. Onder de staven het verschil per maand: oranje als het volledig tot bevindingen is herleid, rood als er iets onverklaard blijft.', dirs }] : dirs.map((D) => ({ title: `${D.sn} levert aan ${D.bn}`, sub: `Omzet bij ${D.sn} op relatie ${D.bn} tegenover kosten bij ${D.bn} op relatie ${D.sn}.`, dirs: [D] }));
    if (!groups.length || !dirs.length) { wrap.appendChild(h('div', { class: 'card empty', text: 'Geen intercompany-omzet of -kosten in deze selectie.' })); return wrap; }
    for (const g of groups) {
      const data = wvSeries(g.dirs);
      const chart = h('div', { class: 'chart' }); const tblWrap = h('div', { class: 'tbl', hidden: true });
      const s1 = getComputedStyle(document.documentElement).getPropertyValue('--s1').trim(), s2 = getComputedStyle(document.documentElement).getPropertyValue('--s2').trim();
      const btn = h('button', { class: 'btn sm', text: 'Tabel', 'aria-pressed': 'false', on: { click: () => { const on = tblWrap.hidden; tblWrap.hidden = !on; chart.hidden = on; btn.setAttribute('aria-pressed', String(on)); btn.textContent = on ? 'Grafiek' : 'Tabel'; } } });
      const tot = { rev: data.rev.reduce((a, b) => a + b, 0), cost: data.cost.reduce((a, b) => a + b, 0) };
      const card = h('div', { class: 'card' }, h('h3', {}, g.title, h('span', { class: 'right' }, `omzet ${money(tot.rev)}, kosten ${money(tot.cost)}, verschil ${money(tot.rev - tot.cost)}`, btn)), h('p', { class: 'sub', text: g.sub }), chart, tblWrap,
        h('div', { class: 'lg' }, h('span', {}, h('i', { style: `background:${s1}` }), 'Omzet bij verkoper'), h('span', {}, h('i', { style: `background:${s2}` }), 'Kosten bij koper'), h('span', {}, h('i', { style: 'background:var(--warn)' }), 'Verschil, verklaard'), h('span', {}, h('i', { style: 'background:var(--err)' }), 'Verschil, onverklaard')));
      IC.chartRevCost(chart, data);
      const tbl = h('table', {}, h('thead', {}, h('tr', {}, h('th', { text: 'Maand' }), h('th', { class: 'n', text: 'Omzet verkoper' }), h('th', { class: 'n', text: 'Kosten koper' }), h('th', { class: 'n', text: 'Verschil' }), h('th', { class: 'n', text: 'Verklaard' }), h('th', { class: 'n', text: 'Onverklaard' }))));
      const tb = h('tbody');
      data.labels.forEach((l, i) => { if (state.only && Math.abs(data.diff[i]) <= R.thr) return; tb.appendChild(h('tr', {}, h('td', { text: l }), numCell(data.rev[i]), numCell(data.cost[i]), numCell(data.diff[i], diffCls(data.diff[i], R.thr)), numCell(data.explained[i]), numCell(data.unexplained[i], diffCls(data.unexplained[i], R.thr)))); });
      tb.appendChild(h('tr', { class: 'total' }, h('td', { text: 'Totaal' }), numCell(tot.rev), numCell(tot.cost), numCell(tot.rev - tot.cost, diffCls(tot.rev - tot.cost, R.thr)), numCell(data.explained.reduce((a, b) => a + b, 0)), numCell(data.unexplained.reduce((a, b) => a + b, 0), diffCls(data.unexplained.reduce((a, b) => a + b, 0), R.thr))));
      tbl.appendChild(tb); tblWrap.appendChild(tbl);
      wrap.appendChild(card);
    }
    return wrap;
  }

  /* ---------------- rekening-courant verloop */
  function rcChart(container, P, opts) {
    const s = R.rcSeries[P.key];
    const s1 = getComputedStyle(document.documentElement).getPropertyValue('--s1').trim(), s2 = getComputedStyle(document.documentElement).getPropertyValue('--s2').trim();
    IC.chartLines(container, { labels: s.months.map(ymLabel), series: [{ name: `RC volgens ${P.an}`, values: s.a, color: s1 }, { name: `Spiegel volgens ${P.bn}`, values: s.bMirror, color: s2, dash: true }], diff: s.diff }, Object.assign({ label: `Rekening-courant ${P.an} en ${P.bn}` }, opts || {}));
  }
  function renderRc() {
    const list = R.pairList.filter((P) => pairOk(P.key) && P.hasRC && (!state.only || Math.abs(P.diffRC) > R.thr));
    const card = h('div', { class: 'card' }, h('h3', {}, 'Saldo van de rekening-courant per maandeinde', h('span', { class: 'right', text: 'cumulatief uit ReportingBalance' })), h('p', { class: 'sub', text: 'De doorgetrokken lijn is het saldo volgens de eerste administratie, de stippellijn het saldo dat de tegenpartij boekte met omgekeerd teken. Waar ze uiteenlopen staat een rode markering; de bevindingen herleiden dat verschil tot boekingen.' }));
    if (!list.length) { card.appendChild(h('div', { class: 'empty', text: 'Geen rekening-courantverhoudingen in deze selectie.' })); return card; }
    const s1 = getComputedStyle(document.documentElement).getPropertyValue('--s1').trim(), s2 = getComputedStyle(document.documentElement).getPropertyValue('--s2').trim();
    if (list.length === 1) { const c = h('div', { class: 'chart' }); card.appendChild(c); rcChart(c, list[0]); }
    else {
      const grid = h('div', { class: 'smalls' });
      for (const P of list) { const c = h('div', { class: 'chart' }); grid.appendChild(h('div', { class: 'small' }, h('h4', {}, `${P.an} ↔ ${P.bn}`, badge(Math.abs(P.diffRC) <= R.thr ? 'ok' : 'err', Math.abs(P.diffRC) <= R.thr ? 'sluit' : money(P.diffRC), true)), h('div', { class: 'meta', text: `${P.an} ${money(P.rcA)} tegenover ${P.bn} ${money(-P.rcB)}` }), c)); rcChart(c, P, { width: 480, height: 170, short: true }); }
      card.appendChild(grid);
    }
    card.appendChild(h('div', { class: 'lg' }, h('span', {}, h('i', { class: 'ln', style: `background:${s1}` }), 'Saldo volgens de eerste administratie'), h('span', {}, h('i', { class: 'dash', style: `color:${s2}` }), 'Spiegel volgens de tegenpartij (teken omgekeerd)'), h('span', {}, h('i', { style: 'background:var(--err);opacity:.6' }), 'Verschil')));
    return card;
  }

  /* ---------------- factuurspiegel */
  function renderInvoices() {
    const all = R.invoices.filter((r) => pairOk(r.pair) && ((r.month >= R.from && r.month <= R.to) || (r.monthB >= R.from && r.monthB <= R.to)));
    const counts = {}; all.forEach((r) => { counts[r.status] = (counts[r.status] || 0) + 1; });
    const chips = h('div', { class: 'chips' });
    const mk = (id, label, n) => h('button', { 'aria-pressed': String(state.invStatus === id), on: { click: () => { state.invStatus = id; renderAll(); persist(); } } }, label, h('b', { text: String(n) }));
    chips.appendChild(mk('all', 'Alle', all.length)); chips.appendChild(mk('issues', 'Alleen afwijkingen', all.filter((r) => r.status !== 'match').length));
    Object.keys(INV_STATUS).forEach((k) => { if (counts[k] && k !== 'match') chips.appendChild(mk(k, INV_STATUS[k], counts[k])); });
    let rows = all.filter((r) => state.invStatus === 'all' ? true : state.invStatus === 'issues' ? r.status !== 'match' : r.status === state.invStatus);
    if (state.only && state.invStatus === 'all') rows = rows.filter((r) => r.status !== 'match');
    if (state.q) rows = rows.filter((r) => qOk([r.sale && r.sale.invoice, r.sale && r.sale.description, r.purchase && r.purchase.entry, r.purchase && r.purchase.yourRef, r.purchase && r.purchase.description, r.amountS, r.amountB, nm(r.S), nm(r.B)].join(' ')));
    rows.sort((a, b) => (b.sale ? b.sale.date : b.purchase.date) - (a.sale ? a.sale.date : a.purchase.date));
    const card = h('div', { class: 'card' }, h('h3', {}, 'Elke verkoopfactuur aan een groepsmaatschappij naast de inkoopfactuur bij de koper', h('span', { class: 'right', text: `${rows.length} van ${all.length} regels` })), h('p', { class: 'sub', text: 'Gekoppeld op het factuurnummer van de verkoper (Uw referentie bij de koper), daarna vergeleken op bedrag incl. btw en boekperiode. Een verkeerde tegenpartij wordt herkend als hetzelfde nummer en bedrag bij een andere groepsmaatschappij is geboekt.' }), chips);
    const tbl = h('table', {}, h('thead', {}, h('tr', {}, h('th', { text: 'Datum' }), h('th', { text: 'Van → naar' }), h('th', { text: 'Factuur verkoper' }), h('th', { text: 'Boekstuk koper' }), h('th', { text: 'Omschrijving' }), h('th', { class: 'n', text: 'Bedrag verkoper' }), h('th', { class: 'n', text: 'Bedrag koper' }), h('th', { class: 'n', text: 'Verschil' }), h('th', { text: 'Periode' }), h('th', { text: 'Status' }), h('th', {}))));
    const tb = h('tbody');
    const shown = rows.slice(0, 400);
    for (const r of shown) {
      const s = r.sale, p = r.purchase; const d = s ? s.date : p.date;
      const fd = findingForInvoice(r);
      const per = r.monthB !== null && r.monthB !== undefined && r.month !== r.monthB ? `${ymLabel(r.month)} / ${ymLabel(r.monthB)}` : ymLabel(r.month !== null ? r.month : r.monthB);
      const chipCls = r.status === 'match' ? 'ok' : ['period'].includes(r.status) ? 'warn' : 'err';
      tb.appendChild(h('tr', { class: fd ? 'row' : null, on: fd ? { click: () => openFinding(fd) } : null }, h('td', { class: 'num', text: fmtDate(d) }), h('td', {}, dirTxt(r.S, r.B)), h('td', { class: 'num', text: s ? s.invoice : '' }), h('td', { class: 'num', text: p ? `${p.entry}${p.yourRef ? ' (ref ' + p.yourRef + ')' : r.byAmount ? ' (op bedrag)' : ''}` : '' }), h('td', { text: (s && s.description) || (p && p.description) || '' }),
        numCell(r.amountS), numCell(r.amountB), numCell(r.diffAmt, diffCls(r.diffAmt, R.thr)), h('td', { text: per }), h('td', {}, h('span', { class: `chip ${chipCls}`, text: INV_STATUS[r.status] || r.status })), h('td', {}, fd ? h('button', { class: 'btn sm', text: 'Details', on: { click: (e) => { e.stopPropagation(); openFinding(fd); } } }) : null)));
    }
    if (!shown.length) tb.appendChild(h('tr', {}, h('td', { colspan: 11, class: 'empty', text: 'Geen facturen in deze selectie.' })));
    tbl.appendChild(tb);
    card.appendChild(h('div', { class: 'tbl' }, tbl));
    if (rows.length > shown.length) card.appendChild(h('p', { class: 'meta', text: `${rows.length - shown.length} regels niet getoond; verfijn met de filters.` }));
    return card;
  }
  function findingForInvoice(r) {
    const s = r.sale, p = r.purchase;
    const keys = [];
    if (s) keys.push(`missing_buyer:${r.S}:${s.invoice}`, `credit_missing:${r.S}:${s.invoice}`, `amount:${r.S}:${s.invoice}`, `period:${r.S}:${s.invoice}`, `wrong_party:${r.S}:${s.invoice}`);
    if (p) keys.push(`duplicate:${p.div}:${p.entry}`, `missing_seller:${p.div}:${p.entry}`);
    for (const k of keys) { const fd = R.findings.find((f) => f.key === k); if (fd) return fd; }
    return null;
  }

  /* ---------------- open posten */
  function renderOpen() {
    const rows = R.openItems.filter((r) => pairOk(r.pair)).filter((r) => !state.q || qOk([(r.recv || r.pay).invoice, (r.recv || r.pay).yourRef, (r.recv || r.pay).description, r.amount, nm(r.S), nm(r.B)].join(' ')));
    const shownRows = (state.only ? rows.filter((r) => !['both', 'explained'].includes(r.status)) : rows).sort((a, b) => (b.days || 0) - (a.days || 0));
    const ag = R.aging; const total = ag.total || 1;
    const bar = h('div', { class: 'aging-bar' }); const leg = h('div', { class: 'aging-legend' });
    ag.buckets.forEach((b, i) => { if (b.amount > 0) bar.appendChild(h('span', { class: `sw${i}`, style: `flex:${b.amount / total}`, title: `${b.k}: ${money(b.amount)}` })); leg.appendChild(h('div', {}, h('span', { class: 'k' }, h('i', { class: `sw${i}` }), b.k), h('b', { text: money(b.amount) }), h('small', { text: `${b.count} ${b.count === 1 ? 'post' : 'posten'}` }))); });
    const card = h('div', { class: 'card' }, h('h3', {}, 'Open intercompanyfacturen aan de verkoopzijde, naar dagen na vervaldatum', h('span', { class: 'right', text: `totaal ${money(ag.total)}` })), bar, leg,
      h('p', { class: 'sub', style: 'margin-top:14px', text: 'Per open verkoopfactuur staat ernaast of de koper dezelfde post nog open heeft. Ontbreekt de post bij de koper, dan zoekt de cockpit in zijn boekingen naar een bankbetaling (betaling onderweg) of een verrekening via de rekening-courant.' }));
    const tbl = h('table', {}, h('thead', {}, h('tr', {}, h('th', { text: 'Van → naar' }), h('th', { text: 'Factuur' }), h('th', { text: 'Omschrijving' }), h('th', { text: 'Factuurdatum' }), h('th', { class: 'n', text: 'Dagen na vervaldatum' }), h('th', { class: 'n', text: 'Open bij verkoper' }), h('th', { class: 'n', text: 'Open bij koper' }), h('th', { text: 'Status' }), h('th', {}))));
    const tb = h('tbody');
    for (const r of shownRows) {
      const o = r.recv || r.pay; const fd = R.findings.find((f) => f.refs.some((x) => (r.recv && x.kind === 'recv' && x.invoice === r.recv.invoice && x.div === r.S) || (r.pay && x.kind === 'pay' && x.entry === r.pay.entry && x.div === r.B))) || (r.status === 'explained' ? findingForInvoice({ S: r.S, B: r.B, sale: r.recv ? { invoice: r.recv.invoice } : null, purchase: r.pay ? { div: r.B, entry: r.pay.entry } : null }) : null);
      const cls = ['both', 'explained'].includes(r.status) ? '' : r.status === 'in_transit' ? 'info' : ['aged', 'settled_rc_oneside', 'received_not_paid'].includes(r.status) ? 'warn' : 'err';
      tb.appendChild(h('tr', { class: fd ? 'row' : null, on: fd ? { click: () => openFinding(fd) } : null }, h('td', {}, dirTxt(r.S, r.B)), h('td', { class: 'num', text: r.recv ? r.recv.invoice : `${r.pay.entry} (ref ${r.pay.yourRef})` }), h('td', { text: o.description || '' }), h('td', { class: 'num', text: fmtDate(o.date) }), h('td', { class: `n num${r.days > 0 ? ' neg' : ''}`, text: r.days === null ? '' : r.days > 0 ? String(r.days) : 'niet vervallen' }),
        numCell(r.recv ? r.recv.amount : null), numCell(r.pay ? r.pay.amount : null), h('td', {}, h('span', { class: `chip ${cls}`, text: OPEN_STATUS[r.status] || r.status })), h('td', {}, fd ? h('button', { class: 'btn sm', text: 'Details', on: { click: (e) => { e.stopPropagation(); openFinding(fd); } } }) : null)));
    }
    if (!shownRows.length) tb.appendChild(h('tr', {}, h('td', { colspan: 9, class: 'empty', text: 'Geen open posten in deze selectie.' })));
    tbl.appendChild(tb); card.appendChild(h('div', { class: 'tbl' }, tbl));
    return card;
  }

  /* ---------------- eliminaties */
  function renderElim() {
    const rows = R.elim.filter((e) => pairOk(e.pair));
    const card = h('div', { class: 'card' }, h('h3', {}, 'Wat bij de consolidatie tegen elkaar wegvalt en wat er dan overblijft'), h('p', { class: 'sub', text: 'Omzet en kosten binnen de groep vallen tegen elkaar weg, net als de onderlinge vorderingen en schulden. Elk restant is een consolidatieverschil dat verklaard of gecorrigeerd moet worden voordat de cijfers geconsolideerd kunnen worden.' }));
    const tbl = h('table', {}, h('thead', {}, h('tr', {}, h('th', { text: 'Paar' }), h('th', { class: 'n', text: 'Omzet te elimineren' }), h('th', { class: 'n', text: 'Kosten te elimineren' }), h('th', { class: 'n', text: 'Verschil resultaat' }), h('th', { class: 'n', text: 'Vordering volgens eerste' }), h('th', { class: 'n', text: 'Volgens tweede' }), h('th', { class: 'n', text: 'Verschil balans' }), h('th', { text: 'Status' }))));
    const tb = h('tbody'); const tot = { rev: 0, cost: 0, wv: 0, bal: 0 };
    for (const e of rows) { tot.rev += e.revTot; tot.cost += e.costTot; tot.wv += e.wvDiff; tot.bal += Math.abs(e.balDiff); tb.appendChild(h('tr', { class: 'row', on: { click: () => openPair(R.pairs[e.pair]) } }, h('td', { class: 'name', text: `${e.an} ↔ ${e.bn}` }), numCell(e.revTot), numCell(e.costTot), numCell(e.wvDiff, diffCls(e.wvDiff, R.thr)), numCell(e.posA), numCell(e.posBmirror), numCell(e.balDiff, diffCls(e.balDiff, R.thr)), h('td', {}, badge(STATUS_CLS[e.status], STATUS_TXT[e.status], true)))); }
    tb.appendChild(h('tr', { class: 'total' }, h('td', { text: 'Totaal' }), numCell(tot.rev), numCell(tot.cost), numCell(tot.wv, diffCls(tot.wv, R.thr)), h('td', {}), h('td', {}), h('td', { class: `n num ${diffCls(tot.bal, R.thr)}`, text: `${money(tot.bal)} absoluut` }), h('td', {})));
    tbl.appendChild(tb); card.appendChild(h('div', { class: 'tbl' }, tbl));
    card.appendChild(h('div', { class: 'note' }, h('b', { text: 'Lezen: ' }), 'het verschil resultaat is omzet min kosten over de gekozen periode; het verschil balans is de positie volgens de eerste administratie plus de positie volgens de tweede. Beide horen nul te zijn. In de werklijst staat per verschil de oorzaak en de correctie.'));
    return card;
  }

  /* ---------------- werklijst */
  function renderWorklist(vis) {
    const list = vis.slice().sort(sortFindings);
    const card = h('div', { class: 'card', id: 'worklist' }, h('h3', {}, 'Alle bevindingen met aanbevolen actie', h('span', { class: 'right', text: `${list.filter((f) => work[f.key] && work[f.key].done).length} afgehandeld` })), h('p', { class: 'sub', text: 'Vink af wat is opgelost en leg vast wie ermee bezig is. Deze status en notities staan alleen in deze browser.' }));
    const tbl = h('table', { class: 'wl' }, h('thead', {}, h('tr', {}, h('th', {}), h('th', { text: 'Ernst' }), h('th', { text: 'Soort' }), h('th', { text: 'Bevinding' }), h('th', { text: 'Paar' }), h('th', { class: 'n', text: 'Bedrag' }), h('th', { text: 'Aanbevolen actie' }), h('th', { text: 'Notitie' }))));
    const tb = h('tbody');
    for (const fd of list) {
      const w = work[fd.key] || {};
      const cb = h('input', { type: 'checkbox', checked: !!w.done, 'aria-label': 'Afgehandeld', on: { change: () => { work[fd.key] = Object.assign({}, work[fd.key], { done: cb.checked, at: new Date().toISOString() }); persist(); tr.classList.toggle('done', cb.checked); renderAttentionOnly(); } } });
      const note = h('textarea', { placeholder: 'notitie', 'aria-label': 'Notitie', on: { change: () => { work[fd.key] = Object.assign({}, work[fd.key], { note: note.value }); persist(); } } }); note.value = w.note || '';
      const P = fd.pair ? R.pairs[fd.pair] : null;
      const tr = h('tr', { class: w.done ? 'done' : null }, h('td', {}, cb), h('td', {}, sevBadge(fd.sev, true)), h('td', {}, h('span', { class: 'chip', text: fd.label })), h('td', { class: 'tt' }, h('button', { class: 'btn link', style: 'text-align:left;padding:0', text: fd.title, on: { click: () => openFinding(fd) } }), h('div', { class: 'meta', text: fd.date ? fmtDate(fd.date) : fd.month !== null && fd.month !== undefined ? ymLabel(fd.month) : '' })), h('td', { text: P ? `${P.an} ↔ ${P.bn}` : fd.S ? nm(fd.S) : '' }), numCell(fd.amount || null), h('td', { class: 'act', text: fd.action }), h('td', {}, note));
      tb.appendChild(tr);
    }
    if (!list.length) tb.appendChild(h('tr', {}, h('td', { colspan: 8, class: 'empty', text: 'Geen bevindingen in deze selectie.' })));
    tbl.appendChild(tb); card.appendChild(h('div', { class: 'tbl' }, tbl));
    return card;
  }
  function renderAttentionOnly() { const old = document.querySelector('.card.attn'); if (old) old.replaceWith(renderAttention()); }

  /* ---------------- bronnen */
  function renderSources() {
    const grid = h('div', { class: 'src-grid' });
    for (const s of R.sources) {
      const dl = h('dl');
      const add = (k, v, cls) => dl.append(h('dt', { text: k }), h('dd', { class: cls || null, text: v }));
      add('Administratie', `${s.div}${s.vat ? ', btw ' + s.vat : ''}`); add('Groepsrelaties', `${s.mapped} van ${s.relations} gekoppeld, ${s.typeD} type D`); add('Grootboek', `${s.gl} rekeningen, ${s.rgs} met RGS`);
      add('RC-rekeningen', s.rc.length ? s.rc.map((c) => `${c.code} ${c.kind === 'loan' ? 'lening' : 'RC'} → ${c.counterparty || 'onbekend'}`).join('; ') : 'geen'); add('Herkend via', s.rc.length ? [...new Set(s.rc.map((c) => c.source.startsWith('RGS') ? 'RGS' : c.source))].join(', ') + (s.rc.some((c) => c.via) ? `; tegenpartij via ${[...new Set(s.rc.filter((c) => c.via).map((c) => c.via))].join(' en ')}` : '') : '');
      add('Analyse-tabellen', `saldi ${s.rb}, W&V ${s.wv}, regels ${s.lines}`); add('Open posten', `${s.recv} debiteuren, ${s.pay} crediteuren`); add('Facturen', `${s.sales} verkoop, ${s.purch} inkoop`);
      const bad = s.rc.filter((c) => !c.ok);
      add('Aansluiting saldi', s.rc.length ? (bad.length ? `${bad.length} RC-rekening(en) sluiten niet aan op de detailregels ${s.rc[0].year}` : `ReportingBalance ${s.rc[0].year} sluit op de detailregels`) : 'n.v.t.', bad.length ? 'bad' : 'ok');
      grid.appendChild(h('div', { class: 'src' }, h('h4', { text: s.short }), h('div', { class: 'meta', text: s.name }), dl));
    }
    const card = h('div', { class: 'card' }, h('h3', {}, 'Wat er per administratie is opgehaald en of de bronnen onderling kloppen', h('span', { class: 'right', text: `${M.sources.length} aanroepen via de Exact Online-koppeling` })), grid);
    if (R.failures && R.failures.length) card.appendChild(h('div', { class: 'note' }, h('b', { text: 'Niet opgehaald: ' }), R.failures.map((f) => `${f.entity} (${f.division}${f.error ? ': ' + String(f.error).slice(0, 80) : ''})`).join(', '), '. Onderdelen die hierop leunen zijn niet gecontroleerd en tellen niet als nul.'));
    return card;
  }

  /* ---------------- voettekst */
  function renderFooter() {
    const f = $('foot'); f.replaceChildren();
    f.append(h('h4', { text: 'Werkwijze' }), h('p', { text: 'Groepsmaatschappijen worden herkend aan relaties van type D (divisie) of aan een btw-nummer dat overeenkomt met een andere administratie. Rekening-courant- en leningrekeningen worden herkend aan de RGS-classificatie (vorderingen op en schulden aan groepsmaatschappijen) en anders aan de omschrijving; de tegenpartij volgt uit de relatie op de boekingen of uit de naam in de omschrijving. Saldi komen uit ReportingBalance, omzet en kosten uit de boekingsregels met een groepsrelatie, open posten uit Cashflow/Receivables en Cashflow/Payments, en de factuurspiegel uit SalesInvoices en PurchaseInvoices. Alles is per peildatum en per boekperiode; niets wordt geschat.' }),
      h('h4', { text: 'Definities' }), h('dl', {}, h('dt', { text: 'Positie' }), h('dd', { text: 'Rekening-courant plus lening plus open verkoopfacturen min open inkoopfacturen op één groepsmaatschappij, volgens de eigen boeken. Positief is een vordering.' }), h('dt', { text: 'Spiegel' }), h('dd', { text: 'Dezelfde positie zoals de tegenpartij die boekte, met omgekeerd teken. Bij een sluitende verhouding zijn positie en spiegel gelijk.' }), h('dt', { text: 'Verschil' }), h('dd', { text: 'Positie volgens A plus positie volgens B. Hoort nul te zijn; elke afwijking wordt herleid tot boekingen aan één van beide zijden.' }), h('dt', { text: 'Verklaard' }), h('dd', { text: 'Het deel van een verschil dat aan concrete bevindingen is toe te schrijven. Wat overblijft heet onverklaard en vraagt handmatig onderzoek.' }), h('dt', { text: 'Drempel' }), h('dd', { text: 'Verschillen tot dit bedrag gelden als sluitend en bevindingen eronder worden niet getoond.' })),
      h('h4', { text: 'Bron en beperkingen' }), h('p', { text: `${isDemo ? 'Fictieve demogegevens van De Voorbeeld Groep, deterministisch gegenereerd met bewust ingebouwde verschillen; nooit klantdata. Koppelingen naar Exact verwijzen naar niet-bestaande administraties. ' : ''}Momentopname per ${fmtDate(asof)}; de analyse-database kan tot 24 uur achterlopen op Exact Online. Detailregels zijn opgehaald voor het lopende boekjaar; oudere verschillen zijn alleen op saldoniveau zichtbaar. Afgevinkte punten en notities staan in deze browser en worden niet gedeeld.` }),
      h('p', { text: 'Gebruik de cijfers als signalering; boekingen en correcties blijven het oordeel van de administratie.' }));
  }

  /* ---------------- dialogen */
  function openDialog(id) { const d = $(id); if (!d.open) d.showModal(); }
  document.querySelectorAll('dialog').forEach((d) => { d.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => d.close())); d.addEventListener('click', (e) => { if (e.target !== d) return; const r = d.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close(); }); });
  document.querySelectorAll('.dlg-tabs').forEach((tabs) => tabs.addEventListener('click', (e) => { const b = e.target.closest('button[data-tab]'); if (!b) return; tabs.querySelectorAll('button').forEach((x) => x.setAttribute('aria-selected', String(x === b))); const dlg = tabs.closest('dialog'); dlg.querySelectorAll('.tabpane').forEach((p) => p.classList.toggle('active', p.dataset.pane === b.dataset.tab)); }));

  function openPair(P) {
    $('dp-title').textContent = `${P.an} en ${P.bn}`;
    $('dp-meta').textContent = `${full(P.A)} (${P.A}) tegenover ${full(P.B)} (${P.B}), peildatum ${fmtDate(asof)}`;
    $('dp-badges').replaceChildren(...[badge(STATUS_CLS[P.status], STATUS_TXT[P.status]), P.nErr ? badge('err', `${P.nErr} ${P.nErr === 1 ? 'fout' : 'fouten'}`, true) : null, P.nWarn ? badge('warn', `${P.nWarn} ${P.nWarn === 1 ? 'aandachtspunt' : 'aandachtspunten'}`, true) : null].filter(Boolean));
    const facts = $('dp-facts'); facts.replaceChildren();
    [[`Positie ${P.an} op ${P.bn}`, money(P.posA)], [`Spiegel volgens ${P.bn}`, money(-P.posB)], ['Verschil', money(P.diff)], ['Verklaard', money(P.explained)], ['Onverklaard', money(P.unexplained)]].forEach(([k, v]) => facts.appendChild(h('div', {}, h('span', { class: 'lb', text: k }), h('span', { class: 'v', text: v }))));
    // aansluiting
    const rec = $('dp-rec'); rec.replaceChildren();
    const tbl = h('table', {}, h('thead', {}, h('tr', {}, h('th', { text: 'Onderdeel' }), h('th', { class: 'n', text: `Volgens ${P.an}` }), h('th', { class: 'n', text: `Spiegel ${P.bn}` }), h('th', { class: 'n', text: 'Verschil' }), h('th', { class: 'n', text: 'Verklaard' }), h('th', { class: 'n', text: 'Onverklaard' }))));
    const tb = h('tbody');
    const eff = (comp) => R.findings.reduce((s, fd) => s + fd.effects.filter((e) => e.pair === P.key && e.comp === comp).reduce((t, e) => t + e.amount, 0), 0);
    const line = (lab, a, b, d, ex) => tb.appendChild(h('tr', {}, h('td', { text: lab }), numCell(a), numCell(b), numCell(d, diffCls(d, R.thr)), numCell(ex), numCell(d - ex, diffCls(d - ex, R.thr))));
    if (P.hasRC) line('Rekening-courant', P.rcA, -P.rcB, P.diffRC, eff('rc'));
    if (P.hasLoan) line('Lening', P.loanA, -P.loanB, P.diffLoan, eff('loan'));
    line(`Open facturen ${P.an} aan ${P.bn}`, P.recvA, P.payB, P.diffAB, 0); line(`Open facturen ${P.bn} aan ${P.an}`, -P.payA, -P.recvB, P.diffBA, 0);
    tb.appendChild(h('tr', { class: 'total' }, h('td', { text: 'Positie' }), numCell(P.posA), numCell(-P.posB), numCell(P.diff, diffCls(P.diff, R.thr)), numCell(P.explained), numCell(P.unexplained, diffCls(P.unexplained, R.thr))));
    tbl.appendChild(tb); rec.appendChild(h('div', { class: 'tbl' }, tbl));
    rec.appendChild(h('div', { class: 'note' }, h('b', { text: 'Open facturen: ' }), `de verklaring van ${money(eff('open'))} staat op de regels van de factuurspiegel en de open posten; hier alleen als totaal in de laatste rij.`));
    if (P.rcSetA.size || P.rcSetB.size) rec.appendChild(h('p', { class: 'meta', style: 'margin-top:10px', text: `RC-rekeningen: ${P.an} ${[...P.rcSetA].join(', ') || 'geen'}; ${P.bn} ${[...P.rcSetB].join(', ') || 'geen'}${P.hasLoan ? `. Leningen: ${P.an} ${[...P.loanSetA].join(', ') || 'geen'}; ${P.bn} ${[...P.loanSetB].join(', ') || 'geen'}` : ''}.` }));
    // RC
    const rc = $('dp-rc'); rc.replaceChildren();
    if (P.hasRC) { const c = h('div', { class: 'chart' }); rc.appendChild(c); rcChart(c, P); rc.appendChild(rcLinesTable(P)); } else rc.appendChild(h('div', { class: 'empty', text: 'Geen rekening-courant tussen deze administraties.' }));
    $('dp-cnt-rc').textContent = P.hasRC ? String(R.findings.filter((f) => f.effects.some((e) => e.pair === P.key && e.comp === 'rc')).length) : '';
    // factuurspiegel
    const inv = $('dp-inv'); inv.replaceChildren();
    const rowsI = R.invoices.filter((r) => r.pair === P.key).sort((a, b) => (b.sale ? b.sale.date : b.purchase.date) - (a.sale ? a.sale.date : a.purchase.date));
    inv.appendChild(invoiceTable(rowsI.filter((r) => r.status !== 'match'), 'Afwijkingen'));
    inv.appendChild(h('details', { class: 'more' }, h('summary', { text: `Alle ${rowsI.length} facturen, ook gematcht` }), invoiceTable(rowsI, null)));
    $('dp-cnt-inv').textContent = String(rowsI.filter((r) => r.status !== 'match').length);
    // W&V
    const wv = $('dp-wv'); wv.replaceChildren();
    const dirsP = R.dirList.filter((D) => D.pair === P.key && D.active);
    if (!dirsP.length) wv.appendChild(h('div', { class: 'empty', text: 'Geen intercompany-omzet tussen deze administraties in de periode.' }));
    for (const D of dirsP) {
      const data = wvSeries([D]); const c = h('div', { class: 'chart' });
      wv.appendChild(h('h4', { style: 'margin:6px 0 4px', text: `${D.sn} levert aan ${D.bn}: omzet ${money(D.totRev)}, kosten ${money(D.totCost)}, verschil ${money(D.totDiff)}` }));
      wv.appendChild(c); IC.chartRevCost(c, data);
      const t = h('table', {}, h('thead', {}, h('tr', {}, h('th', { text: 'Maand' }), h('th', { class: 'n', text: `Omzet ${D.sn}` }), h('th', { class: 'n', text: `Kosten ${D.bn}` }), h('th', { class: 'n', text: 'Verschil' }), h('th', { text: 'Verklaring' }))));
      const tbw = h('tbody');
      data.labels.forEach((l, i) => { if (Math.abs(data.diff[i]) <= 0.005 && state.only) return; const fds = R.findings.filter((f) => f.wv.some((w) => w.dir === D.key && w.month === R.months[i])); tbw.appendChild(h('tr', {}, h('td', { text: l }), numCell(data.rev[i]), numCell(data.cost[i]), numCell(data.diff[i], diffCls(data.diff[i], R.thr)), h('td', {}, fds.length ? fds.map((f) => h('button', { class: 'btn link', style: 'padding:0 6px 0 0', text: `${f.label} ${money(f.wv.filter((w) => w.dir === D.key && w.month === R.months[i]).reduce((s, w) => s + w.amount, 0))}`, on: { click: () => openFinding(f) } })) : Math.abs(data.diff[i]) > R.thr ? h('span', { class: 'neg', text: 'onverklaard' }) : ''))); });
      t.appendChild(tbw); wv.appendChild(h('div', { class: 'tbl', style: 'margin:8px 0 14px' }, t));
    }
    $('dp-cnt-wv').textContent = String(dirsP.reduce((s, D) => s + D.diff.filter((x) => Math.abs(x) > R.thr).length, 0));
    // open posten
    const op = $('dp-open'); op.replaceChildren();
    const rowsO = R.openItems.filter((r) => r.pair === P.key).sort((a, b) => (b.days || 0) - (a.days || 0));
    if (!rowsO.length) op.appendChild(h('div', { class: 'empty', text: 'Geen open posten tussen deze administraties.' }));
    else { const t = h('table', {}, h('thead', {}, h('tr', {}, h('th', { text: 'Van → naar' }), h('th', { text: 'Factuur' }), h('th', { text: 'Omschrijving' }), h('th', { text: 'Datum' }), h('th', { class: 'n', text: 'Dagen na vervaldatum' }), h('th', { class: 'n', text: 'Verkoper' }), h('th', { class: 'n', text: 'Koper' }), h('th', { text: 'Status' })))); const tbo = h('tbody'); for (const r of rowsO) { const o = r.recv || r.pay; tbo.appendChild(h('tr', {}, h('td', {}, dirTxt(r.S, r.B)), h('td', { class: 'num', text: r.recv ? r.recv.invoice : `${r.pay.entry} (ref ${r.pay.yourRef})` }), h('td', { text: o.description || '' }), h('td', { class: 'num', text: fmtDate(o.date) }), h('td', { class: 'n num', text: r.days === null ? '' : r.days > 0 ? String(r.days) : 'niet vervallen' }), numCell(r.recv ? r.recv.amount : null), numCell(r.pay ? r.pay.amount : null), h('td', {}, h('span', { class: `chip ${['both', 'explained'].includes(r.status) ? '' : r.status === 'in_transit' ? 'info' : 'warn'}`, text: OPEN_STATUS[r.status] || r.status })))); } t.appendChild(tbo); op.appendChild(h('div', { class: 'tbl' }, t)); }
    $('dp-cnt-open').textContent = String(rowsO.length);
    // bevindingen
    const fl = $('dp-find'); fl.replaceChildren();
    const fds = P.findings.filter((f) => f.material).sort(sortFindings);
    if (!fds.length) fl.appendChild(h('div', { class: 'note ok-note' }, h('b', { text: 'Geen bevindingen. ' }), 'Dit paar sluit op alle onderdelen.'));
    else { const ul = h('ul', { class: 'attn', style: 'border:0;list-style:none;padding:0;margin:0;display:flex;flex-direction:column;gap:6px' }); fds.forEach((f) => ul.appendChild(attentionItem(f))); fl.appendChild(ul); }
    $('dp-cnt-find').textContent = String(fds.length);
    // eerste tab actief
    const tabs = $('dp-tabs'); tabs.querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-selected', String(i === 0))); $('dlg-pair').querySelectorAll('.tabpane').forEach((p) => p.classList.toggle('active', p.dataset.pane === 'rec'));
    openDialog('dlg-pair');
  }
  function rcLinesTable(P) {
    const take = (div, set, label) => M.lines[div].filter((l) => set.has(l.gl) && l.year === Math.floor(R.to / 12)).map((l) => ({ div, l, label }));
    const rows = take(P.A, P.rcSetA, P.an).concat(take(P.B, P.rcSetB, P.bn)).sort((a, b) => a.l.date - b.l.date);
    const wrap = h('details', { class: 'more' }, h('summary', { text: `RC-boekingen ${Math.floor(R.to / 12)} aan beide zijden (${rows.length} regels)` }));
    const t = h('table', {}, h('thead', {}, h('tr', {}, h('th', { text: 'Datum' }), h('th', { text: 'Administratie' }), h('th', { text: 'Boekstuk' }), h('th', { text: 'Dagboek' }), h('th', { text: 'Omschrijving' }), h('th', { text: 'Referentie' }), h('th', { class: 'n', text: 'Bedrag' }))));
    const tb = h('tbody');
    for (const r of rows) { const fd = R.findings.find((f) => f.refs.some((x) => x.kind === 'line' && x.div === r.div && x.entry === r.l.entry)); tb.appendChild(h('tr', { class: fd ? 'row' : null, on: fd ? { click: () => openFinding(fd) } : null }, h('td', { class: 'num', text: fmtDate(r.l.date) }), h('td', { text: r.label }), h('td', { class: 'num', text: String(r.l.entry) }), h('td', { text: r.l.journalDesc || r.l.journal }), h('td', {}, r.l.description, fd ? h('span', { class: `chip ${fd.sev}`, style: 'margin-left:6px', text: fd.label }) : null), h('td', { class: 'num', text: r.l.yourRef || r.l.invoice || '' }), numCell(r.l.amount))); }
    t.appendChild(tb); wrap.appendChild(h('div', { class: 'tbl', style: 'margin-top:8px' }, t));
    return wrap;
  }
  function invoiceTable(rows, title) {
    const t = h('table', {}, h('thead', {}, h('tr', {}, h('th', { text: 'Datum' }), h('th', { text: 'Van → naar' }), h('th', { text: 'Factuur' }), h('th', { text: 'Boekstuk koper' }), h('th', { text: 'Omschrijving' }), h('th', { class: 'n', text: 'Verkoper' }), h('th', { class: 'n', text: 'Koper' }), h('th', { class: 'n', text: 'Verschil' }), h('th', { text: 'Status' }))));
    const tb = h('tbody');
    for (const r of rows) { const s = r.sale, p = r.purchase; const fd = findingForInvoice(r); tb.appendChild(h('tr', { class: fd ? 'row' : null, on: fd ? { click: () => openFinding(fd) } : null }, h('td', { class: 'num', text: fmtDate(s ? s.date : p.date) }), h('td', {}, dirTxt(r.S, r.B)), h('td', { class: 'num', text: s ? s.invoice : '' }), h('td', { class: 'num', text: p ? String(p.entry) : '' }), h('td', { text: (s && s.description) || (p && p.description) || '' }), numCell(r.amountS), numCell(r.amountB), numCell(r.diffAmt, diffCls(r.diffAmt, R.thr)), h('td', {}, h('span', { class: `chip ${r.status === 'match' ? 'ok' : r.status === 'period' ? 'warn' : 'err'}`, text: INV_STATUS[r.status] || r.status })))); }
    if (!rows.length) tb.appendChild(h('tr', {}, h('td', { colspan: 9, class: 'empty', text: 'Geen afwijkingen.' })));
    t.appendChild(tb);
    return h('div', {}, title ? h('h4', { style: 'margin:6px 0 6px', text: title }) : null, h('div', { class: 'tbl' }, t));
  }

  function openFinding(fd) {
    $('df-title').textContent = fd.title;
    const P = fd.pair ? R.pairs[fd.pair] : null;
    $('df-meta').textContent = `${fd.label}${P ? `, ${P.an} en ${P.bn}` : fd.S ? ', ' + nm(fd.S) : ''}${fd.date ? ', ' + fmtDate(fd.date) : fd.month !== null && fd.month !== undefined ? ', ' + ymLong(fd.month) : ''}`;
    $('df-badges').replaceChildren(...[sevBadge(fd.sev), fd.amount ? badge('na', money(fd.amount), true) : null].filter(Boolean));
    const body = $('df-body'); body.replaceChildren();
    body.appendChild(h('div', { class: 'box' }, h('h4', { text: 'Wat is er gevonden' }), h('p', { text: fd.detail })));
    body.appendChild(h('div', { class: 'box', style: 'margin-top:10px' }, h('h4', { text: 'Aanbevolen actie' }), h('p', { text: fd.action })));
    if (fd.effects.length || fd.wv.length) {
      const ul = h('ul');
      for (const e of fd.effects) { const PP = R.pairs[e.pair]; ul.appendChild(h('li', { text: `${e.comp === 'rc' ? 'Rekening-courant' : e.comp === 'loan' ? 'Lening' : 'Open posten'} ${PP ? PP.an + ' en ' + PP.bn : ''}: ${money(e.amount)} van het balansverschil` })); }
      for (const w of fd.wv) { const D = R.dirs[w.dir]; ul.appendChild(h('li', { text: `Omzet tegenover kosten ${D ? D.sn + ' → ' + D.bn : ''}, ${ymLong(w.month)}: ${money(w.amount)}` })); }
      body.appendChild(h('div', { class: 'box', style: 'margin-top:10px' }, h('h4', { text: 'Effect op de aansluitingen' }), ul));
    }
    if (fd.refs.length) {
      const t = h('table', {}, h('thead', {}, h('tr', {}, h('th', { text: 'Boeking' }), h('th', { text: 'Datum' }), h('th', { text: 'Omschrijving' }), h('th', { class: 'n', text: 'Bedrag' }), h('th', {}))));
      const tb = h('tbody');
      for (const r of fd.refs) { const link = r.div && fd.B ? relLink(r.div, r.div === fd.S ? fd.B : fd.S) : null; tb.appendChild(h('tr', {}, h('td', { text: r.label }), h('td', { class: 'num', text: fmtDate(r.date) }), h('td', { text: r.description || '' }), numCell(r.amount), h('td', {}, link ? h('a', { class: 'btn sm', href: link, target: '_blank', rel: 'noopener', text: 'Relatiekaart in Exact' }) : null))); }
      t.appendChild(tb); body.appendChild(h('div', { class: 'tbl', style: 'margin-top:10px' }, t));
    }
    const w = work[fd.key] || {};
    const cb = h('input', { type: 'checkbox', checked: !!w.done, id: 'df-done' });
    cb.addEventListener('change', () => { work[fd.key] = Object.assign({}, work[fd.key], { done: cb.checked, at: new Date().toISOString() }); persist(); renderAll(); toast(cb.checked ? 'Gemarkeerd als afgehandeld' : 'Weer open gezet'); });
    const copy = h('button', { class: 'btn', text: 'Kopieer als tekst', on: { click: async () => { const txt = `${fd.title}\n${fd.detail}\nActie: ${fd.action}${fd.amount ? '\nBedrag: ' + money(fd.amount) : ''}`; try { await navigator.clipboard.writeText(txt); toast('Gekopieerd'); } catch (e) { const ta = h('textarea', { style: 'width:100%;min-height:90px;margin-top:8px' }); ta.value = txt; body.appendChild(ta); ta.select(); toast('Selecteer en kopieer de tekst'); } } } });
    body.appendChild(h('div', { class: 'actions' }, h('label', { style: 'display:inline-flex;gap:8px;align-items:center;font-size:13px' }, cb, 'Afgehandeld'), copy, P ? h('button', { class: 'btn', text: `Paar ${P.an} en ${P.bn}`, on: { click: () => { $('dlg-find').close(); openPair(P); } } }) : null));
    openDialog('dlg-find');
  }

  /* werkwijze */
  $('btn-how').addEventListener('click', () => {
    const b = $('dh-body'); b.replaceChildren();
    const items = [
      ['Groepsmaatschappijen herkennen', 'Uit list_administrations en Hrm/Divisions komen de administraties met valuta en btw-nummer. In elke administratie worden relaties gezocht met het btw-nummer van een andere administratie of relatietype D (divisie); die relaties zijn de groepsmaatschappijen. Een groepsrelatie die niet als type D staat, levert een melding.'],
      ['Rekening-courant en leningen', 'GLAccounts met een RGS-classificatie BVorVog, BSchSag (kortlopend) of BFvaVog, BLasSag (langlopend) zijn RC- en leningrekeningen; zonder RGS telt de omschrijving (rekening-courant, groepsmaatschappij, lening u/g of o/g). De tegenpartij volgt uit de relatie op de boekingen of de naam in de omschrijving. Het saldo per maandeinde is de cumulatieve som van ReportingBalance; periode 0 is de beginbalans.'],
      ['Positie en spiegel per paar', 'Positie van A op B = RC + lening + open verkoopfacturen aan B (Cashflow/Receivables, status 20 en 30) min open inkoopfacturen van B (Cashflow/Payments). De spiegel is de positie van B op A met omgekeerd teken. Het verschil is de som van beide en hoort nul te zijn; het wordt uitgesplitst naar RC, lening en de twee factuurrichtingen.'],
      ['Factuurspiegel', 'Verkoopfacturen (SalesInvoices, inclusief creditnota’s type 8021 en 8024) aan een groepsrelatie worden op factuurnummer gekoppeld aan de inkoopfacturen (PurchaseInvoices) bij de koper via het veld Uw referentie. Daarna: bedrag incl. btw gelijk, boekperiode gelijk. Zonder tegenhanger wordt gezocht bij de andere groepsmaatschappijen (verkeerde tegenpartij); meerdere tegenhangers zijn dubbel geboekt.'],
      ['Omzet tegenover kosten', 'Per verkoper en koper worden de W&V-regels met een groepsrelatie per maand opgeteld: omzetrekeningen (type 110, 140, 160 of creditzijde) bij de verkoper tegenover kostenrekeningen bij de koper. Het verschil per maand wordt op regelniveau herleid: eerst op referentie, dan op gelijk bedrag, dan op btw-verhouding (21% of 9% in de kosten), wat overblijft is eenzijdig.'],
      ['Open posten spiegelen', 'Elke open verkoopfactuur wordt naast de open inkoopfactuur bij de koper gelegd. Ontbreekt die, dan wordt in de boekingsregels van de koper gezocht naar een bankbetaling (tot 7 dagen oud: betaling onderweg) of een memoriaal via de rekening-courant (afwikkeling eenzijdig). Posten meer dan 90 dagen na vervaldatum aan beide zijden zijn langdurig open.'],
      ['RC-boekingen spiegelen', 'RC-regels van het lopende boekjaar aan beide zijden worden gekoppeld op referentie en anders op bedrag met omgekeerd teken en de dichtstbijzijnde datum. Wat overblijft is een RC-boeking zonder spiegel; raakt hetzelfde boekstuk ook de resultatenrekening, dan staat dat bij dezelfde bevinding.'],
      ['Verklaard en onverklaard', 'Elke bevinding draagt een effect op het balansverschil van een paar en op het omzet-kostenverschil van een maand. De som van die effecten is het verklaarde deel; wat overblijft is onverklaard en vraagt handmatig onderzoek. Zo is elk verschil in de matrix te herleiden tot boekingen.'],
      ['Eliminaties', 'Voor de consolidatie: omzet en kosten binnen de groep vallen tegen elkaar weg, net als de onderlinge posities. Het restant per paar is het consolidatieverschil, met dezelfde bevindingen als onderbouwing.'],
    ];
    const ol = h('ol', { class: 'steps' }); for (const [t, x] of items) ol.appendChild(h('li', {}, h('div', {}, h('b', { text: t + '. ' }), x))); b.appendChild(ol);
    b.appendChild(h('div', { class: 'note', style: 'margin-top:14px' }, h('b', { text: 'Live gebruik: ' }), 'dezelfde aanroepen (list_administrations, read_operation op Divisions, Accounts, GLAccounts, GLAccountClassificationMappings, Cashflow/Receivables en Payments, analyze_data op ReportingBalance, TransactionLines, SalesInvoices en PurchaseInvoices) vullen het model; de rekenkern en de weergave veranderen niet.'));
    openDialog('dlg-how');
  });

  run();
})();
</script>
