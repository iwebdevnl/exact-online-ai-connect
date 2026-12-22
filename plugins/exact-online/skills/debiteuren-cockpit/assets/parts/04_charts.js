
/* ===================== grafieken (eigen SVG) ===================== */
const NS = 'http://www.w3.org/2000/svg';
function svg(tag, attrs){ const e = document.createElementNS(NS, tag); if (attrs) for (const k in attrs) e.setAttribute(k, attrs[k]); return e; }
function niceTicks(max, n){ n = n || 4; if (!(max > 0)) return [0, 1]; const raw = max / n; const mag = Math.pow(10, Math.floor(Math.log10(raw))); const norm = raw / mag; const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag; const t = []; for (let v = 0; v <= max + step * 0.001; v += step) t.push(+v.toFixed(6)); if (t[t.length - 1] < max) t.push(t[t.length - 1] + step); return t; }
function cssVar(name){ return `var(${name})`; }
function legend(items){ const l = el('div', 'lg'); items.forEach(it => { const s = el('span'); const i = el('i', it.cls || ''); if (it.color) i.style.background = it.color; if (it.line) i.classList.add('ln'); if (it.hollow) i.classList.add('hollow'); if (it.hatch) { i.style.background = 'repeating-linear-gradient(45deg, var(--ink-3) 0 2px, var(--card) 2px 5px)'; } s.appendChild(i); s.appendChild(document.createTextNode(' ' + it.label)); if (it.value != null){ const b = el('b', null, it.value); s.appendChild(document.createTextNode(' ')); s.appendChild(b); } l.appendChild(s); }); return l; }

function sparkline(values){
  if (!values || values.length < 2) return null;
  const w = 84, h = 28, pad = 3; const s = svg('svg', {viewBox:`0 0 ${w} ${h}`, 'aria-hidden':'true'});
  const max = Math.max(...values), min = Math.min(...values); const rng = (max - min) || 1;
  const pts = values.map((v, i) => [pad + i * (w - 2 * pad) / (values.length - 1), h - pad - (v - min) / rng * (h - 2 * pad)]);
  const path = svg('path', {d: pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' '), fill:'none', stroke:'var(--s1)', 'stroke-width':'2', 'stroke-linejoin':'round'});
  s.appendChild(path); const last = pts[pts.length - 1]; s.appendChild(svg('circle', {cx:last[0], cy:last[1], r:3, fill:'var(--s1)', stroke:'var(--card)', 'stroke-width':'1.5'}));
  return s;
}

/* ---------- 1. ouderdomsanalyse ---------- */
function cardAging(adm){
  const c = el('div', 'card'); c.id = 'aging-' + adm.division;
  c.appendChild(html('h3', null, `Ouderdomsanalyse op vervaldatum <span class="right">${adm.kpi.open_count} open facturen</span>`));
  c.appendChild(html('p', 'sub', 'Klik op een groep om de werklijst te filteren. Ouderdom is het aantal dagen na de vervaldatum; niet vervallen is nog binnen de betaaltermijn.'));
  const bar = el('div', 'aging-bar'); bar.setAttribute('role', 'img'); bar.setAttribute('aria-label', 'Verdeling openstaand saldo over ouderdomsgroepen');
  const tot = adm.aging.reduce((s, a) => s + a.amount, 0) || 1;
  const f = FILTERS[adm.division];
  adm.aging.forEach(a => { if (a.amount > 0){ const s = el('span', 'sw' + a.key); s.dataset.b = a.key; s.style.flex = `${a.amount / tot} 1 0`; s.tabIndex = 0; bindTip(s, () => `<b>${esc(a.label)}</b><br>${esc(eur(a.amount))} · ${a.count} facturen · ${esc(pct(a.pct))}`); s.addEventListener('click', () => { f.bucket = f.bucket === a.key ? null : a.key; f.due = 'all'; setFilter(adm, {}); }); bar.appendChild(s); } });
  c.appendChild(bar);
  const lg = el('div', 'aging-legend');
  adm.aging.forEach(a => { const d = html('div', null, `<span class="k"><i class="sw${a.key}"></i>${esc(a.label)}</span><b>${esc(eur(a.amount))}</b><small>${a.count} factu${a.count === 1 ? 'ur' : 'ren'} · ${esc(pct(a.pct))}</small>`); d.dataset.b = a.key; d.setAttribute('role', 'button'); d.tabIndex = 0; d.setAttribute('aria-pressed', 'false'); d.addEventListener('click', () => { f.bucket = f.bucket === a.key ? null : a.key; f.due = 'all'; setFilter(adm, {}); }); d.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' '){ e.preventDefault(); d.click(); } }); lg.appendChild(d); });
  c.appendChild(lg);
  const k = adm.kpi;
  c.appendChild(html('div', 'note', `<b>${esc(eur(k.overdue_total))}</b> is vervallen (${esc(pct(k.overdue_pct))}), gewogen ${num(k.weighted_age)} dagen over de vervaldatum. ` + (k.unmatched_total > 0 ? `Let op: er staat <b>${esc(eur(k.unmatched_total))}</b> aan ontvangsten die nog niet aan facturen zijn gekoppeld; een deel van deze vervallen posten is waarschijnlijk al betaald.` : '')));
  return c;
}

