/* Management Cockpit — applicatie: state, filters, rendering en live-koppeling via de mcp-capability. */
(() => {
  const CONFIG = window.__COCKPIT_CONFIG__ || {};
  const FIXTURE = window.__COCKPIT_FIXTURE__;
  const SERVER = CONFIG.server || 'Exact Online AI Connect, by iWebDevelopment';   // weergavenaam van de connector in claude.ai
  const TITLE = CONFIG.title || 'Management Cockpit';
  const IS_FIXTURE = !!(FIXTURE && FIXTURE.meta && FIXTURE.meta.fixture);
  const $ = (sel, root = document) => root.querySelector(sel);
  const h = (tag, attrs = {}, ...children) => {
    const e = document.createElement(tag);
    for (const k in attrs) {
      if (k === 'class') e.className = attrs[k];
      else if (k === 'text') e.textContent = attrs[k];
      else if (k === 'html') e.innerHTML = attrs[k];
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] === false || attrs[k] == null) continue;
      else e.setAttribute(k, attrs[k]);
    }
    for (const c of children.flat()) { if (c == null || c === false) continue; e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); }
    return e;
  };

  /* ---------------- formattering (nl-NL) */
  const nf0 = new Intl.NumberFormat('nl-NL', { maximumFractionDigits: 0 });
  const nf1 = new Intl.NumberFormat('nl-NL', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const nf2 = new Intl.NumberFormat('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const Fmt = {
    eur(v) { if (v == null || isNaN(v)) return '–'; const s = v < 0 ? '-' : ''; return `${s}€ ${nf0.format(Math.abs(Math.round(v)))}`; },
    eurS(v) { if (v == null || isNaN(v)) return '–'; const s = v < 0 ? '-' : v > 0 ? '+' : ''; return `${s}€ ${nf0.format(Math.abs(Math.round(v)))}`; },
    eurK(v) { if (v == null || isNaN(v)) return '–'; const a = Math.abs(v), s = v < 0 ? '-' : ''; if (a >= 1e6) return `${s}€ ${nf2.format(a / 1e6)} mln`; if (a >= 10000) return `${s}€ ${nf1.format(a / 1000)}k`; if (a >= 1000) return `${s}€ ${nf1.format(a / 1000)}k`; return `${s}€ ${nf0.format(a)}`; },
    axis(v) { if (v === 0) return '0'; const a = Math.abs(v), s = v < 0 ? '-' : ''; if (a >= 1e6) return `${s}${nf1.format(a / 1e6)} mln`; if (a >= 1000) return `${s}${nf0.format(a / 1000)}k`; return `${s}${nf0.format(a)}`; },
    pct(v, d = 1) { if (v == null || isNaN(v) || !isFinite(v)) return '–'; return (d === 1 ? nf1 : nf0).format(v) + '%'; },
    pctS(v, d = 1) { if (v == null || isNaN(v) || !isFinite(v)) return '–'; return (v > 0 ? '+' : '') + (d === 1 ? nf1 : nf0).format(v) + '%'; },
    pp(v) { if (v == null || isNaN(v)) return '–'; return (v > 0 ? '+' : '') + nf1.format(v) + ' pt'; },
    num(v, d = 0) { if (v == null || isNaN(v)) return '–'; return (d ? nf1 : nf0).format(v); },
    days(v) { return v == null || isNaN(v) ? '–' : nf0.format(Math.round(v)) + ' dagen'; },
    ratio(v) { return v == null || isNaN(v) ? '–' : nf2.format(v).replace(',00', ',0'); },
  };
  const MON = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
  const MON_LONG = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
  const mLabel = m => `${MON[+m.slice(5, 7) - 1]} ${m.slice(2, 4)}`;
  const mLong = m => `${MON_LONG[+m.slice(5, 7) - 1]} ${m.slice(0, 4)}`;
  const qOf = m => `Q${Math.ceil(+m.slice(5, 7) / 3)} ${m.slice(2, 4)}`;
  const dateLong = d => { const [y, mo, da] = d.split('-').map(Number); return `${da} ${MON_LONG[mo - 1]} ${y}`; };
  function rangeLabel(from, to) {
    if (from === to) return mLong(from);
    if (from.slice(0, 4) === to.slice(0, 4) && from.endsWith('-01') && to.endsWith('-12')) return `boekjaar ${from.slice(0, 4)}`;
    return `${MON[+from.slice(5, 7) - 1]} ${from.slice(0, 4)} t/m ${MON[+to.slice(5, 7) - 1]} ${to.slice(0, 4)}`;
  }
  const deltaClass = (d, upGood = true) => d == null || isNaN(d) || Math.abs(d) < 1e-9 ? 'flat' : (d > 0) === upGood ? 'up' : 'down';

  /* ---------------- state */
  const state = {
    source: 'demo', mcp: null, mcpChecked: false, divisions: [], division: null, divisionName: '',
    model: null, raw: null, preset: 'ytd', from: null, to: null, cmp: 'vorig-jaar', grain: 'maand', tab: 'resultaat',
    whatif: { omzet: 0, marge: 0, personeel: 0, overig: 0 }, loading: false, error: null, partialErrors: {}, liveStamp: null,
  };
  const COLORS = { omzet: 'var(--s1)', kostprijs: 'var(--s2)', personeel: 'var(--s5)', overig: 'var(--s4)', afschrijving: 'var(--s6)', financieel: 'var(--s7)', bijzonder: 'var(--s3)', belasting: 'var(--other)', overigW: 'var(--other)', cmp: 'var(--other)', budget: 'var(--text-secondary)' };

  /* ---------------- demo laden */
  function loadDemo() {
    const R = FIXTURE.responses;
    const raw = {
      glMatrix: Adapters.glMatrix(R.glMatrix), closing310: Adapters.glMatrix(R.closing310), glOpening: Adapters.glMatrix(R.glOpening),
      revenueByCustomer: Adapters.revenueByCustomer(R.revenueByCustomer), itemMargin: Adapters.itemMargin(R.itemMargin), costCenterPL: Adapters.costCenterPL(R.costCenterPL),
      budgets: Adapters.budgets(R.budgets), receivables: Adapters.openItems(R.receivables, -1), payables: Adapters.openItems(R.payables, 1),
    };
    let admins = R.administrations ? Adapters.administrations(R.administrations) : [];
    if (!admins.length) admins = [{ code: FIXTURE.meta.division || 0, name: FIXTURE.meta.name || 'Administratie', isCurrent: true, analytics: true, active: true }];
    const cur = admins.find(a => a.code === +FIXTURE.meta.division) || admins.find(a => a.isCurrent) || admins[0];
    state.divisions = admins; state.division = cur.code; state.divisionName = FIXTURE.meta.name || cur.name;
    state.raw = raw; state.partialErrors = {};
    const LABELS = { closing310: 'Jaarafsluiting', glOpening: 'Beginstand', revenueByCustomer: 'Omzet per klant', itemMargin: 'Artikelmarge', costCenterPL: 'Kostenplaatsen', budgets: 'Budgetten', receivables: 'Openstaande debiteuren', payables: 'Openstaande crediteuren' };
    for (const k of (FIXTURE.meta.ontbreekt || [])) if (LABELS[k]) state.partialErrors[k] = { title: `${LABELS[k]} niet opgehaald.`, text: 'Dit onderdeel ontbreekt in deze momentopname. Lege blokken hieronder betekenen dus niet dat het bedrag nul is.' };
    state.model = Model.build(raw, { stand: FIXTURE.meta.stand });
    applyPreset(state.preset);
  }

  /* ---------------- periodes */
  function applyPreset(p) {
    const M = state.model; state.preset = p;
    const lc = M.lastComplete, y = lc.slice(0, 4);
    if (p === 'ytd') { state.from = `${y}-01`; state.to = lc; }
    else if (p === 'vorig-boekjaar') { const py = +y - 1; state.from = `${py}-01`; state.to = `${py}-12`; }
    else if (p === 'l12') { state.from = M.addMonths(lc, -11); state.to = lc; }
    else if (p === 'kwartaal') { const q = Math.floor((+lc.slice(5, 7) - 1) / 3); state.from = `${y}-${String(q * 3 + 1).padStart(2, '0')}`; state.to = lc; }
    else if (p === 'maand') { state.from = lc; state.to = lc; }
    if (state.from < M.first) state.from = M.first;
    if (state.to > M.last) state.to = M.last;
    if (state.to < state.from) state.to = state.from;
  }
  function periodMonths() { return state.model.monthRange(state.from, state.to); }
  function cmpMonths(ms) {
    const M = state.model;
    if (state.cmp === 'vorig-jaar') return ms.map(m => M.addMonths(m, -12));
    return ms.map(m => M.addMonths(m, -ms.length));
  }
  function cmpLabel() { return state.cmp === 'vorig-jaar' ? 'vorig jaar' : 'vorige periode'; }
  function cmpAvailable(cms) { return cms.every(m => state.model.hasData(m)); }
  // groepeer maanden naar kwartalen voor tijdreeksen
  function buckets(ms) {
    if (state.grain === 'maand') return ms.map(m => ({ key: m, label: mLabel(m), months: [m] }));
    const out = []; const seen = {};
    for (const m of ms) { const k = `${m.slice(0, 4)}-Q${Math.ceil(+m.slice(5, 7) / 3)}`; if (!seen[k]) { seen[k] = { key: k, label: qOf(m), months: [] }; out.push(seen[k]); } seen[k].months.push(m); }
    return out;
  }
  const sumBy = (arr, fn) => arr.reduce((a, x) => a + (fn(x) || 0), 0);

  /* ---------------- UI-bouwstenen */
  function tile(label, value, opts = {}) {
    const t = h('div', { class: 'tile' + (opts.hero ? ' hero' : '') }, h('div', { class: 'lab', text: label }), h('div', { class: 'val', text: value }));
    if (opts.delta != null) t.appendChild(h('div', { class: 'delta ' + deltaClass(opts.deltaRaw, opts.upGood !== false), text: opts.delta }));
    if (opts.sub) t.appendChild(h('div', { class: 'sub', text: opts.sub }));
    if (opts.spark) { const s = h('div', { class: 'spark' }); s.appendChild(Charts.sparkline(opts.spark, { color: 'var(--other)', accent: opts.sparkAccent || 'var(--s1)' })); t.appendChild(s); }
    return t;
  }
  function card(title, caption, opts = {}) {
    const c = h('div', { class: 'card' });
    const head = h('div', { class: 'cardhead' }, h('div', {}, h('h2', { text: title }), caption ? h('p', { class: 'cap', text: caption }) : null));
    const tools = h('div', { class: 'tools' });
    head.appendChild(tools); c.appendChild(head);
    const body = h('div', { class: 'body' }); c.appendChild(body);
    if (opts.wide) c.style.gridColumn = '1 / -1';
    return { card: c, body, tools, head };
  }
  /** kaart met grafiek + tabeltwin */
  function chartCard(title, caption, drawFn, opts = {}) {
    const { card: c, body, tools } = card(title, caption, opts);
    const wrap = h('div', { class: 'chartwrap' });
    const chartEl = h('div', { class: 'chart' });
    const legendEl = h('div');
    const tableEl = h('div', { class: 'tbl-view scroller' });
    wrap.append(chartEl, legendEl, tableEl); body.appendChild(wrap);
    const btn = h('button', { class: 'linkbtn', 'aria-pressed': 'false', text: 'Tabel', onclick: () => { const on = c.classList.toggle('showtable'); btn.setAttribute('aria-pressed', on ? 'true' : 'false'); btn.textContent = on ? 'Grafiek' : 'Tabel'; } });
    tools.appendChild(btn);
    c._draw = () => {
      chartEl.textContent = ''; legendEl.textContent = ''; tableEl.textContent = '';
      const res = drawFn(chartEl);
      if (!res) { chartEl.appendChild(h('div', { class: 'empty', text: opts.emptyText || 'Geen gegevens voor deze periode.' })); btn.hidden = true; return; }
      if (res.legend) legendEl.appendChild(res.legend);
      if (res.table) tableEl.appendChild(res.table);
      if (res.after) body.appendChild(res.after);
    };
    return c;
  }
  function tableEl(headers, rows, opts = {}) {
    const t = h('table', { class: 'tbl' });
    const thead = h('thead'); const tr = h('tr');
    headers.forEach((hd, i) => tr.appendChild(h('th', { text: hd, style: i === 0 ? '' : 'text-align:right' })));
    thead.appendChild(tr); t.appendChild(thead);
    const tb = h('tbody');
    for (const r of rows) {
      const trr = h('tr', { class: r.cls || '' });
      r.cells.forEach((cell, i) => {
        const td = h('td');
        if (cell && typeof cell === 'object' && cell.nodeType) td.appendChild(cell);
        else if (cell && typeof cell === 'object') { td.textContent = cell.text; if (cell.cls) td.className = cell.cls; }
        else td.textContent = cell == null ? '' : cell;
        trr.appendChild(td);
      });
      if (r.onClick) { trr.classList.add('clickable'); trr.addEventListener('click', r.onClick); trr.tabIndex = 0; trr.addEventListener('keydown', e => { if (e.key === 'Enter') r.onClick(); }); }
      tb.appendChild(trr);
    }
    t.appendChild(tb);
    if (opts.scroll) { const s = h('div', { class: 'scroller' }); s.appendChild(t); return s; }
    return t;
  }
  const signCell = (v, fmt = Fmt.eurS) => ({ text: fmt(v), cls: v > 0 ? 'pos' : v < 0 ? 'negv' : 'muted' });
  const pctCell = (v) => ({ text: Fmt.pctS(v), cls: v > 0 ? 'pos' : v < 0 ? 'negv' : 'muted' });
  const costDelta = (cur, cmp) => { const d = cur - cmp; return { text: Fmt.eurS(d), cls: d < 0 ? 'pos' : d > 0 ? 'negv' : 'muted' }; }; // kosten: minder is beter

  /* ---------------- rendering: hoofd */
  const root = () => $('#app');
  function render() {
    const M = state.model;
    const app = root(); app.textContent = '';
    renderBrand();
    app.appendChild(renderFilters());
    if (state.error) app.appendChild(noticeEl(state.error));
    if (state.loading) { app.appendChild(loadingEl()); return; }
    if (!M) return;
    for (const k in state.partialErrors) app.appendChild(noticeEl(state.partialErrors[k], 'warn'));
    if (M.partialMonth && state.to >= M.partialMonth) app.appendChild(h('div', { class: 'notice' }, h('span', {}, h('strong', { text: `${mLong(M.partialMonth)} is de lopende maand` }), ` (geboekt tot ${dateLong(M.stand)}). De cijfers van deze maand zijn voorlopig en staan in de grafieken lichter gemarkeerd.`)));
    app.appendChild(renderKpis());
    app.appendChild(renderTabs());
    const panel = h('div', { class: 'panel' });
    app.appendChild(panel);
    ({ resultaat: renderResultaat, balans: renderBalans, commercieel: renderCommercieel, budget: renderBudget })[state.tab](panel);
    panel.querySelectorAll('.card').forEach(c => c._draw && c._draw());
    app.appendChild(renderFoot());
  }
  function loadingEl() {
    const n = h('div', { class: 'notice' }, h('span', {}, h('strong', { text: 'Gegevens ophalen uit Exact Online…' }), ' ', h('span', { id: 'loadstep', text: state.loadStep || '' })), h('div', { class: 'progress' }, h('i', { id: 'loadbar', style: `width:${state.loadPct || 5}%` })));
    return n;
  }
  function noticeEl(msg, kind = 'error') {
    const n = h('div', { class: 'notice ' + (kind === 'warn' ? '' : kind) });
    n.appendChild(h('span', { html: '' }));
    n.firstChild.appendChild(h('strong', { text: msg.title || 'Melding' })); n.firstChild.appendChild(document.createTextNode(' ' + (msg.text || '')));
    if (msg.actions) { const a = h('div', { class: 'act' }); for (const act of msg.actions) a.appendChild(h('button', { class: 'btn secondary', text: act.label, onclick: act.run })); n.appendChild(a); }
    return n;
  }

  /* ---------------- merkbalk */
  function renderBrand() {
    const M = state.model;
    const bron = state.source === 'live' ? ' · live uit Exact Online' : IS_FIXTURE ? ' · demo-administratie (fictieve cijfers)' : ` · momentopname uit Exact Online van ${M ? dateLong(M.stand) : ''}`;
    $('#subtitle').textContent = M ? `${state.divisionName} · stand ${dateLong(M.stand)}${bron}` : 'Management informatie uit Exact Online';
    const pill = $('#srcpill');
    pill.className = 'pill' + (state.source === 'live' ? ' live' : '') + (state.error ? ' error' : '');
    pill.lastChild.textContent = state.source === 'live' ? 'Live · Exact Online' : IS_FIXTURE ? 'Demo-data (fictief)' : 'Momentopname';
    const seg = $('#srcseg');
    if (seg) {
      seg.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.src === state.source ? 'true' : 'false'));
      const liveBtn = seg.querySelector('[data-src="live"]');
      liveBtn.disabled = !state.mcp;
      liveBtn.title = state.mcp ? 'Haal de cijfers live op via Exact Online AI Connect' : (state.mcpChecked ? 'Live-koppeling niet beschikbaar in deze weergave (open het artifact in Claude met de connector Exact Online AI Connect)' : 'Live-koppeling wordt gecontroleerd…');
    }
  }

  /* ---------------- filterbalk */
  function renderFilters() {
    const M = state.model;
    const wrap = h('div', { class: 'filterwrap' });
    const f = h('div', { class: 'filters', role: 'group', 'aria-label': 'Filters' });
    // administratie
    const admSel = h('select', { id: 'f-adm', 'aria-label': 'Administratie', onchange: e => { const code = +e.target.value; if (state.source === 'live') loadLive(code); } });
    for (const d of state.divisions) { const o = h('option', { value: d.code, text: d.name + (d.analytics === false ? ' (geen analytics)' : '') }); if (d.code === state.division) o.selected = true; admSel.appendChild(o); }
    if (state.source !== 'live') admSel.disabled = true;
    f.appendChild(h('div', { class: 'grp' }, h('label', { for: 'f-adm', text: 'Administratie' }), admSel));
    if (!M) { wrap.appendChild(f); return wrap; }
    // periode
    const lc = M.lastComplete, y = lc.slice(0, 4);
    const presets = [['ytd', `Boekjaar ${y} t/m ${MON[+lc.slice(5, 7) - 1]}`], ['vorig-boekjaar', `Boekjaar ${+y - 1}`], ['l12', 'Laatste 12 maanden'], ['kwartaal', `${qOf(lc)} t/m ${MON[+lc.slice(5, 7) - 1]}`], ['maand', `Maand ${mLabel(lc)}`], ['custom', 'Aangepast']];
    const perSel = h('select', { id: 'f-per', 'aria-label': 'Periode', onchange: e => { if (e.target.value === 'custom') state.preset = 'custom'; else applyPreset(e.target.value); render(); } });
    for (const [k, l] of presets) { const o = h('option', { value: k, text: l }); if (k === state.preset) o.selected = true; perSel.appendChild(o); }
    f.appendChild(h('div', { class: 'grp' }, h('label', { for: 'f-per', text: 'Periode' }), perSel));
    if (state.preset === 'custom') {
      const mk = (id, val, onch) => { const s = h('select', { id, onchange: onch, 'aria-label': id === 'f-from' ? 'Van' : 'Tot' }); for (const m of M.months) { const o = h('option', { value: m, text: mLabel(m) }); if (m === val) o.selected = true; s.appendChild(o); } return s; };
      f.appendChild(h('div', { class: 'grp' }, h('label', { for: 'f-from', text: 'van' }), mk('f-from', state.from, e => { state.from = e.target.value; if (state.to < state.from) state.to = state.from; render(); }),
        h('label', { for: 'f-to', text: 'tot' }), mk('f-to', state.to, e => { state.to = e.target.value; if (state.from > state.to) state.from = state.to; render(); })));
    }
    // vergelijking
    const cmpSeg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Vergelijking' });
    for (const [k, l] of [['vorig-jaar', 'Vorig jaar'], ['vorige-periode', 'Vorige periode']]) cmpSeg.appendChild(h('button', { 'aria-pressed': state.cmp === k ? 'true' : 'false', text: l, onclick: () => { state.cmp = k; render(); } }));
    f.appendChild(h('div', { class: 'grp' }, h('label', { text: 'Vergelijk met' }), cmpSeg));
    const grSeg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Weergave' });
    for (const [k, l] of [['maand', 'Maand'], ['kwartaal', 'Kwartaal']]) grSeg.appendChild(h('button', { 'aria-pressed': state.grain === k ? 'true' : 'false', text: l, onclick: () => { state.grain = k; render(); } }));
    f.appendChild(h('div', { class: 'grp' }, h('label', { text: 'Grafieken per' }), grSeg));
    f.appendChild(h('div', { class: 'spacer' }));
    const ms = periodMonths(), cms = cmpMonths(ms);
    f.appendChild(h('span', { class: 'stamp', text: `${rangeLabel(state.from, state.to)} · vergeleken met ${cmpAvailable(cms) ? rangeLabel(cms[0], cms[cms.length - 1]) : cmpLabel() + ' (geen volledige gegevens)'}` }));
    if (state.source === 'live') f.appendChild(h('button', { class: 'linkbtn', text: 'Vernieuwen', onclick: () => loadLive(state.division, true) }));
    wrap.appendChild(f);
    return wrap;
  }

  /* ---------------- KPI-rij */
  function renderKpis() {
    const M = state.model;
    const ms = periodMonths(), cms = cmpMonths(ms), hasCmp = cmpAvailable(cms);
    const cur = M.sumPL(ms), cmp = hasCmp ? M.sumPL(cms) : null;
    const bs = M.balanceSheet(state.to);
    const bsPrev = M.balanceSheet(M.addMonths(state.from, -1));
    const dd = M.dsoDpo();
    const row = h('div', { class: 'kpis' });
    const d = (a, b) => (cmp && b ? (a - b) / Math.abs(b) * 100 : null);
    const spark = fn => ms.slice(-12).map(m => fn(M.plByMonth[m]));
    row.appendChild(tile('Omzet', Fmt.eurK(cur.omzet), { deltaRaw: d(cur.omzet, cmp && cmp.omzet), delta: cmp ? `${Fmt.pctS(d(cur.omzet, cmp.omzet))} t.o.v. ${cmpLabel()}` : `geen vergelijking`, spark: spark(p => p.omzet) }));
    row.appendChild(tile('Brutomarge', Fmt.pct(cur.margePct), { deltaRaw: cmp ? cur.margePct - cmp.margePct : null, delta: cmp ? `${Fmt.pp(cur.margePct - cmp.margePct)} · ${Fmt.eurK(cur.brutomarge)}` : Fmt.eurK(cur.brutomarge), spark: spark(p => p.margePct) }));
    row.appendChild(tile('EBITDA', Fmt.eurK(cur.ebitda), { deltaRaw: d(cur.ebitda, cmp && cmp.ebitda), delta: cmp ? `${Fmt.pctS(d(cur.ebitda, cmp.ebitda))} · marge ${Fmt.pct(cur.ebitdaPct)}` : `marge ${Fmt.pct(cur.ebitdaPct)}`, spark: spark(p => p.ebitda) }));
    row.appendChild(tile('Nettoresultaat', Fmt.eurK(cur.netto), { deltaRaw: d(cur.netto, cmp && cmp.netto), delta: cmp ? `${Fmt.pctS(d(cur.netto, cmp.netto))} · marge ${Fmt.pct(cur.nettoPct)}` : `marge ${Fmt.pct(cur.nettoPct)}`, spark: spark(p => p.netto) }));
    row.appendChild(tile('Liquide middelen', Fmt.eurK(bs.liquide), { deltaRaw: bs.liquide - bsPrev.liquide, delta: `${Fmt.eurS(bs.liquide - bsPrev.liquide)} in de periode`, sub: `stand ${mLabel(state.to)} · DSO ${state.partialErrors.receivables ? '–' : Fmt.days(dd.dso)}`, spark: M.series(ms.slice(-12), m => M.balanceSheet(m).liquide) }));
    return row;
  }

  /* ---------------- tabs */
  const TABS = [['resultaat', 'Resultaat'], ['balans', 'Balans & liquiditeit'], ['commercieel', 'Commercieel'], ['budget', 'Budget & forecast']];
  function renderTabs() {
    const t = h('div', { class: 'tabs', role: 'tablist' });
    for (const [k, l] of TABS) t.appendChild(h('button', { role: 'tab', 'aria-selected': state.tab === k ? 'true' : 'false', text: l, onclick: () => { state.tab = k; try { history.replaceState(null, '', '#' + k); } catch (e) { } render(); } }));
    return t;
  }

  /* ================= TAB 1: RESULTAAT ================= */
  function renderResultaat(panel) {
    const M = state.model;
    const ms = periodMonths(), cms = cmpMonths(ms), hasCmp = cmpAvailable(cms);
    const B = buckets(ms), CB = buckets(cms);
    const cats = B.map(b => b.label);
    const partialIdx = M.partialMonth ? B.findIndex(b => b.months.includes(M.partialMonth)) : -1;
    const agg = (bk, fn) => sumBy(bk.months, m => M.hasData(m) ? fn(M.plByMonth[m]) : 0);
    const grid = h('div', { class: 'grid2' });

    grid.appendChild(chartCard('Omzet per ' + state.grain, `Omzet excl. btw uit het grootboek (rekeningtype Omzet), vergeleken met ${cmpLabel()}.`, el => {
      const series = [{ name: 'Omzet ' + rangeLabel(state.from, state.to), color: COLORS.omzet, kind: 'bar', values: B.map(b => agg(b, p => p.omzet)) }];
      if (hasCmp) series.push({ name: 'Omzet ' + cmpLabel(), color: COLORS.cmp, kind: 'line', values: CB.map(b => agg(b, p => p.omzet)) });
      const r = Charts.xyChart(el, { categories: cats, series, yFormat: Fmt.axis, valueFormat: Fmt.eur, partialIndex: partialIdx, aria: 'Omzet per periode' });
      return { table: r.table, legend: Charts.legend(series) };
    }));
    grid.appendChild(chartCard('Resultaat per ' + state.grain, `Nettoresultaat (na financiële lasten) per periode; ${cmpLabel()} als lijn.`, el => {
      const vals = B.map(b => agg(b, p => p.netto));
      const series = [{ name: 'Resultaat', color: COLORS.omzet, kind: 'bar', values: vals }];
      if (hasCmp) series.push({ name: 'Resultaat ' + cmpLabel(), color: COLORS.cmp, kind: 'line', values: CB.map(b => agg(b, p => p.netto)) });
      const r = Charts.xyChart(el, { categories: cats, series, yFormat: Fmt.axis, valueFormat: Fmt.eur, partialIndex: partialIdx, aria: 'Resultaat per periode' });
      return { table: r.table, legend: Charts.legend(series) };
    }));
    grid.appendChild(chartCard('Kostenopbouw', 'Kosten per soort (op basis van het rekeningtype in Exact), gestapeld per periode.', el => {
      const defs = [['kostprijs', 'Kostprijs omzet'], ['personeel', 'Personeel'], ['overig', 'Overige bedrijfskosten'], ['afschrijving', 'Afschrijvingen'], ['financieel', 'Rente en financieel']];
      const series = defs.map(([c, n]) => ({ name: n, color: COLORS[c], kind: 'bar', stack: 'k', values: B.map(b => agg(b, p => p[c] + (c === 'overig' ? p.overigW : 0) + (c === 'financieel' ? p.bijzonder + p.belasting : 0))) })).filter(s => s.values.some(v => Math.abs(v) > 0.5));
      const r = Charts.xyChart(el, { categories: cats, series, yFormat: Fmt.axis, valueFormat: Fmt.eur, partialIndex: partialIdx, aria: 'Kostenopbouw per periode' });
      return { table: r.table, legend: Charts.legend(series, { totals: s => Fmt.eurK(sumBy(s.values, v => v)) }) };
    }));
    grid.appendChild(chartCard('Marge-ontwikkeling', 'Brutomarge en EBITDA als percentage van de omzet.', el => {
      const pctOf = (b, fn) => { const o = agg(b, p => p.omzet); return o ? fn(b) / o * 100 : null; };
      const series = [
        { name: 'Brutomarge %', color: COLORS.omzet, kind: 'line', values: B.map(b => pctOf(b, bb => agg(bb, p => p.brutomarge))) },
        { name: 'EBITDA %', color: COLORS.personeel, kind: 'line', values: B.map(b => pctOf(b, bb => agg(bb, p => p.ebitda))) },
      ];
      if (hasCmp) series.push({ name: 'Brutomarge % ' + cmpLabel(), color: COLORS.cmp, kind: 'line', dash: true, values: CB.map(b => pctOf(b, bb => agg(bb, p => p.brutomarge))) });
      const r = Charts.xyChart(el, { categories: cats, series, yFormat: v => Fmt.pct(v, 0), valueFormat: v => Fmt.pct(v), partialIndex: partialIdx, labelEnds: true, aria: 'Marge-ontwikkeling' });
      return { table: r.table, legend: Charts.legend(series) };
    }));
    panel.appendChild(grid);

    // W&V-tabel
    const cur = M.sumPL(ms), cmp = hasCmp ? M.sumPL(cms) : null, bud = M.sumBudget(ms);
    const hasBud = bud.months > 0;
    const { card: c1, body: b1 } = card('Winst-en-verliesrekening', `Categorieën volgen het rekeningtype van elke grootboekrekening in Exact Online. Bedragen excl. btw, ${rangeLabel(state.from, state.to)}${cmp ? ', vergeleken met ' + rangeLabel(cms[0], cms[cms.length - 1]) : ''}.`, { wide: true });
    const lines = [
      ['Omzet', 'omzet', 1], ['Kostprijs van de omzet', 'kostprijs', -1], ['Brutomarge', 'brutomarge', 1, 'total'],
      ['Personeelskosten', 'personeel', -1], ['Overige bedrijfskosten', 'overig', -1], ['Niet geclassificeerd (W&V)', 'overigW', -1, 'opt'], ['EBITDA', 'ebitda', 1, 'total'],
      ['Afschrijvingen', 'afschrijving', -1], ['Bedrijfsresultaat (EBIT)', 'ebit', 1, 'total'],
      ['Financiële baten en lasten', 'financieel', -1], ['Bijzondere baten en lasten', 'bijzonder', -1, 'opt'], ['Resultaat voor belasting', 'rvb', 1, 'total'],
      ['Belastingen', 'belasting', -1, 'opt'], ['Nettoresultaat', 'netto', 1, 'total'],
    ];
    const headers = ['', rangeLabel(state.from, state.to), '% omzet', cmp ? cmpLabel() : null, cmp ? 'Δ' : null, cmp ? 'Δ %' : null, hasBud ? 'Budget' : null, hasBud ? 'Δ budget' : null].filter(x => x !== null);
    const rows = [];
    for (const [label, key, sign, flag] of lines) {
      const v = cur[key]; if (flag === 'opt' && Math.abs(v) < 0.5 && (!cmp || Math.abs(cmp[key]) < 0.5)) continue;
      const cv = cmp ? cmp[key] : null;
      const good = sign > 0 ? (cv != null ? v - cv : null) : (cv != null ? cv - v : null);
      const cells = [label, Fmt.eur(sign < 0 ? -v : v), cur.omzet ? Fmt.pct(v / cur.omzet * 100) : '–'];
      if (cmp) { cells.push(Fmt.eur(sign < 0 ? -cv : cv)); cells.push({ text: Fmt.eurS(sign < 0 ? -(v - cv) : (v - cv)), cls: good > 0 ? 'pos' : good < 0 ? 'negv' : 'muted' }); cells.push({ text: cv ? Fmt.pctS((v - cv) / Math.abs(cv) * 100) : '–', cls: good > 0 ? 'pos' : good < 0 ? 'negv' : 'muted' }); }
      if (hasBud) { const bv = bud[key]; const bgood = sign > 0 ? v - bv : bv - v; cells.push(Fmt.eur(sign < 0 ? -bv : bv)); cells.push({ text: Fmt.eurS(sign < 0 ? -(v - bv) : (v - bv)), cls: bgood > 0 ? 'pos' : bgood < 0 ? 'negv' : 'muted' }); }
      rows.push({ cells, cls: flag === 'total' ? 'total' : '' });
    }
    b1.appendChild(h('div', { class: 'hscroll' }, tableEl(headers, rows)));
    // details per grootboekrekening
    const det = h('details', { class: 'more' }, h('summary', { text: 'Details per grootboekrekening' }));
    const accRows = [];
    const codes = Object.keys(Object.assign({}, cur.byAccount, cmp ? cmp.byAccount : {})).sort();
    let lastCat = null;
    const ORDER = ['omzet', 'kostprijs', 'personeel', 'overig', 'afschrijving', 'financieel', 'bijzonder', 'belasting', 'overigW'];
    codes.sort((a, b) => ORDER.indexOf(M.CAT_OF_TYPE(M.gl[a].type)) - ORDER.indexOf(M.CAT_OF_TYPE(M.gl[b].type)) || a.localeCompare(b));
    for (const code of codes) {
      const a = M.gl[code]; const cat = M.CAT_OF_TYPE(a.type); const isRev = cat === 'omzet';
      if (cat !== lastCat) { accRows.push({ cls: 'head', cells: [M.CAT_LABEL[cat], '', '', ...(cmp ? ['', ''] : []), ...(hasBud ? ['', ''] : [])] }); lastCat = cat; }
      const v = (cur.byAccount[code] || 0) * (isRev ? -1 : 1);
      const cv = cmp ? (cmp.byAccount[code] || 0) * (isRev ? -1 : 1) : null;
      const bv = hasBud ? (bud.byAccount[code] || 0) * (isRev ? -1 : 1) : null;
      const cells = [`${code} ${a.description}`, Fmt.eur(v), cur.omzet ? Fmt.pct(v / cur.omzet * 100) : '–'];
      if (cmp) { cells.push(Fmt.eur(cv)); const d = v - cv; const good = isRev ? d : -d; cells.push({ text: Fmt.eurS(d), cls: good > 0 ? 'pos' : good < 0 ? 'negv' : 'muted' }); }
      if (hasBud) { const d = v - bv; const good = isRev ? d : -d; cells.push(Fmt.eur(bv)); cells.push({ text: Fmt.eurS(d), cls: good > 0 ? 'pos' : good < 0 ? 'negv' : 'muted' }); }
      accRows.push({ cells, cls: 'sub' });
    }
    det.appendChild(h('div', { class: 'hscroll' }, tableEl(['Grootboekrekening', rangeLabel(state.from, state.to), '% omzet', ...(cmp ? [cmpLabel(), 'Δ'] : []), ...(hasBud ? ['Budget', 'Δ budget'] : [])], accRows, { scroll: true })));
    b1.appendChild(det);
    panel.appendChild(c1);

    // periodevergelijking MoM / QoQ / YoY (onafhankelijk van het filter, altijd t.o.v. de stand)
    const lc = M.lastComplete;
    const { card: c2, body: b2 } = card('Periodevergelijking', `Vaste vergelijkingen op basis van de laatste volledige maand (${mLong(lc)}): maand op maand, kwartaal op kwartaal en jaar op jaar (t/m ${MON[+lc.slice(5, 7) - 1]}).`, { wide: true });
    const qStart = `${lc.slice(0, 4)}-${String(Math.floor((+lc.slice(5, 7) - 1) / 3) * 3 + 1).padStart(2, '0')}`;
    const qMs = M.monthRange(qStart, lc);
    const ytdMs = M.monthRange(`${lc.slice(0, 4)}-01`, lc);
    const blocks = [
      { label: `Maand ${mLabel(lc)}`, cur: [lc], cmpA: [M.addMonths(lc, -1)], cmpALabel: mLabel(M.addMonths(lc, -1)), cmpB: [M.addMonths(lc, -12)], cmpBLabel: mLabel(M.addMonths(lc, -12)) },
      { label: `Kwartaal ${qOf(lc)} t/m ${MON[+lc.slice(5, 7) - 1]}`, cur: qMs, cmpA: qMs.map(m => M.addMonths(m, -3)), cmpALabel: 'vorig kwartaal', cmpB: qMs.map(m => M.addMonths(m, -12)), cmpBLabel: 'zelfde kwartaal vorig jaar' },
      { label: `Jaar ${lc.slice(0, 4)} t/m ${MON[+lc.slice(5, 7) - 1]}`, cur: ytdMs, cmpA: null, cmpB: ytdMs.map(m => M.addMonths(m, -12)), cmpBLabel: 'vorig jaar t/m ' + MON[+lc.slice(5, 7) - 1] },
    ];
    const pvRows = [];
    for (const bl of blocks) {
      const c = M.sumPL(bl.cur); const a = bl.cmpA && bl.cmpA.every(M.hasData) ? M.sumPL(bl.cmpA) : null; const b = bl.cmpB.every(M.hasData) ? M.sumPL(bl.cmpB) : null;
      pvRows.push({ cls: 'head', cells: [bl.label, '', '', '', '', ''] });
      for (const [lab, key, sign] of [['Omzet', 'omzet', 1], ['Brutomarge', 'brutomarge', 1], ['Totale kosten', 'kosten', -1], ['EBITDA', 'ebitda', 1], ['Nettoresultaat', 'netto', 1]]) {
        const v = c[key];
        const dA = a ? v - a[key] : null, dB = b ? v - b[key] : null;
        pvRows.push({ cls: 'sub', cells: [lab, Fmt.eur(v),
          a ? Fmt.eur(a[key]) : (bl.cmpA ? '–' : ''), a ? { text: `${Fmt.eurS(dA)} (${Fmt.pctS(a[key] ? dA / Math.abs(a[key]) * 100 : null)})`, cls: (sign * dA) > 0 ? 'pos' : (sign * dA) < 0 ? 'negv' : 'muted' } : (bl.cmpA ? { text: 'geen gegevens', cls: 'muted' } : ''),
          b ? Fmt.eur(b[key]) : '–', b ? { text: `${Fmt.eurS(dB)} (${Fmt.pctS(b[key] ? dB / Math.abs(b[key]) * 100 : null)})`, cls: (sign * dB) > 0 ? 'pos' : (sign * dB) < 0 ? 'negv' : 'muted' } : { text: 'geen gegevens', cls: 'muted' }] });
      }
    }
    b2.appendChild(h('div', { class: 'hscroll' }, tableEl(['', 'Huidig', 'Vorige periode', 'Δ (MoM / QoQ)', 'Vorig jaar', 'Δ (YoY)'], pvRows)));
    panel.appendChild(c2);
  }

  /* ================= TAB 2: BALANS & LIQUIDITEIT ================= */
  function renderBalans(panel) {
    const M = state.model;
    const ms = periodMonths();
    const bs = M.balanceSheet(state.to);
    const startM = M.addMonths(state.from, -1);
    const bsStart = M.hasData(startM) ? M.balanceSheet(startM) : null;
    const dd = M.dsoDpo();
    const agR = M.aging(M.receivables), agP = M.aging(M.payables);
    const tiles = h('div', { class: 'kpis tiles-sm' });
    tiles.appendChild(tile('Liquide middelen', Fmt.eurK(bs.liquide), { sub: bs.liquideDetail.map(d => `${d.description}: ${Fmt.eurK(d.value)}`).join(' · ') }));
    tiles.appendChild(tile('Werkkapitaal (excl. liquide middelen)', Fmt.eurK(bs.werkkapitaal), { sub: `vlottende activa ${Fmt.eurK(bs.vlottend)} − kortlopende schulden ${Fmt.eurK(bs.kortlopend)}` }));
    tiles.appendChild(tile('Current ratio', Fmt.ratio(bs.currentRatio), { sub: `quick ratio ${Fmt.ratio(bs.quickRatio)}`, deltaRaw: bs.currentRatio - 1.2, delta: bs.currentRatio >= 1.5 ? 'ruim voldoende (≥ 1,5)' : bs.currentRatio >= 1 ? 'voldoende (1,0 – 1,5)' : 'krap (< 1,0)', upGood: true }));
    tiles.appendChild(tile('Solvabiliteit', Fmt.pct(bs.solvabiliteit), { sub: `eigen vermogen ${Fmt.eurK(bs.eigenVermogen)} van ${Fmt.eurK(bs.totaalActiva)} balanstotaal` }));
    tiles.appendChild(tile('DSO', state.partialErrors.receivables ? '–' : Fmt.days(dd.dso), { sub: state.partialErrors.receivables ? 'openstaande debiteuren niet opgehaald' : `open debiteuren ${Fmt.eurK(dd.recv)} · ${Fmt.pct(agR.total ? agR.overdue / agR.total * 100 : 0, 0)} vervallen` }));
    tiles.appendChild(tile('DPO', state.partialErrors.payables ? '–' : Fmt.days(dd.dpo), { sub: state.partialErrors.payables ? 'openstaande crediteuren niet opgehaald' : `open crediteuren ${Fmt.eurK(dd.pay)} · ${Fmt.pct(agP.total ? agP.overdue / agP.total * 100 : 0, 0)} vervallen` }));
    panel.appendChild(tiles);

    const B = buckets(ms);
    const lastOf = b => b.months[b.months.length - 1];
    const grid = h('div', { class: 'grid2' });
    grid.appendChild(chartCard('Liquiditeitsverloop', 'Kas-, bank- en betaaldienstsaldi per periode-einde volgens het grootboek (rekeningtypen kas, bank, creditcard, betaaldiensten).', el => {
      const series = [{ name: 'Liquide middelen', color: COLORS.omzet, kind: 'line', area: true, values: B.map(b => M.balanceSheet(lastOf(b)).liquide) }];
      const r = Charts.xyChart(el, { categories: B.map(b => b.label), series, yFormat: Fmt.axis, valueFormat: Fmt.eur, labelEnds: true, aria: 'Liquiditeitsverloop' });
      return { table: r.table };
    }));
    grid.appendChild(chartCard('Werkkapitaal-componenten', 'Debiteuren, voorraad en crediteuren per periode-einde (grootboekstanden).', el => {
      const series = [
        { name: 'Debiteuren', color: COLORS.omzet, kind: 'line', values: B.map(b => M.balanceSheet(lastOf(b)).debiteuren) },
        { name: 'Voorraad', color: COLORS.bijzonder, kind: 'line', values: B.map(b => M.balanceSheet(lastOf(b)).voorraad) },
        { name: 'Crediteuren', color: COLORS.overig, kind: 'line', values: B.map(b => M.balanceSheet(lastOf(b)).crediteuren) },
      ].filter(s => s.values.some(v => Math.abs(v) > 0.5));
      const r = Charts.xyChart(el, { categories: B.map(b => b.label), series, yFormat: Fmt.axis, valueFormat: Fmt.eur, labelEnds: true, aria: 'Werkkapitaal' });
      return { table: r.table, legend: Charts.legend(series) };
    }));
    panel.appendChild(grid);

    // verkorte balans
    const { card: c1, body: b1 } = card('Verkorte balans', `Stand per ${mLong(state.to)} (einde periode)${bsStart ? ' tegenover ' + mLong(startM) + ' (begin periode)' : ''}. Onverdeeld resultaat is het saldo van de nog niet afgesloten boekjaren.`, { wide: true });
    const bl = (label, key, cls) => ({ cls: cls || 'sub', cells: [label, Fmt.eur(bs[key]), bsStart ? Fmt.eur(bsStart[key]) : '–', bsStart ? signCell(bs[key] - bsStart[key]) : ''] });
    const opt = (label, key) => (Math.abs(bs[key]) > 0.5 || (bsStart && Math.abs(bsStart[key]) > 0.5)) ? [bl(label, key)] : [];
    const rowsA = [{ cls: 'head', cells: ['Activa', '', '', ''] }, bl('Vaste activa', 'vasteActiva'), bl('Voorraad', 'voorraad'), bl('Debiteuren', 'debiteuren'), ...opt('Overige vorderingen', 'overigeVorderingen'), ...opt('Te vorderen btw', 'btwVordering'), ...opt('Overige activa', 'overigeActiva'), bl('Liquide middelen', 'liquide'), bl('Totaal activa', 'totaalActiva', 'total')];
    const rowsP = [{ cls: 'head', cells: ['Passiva', '', '', ''] }, bl('Aandelenkapitaal', 'kapitaal'), bl('Reserves', 'reserves'), bl('Onverdeeld resultaat', 'resultaat'), bl('Eigen vermogen', 'eigenVermogen', 'total'), ...opt('Voorzieningen', 'voorzieningen'), bl('Langlopende schulden', 'langlopend'), bl('Crediteuren', 'crediteuren'), ...opt('Btw-schuld', 'btwSchuld'), ...opt('Belastingen', 'belastingen'), ...opt('Personeel (loonheffing, pensioen)', 'personeelSchuld'), ...opt('Overlopende passiva', 'overlopend'), ...opt('Kortlopend deel leningen', 'kortlopendLening'), ...opt('Overige passiva', 'overigePassiva'), bl('Totaal passiva', 'totaalPassiva', 'total')];
    const g = h('div', { class: 'grid2' });
    g.appendChild(h('div', { class: 'hscroll' }, tableEl(['', mLabel(state.to), bsStart ? mLabel(startM) : '', 'Δ'], rowsA)));
    g.appendChild(h('div', { class: 'hscroll' }, tableEl(['', mLabel(state.to), bsStart ? mLabel(startM) : '', 'Δ'], rowsP)));
    b1.appendChild(g);
    if (Math.abs(bs.verschil) > 1) b1.appendChild(h('p', { class: 'cap', text: `Let op: activa en passiva sluiten niet (verschil ${Fmt.eur(bs.verschil)}); controleer de beginstand of ontbrekende boekingen.` }));
    panel.appendChild(c1);

    // ouderdom
    const grid2 = h('div', { class: 'grid2' });
    const agingCard = (title, ag, kindLabel) => chartCard(title, `Openstaande posten per vervaltermijn op ${dateLong(M.stand)} (bron: Exact Online, status open of geselecteerd). Totaal ${Fmt.eur(ag.total)} in ${ag.count} posten, waarvan ${Fmt.eur(ag.overdue)} vervallen.`, el => {
      if (!ag.count) return null;
      const r = Charts.hBarChart(el, { rows: ag.buckets.map(b => ({ label: b.label, value: b.value, color: 'var(--s1)' })), format: Fmt.eur, valueName: 'Openstaand', catLabel: 'Termijn', aria: title });
      const per = ag.per.slice(0, 10);
      const det = h('details', { class: 'more' }, h('summary', { text: `Top ${per.length} ${kindLabel} op openstaand bedrag` }));
      det.appendChild(h('div', { class: 'hscroll' }, tableEl([kindLabel === 'debiteuren' ? 'Klant' : 'Leverancier', 'Openstaand', 'Vervallen', 'Niet vervallen', '1–30', '31–60', '61–90', '> 90', 'Posten', 'Oudste (dagen)'],
        per.map(p => ({ cells: [p.name, Fmt.eur(p.total), { text: Fmt.eur(p.overdue), cls: p.overdue > 0 ? 'negv' : 'muted' }, Fmt.eur(p.buckets[0]), Fmt.eur(p.buckets[1]), Fmt.eur(p.buckets[2]), Fmt.eur(p.buckets[3]), Fmt.eur(p.buckets[4]), String(p.count), String(p.oldest)], onClick: kindLabel === 'debiteuren' ? () => openCustomer(p.id, p.name) : null })), { scroll: true })));
      return { table: r.table, after: det };
    }, { emptyText: 'Geen openstaande posten.' });
    grid2.appendChild(agingCard('Ouderdom debiteuren', agR, 'debiteuren'));
    grid2.appendChild(agingCard('Ouderdom crediteuren', agP, 'crediteuren'));
    panel.appendChild(grid2);
    panel.appendChild(h('p', { class: 'cap', text: `DSO en DPO zijn indicatief: openstaand bedrag (incl. btw) gedeeld door respectievelijk de ${dd.relBasis ? 'omzet aan relaties (gefactureerde omzet)' : 'omzet'} en de inkoop- en bedrijfskosten (excl. btw) over de laatste drie volledige maanden (${dd.months.map(mLabel).join(', ')}), maal het aantal dagen in die maanden.` }));
  }

  /* ================= TAB 3: COMMERCIEEL ================= */
  function renderCommercieel(panel) {
    const M = state.model;
    const ms = periodMonths(), cms = cmpMonths(ms), hasCmp = cmpAvailable(cms);
    const C = M.customers(ms, hasCmp ? cms : null);
    const I = M.itemsAgg(ms, hasCmp ? cms : null);
    const K = M.costCenters(ms);
    const tiles = h('div', { class: 'kpis tiles-sm' });
    tiles.appendChild(tile('Actieve klanten', String(C.active.length), { sub: hasCmp ? `${C.nieuw.length} nieuw · ${C.verloren.length} verloren t.o.v. ${cmpLabel()}` : 'relaties met omzet in de periode' }));
    tiles.appendChild(tile('Omzet via relaties', Fmt.eurK(C.namedCur), { sub: C.noAccount ? (C.noAccount.cur < 0 ? `min ${Fmt.eurK(-C.noAccount.cur)} zonder relatie (correcties of memoriaalboekingen)` : `plus ${Fmt.eurK(C.noAccount.cur)} zonder relatie (kas/pin, webshop-uitbetalingen)`) : 'alle omzet is aan relaties gekoppeld' }));
    tiles.appendChild(tile('Aandeel top 5', Fmt.pct(C.namedCur ? C.top5 / C.namedCur * 100 : null), { sub: `top 10: ${Fmt.pct(C.namedCur ? C.top10 / C.namedCur * 100 : null)} van de relatie-omzet` }));
    tiles.appendChild(tile('Gemiddelde omzet per klant', Fmt.eurK(C.active.length ? C.namedCur / C.active.length : null), { sub: `grootste klant ${C.sorted[0] ? C.sorted[0].name : '–'}` }));
    panel.appendChild(tiles);

    const grid = h('div', { class: 'grid2' });
    grid.appendChild(chartCard('Top 10 klanten op omzet', `Omzet excl. btw per relatie in de periode${hasCmp ? '; het streepje markeert ' + cmpLabel() : ''}. Klik op een klant voor het detail.`, el => {
      const top = C.sorted.slice(0, 10);
      if (!top.length) return null;
      const r = Charts.hBarChart(el, { rows: top.map(c => ({ label: c.name, value: c.cur, marker: hasCmp ? c.cmp : null, onClick: () => openCustomer(c.id, c.name) })), format: Fmt.eur, valueName: 'Omzet', markerName: 'Omzet ' + cmpLabel(), catLabel: 'Klant', aria: 'Top 10 klanten' });
      return { table: r.table };
    }));
    grid.appendChild(chartCard('Groeiers en dalers', hasCmp ? `Verschil in omzet per relatie ten opzichte van ${cmpLabel()} (grootste stijgers en dalers, inclusief nieuwe en verloren klanten).` : 'Voor deze vergelijking zijn geen volledige gegevens van de vergelijkingsperiode beschikbaar.', el => {
      if (!hasCmp || !C.groei.length) return null;
      const up = C.groei.filter(c => c.delta > 0).slice(0, 6), down = C.groei.filter(c => c.delta < 0).slice(-6);
      const rows = [...up, ...down].map(c => ({ label: c.name + (c.cmp <= 0.5 ? ' (nieuw)' : c.cur <= 0.5 ? ' (verloren)' : ''), value: c.delta, extra: [{ name: 'Omzet nu', value: Fmt.eur(c.cur) }, { name: 'Omzet ' + cmpLabel(), value: Fmt.eur(c.cmp) }, { name: 'Verschil', value: c.pct == null ? 'nieuw' : Fmt.pctS(c.pct) }], onClick: () => openCustomer(c.id, c.name) }));
      const r = Charts.hBarChart(el, { rows, format: Fmt.eurS, valueName: 'Verschil', catLabel: 'Klant', aria: 'Groeiers en dalers' });
      return { table: r.table };
    }));
    grid.appendChild(chartCard('Klantconcentratie', 'Verdeling van de omzet: top 5, plaats 6–10, overige relaties en omzet zonder relatie.', el => {
      const rest = Math.max(0, C.namedCur - C.top10);
      const segs = [{ name: 'Top 5 klanten', value: C.top5, color: 'var(--s1)' }, { name: 'Klanten 6–10', value: C.top10 - C.top5, color: 'var(--s5)' }, { name: 'Overige relaties', value: rest, color: 'var(--s3)' }, { name: 'Zonder relatie (winkel, webshop)', value: C.noAccount ? C.noAccount.cur : 0, color: 'var(--other)' }];
      if (!C.totalCur) return null;
      const r = Charts.shareBar(el, { segments: segs, format: Fmt.eur, valueName: 'Omzet', aria: 'Klantconcentratie' });
      return { table: r.table, legend: Charts.legend(segs.map(s => ({ name: s.name, color: s.color, kind: 'bar' }))) };
    }));
    grid.appendChild(chartCard('Omzet per artikelgroep', `Omzet per artikelgroep per ${state.grain} (uit de omzetregels met artikel; regels zonder artikel apart).`, el => {
      const B = buckets(ms);
      const withRev = I.groups.filter(g => g.cur.omzet > 0.5);
      const groups = withRev.slice(0, 6);
      if (!groups.length) return null;
      const palette = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s5)', 'var(--s6)'];
      const series = groups.map((g, i) => ({ name: g.name, color: g.none ? 'var(--other)' : palette[i], kind: 'bar', stack: 'g', values: B.map(b => sumBy(b.months, m => g.byMonth[m] ? g.byMonth[m].omzet : 0)) }));
      const restG = withRev.slice(6);
      if (restG.length) series.push({ name: 'Overige groepen', color: 'var(--other)', kind: 'bar', stack: 'g', values: B.map(b => sumBy(restG, g => sumBy(b.months, m => g.byMonth[m] ? g.byMonth[m].omzet : 0))) });
      const partialIdx = M.partialMonth ? B.findIndex(b => b.months.includes(M.partialMonth)) : -1;
      const r = Charts.xyChart(el, { categories: B.map(b => b.label), series, yFormat: Fmt.axis, valueFormat: Fmt.eur, partialIndex: partialIdx, aria: 'Omzet per artikelgroep' });
      return { table: r.table, legend: Charts.legend(series, { totals: s => Fmt.eurK(sumBy(s.values, v => v)) }) };
    }));
    panel.appendChild(grid);

    // marge per artikelgroep
    const { card: c1, body: b1 } = card('Marge per artikelgroep en artikel', `Omzet en geboekte kostprijs (grootboektype kostprijs) per artikelgroep in de periode${hasCmp ? ', marge vergeleken met ' + cmpLabel() : ''}. Kostprijs zonder artikel (bijvoorbeeld verpakking of voorraadverschillen) staat onder “Zonder artikel”.`, { wide: true });
    if (!I.groups.length) b1.appendChild(h('div', { class: 'empty', text: 'Geen artikelgegevens in de periode.' }));
    else {
      const rows = [];
      for (const g of I.groups) {
        const m = g.cur.omzet - g.cur.kostprijs, mp = g.cur.omzet ? m / g.cur.omzet * 100 : null;
        const cmpMp = hasCmp && g.cmp.omzet ? (g.cmp.omzet - g.cmp.kostprijs) / g.cmp.omzet * 100 : null;
        rows.push({ cls: 'head', cells: [g.name, Fmt.num(g.cur.aantal), Fmt.eur(g.cur.omzet), Fmt.eur(g.cur.kostprijs), Fmt.eur(m), Fmt.pct(mp), hasCmp ? Fmt.eur(g.cmp.omzet) : null, hasCmp ? (cmpMp != null && mp != null ? { text: Fmt.pp(mp - cmpMp), cls: mp - cmpMp > 0 ? 'pos' : mp - cmpMp < 0 ? 'negv' : 'muted' } : '–') : null].filter(x => x !== null) });
        for (const it of I.items.filter(i => i.group === (g.code || '__none')).slice(0, 8)) {
          const im = it.cur.omzet - it.cur.kostprijs, imp = it.cur.omzet ? im / it.cur.omzet * 100 : null;
          const cImp = hasCmp && it.cmp.omzet ? (it.cmp.omzet - it.cmp.kostprijs) / it.cmp.omzet * 100 : null;
          rows.push({ cls: 'sub', cells: [(it.code ? it.code + ' · ' : '') + it.name, Fmt.num(it.cur.aantal), Fmt.eur(it.cur.omzet), Fmt.eur(it.cur.kostprijs), Fmt.eur(im), Fmt.pct(imp), hasCmp ? Fmt.eur(it.cmp.omzet) : null, hasCmp ? (cImp != null && imp != null ? { text: Fmt.pp(imp - cImp), cls: imp - cImp > 0 ? 'pos' : imp - cImp < 0 ? 'negv' : 'muted' } : '–') : null].filter(x => x !== null) });
        }
      }
      const tot = I.groups.reduce((a, g) => ({ o: a.o + g.cur.omzet, k: a.k + g.cur.kostprijs, n: a.n + g.cur.aantal }), { o: 0, k: 0, n: 0 });
      rows.push({ cls: 'total', cells: ['Totaal', Fmt.num(tot.n), Fmt.eur(tot.o), Fmt.eur(tot.k), Fmt.eur(tot.o - tot.k), Fmt.pct(tot.o ? (tot.o - tot.k) / tot.o * 100 : null), hasCmp ? '' : null, hasCmp ? '' : null].filter(x => x !== null) });
      b1.appendChild(h('div', { class: 'hscroll' }, tableEl(['Artikelgroep / artikel', 'Aantal', 'Omzet', 'Kostprijs', 'Brutomarge', 'Marge %', ...(hasCmp ? ['Omzet ' + cmpLabel(), 'Δ marge'] : [])], rows, { scroll: true })));
    }
    panel.appendChild(c1);

    // kostenplaatsen
    const ccCard = chartCard('Resultaat per kostenplaats', K.hasCC ? 'Omzet, kosten en resultaat per kostenplaats in de periode; boekingen zonder kostenplaats apart. De som sluit aan op de winst-en-verliesrekening.' : 'In deze administratie zijn geen kostenplaatsen op de boekingen vastgelegd.', el => {
      if (!K.hasCC) return null;
      const list = K.list;
      const series = [
        { name: 'Omzet', color: COLORS.omzet, kind: 'bar', values: list.map(c => c.pl.omzet) },
        { name: 'Kosten', color: COLORS.overig, kind: 'bar', values: list.map(c => c.pl.kosten) },
        { name: 'Resultaat', color: COLORS.bijzonder, kind: 'bar', values: list.map(c => c.pl.netto) },
      ];
      const r = Charts.xyChart(el, { categories: list.map(c => c.name), series, yFormat: Fmt.axis, valueFormat: Fmt.eur, catLabel: 'Kostenplaats', aria: 'Resultaat per kostenplaats' });
      const rows = list.map(c => ({ cells: [c.name, Fmt.eur(c.pl.omzet), Fmt.eur(c.pl.kostprijs), Fmt.eur(c.pl.personeel), Fmt.eur(c.pl.overig + c.pl.overigW), Fmt.eur(c.pl.afschrijving + c.pl.financieel + c.pl.bijzonder + c.pl.belasting), signCell(c.pl.netto, Fmt.eur)] }));
      const tot = M.sumPL(ms);
      rows.push({ cls: 'total', cells: ['Totaal (= W&V)', Fmt.eur(tot.omzet), Fmt.eur(tot.kostprijs), Fmt.eur(tot.personeel), Fmt.eur(tot.overig + tot.overigW), Fmt.eur(tot.afschrijving + tot.financieel + tot.bijzonder + tot.belasting), signCell(tot.netto, Fmt.eur)] });
      const after = h('div');
      after.appendChild(h('div', { class: 'hscroll' }, tableEl(['Kostenplaats', 'Omzet', 'Kostprijs', 'Personeel', 'Overige kosten', 'Afschrijving en overig', 'Resultaat'], rows)));
      if (K.hasCU) {
        const det = h('details', { class: 'more' }, h('summary', { text: 'Omzet en marge per kostendrager' }));
        det.appendChild(h('div', { class: 'hscroll' }, tableEl(['Kostendrager', 'Omzet', 'Kostprijs', 'Brutomarge', 'Marge %'], K.units.map(u => ({ cells: [u.name, Fmt.eur(u.pl.omzet), Fmt.eur(u.pl.kostprijs), Fmt.eur(u.pl.brutomarge), Fmt.pct(u.pl.margePct)] })))));
        after.appendChild(det);
      }
      return { table: r.table, legend: Charts.legend(series), after };
    }, { wide: true, emptyText: 'Geen kostenplaatsen gevonden.' });
    panel.appendChild(ccCard);
  }

  /* ---------------- klantdetail */
  function openCustomer(id, name) {
    const M = state.model;
    const ms = periodMonths(), cms = cmpMonths(ms), hasCmp = cmpAvailable(cms);
    const rows = M.cust.filter(r => (id && r.id === id) || (!id && r.name === name));
    const byM = {}; for (const r of rows) byM[r.month] = (byM[r.month] || 0) + r.omzet;
    const cur = sumBy(ms, m => byM[m]), cmp = hasCmp ? sumBy(cms, m => byM[m]) : null;
    const open = M.receivables.filter(r => (id && r.id === id) || (!id && r.name === name));
    const ag = M.aging(open);
    const first = Object.keys(byM).filter(m => byM[m] > 0.5).sort()[0];
    const d = $('#drawer'); const box = $('#drawer .box'); box.textContent = '';
    box.appendChild(h('button', { class: 'close', text: 'Sluiten', onclick: closeDrawer }));
    box.appendChild(h('h3', { text: name || 'Zonder relatie' }));
    box.appendChild(h('p', { class: 'cap', text: `Omzet excl. btw ${rangeLabel(state.from, state.to)}${first ? ' · klant sinds ' + mLong(first) : ''}` }));
    const kv = h('div', { class: 'kv' });
    kv.appendChild(h('div', {}, h('div', { class: 'k', text: 'Omzet periode' }), h('div', { class: 'v', text: Fmt.eurK(cur) })));
    kv.appendChild(h('div', {}, h('div', { class: 'k', text: 'Omzet ' + cmpLabel() }), h('div', { class: 'v', text: cmp == null ? '–' : Fmt.eurK(cmp) })));
    kv.appendChild(h('div', {}, h('div', { class: 'k', text: 'Verschil' }), h('div', { class: 'v ' + (cmp != null ? deltaClass(cur - cmp) : ''), text: cmp ? Fmt.pctS((cur - cmp) / Math.abs(cmp) * 100) : '–' })));
    kv.appendChild(h('div', {}, h('div', { class: 'k', text: 'Openstaand' }), h('div', { class: 'v', text: Fmt.eurK(ag.total) })));
    kv.appendChild(h('div', {}, h('div', { class: 'k', text: 'Waarvan vervallen' }), h('div', { class: 'v ' + (ag.overdue > 0 ? 'negv' : ''), text: Fmt.eurK(ag.overdue) })));
    box.appendChild(kv);
    const chartEl = h('div', { class: 'chart' }); box.appendChild(chartEl);
    const B = buckets(ms), CB = buckets(cms);
    requestAnimationFrame(() => {
      const series = [{ name: 'Omzet', color: COLORS.omzet, kind: 'bar', values: B.map(b => sumBy(b.months, m => byM[m])) }];
      if (hasCmp) series.push({ name: 'Omzet ' + cmpLabel(), color: COLORS.cmp, kind: 'line', values: CB.map(b => sumBy(b.months, m => byM[m])) });
      const r = Charts.xyChart(chartEl, { categories: B.map(b => b.label), series, yFormat: Fmt.axis, valueFormat: Fmt.eur, height: 160, aria: 'Omzet per periode van ' + name });
      chartEl.appendChild(Charts.legend(series));
    });
    if (open.length) {
      box.appendChild(h('h2', { text: 'Openstaande facturen', style: 'font-size:14px;margin:14px 0 0;color:var(--brand-ink)' }));
      box.appendChild(h('div', { class: 'hscroll' }, tableEl(['Factuur', 'Datum', 'Vervaldatum', 'Bedrag', 'Status'], ag.per[0].items.sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || '')).map(it => ({ cells: [String(it.invoiceNumber || '') + (it.description ? ' · ' + it.description : ''), it.invoiceDate || '', it.dueDate || '', Fmt.eur(it.amount), it.daysOverdue > 0 ? { text: `${it.daysOverdue} dagen vervallen`, cls: 'negv' } : { text: 'niet vervallen', cls: 'muted' }] })))));
    } else box.appendChild(h('p', { class: 'cap', text: 'Geen openstaande facturen.' }));
    d.setAttribute('open', '');
    box.focus();
  }
  function closeDrawer() { $('#drawer').removeAttribute('open'); }

  /* ================= TAB 4: BUDGET & FORECAST ================= */
  function renderBudget(panel) {
    const M = state.model;
    const ms = periodMonths();
    const year = M.lastComplete.slice(0, 4);
    const fy = M.monthRange(`${year}-01`, `${year}-12`);
    const budYear = M.sumBudget(fy);
    const hasBudget = M.budgetMonths.length > 0;
    const F = M.forecast(+year, state.whatif);
    const ytdMs = fy.filter(m => M.hasData(m) && m <= M.lastComplete);
    const ytd = M.sumPL(ytdMs), ytdBud = M.sumBudget(ytdMs);
    const budMsInPeriod = ms.filter(m => M.budgetByMonth[m]);

    const tiles = h('div', { class: 'kpis tiles-sm' });
    if (hasBudget && ytdBud.months) {
      const d = (a, b) => b ? (a - b) / Math.abs(b) * 100 : null;
      tiles.appendChild(tile(`Omzet t/m ${MON[+M.lastComplete.slice(5, 7) - 1]} vs budget`, Fmt.eurK(ytd.omzet), { deltaRaw: ytd.omzet - ytdBud.omzet, delta: `${Fmt.eurS(ytd.omzet - ytdBud.omzet)} (${Fmt.pctS(d(ytd.omzet, ytdBud.omzet))})`, sub: `budget ${Fmt.eurK(ytdBud.omzet)} · ${ytdBud.months} maanden met budget` }));
      tiles.appendChild(tile('Kosten vs budget', Fmt.eurK(ytd.kosten), { deltaRaw: ytdBud.kosten - ytd.kosten, delta: `${Fmt.eurS(ytd.kosten - ytdBud.kosten)} (${Fmt.pctS(d(ytd.kosten, ytdBud.kosten))})`, sub: `budget ${Fmt.eurK(ytdBud.kosten)}`, upGood: true }));
      tiles.appendChild(tile('Resultaat vs budget', Fmt.eurK(ytd.netto), { deltaRaw: ytd.netto - ytdBud.netto, delta: `${Fmt.eurS(ytd.netto - ytdBud.netto)} t.o.v. budget`, sub: `budget ${Fmt.eurK(ytdBud.netto)}` }));
    }
    tiles.appendChild(tile(`Prognose omzet ${year}`, Fmt.eurK(F.total.omzet), { deltaRaw: hasBudget ? F.total.omzet - budYear.omzet : (F.prev.omzet ? F.total.omzet - F.prev.omzet : null), delta: hasBudget && budYear.months ? `${Fmt.eurS(F.total.omzet - budYear.omzet)} t.o.v. jaarbudget` : (F.prev.omzet ? `${Fmt.pctS((F.total.omzet - F.prev.omzet) / F.prev.omzet * 100)} t.o.v. ${+year - 1}` : 'geen vergelijking'), sub: `realisatie ${F.realized.length} maanden + prognose` }));
    tiles.appendChild(tile(`Prognose resultaat ${year}`, Fmt.eurK(F.total.netto), { deltaRaw: hasBudget && budYear.months ? F.total.netto - budYear.netto : (F.prev.netto ? F.total.netto - F.prev.netto : null), delta: hasBudget && budYear.months ? `${Fmt.eurS(F.total.netto - budYear.netto)} t.o.v. jaarbudget` : (F.prev.netto ? `${Fmt.eurS(F.total.netto - F.prev.netto)} t.o.v. ${+year - 1}` : ''), sub: `marge ${Fmt.pct(F.total.nettoPct)}` }));
    panel.appendChild(tiles);
    if (!hasBudget) panel.appendChild(h('div', { class: 'notice' }, h('span', {}, h('strong', { text: 'Geen budget gevonden in Exact Online.' }), ' Budgetten worden in Exact zelf vastgelegd (Financieel → Budgetten); zodra ze er zijn, verschijnen ze hier automatisch. De prognose werkt ook zonder budget.')));
    else if (M.budgetScenarios.length > 1) panel.appendChild(h('div', { class: 'notice' }, h('span', {}, h('strong', { text: `Budgetscenario ${M.budgetScenarios[0]}` }), ` wordt getoond; de administratie bevat ook ${M.budgetScenarios.slice(1).join(', ')}.`)));

    const grid = h('div', { class: 'grid2' });
    const B = buckets(fy);
    const partialIdx = M.partialMonth ? B.findIndex(b => b.months.includes(M.partialMonth)) : -1;
    grid.appendChild(chartCard(`Omzet ${year}: realisatie, budget en prognose`, 'Gerealiseerde omzet per periode, het budget uit Exact als stippellijn en de prognose voor de resterende maanden (lichter).', el => {
      const real = B.map(b => b.months.some(m => M.hasData(m)) ? sumBy(b.months, m => M.hasData(m) ? M.plByMonth[m].omzet : 0) : null);
      const prog = B.map(b => b.months.every(m => M.hasData(m) && m < (M.partialMonth || '9999')) ? null : sumBy(b.months, m => { const r = F.rows.find(x => x.month === m); return r ? r.pl.omzet : 0; }));
      const series = [{ name: 'Realisatie', color: COLORS.omzet, kind: 'bar', stack: 'r', values: real.map((v, i) => (prog[i] != null && real[i] != null && B[i].months.includes(M.partialMonth)) ? null : v) },
        { name: 'Prognose', color: COLORS.omzet, opacity: 0.38, kind: 'bar', stack: 'r', values: prog }];
      if (hasBudget) series.push({ name: 'Budget', color: COLORS.budget, kind: 'line', dash: true, values: B.map(b => b.months.some(m => M.budgetByMonth[m]) ? sumBy(b.months, m => M.budgetByMonth[m] ? M.budgetByMonth[m].omzet : 0) : null) });
      const r = Charts.xyChart(el, { categories: B.map(b => b.label), series, yFormat: Fmt.axis, valueFormat: Fmt.eur, partialIndex: partialIdx, aria: 'Omzet realisatie, budget en prognose' });
      return { table: r.table, legend: Charts.legend(series) };
    }));
    // cumulatief
    grid.appendChild(chartCard(`Cumulatief ${year}`, 'Cumulatieve omzet: realisatie, prognose (stippellijn) en budget.', el => {
      let cr = 0, cp = 0, cb = 0;
      const realC = [], progC = [], budC = [];
      for (const b of B) {
        const isReal = b.months.every(m => M.hasData(m) && m < (M.partialMonth || '9999'));
        const val = sumBy(b.months, m => { const r = F.rows.find(x => x.month === m); return r ? r.pl.omzet : 0; });
        cp += val; if (isReal) { cr = cp; realC.push(cr); progC.push(null); } else { realC.push(realC.length && realC[realC.length - 1] != null && progC.every(v => v == null) ? null : null); progC.push(cp); }
        cb += sumBy(b.months, m => M.budgetByMonth[m] ? M.budgetByMonth[m].omzet : 0); budC.push(hasBudget ? cb : null);
      }
      // laat de prognoselijn beginnen bij het laatste realisatiepunt
      const lastRealIdx = realC.map((v, i) => v != null ? i : -1).filter(i => i >= 0).pop();
      if (lastRealIdx != null && lastRealIdx >= 0) progC[lastRealIdx] = realC[lastRealIdx];
      const series = [{ name: 'Realisatie cumulatief', color: COLORS.omzet, kind: 'line', values: realC }, { name: 'Prognose cumulatief', color: COLORS.omzet, kind: 'line', dash: true, values: progC }];
      if (hasBudget) series.push({ name: 'Budget cumulatief', color: COLORS.budget, kind: 'line', dash: true, values: budC });
      const r = Charts.xyChart(el, { categories: B.map(b => b.label), series, yFormat: Fmt.axis, valueFormat: Fmt.eur, labelEnds: true, aria: 'Cumulatieve omzet' });
      return { table: r.table, legend: Charts.legend(series) };
    }));
    panel.appendChild(grid);

    // afwijkingsanalyse
    const { card: c1, body: b1 } = card('Afwijkingsanalyse en jaarprognose', hasBudget ? `Realisatie tegenover budget over de maanden met budget in de gekozen periode (${budMsInPeriod.length ? rangeLabel(budMsInPeriod[0], budMsInPeriod[budMsInPeriod.length - 1]) : 'geen'}), plus jaarbudget, prognose ${year} en realisatie ${+year - 1}.` : `Prognose ${year} per categorie tegenover de realisatie van ${+year - 1}.`, { wide: true });
    const realP = M.sumPL(budMsInPeriod.length ? budMsInPeriod : ms), budP = M.sumBudget(budMsInPeriod);
    const lines = [['Omzet', 'omzet', 1], ['Kostprijs van de omzet', 'kostprijs', -1], ['Brutomarge', 'brutomarge', 1, 'total'], ['Personeelskosten', 'personeel', -1], ['Overige bedrijfskosten', 'overig', -1], ['EBITDA', 'ebitda', 1, 'total'], ['Afschrijvingen', 'afschrijving', -1], ['Financiële baten en lasten', 'financieel', -1], ['Nettoresultaat', 'netto', 1, 'total']];
    const rows = lines.map(([label, key, sign, flag]) => {
      const cells = [label];
      if (hasBudget) { const v = realP[key], bv = budP[key]; const good = sign > 0 ? v - bv : bv - v; cells.push(Fmt.eur(v), Fmt.eur(bv), { text: Fmt.eurS(v - bv), cls: good > 0 ? 'pos' : good < 0 ? 'negv' : 'muted' }, { text: bv ? Fmt.pctS((v - bv) / Math.abs(bv) * 100) : '–', cls: good > 0 ? 'pos' : good < 0 ? 'negv' : 'muted' }); }
      cells.push(hasBudget ? Fmt.eur(budYear[key]) : null, Fmt.eur(F.total[key]));
      if (hasBudget) { const good = sign > 0 ? F.total[key] - budYear[key] : budYear[key] - F.total[key]; cells.push({ text: Fmt.eurS(F.total[key] - budYear[key]), cls: good > 0 ? 'pos' : good < 0 ? 'negv' : 'muted' }); }
      cells.push(F.prev.months ? Fmt.eur(F.prev[key]) : '–');
      return { cells: cells.filter(x => x !== null), cls: flag === 'total' ? 'total' : '' };
    });
    b1.appendChild(h('div', { class: 'hscroll' }, tableEl(['', ...(hasBudget ? ['Realisatie', 'Budget', 'Δ', 'Δ %', `Budget ${year}`] : []), `Prognose ${year}`, ...(hasBudget ? ['Δ jaarbudget'] : []), `Realisatie ${+year - 1}`], rows)));
    if (hasBudget) {
      const det = h('details', { class: 'more' }, h('summary', { text: 'Afwijking per grootboekrekening (periode met budget)' }));
      const codes = [...new Set([...Object.keys(realP.byAccount), ...Object.keys(budP.byAccount)])].filter(c => M.gl[c]).sort((a, b) => Math.abs((realP.byAccount[b] || 0) - (budP.byAccount[b] || 0)) - Math.abs((realP.byAccount[a] || 0) - (budP.byAccount[a] || 0)));
      det.appendChild(h('div', { class: 'hscroll' }, tableEl(['Grootboekrekening', 'Realisatie', 'Budget', 'Δ', 'Δ %'], codes.map(code => {
        const a = M.gl[code]; const isRev = M.CAT_OF_TYPE(a.type) === 'omzet'; const s = isRev ? -1 : 1;
        const v = (realP.byAccount[code] || 0) * s, bv = (budP.byAccount[code] || 0) * s; const good = isRev ? v - bv : bv - v;
        return { cells: [`${code} ${a.description}`, Fmt.eur(v), Fmt.eur(bv), { text: Fmt.eurS(v - bv), cls: good > 0 ? 'pos' : good < 0 ? 'negv' : 'muted' }, { text: bv ? Fmt.pctS((v - bv) / Math.abs(bv) * 100) : '–', cls: good > 0 ? 'pos' : good < 0 ? 'negv' : 'muted' }] };
      }), { scroll: true })));
      b1.appendChild(det);
    }
    b1.appendChild(h('p', { class: 'cap', text: `Prognosemethode: gerealiseerde maanden + de lopende maand geëxtrapoleerd naar een volle maand + voor de resterende maanden dezelfde maand van vorig jaar maal de groeifactor van het lopende jaar per kostensoort${F.growth.omzet ? ` (omzet ×${nf2.format(F.growth.omzet)})` : ''}. Indicatief; geen rekening met bekende eenmalige posten.` }));
    panel.appendChild(c1);

    // what-if
    const { card: c2, body: b2 } = card('Scenario’s (what-if)', `Pas de aannames voor de resterende maanden van ${year} aan; de prognose hierboven rekent direct mee.`, { wide: true });
    const wi = h('div', { class: 'whatif' });
    const sliders = [['omzet', 'Omzetontwikkeling resterende maanden', -30, 30, 1, v => Fmt.pctS(v, 0)], ['marge', 'Brutomarge-aanpassing', -10, 10, 0.5, v => Fmt.pp(v)], ['personeel', 'Personeelskosten', -20, 20, 1, v => Fmt.pctS(v, 0)], ['overig', 'Overige bedrijfskosten', -20, 20, 1, v => Fmt.pctS(v, 0)]];
    for (const [key, label, min, max, step, fmt] of sliders) {
      const val = h('b', { text: fmt(state.whatif[key]) });
      const input = h('input', { type: 'range', id: 'wi-' + key, min, max, step, value: state.whatif[key], 'aria-label': label });
      input.addEventListener('input', () => { state.whatif[key] = +input.value; val.textContent = fmt(+input.value); updateScenario(); });
      input.addEventListener('change', () => render());
      wi.appendChild(h('div', { class: 'slider' }, h('div', { class: 'row' }, h('span', { text: label }), val), input));
    }
    b2.appendChild(wi);
    const scen = h('div', { class: 'scen', id: 'scen' });
    b2.appendChild(scen);
    b2.appendChild(h('div', { style: 'margin-top:10px' }, h('button', { class: 'linkbtn', text: 'Terug naar basis', onclick: () => { state.whatif = { omzet: 0, marge: 0, personeel: 0, overig: 0 }; render(); } })));
    function updateScenario() {
      const Fb = M.forecast(+year, {}), Fs = M.forecast(+year, state.whatif);
      scen.textContent = '';
      const box = (lab, v, sub) => h('div', { class: 'box' }, h('div', { class: 'lab', text: lab }), h('div', { class: 'val', text: v }), h('div', { class: 'sub', text: sub }));
      scen.appendChild(box(`Omzet ${year} (scenario)`, Fmt.eurK(Fs.total.omzet), `basis ${Fmt.eurK(Fb.total.omzet)} · ${Fmt.eurS(Fs.total.omzet - Fb.total.omzet)}`));
      scen.appendChild(box('Brutomarge', Fmt.eurK(Fs.total.brutomarge), `${Fmt.pct(Fs.total.margePct)} · basis ${Fmt.pct(Fb.total.margePct)}`));
      scen.appendChild(box('EBITDA', Fmt.eurK(Fs.total.ebitda), `basis ${Fmt.eurK(Fb.total.ebitda)} · ${Fmt.eurS(Fs.total.ebitda - Fb.total.ebitda)}`));
      scen.appendChild(box('Nettoresultaat', Fmt.eurK(Fs.total.netto), `basis ${Fmt.eurK(Fb.total.netto)}${hasBudget && budYear.months ? ' · budget ' + Fmt.eurK(budYear.netto) : ''}`));
    }
    updateScenario();
    panel.appendChild(c2);
  }

  function renderFoot() {
    const M = state.model;
    const bron = state.source === 'live' ? 'live via Exact Online AI Connect (de analyse-database kan tot 24 uur achterlopen)' : IS_FIXTURE ? 'demo op fictieve gegevens in de responsevorm van Exact Online AI Connect' : `momentopname uit Exact Online van ${M ? dateLong(M.stand) : ''}`;
    return h('div', { class: 'foot' }, h('span', { text: `${CONFIG.maker ? CONFIG.maker + ' · ' : ''}${TITLE} · ${bron}` }),
      h('span', { text: `Classificatie op rekeningtype (GLAccount.Type), niet op grootboeknummer · ${M ? M.months.length + ' maanden geladen' : ''}` }));
  }

  /* ================= LIVE via mcp-capability ================= */
  const LIVE_ERR = {
    needs_reauth: { title: 'Exact Online AI Connect moet opnieuw verbonden worden.', text: 'Verbind de connector opnieuw via Instellingen → Connectoren in claude.ai en probeer het daarna nog eens.' },
    server_not_connected: { title: 'Connector niet gevonden.', text: 'Voeg Exact Online AI Connect toe via Instellingen → Connectoren in claude.ai.' },
    selection_required: { title: 'Kies een connector.', text: 'Er zijn meerdere connectoren met deze naam; kies in claude.ai welke deze pagina mag gebruiken.' },
    not_in_manifest: { title: 'Geen toestemming voor de connector.', text: 'Deze weergave mag Exact Online AI Connect niet gebruiken. Sta de connector toe voor dit artifact.' },
    blocked_by_policy: { title: 'Geblokkeerd door organisatiebeleid.', text: 'Het beleid van de organisatie staat deze aanroep niet toe.' },
    approval_required: { title: 'Goedkeuring vereist.', text: 'Deze aanroep vraagt per keer goedkeuring; dat wordt in artifacts nog niet ondersteund.' },
    server_unavailable: { title: 'Exact Online AI Connect is tijdelijk niet bereikbaar.', text: 'Probeer het over een ogenblik opnieuw.' },
    tool_error: { title: 'Exact Online AI Connect gaf een fout terug.', text: '' },
  };
  function errInfo(e) {
    const code = (e && e.code) || 'upstream_error';
    const base = LIVE_ERR[code] || { title: 'Ophalen mislukt.', text: (e && e.message) || '' };
    const info = Object.assign({}, base);
    if (code === 'tool_error') info.text = (e.message || '').slice(0, 300);
    return info;
  }
  async function callTool(tool, input, retry = true) {
    try {
      const res = await state.mcp.callTool(SERVER, tool, input, { cache: false });
      let payload = res.payload;
      if (payload === undefined && res.content && res.content[0] && res.content[0].type === 'text') { try { payload = JSON.parse(res.content[0].text); } catch (e) { payload = res.content[0].text; } }
      if (typeof payload === 'string') { try { payload = JSON.parse(payload); } catch (e) { throw Object.assign(new Error('Onverwacht antwoord: ' + payload.slice(0, 200)), { code: 'tool_error' }); } }
      if (payload && payload.success === false) throw Object.assign(new Error(payload.error || payload.message || 'mislukt'), { code: 'tool_error', payload });
      return payload;
    } catch (e) {
      if (retry && e && e.retryable) { await new Promise(r => setTimeout(r, Math.min(60000, (e.retryAfterMs || 1500) + Math.random() * 800))); return callTool(tool, input, false); }
      throw e;
    }
  }
  const ROW_LIMIT = 10000;
  function analyzeQuery(kind, years) {
    const join = { table: 'Financial/GLAccounts', type: 'INNER', on: { leftColumn: 'GLAccountCode', rightColumn: 'Code' } };
    const yearsF = { column: 't0.FinancialYear', operator: 'IN', values: years };
    const noClose = { column: 't0.Type', operator: '!=', value: 310 };
    const monthG = [{ column: 'Date', grain: 'month', alias: 'Maand' }];
    switch (kind) {
      case 'glMatrix': return { table: 'Financial/TransactionLines', joins: [Object.assign({}, join, { select: ['Code', 'Description', 'Type', 'BalanceType'] })], filters: [yearsF, noClose], dateGroupBy: monthG, aggregations: [{ function: 'SUM', column: 'AmountDC', alias: 'Mutatie' }], groupBy: ['t1.Code', 't1.Description', 't1.Type', 't1.BalanceType'], limit: 10000 };
      case 'closing310': return { table: 'Financial/TransactionLines', joins: [Object.assign({}, join, { select: ['Code', 'Description', 'Type', 'BalanceType'] })], filters: [yearsF, { column: 't0.Type', operator: '=', value: 310 }], dateGroupBy: monthG, aggregations: [{ function: 'SUM', column: 'AmountDC', alias: 'Mutatie' }], groupBy: ['t1.Code', 't1.Description', 't1.Type', 't1.BalanceType'], limit: 10000 };
      case 'glOpening': return { table: 'Financial/TransactionLines', joins: [Object.assign({}, join, { select: ['Code', 'Description', 'Type', 'BalanceType'] })], filters: [{ column: 't0.FinancialYear', operator: '<', value: years[0] }], aggregations: [{ function: 'SUM', column: 'AmountDC', alias: 'Beginstand' }], groupBy: ['t1.Code', 't1.Description', 't1.Type', 't1.BalanceType'], limit: 10000 };
      case 'revenueByCustomer': return { table: 'Financial/TransactionLines', joins: [join], filters: [{ column: 't1.BalanceType', operator: '=', value: 'W' }, { column: 't1.Type', operator: '=', value: 110 }, noClose, yearsF], dateGroupBy: monthG, aggregations: [{ function: 'SUM', column: 'AmountDC', alias: 'Omzet', sign: -1 }], groupBy: ['Account', 'AccountCode', 'AccountName'], limit: 10000 };
      case 'itemMargin': return { table: 'Financial/TransactionLines', joins: [join, { table: 'Logistics/Items', type: 'LEFT', on: { leftColumn: 'Item', rightColumn: 'ID' }, select: ['ItemGroupCode', 'ItemGroupDescription'] }], filters: [{ column: 't1.BalanceType', operator: '=', value: 'W' }, { column: 't1.Type', operator: 'IN', values: [110, 111] }, noClose, yearsF], dateGroupBy: monthG,
        aggregations: [{ function: 'SUM', column: 'AmountDC', alias: 'Omzet', sign: -1, where: [{ column: 't1.Type', operator: '=', value: 110 }] }, { function: 'SUM', column: 'AmountDC', alias: 'Kostprijs', where: [{ column: 't1.Type', operator: '=', value: 111 }] }, { function: 'SUM', column: 'Quantity', alias: 'Aantal', sign: -1, where: [{ column: 't1.Type', operator: '=', value: 110 }] }],
        groupBy: ['ItemCode', 'ItemDescription', 't2.ItemGroupCode', 't2.ItemGroupDescription'], limit: 10000 };
      case 'costCenterPL': return { table: 'Financial/TransactionLines', joins: [Object.assign({}, join, { select: ['Type'] })], filters: [{ column: 't1.BalanceType', operator: '=', value: 'W' }, noClose, yearsF], dateGroupBy: monthG, aggregations: [{ function: 'SUM', column: 'AmountDC', alias: 'Mutatie' }], groupBy: ['CostCenter', 'CostCenterDescription', 'CostUnit', 'CostUnitDescription', 't1.Type'], limit: 10000 };
    }
  }
  async function readAll(division, params) {
    const pages = [];
    let resp = await callTool('read_operation', Object.assign({ division, ignore_context: true }, params));
    pages.push(resp);
    let n = 0;
    while (resp && resp.next_page && resp.next_page.page_token && n < 25) {
      resp = await callTool('read_operation', { division, service: params.service, entity: params.entity, page_token: resp.next_page.page_token });
      pages.push(resp); n++;
    }
    return pages;
  }
  async function initMcp() {
    if (CONFIG.standalone || !window.claude || typeof window.claude.use !== 'function') { state.mcpChecked = true; renderBrand(); return; }
    try { state.mcp = await window.claude.use('mcp'); } catch (e) { state.mcp = null; }
    state.mcpChecked = true; renderBrand();
    if (state.mcp && (CONFIG.autoLive || location.hash === '#live')) goLive();
  }
  async function goLive() {
    if (!state.mcp) return;
    state.source = 'live'; state.error = null; state.loading = true; state.loadStep = 'administraties ophalen'; state.loadPct = 5; render();
    try {
      const adm = Adapters.administrations(await callTool('list_administrations', {}));
      if (!adm.length) throw Object.assign(new Error('Geen administraties gevonden.'), { code: 'tool_error' });
      state.divisions = adm.filter(a => a.active);
      const pref = CONFIG.defaultDivision ? adm.find(a => a.code === +CONFIG.defaultDivision) : null;
      const cur = pref || adm.find(a => a.isCurrent) || adm.find(a => a.analytics) || adm[0];
      await loadLive(cur.code);
    } catch (e) {
      state.loading = false; state.error = errInfo(e); state.error.actions = [{ label: 'Opnieuw proberen', run: goLive }, { label: 'Terug naar demo', run: goDemo }]; render();
    }
  }
  async function loadLive(division, force) {
    const adm = state.divisions.find(d => d.code === division);
    state.division = division; state.divisionName = adm ? adm.name : String(division);
    state.loading = true; state.error = null; state.partialErrors = {}; state.loadPct = 10; state.loadStep = 'grootboek, klanten en artikelen'; render();
    const today = new Date(); const stand = today.toISOString().slice(0, 10);
    const Y = today.getFullYear(); const years = [Y - 2, Y - 1, Y];
    const step = (name, pct) => { state.loadStep = name; state.loadPct = pct; const s = $('#loadstep'), b = $('#loadbar'); if (s) s.textContent = name; if (b) b.style.width = pct + '%'; };
    const run = (kind, ys) => callTool('analyze_data', { division, ignore_context: true, query: analyzeQuery(kind, ys) });
    const full = r => ((r && r.results && r.results.rows) || []).length >= ROW_LIMIT;
    const tooBig = () => Object.assign(new Error('Het antwoord bereikt de limiet van 10.000 rijen en is niet compleet.'), { code: 'tool_error' });
    // de analyse kapt stil af op de rijlimiet: bij een vol antwoord per boekjaar opnieuw ophalen, nooit een half antwoord tonen
    const q = async kind => {
      const r = await run(kind, years);
      if (!full(r)) return r;
      if (kind === 'glOpening') throw tooBig();
      const per = await Promise.all(years.map(y => run(kind, [y])));
      if (per.some(full)) throw tooBig();
      return per;
    };
    const jobs = {
      glMatrix: q('glMatrix'), closing310: q('closing310'), glOpening: q('glOpening'), revenueByCustomer: q('revenueByCustomer'), itemMargin: q('itemMargin'), costCenterPL: q('costCenterPL'),
      budgets: readAll(division, { service: 'Budget', entity: 'Budgets', select: 'GLAccountCode,GLAccountDescription,ReportingYear,ReportingPeriod,AmountDC,BudgetScenarioCode,BudgetScenarioDescription,Costcenter,Costunit,ItemCode', filters: { ReportingYear: years } }),
      receivables: readAll(division, { service: 'Bulk', entity: 'Cashflow/Receivables', select: 'Account,AccountCode,AccountName,AmountDC,InvoiceDate,DueDate,InvoiceNumber,Status,Description', filters: { Status: [20, 30, 40] } }),
      payables: readAll(division, { service: 'Bulk', entity: 'Cashflow/Payments', select: 'Account,AccountCode,AccountName,AmountDC,InvoiceDate,DueDate,InvoiceNumber,Status,Description', filters: { Status: [20, 30, 40] } }),
    };
    const keys = Object.keys(jobs); let done = 0;
    for (const k of keys) jobs[k].then(() => { done++; step(`${done} van ${keys.length} datasets binnen`, 10 + done / keys.length * 85); }, () => { done++; });
    const settled = await Promise.allSettled(keys.map(k => jobs[k]));
    const res = {}; settled.forEach((s, i) => { res[keys[i]] = s; });
    try {
      if (res.glMatrix.status === 'rejected') throw res.glMatrix.reason;
      const soft = (k, adapter, label) => { if (res[k].status === 'fulfilled') { try { return adapter(res[k].value); } catch (e) { state.partialErrors[k] = { title: `${label} niet verwerkt.`, text: e.message }; return []; } } const info = errInfo(res[k].reason); state.partialErrors[k] = { title: `${label} niet opgehaald: ${info.title}`, text: info.text }; return []; };
      const raw = {
        glMatrix: Adapters.glMatrix(res.glMatrix.value),
        closing310: soft('closing310', Adapters.glMatrix, 'Jaarafsluiting'), glOpening: soft('glOpening', Adapters.glMatrix, 'Beginstand'),
        revenueByCustomer: soft('revenueByCustomer', Adapters.revenueByCustomer, 'Omzet per klant'), itemMargin: soft('itemMargin', Adapters.itemMargin, 'Artikelmarge'), costCenterPL: soft('costCenterPL', Adapters.costCenterPL, 'Kostenplaatsen'),
        budgets: soft('budgets', Adapters.budgets, 'Budgetten'), receivables: soft('receivables', r => Adapters.openItems(r, -1), 'Openstaande debiteuren'), payables: soft('payables', r => Adapters.openItems(r, 1), 'Openstaande crediteuren'),
      };
      state.raw = raw; state.model = Model.build(raw, { stand }); state.liveStamp = new Date();
      applyPreset(state.preset === 'custom' ? 'ytd' : state.preset);
      state.loading = false; render();
    } catch (e) {
      state.loading = false; state.model = null; state.error = errInfo(e); state.error.actions = [{ label: 'Opnieuw proberen', run: () => loadLive(division, true) }, { label: 'Terug naar demo', run: goDemo }]; render();
    }
  }
  function goDemo() { state.source = 'demo'; state.error = null; state.loading = false; state.partialErrors = {}; loadDemo(); render(); }

  /* ================= opstarten ================= */
  function initTheme() {
    let pref = null; try { pref = localStorage.getItem('cockpit-theme'); } catch (e) { }
    if (pref === 'light' || pref === 'dark') document.documentElement.setAttribute('data-theme', pref);
    const btn = $('#themebtn');
    const label = () => { const t = document.documentElement.getAttribute('data-theme'); btn.textContent = t === 'dark' ? 'Thema: donker' : t === 'light' ? 'Thema: licht' : 'Thema: systeem'; };
    label();
    btn.addEventListener('click', () => {
      const t = document.documentElement.getAttribute('data-theme'); const next = !t ? 'light' : t === 'light' ? 'dark' : null;
      if (next) document.documentElement.setAttribute('data-theme', next); else document.documentElement.removeAttribute('data-theme');
      try { if (next) localStorage.setItem('cockpit-theme', next); else localStorage.removeItem('cockpit-theme'); } catch (e) { }
      label();
    });
  }
  function init() {
    initTheme();
    const seg = $('#srcseg');
    if (seg) seg.querySelectorAll('button').forEach(b => b.addEventListener('click', () => { if (b.dataset.src === 'live') goLive(); else goDemo(); }));
    $('#drawer .bg').addEventListener('click', closeDrawer);
    document.addEventListener('keydown', e => { if (e.key === 'Escape') closeDrawer(); });
    const hash = (location.hash || '').replace('#', '');
    if (TABS.some(t => t[0] === hash)) state.tab = hash;
    try { loadDemo(); } catch (e) { state.error = { title: 'Demo-data kon niet geladen worden.', text: e.message }; }
    render();
    let rw = window.innerWidth;
    window.addEventListener('resize', () => { clearTimeout(window.__rr); window.__rr = setTimeout(() => { if (Math.abs(window.innerWidth - rw) > 40) { rw = window.innerWidth; render(); } }, 200); });
    initMcp();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