/* ---------- 2. verwachte ontvangsten per week ---------- */
function promisesByWeek(adm){
  const out = {}; const s = STATE[adm.division];
  adm.customers.forEach(c => { const cs = s.cust[c.id]; if (cs && cs.promise && cs.promise.date){ const d = pd(cs.promise.date); const mon = addDays(ASOF, -((ASOF.getDay() + 6) % 7)); const w = Math.floor(daysBetween(mon, d) / 7); (out[w] = out[w] || []).push({name:c.name, amount:+cs.promise.amount || 0, date:cs.promise.date}); } });
  return out;
}
function cardForecast(adm){
  const c = el('div', 'card'); c.id = 'forecast-' + adm.division;
  c.appendChild(html('h3', null, `Verwachte ontvangsten per week <span class="right">komende 8 weken</span>`));
  c.appendChild(html('p', 'sub', 'Per open factuur de verwachte betaaldatum: de vervaldatum plus de gebruikelijke overschrijding van de klant. Vervallen posten krijgen een inhaaldatum na opvolging. Toezeggingen die je in een dossier vastlegt, verschijnen als markering.'));
  const holder = el('div', 'chart'); c.appendChild(holder);
  drawForecast(adm, holder);
  return c;
}
function drawForecast(adm, holder){
  holder.innerHTML = '';
  const F = adm.forecast; const cats = [...F.weeks, F.later];
  const series = [
    {key:'on_time', label:'Op vervaldatum verwacht', color:'var(--s1)'},
    {key:'delayed', label:'Later dan vervaldatum (klantgedrag)', color:'var(--a1)'},
    {key:'catchup', label:'Inhaal na opvolging (vervallen)', color:'var(--a2)'},
  ];
  const prom = promisesByWeek(adm);
  const W = 640, H = 250, ml = 46, mr = 12, mt = 22, mb = 40; const iw = W - ml - mr, ih = H - mt - mb;
  const totals = cats.map(w => series.reduce((s, sr) => s + (w[sr.key] || 0), 0));
  const maxV = Math.max(...totals, F.uncertain.amount, 1); const ticks = niceTicks(maxV, 4); const yMax = ticks[ticks.length - 1];
  const s = svg('svg', {viewBox:`0 0 ${W} ${H}`, role:'img', 'aria-label':'Verwachte ontvangsten per week'});
  const y = v => mt + ih - v / yMax * ih;
  ticks.forEach(t => { s.appendChild(svg('line', {x1:ml, x2:W - mr, y1:y(t), y2:y(t), class:'grid'})); const tx = svg('text', {x:ml - 6, y:y(t) + 3.5, 'text-anchor':'end', class:'lbl'}); tx.textContent = fmtK(t); s.appendChild(tx); });
  const n = cats.length + 1; const slot = iw / n; const bw = Math.min(46, slot * 0.62);
  cats.forEach((w, i) => {
    const x = ml + slot * i + (slot - bw) / 2; let acc = 0;
    series.forEach(sr => { const v = w[sr.key] || 0; if (v <= 0) return; const r = svg('rect', {x, y:y(acc + v), width:bw, height:Math.max(0, y(acc) - y(acc + v)), fill:sr.color, stroke:'var(--card)', 'stroke-width':'1.5', rx: acc === 0 ? 0 : 0}); acc += v; s.appendChild(r); });
    if (totals[i] > 0){ const t = svg('text', {x:x + bw / 2, y:y(totals[i]) - 5, 'text-anchor':'middle', class:'lbl'}); t.textContent = fmtK(totals[i]); s.appendChild(t); }
    const lx = svg('text', {x:x + bw / 2, y:H - mb + 14, 'text-anchor':'middle'}); lx.textContent = w.label; s.appendChild(lx);
    const lx2 = svg('text', {x:x + bw / 2, y:H - mb + 26, 'text-anchor':'middle', class:'lbl'}); lx2.textContent = w.sub; s.appendChild(lx2);
    if (prom[i]){ const pv = prom[i].reduce((a, p) => a + p.amount, 0); const py = Math.max(mt + 8, y(Math.min(yMax, Math.max(totals[i], pv))) - 14); const dmd = svg('path', {d:`M${x + bw / 2} ${py - 6} l6 6 l-6 6 l-6 -6 z`, fill:'var(--s3)', stroke:'var(--card)', 'stroke-width':'1.5'}); s.appendChild(dmd); }
    const hit = svg('rect', {x:ml + slot * i, y:mt, width:slot, height:ih, class:'hit'});
    bindTip(hit, () => `<b>Week ${esc(w.label.replace('wk ', ''))} (${esc(w.sub)})</b><br>` + series.map(sr => `${esc(sr.label)}: ${esc(eur(w[sr.key] || 0))}`).join('<br>') + `<br>Totaal ${esc(eur(totals[i]))} · ${w.n} facturen` + (prom[i] ? '<br>Toegezegd: ' + prom[i].map(p => esc(p.name) + ' ' + esc(eur(p.amount))).join(', ') : ''));
    s.appendChild(hit);
  });
  // onzeker
  const ux = ml + slot * cats.length + (slot - bw) / 2;
  if (F.uncertain.amount > 0){ s.appendChild(svg('rect', {x:ux, y:y(F.uncertain.amount), width:bw, height:y(0) - y(F.uncertain.amount), class:'hatch', stroke:'var(--ink-3)', 'stroke-width':'1'})); const t = svg('text', {x:ux + bw / 2, y:y(F.uncertain.amount) - 5, 'text-anchor':'middle', class:'lbl'}); t.textContent = fmtK(F.uncertain.amount); s.appendChild(t); const hit = svg('rect', {x:ml + slot * cats.length, y:mt, width:slot, height:ih, class:'hit'}); bindTip(hit, () => `<b>Onzeker</b><br>${esc(eur(F.uncertain.amount))} · ${F.uncertain.n} facturen<br>Langer dan 60 dagen vervallen of structureel late betaler`); s.appendChild(hit); }
  const lu = svg('text', {x:ux + bw / 2, y:H - mb + 14, 'text-anchor':'middle'}); lu.textContent = 'onzeker'; s.appendChild(lu);
  const lu2 = svg('text', {x:ux + bw / 2, y:H - mb + 26, 'text-anchor':'middle', class:'lbl'}); lu2.textContent = 'geen datum'; s.appendChild(lu2);
  s.appendChild(svg('line', {x1:ml, x2:W - mr, y1:y(0), y2:y(0), class:'axis'}));
  holder.appendChild(s);
  const k = adm.kpi;
  holder.appendChild(legend([...series.map(sr => ({label:sr.label, color:sr.color})), {label:'Onzeker', hatch:true}, {label:'Toezegging (lokaal vastgelegd)', color:'var(--s3)'}]));
  holder.appendChild(html('div', 'facts', `<div><div class="lb">Binnen 7 dagen</div><div class="v">${esc(eur0(k.expected_7))}</div></div><div><div class="lb">Binnen 30 dagen</div><div class="v">${esc(eur0(k.expected_30))}</div></div><div><div class="lb">Binnen 60 dagen</div><div class="v">${esc(eur0(k.expected_60))}</div></div><div><div class="lb">Onzeker</div><div class="v">${esc(eur0(k.uncertain))}</div></div>`));
}

/* ---------- 3. DSO-verloop ---------- */
function cardDso(adm){
  const c = el('div', 'card'); c.id = 'dso-' + adm.division;
  const k = adm.kpi;
  c.appendChild(html('h3', null, `DSO per maandeinde <span class="right">nu ${num(k.dso)} dagen</span>`));
  c.appendChild(html('p', 'sub', 'Hoeveel dagen gefactureerde omzet zit er in het debiteurensaldo (countback-methode). De stippellijn rekent met de omzet uit het grootboek in plaats van de gefactureerde bedragen. Open punten zijn vertekend door een massale aflettering of te weinig factuurhistorie.'));
  const rows = adm.dso_trend;
  if (!rows.length){ c.appendChild(el('div', 'empty', 'Geen factuurhistorie beschikbaar.')); return c; }
  const W = 640, H = 240, ml = 40, mr = 14, mt = 18, mb = 34; const iw = W - ml - mr, ih = H - mt - mb;
  const vals = rows.flatMap(r => [r.dso, r.dso_rev]).filter(v => v != null);
  const ticks = niceTicks(Math.max(...vals, 10), 4); const yMax = ticks[ticks.length - 1];
  const s = svg('svg', {viewBox:`0 0 ${W} ${H}`, role:'img', 'aria-label':'DSO-verloop per maand'});
  const x = i => ml + (rows.length === 1 ? iw / 2 : i * iw / (rows.length - 1)); const y = v => mt + ih - v / yMax * ih;
  ticks.forEach(t => { s.appendChild(svg('line', {x1:ml, x2:W - mr, y1:y(t), y2:y(t), class:'grid'})); const tx = svg('text', {x:ml - 6, y:y(t) + 3.5, 'text-anchor':'end', class:'lbl'}); tx.textContent = num(t); s.appendChild(tx); });
  const path = (key, dashed, color) => { let d = ''; let prevDist = null; rows.forEach((r, i) => { if (r[key] == null) return; d += (d ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(r[key]).toFixed(1) + ' '; }); const p = svg('path', {d, fill:'none', stroke:color, 'stroke-width':'2', 'stroke-linejoin':'round', 'stroke-dasharray': dashed ? '5 4' : 'none'}); s.appendChild(p); };
  if (rows.some(r => r.dso_rev != null)) path('dso_rev', true, 'var(--a1)');
  path('dso', false, 'var(--s1)');
  rows.forEach((r, i) => {
    if (r.dso != null) s.appendChild(svg('circle', {cx:x(i), cy:y(r.dso), r:4.5, fill: r.distorted ? 'var(--card)' : 'var(--s1)', stroke:'var(--s1)', 'stroke-width':'2'}));
    const lx = svg('text', {x:x(i), y:H - mb + 16, 'text-anchor':'middle'}); lx.textContent = r.label + (r.partial ? '*' : ''); s.appendChild(lx);
    const hit = svg('rect', {x:x(i) - iw / rows.length / 2, y:mt, width:iw / rows.length, height:ih, class:'hit'});
    bindTip(hit, () => `<b>${esc(r.label)}${r.partial ? ' (lopende maand)' : ''}</b><br>DSO ${num(r.dso)} dagen${r.dso_rev != null ? ` · op omzetbasis ${num(r.dso_rev)}` : ''}<br>Saldo open facturen ${esc(eur0(r.ar))}` + (r.distorted ? `<br>Vertekend: ${r.ar_bulk > 0 ? esc(eur0(r.ar_bulk)) + ' later massaal afgeletterd' : 'korte factuurhistorie'}` : ''));
    s.appendChild(hit);
  });
  s.appendChild(svg('line', {x1:ml, x2:W - mr, y1:y(0), y2:y(0), class:'axis'}));
  const holder = el('div', 'chart'); holder.appendChild(s); c.appendChild(holder);
  c.appendChild(legend([{label:'DSO op gefactureerde bedragen', color:'var(--s1)', line:true}, {label:'DSO op omzet grootboek', color:'var(--a1)', line:true}, {label:'Vertekende maand', hollow:true}]));
  c.appendChild(html('div', 'facts', `<div><div class="lb">DSO</div><div class="v">${num(k.dso)} <small>dagen</small></div></div><div><div class="lb">Best possible</div><div class="v">${num(k.bpdso)} <small>dagen</small></div></div><div><div class="lb">Gemiddeld te laat (ADD)</div><div class="v">${num(k.add)} <small>dagen</small></div></div><div><div class="lb">Op omzetbasis</div><div class="v">${k.dso_rev == null ? '–' : num(k.dso_rev)} <small>dagen</small></div></div>`));
  if (adm.bulk_note) c.appendChild(html('div', 'note', esc(adm.bulk_note.text)));
  return c;
}

/* ---------- 4. gefactureerd tegenover ontvangen ---------- */
function cardCohort(adm){
  const c = el('div', 'card'); c.id = 'cohort-' + adm.division;
  c.appendChild(html('h3', null, 'Gefactureerd, ontvangen en nog open per maand'));
  c.appendChild(html('p', 'sub', 'Gefactureerd op factuurdatum, ontvangen op afletterdatum en wat er uit de facturen van die maand nog open staat. Gearceerd: bedragen die in een massale aflettering zijn verwerkt.'));
  let rows = adm.cohort; const first = rows.findIndex(r => r.invoiced > 0 || r.received > 0); rows = first >= 0 ? rows.slice(first) : rows;
  if (!rows.length){ c.appendChild(el('div', 'empty', 'Geen facturen in de periode.')); return c; }
  const W = 640, H = 250, ml = 46, mr = 12, mt = 18, mb = 34; const iw = W - ml - mr, ih = H - mt - mb;
  const maxV = Math.max(...rows.flatMap(r => [r.invoiced, r.received - r.received_bulk, r.still_open]), 1); const ticks = niceTicks(maxV, 4); const yMax = ticks[ticks.length - 1];
  const s = svg('svg', {viewBox:`0 0 ${W} ${H}`, role:'img', 'aria-label':'Gefactureerd tegenover ontvangen per maand'});
  const y = v => mt + ih - v / yMax * ih; const slot = iw / rows.length; const gw = Math.min(54, slot * 0.72); const bw = gw / 3;
  ticks.forEach(t => { s.appendChild(svg('line', {x1:ml, x2:W - mr, y1:y(t), y2:y(t), class:'grid'})); const tx = svg('text', {x:ml - 6, y:y(t) + 3.5, 'text-anchor':'end', class:'lbl'}); tx.textContent = fmtK(t); s.appendChild(tx); });
  rows.forEach((r, i) => {
    const x0 = ml + slot * i + (slot - gw) / 2;
    const bars = [[r.invoiced, 'var(--s1)'], [r.received, 'var(--s3)'], [r.still_open, 'var(--a1)']];
    bars.forEach(([v, col], j) => { if (v > 0){ const vv = Math.min(v, yMax); const rect = svg('rect', {x:x0 + j * bw, y:y(vv), width:bw - 1.5, height:y(0) - y(vv), fill:col, rx:2}); s.appendChild(rect); if (v > yMax){ s.appendChild(svg('rect', {x:x0 + j * bw - 1, y:mt + 6, width:bw + 0.5, height:4, fill:'var(--card)'})); const t = svg('text', {x:x0 + j * bw + bw / 2, y:mt - 4, 'text-anchor':'middle', class:'lbl'}); t.textContent = fmtK(v); s.appendChild(t); } } });
    if (r.received_bulk > 0){ const vb = Math.min(r.received_bulk, yMax); s.appendChild(svg('rect', {x:x0 + bw, y:y(vb), width:bw - 1.5, height:y(0) - y(vb), class:'hatch', rx:2})); }
    const lx = svg('text', {x:x0 + gw / 2, y:H - mb + 16, 'text-anchor':'middle'}); lx.textContent = r.label; s.appendChild(lx);
    const hit = svg('rect', {x:ml + slot * i, y:mt, width:slot, height:ih, class:'hit'});
    bindTip(hit, () => `<b>${esc(r.label)}</b><br>Gefactureerd ${esc(eur(r.invoiced))} (${r.n_invoices} facturen)<br>Ontvangen ${esc(eur(r.received))}${r.received_bulk > 0 ? ` (waarvan ${esc(eur0(r.received_bulk))} massaal afgeletterd)` : ''}<br>Nog open uit deze maand ${esc(eur(r.still_open))}` + (r.revenue_gl ? `<br>Omzet grootboek ${esc(eur0(r.revenue_gl))}` : ''));
    s.appendChild(hit);
  });
  s.appendChild(svg('line', {x1:ml, x2:W - mr, y1:y(0), y2:y(0), class:'axis'}));
  const holder = el('div', 'chart'); holder.appendChild(s); c.appendChild(holder);
  c.appendChild(legend([{label:'Gefactureerd', color:'var(--s1)'}, {label:'Ontvangen (afgeletterd)', color:'var(--s3)'}, {label:'Nog open uit die maand', color:'var(--a1)'}, {label:'Massaal afgeletterd', hatch:true}]));
  const k = adm.kpi;
  c.appendChild(html('div', 'facts', `<div><div class="lb">Gefactureerd dit jaar</div><div class="v">${esc(eur0(k.sales_ytd))}</div></div><div><div class="lb">Nog open</div><div class="v">${esc(eur0(k.open_total))}</div></div><div><div class="lb">CEI</div><div class="v">${k.cei == null ? '–' : num(k.cei, 1) + '%'}</div></div>`));
  return c;
}

/* ---------- 5. concentratie ---------- */
function cardConcentration(adm){
  const c = el('div', 'card'); c.id = 'conc-' + adm.division;
  const C = adm.concentration, k = adm.kpi;
  c.appendChild(html('h3', null, `Concentratie openstaand saldo <span class="right">top 5 is ${esc(pct(k.top5_share))}</span>`));
  c.appendChild(html('p', 'sub', 'De grootste debiteuren met hun aandeel in het openstaande saldo en het opgetelde aandeel. Klik op een balk voor het dossier.'));
  const rows = C.top; if (!rows.length){ c.appendChild(el('div', 'empty', 'Geen openstaande posten.')); return c; }
  const W = 640, rowH = 22, ml = 190, mr = 70, mt = 6; const H = mt + rows.length * rowH + (C.other > 0 ? rowH : 0) + 8; const iw = W - ml - mr;
  const maxV = Math.max(...rows.map(r => r.open), C.other || 0);
  const s = svg('svg', {viewBox:`0 0 ${W} ${H}`, role:'img', 'aria-label':'Concentratie per debiteur'});
  const draw = (label, v, share, cum, i, id) => {
    const yy = mt + i * rowH; const w = v / maxV * iw;
    const t = svg('text', {x:ml - 8, y:yy + rowH / 2 + 4, 'text-anchor':'end'}); t.textContent = label.length > 30 ? label.slice(0, 29) + '…' : label; s.appendChild(t);
    const r = svg('rect', {x:ml, y:yy + 4, width:Math.max(2, w), height:rowH - 8, fill: id ? 'var(--s1)' : 'var(--na)', rx:3}); s.appendChild(r);
    const v1 = svg('text', {x:ml + w + 6, y:yy + rowH / 2 + 4, class:'lbl'}); v1.textContent = `${pct(share)}${cum != null ? ' · ' + pct(cum) + ' cum.' : ''}`; s.appendChild(v1);
    const hit = svg('rect', {x:0, y:yy, width:W, height:rowH, class:'hit'}); if (id){ hit.style.cursor = 'pointer'; hit.addEventListener('click', () => openDossier(adm, id)); }
    bindTip(hit, () => `<b>${esc(label)}</b><br>${esc(eur(v))} · ${esc(pct(share))} van het saldo${cum != null ? `<br>Opgeteld met groteren: ${esc(pct(cum))}` : ''}`); s.appendChild(hit);
  };
  rows.forEach((r, i) => draw(r.name, r.open, r.share, r.cum_share, i, r.id));
  if (C.other > 0) draw(`Overige debiteuren (${adm.kpi.debtor_count - rows.length})`, C.other, C.other_share, null, rows.length, null);
  const holder = el('div', 'chart'); holder.appendChild(s); c.appendChild(holder);
  const open = adm.customers.filter(x => x.open > 0);
  const top5 = rows.slice(0, 5).reduce((a, r) => a + r.open, 0), top10 = rows.reduce((a, r) => a + r.open, 0);
  const amounts = adm.customers.flatMap(x => x.invoices.map(i => i.open)).sort((a, b) => a - b); const medInv = amounts.length ? amounts[Math.floor(amounts.length / 2)] : 0;
  c.appendChild(html('div', 'facts', `<div><div class="lb">Top 5</div><div class="v">${esc(eur0(top5))} <small>${esc(pct(k.top5_share))}</small></div></div><div><div class="lb">Top 10</div><div class="v">${esc(eur0(top10))} <small>${esc(pct(top10 / (k.open_total || 1) * 100))}</small></div></div><div><div class="lb">Gemiddeld per debiteur</div><div class="v">${esc(eur0(open.length ? k.open_total / open.length : 0))}</div></div><div><div class="lb">Mediane factuur</div><div class="v">${esc(eur0(medInv))}</div></div>`));
  const lim = adm.customers.filter(x => x.credit_limit > 0).length;
  c.appendChild(html('div', 'note', lim ? `${lim} debiteuren hebben een kredietlimiet in ${srcOf(adm).short}; de benutting staat in het dossier.` : `Er zijn in ${srcOf(adm).short} geen kredietlimieten vastgelegd. Met een limiet per debiteur waarschuwt de cockpit zodra het openstaande saldo daarboven komt; je kunt in het dossier alvast een lokale limiet invullen.`));
  return c;
}

/* ---------- 6. betaalgedrag ---------- */
function cardBehaviour(adm){
  const c = el('div', 'card'); c.id = 'beh-' + adm.division;
  const k = adm.kpi, P = adm.profile_dist;
  c.appendChild(html('h3', null, `Betaalgedrag <span class="right">${k.behav_n} betalingen geanalyseerd</span>`));
  c.appendChild(html('p', 'sub', 'Verdeling van de debiteuren met openstaand saldo over de betaalprofielen, en per afgeletterde factuur hoeveel dagen na de vervaldatum er betaald is (onder nul is vóór de vervaldatum).'));
  const totN = Object.values(P).reduce((s, p) => s + p.n, 0) || 1;
  const pb = el('div', 'profbar');
  ['goed', 'gemiddeld', 'slecht', 'onbekend'].forEach(key => { const p = P[key]; if (p.n > 0){ const sp = el('span', 'p-' + key); sp.style.flex = `${p.n / totN} 1 0`; bindTip(sp, () => `<b>${esc(PROF[key].label)}</b><br>${p.n} debiteuren · open ${esc(eur(p.open))} · vervallen ${esc(eur(p.overdue))}`); sp.style.cursor = 'pointer'; sp.addEventListener('click', () => setFilter(adm, {prof:key})); pb.appendChild(sp); } });
  c.appendChild(pb);
  c.appendChild(legend(['goed', 'gemiddeld', 'slecht', 'onbekend'].map(key => ({label:PROF[key].label, cls:'p-' + key, value:`${P[key].n} · ${eur0(P[key].open)}`}))));
  const pts = adm.behaviour_points.slice().sort((a, b) => a.date < b.date ? -1 : 1);
  if (pts.length >= 2){
    const W = 640, H = 220, ml = 40, mr = 14, mt = 14, mb = 30; const iw = W - ml - mr, ih = H - mt - mb;
    const t0 = pd(pts[0].date).getTime(), t1 = Math.max(pd(pts[pts.length - 1].date).getTime(), ASOF.getTime()); const span = Math.max(t1 - t0, DAY * 30);
    const ys = pts.map(p => p.days_late); let yMin = Math.min(0, ...ys), yMax = Math.max(0, ...ys); const pad = Math.max(5, (yMax - yMin) * 0.1); yMin -= pad; yMax += pad;
    const s = svg('svg', {viewBox:`0 0 ${W} ${H}`, role:'img', 'aria-label':'Dagen te laat per betaalde factuur'});
    const x = d => ml + (pd(d).getTime() - t0) / span * iw; const y = v => mt + (yMax - v) / (yMax - yMin) * ih;
    const tks = niceTicks(Math.max(Math.abs(yMin), Math.abs(yMax)), 3);
    tks.forEach(t => { [t, -t].forEach(v => { if (v < yMin || v > yMax || (v === 0 && t !== 0)) return; s.appendChild(svg('line', {x1:ml, x2:W - mr, y1:y(v), y2:y(v), class: v === 0 ? 'axis' : 'grid'})); const tx = svg('text', {x:ml - 6, y:y(v) + 3.5, 'text-anchor':'end', class:'lbl'}); tx.textContent = num(v); s.appendChild(tx); }); });
    const z = svg('text', {x:W - mr, y:y(0) - 4, 'text-anchor':'end', class:'lbl'}); z.textContent = 'vervaldatum'; s.appendChild(z);
    // maandlabels
    let cur = new Date(t0); cur.setDate(1); cur.setMonth(cur.getMonth() + 1);
    const monthsSpan = Math.round(span / (DAY * 30.4)); const every = monthsSpan > 14 ? 3 : (monthsSpan > 8 ? 2 : 1); let mi = 0;
    while (cur.getTime() <= t1){ const xx = x(iso(cur)); s.appendChild(svg('line', {x1:xx, x2:xx, y1:mt, y2:mt + ih, class:'grid'})); if (mi % every === 0){ const tx = svg('text', {x:xx, y:H - mb + 16, 'text-anchor':'middle'}); tx.textContent = dMid(cur).replace('.', '') + (cur.getMonth() === 0 ? ' ' + cur.getFullYear() : ''); s.appendChild(tx); } cur.setMonth(cur.getMonth() + 1); mi++; }
    const maxA = Math.max(...pts.map(p => p.amount), 1); const dense = pts.length > 120;
    pts.forEach(p => { const r = (dense ? 2.5 : 4) + Math.sqrt(p.amount / maxA) * (dense ? 5 : 8); const dot = svg('circle', {cx:x(p.date), cy:y(p.days_late), r, fill: p.days_late > 0 ? 'var(--a2)' : 'var(--s1)', 'fill-opacity':'0.75', stroke:'var(--card)', 'stroke-width':'1.5'}); bindTip(dot, () => `<b>${esc(p.name)}</b><br>Factuur ${esc(String(p.number || ''))} · ${esc(eur(p.amount))}<br>Betaald ${esc(dShort(p.date))}: ${p.days_late > 0 ? p.days_late + ' dagen te laat' : p.days_late < 0 ? Math.abs(p.days_late) + ' dagen vóór de vervaldatum' : 'op de vervaldatum'}`); s.appendChild(dot); });
    const holder = el('div', 'chart'); holder.style.marginTop = '10px'; holder.appendChild(s); c.appendChild(holder);
    c.appendChild(legend([{label:'Te laat betaald', color:'var(--a2)'}, {label:'Op tijd of eerder', color:'var(--s1)'}, {label:'grootte van de stip is het factuurbedrag'}]));
  } else {
    c.appendChild(html('div', 'note', 'Nog te weinig afgeletterde facturen met een echte betaaldatum om betaalgedrag te tonen.'));
  }
  c.appendChild(html('div', 'facts', `<div><div class="lb">Op tijd betaald</div><div class="v">${k.ontime_pct == null ? '–' : esc(pct(k.ontime_pct))}</div></div><div><div class="lb">Mediaan t.o.v. vervaldatum</div><div class="v">${k.port_median_late == null ? '–' : (k.port_median_late < 0 ? num(Math.abs(k.port_median_late)) : num(k.port_median_late))} <small>${k.port_median_late < 0 ? 'dagen vóór vervaldatum' : 'dagen na vervaldatum'}</small></div></div><div><div class="lb">Te late betalers</div><div class="v">${num(k.dbt)} <small>dgn te laat</small></div></div>`));
  if (adm.bulk_note) c.appendChild(html('div', 'note', esc(adm.bulk_note.text)));
  return c;
}
