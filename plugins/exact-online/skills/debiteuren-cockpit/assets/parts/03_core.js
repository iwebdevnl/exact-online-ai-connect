<script>
(function(){
"use strict";
/* ===================== basis ===================== */
const D = JSON.parse(document.getElementById('data').textContent);
// administratiesleutel moet bruikbaar zijn in element-id's en selectors
D.admins.forEach(a => { a.division_label = String(a.division); a.division = String(a.division).replace(/[^A-Za-z0-9_-]/g, '_'); });
const ASOF = new Date(D.asof + 'T00:00:00');
const DAY = 86400000;
const $ = (s, r) => (r || document).querySelector(s);
const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
const el = (t, cls, txt) => { const e = document.createElement(t); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
const html = (t, cls, h) => { const e = el(t, cls); e.innerHTML = h; return e; };
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const nf = new Intl.NumberFormat('nl-NL', {style:'currency', currency:'EUR'});
const nf0 = new Intl.NumberFormat('nl-NL', {style:'currency', currency:'EUR', maximumFractionDigits:0});
const eur = n => nf.format(n || 0);
const eur0 = n => nf0.format(n || 0);
const pct = (n, d) => (n == null ? '–' : new Intl.NumberFormat('nl-NL', {maximumFractionDigits: d == null ? 0 : d}).format(n) + '%');
const num = (n, d) => n == null ? '–' : new Intl.NumberFormat('nl-NL', {maximumFractionDigits: d == null ? 0 : d}).format(Math.abs(n) < 1e-9 ? 0 : n);
const fmtK = n => Math.abs(n) >= 1e6 ? (n/1e6).toLocaleString('nl-NL', {maximumFractionDigits:1}) + ' mln' : Math.abs(n) >= 1000 ? Math.round(n/1000).toLocaleString('nl-NL') + 'k' : String(Math.round(n));
const pd = iso => iso ? new Date(iso.slice(0,10) + 'T00:00:00') : null;
const dLong = iso => { const d = typeof iso === 'string' ? pd(iso) : iso; return d ? new Intl.DateTimeFormat('nl-NL', {day:'numeric', month:'long', year:'numeric'}).format(d) : '–'; };
const dShort = iso => { const d = typeof iso === 'string' ? pd(iso) : iso; return d ? new Intl.DateTimeFormat('nl-NL', {day:'2-digit', month:'2-digit', year:'numeric'}).format(d) : '–'; };
const dMid = iso => { const d = typeof iso === 'string' ? pd(iso) : iso; return d ? new Intl.DateTimeFormat('nl-NL', {day:'numeric', month:'short'}).format(d) : '–'; };
const iso = d => d.toISOString().slice(0,10);
const addDays = (d, n) => new Date(d.getTime() + n * DAY);
const daysBetween = (a, b) => Math.round((b - a) / DAY);
const BUCKET_LABELS = ['Niet vervallen', '1 tot 30 dagen', '31 tot 60 dagen', '61 tot 90 dagen', 'Meer dan 90 dagen'];
const PROF = {
  goed: {label:'Betaalt op tijd', cls:'ok', tone:'vriendelijk'},
  gemiddeld: {label:'Betaalt wisselend', cls:'warn', tone:'neutraal'},
  slecht: {label:'Betaalt structureel laat', cls:'err', tone:'streng'},
  onbekend: {label:'Geen betaalhistorie', cls:'na', tone:'neutraal'},
};
const SRC = {name:'Exact Online', short:'Exact', connector:'Exact Online AI Connect', card:'relatiekaart', openLabel:'Cashflow/Receivables, status 20, 30 en 40', unmatchedTip:'Bedragen die op de bank zijn ontvangen en op de debiteur staan, maar nog niet aan een factuur zijn afgeletterd (Read/ReceivablesList zonder factuurnummer). Zolang dat niet gebeurt, lijkt een klant ten onrechte niet betaald te hebben.', werkwijze:'Openstaande en afgeletterde verkoopfacturen komen uit Cashflow/Receivables, relatiegegevens uit CRM, omzet uit het grootboek (rekeningtype omzet) en ontvangsten zonder factuur uit de lijst openstaande posten.'};
const srcOf = () => SRC;
const STAGES = [
  {key:'wacht', n:0, label:'Nog niet vervallen', short:'Afwachten'},
  {key:'h1', n:1, label:'Eerste herinnering', short:'1e herinnering'},
  {key:'h2', n:2, label:'Tweede herinnering', short:'2e herinnering'},
  {key:'aanm', n:3, label:'Aanmaning', short:'Aanmaning'},
  {key:'ingebr', n:4, label:'Ingebrekestelling', short:'Ingebrekestelling'},
  {key:'incasso', n:5, label:'Overdracht incasso', short:'Incasso'},
];
function parseAmount(v){ let s = String(v == null ? '' : v).trim().replace(/[^\d,.\-]/g, ''); if (!s) return 0; const ld = s.lastIndexOf('.'), lc = s.lastIndexOf(','); let dec = null; if (ld >= 0 && lc >= 0) dec = ld > lc ? '.' : ','; else if (lc >= 0) dec = ','; else if (ld >= 0) dec = (s.length - ld - 1) <= 2 ? '.' : null; if (dec){ const i = s.lastIndexOf(dec); const ip = s.slice(0, i).replace(/[.,]/g, ''); const fp = s.slice(i + 1).replace(/[.,]/g, ''); return parseFloat(ip + '.' + fp) || 0; } return parseFloat(s.replace(/[.,]/g, '')) || 0; }
function toast(msg){ const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast._h); toast._h = setTimeout(() => t.classList.remove('show'), 3200); }
async function copyText(txt){ try { await navigator.clipboard.writeText(txt); toast('Gekopieerd naar het klembord'); } catch(e){ const ta = el('textarea'); ta.value = txt; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); toast('Gekopieerd naar het klembord'); } catch(e2){ toast('Kopiëren lukte niet, selecteer de tekst handmatig'); } ta.remove(); } }

/* tooltip */
const tip = $('#tip');
function showTip(evt, h){ tip.innerHTML = h; tip.style.display = 'block'; moveTip(evt); }
function moveTip(evt){ const pad = 14; let x = evt.clientX + pad, y = evt.clientY + pad; const r = tip.getBoundingClientRect(); if (x + r.width > window.innerWidth - 8) x = evt.clientX - r.width - pad; if (y + r.height > window.innerHeight - 8) y = evt.clientY - r.height - pad; tip.style.left = x + 'px'; tip.style.top = y + 'px'; }
function hideTip(){ tip.style.display = 'none'; }
function bindTip(node, fn){ node.addEventListener('mouseenter', e => showTip(e, fn())); node.addEventListener('mousemove', moveTip); node.addEventListener('mouseleave', hideTip); node.addEventListener('focus', e => { const r = node.getBoundingClientRect(); showTip({clientX:r.left + r.width/2, clientY:r.bottom}, fn()); }); node.addEventListener('blur', hideTip); }

/* ===================== lokale staat (per administratie, alleen in deze browser) ===================== */
const DEFAULT_SETTINGS = {company:'', name:'', email:'', phone:'', iban:'', days:'14', tone:'auto', vat:'0'};
const STATE = {};
function storeKey(adm){ return 'debcockpit.' + adm.division; }
function loadState(adm){
  let s = {};
  try { s = JSON.parse(localStorage.getItem(storeKey(adm)) || '{}') || {}; } catch(e){ s = {}; }
  s.settings = Object.assign({}, DEFAULT_SETTINGS, s.settings || {});
  s.cust = s.cust || {};
  STATE[adm.division] = s; return s;
}
function saveState(adm){ try { localStorage.setItem(storeKey(adm), JSON.stringify(STATE[adm.division])); } catch(e){ /* privémodus of geblokkeerd */ } }
function custState(adm, id){ const s = STATE[adm.division]; if (!s.cust[id]) s.cust[id] = {notes:[], actions:[], pause:null, dispute:null, plan:null, promise:null, b2c:false, credit_limit:null, escalated:false}; return s.cust[id]; }
function logAction(adm, id, type, label, extra){ const cs = custState(adm, id); cs.actions.unshift(Object.assign({ts: new Date().toISOString(), type, label}, extra || {})); saveState(adm); }

/* ===================== filters en werklijst ===================== */
const FILTERS = {};
function defaultFilter(){ return {q:'', due:'all', bucket:null, prof:'all', status:'all', stage:null, sort:'prio', dir:'desc'}; }
function statusOf(adm, c){
  const cs = STATE[adm.division].cust[c.id] || {};
  const now = ASOF;
  const out = [];
  if (cs.pause && pd(cs.pause.until) >= now) out.push({key:'pause', label:'Gepauzeerd tot ' + dShort(cs.pause.until), cls:'info'});
  if (cs.dispute) out.push({key:'dispute', label:'Dispuut', cls:'warn'});
  if (cs.plan) out.push({key:'plan', label:'Betalingsregeling', cls:'info'});
  if (cs.promise) out.push({key:'promise', label:'Toezegging ' + dShort(cs.promise.date), cls:'ok'});
  if (cs.escalated) out.push({key:'escalated', label:'Bij incasso', cls:'err'});
  const lastMail = (cs.actions || []).find(a => a.type === 'mail');
  if (lastMail) out.push({key:'sent', label:`${lastMail.short || 'Herinnering'} verstuurd ${dShort(lastMail.ts.slice(0, 10))}`, cls:'info'});
  const lastDraft = (cs.actions || []).find(a => a.type === 'draft');
  if (lastDraft && (!lastMail || lastDraft.ts > lastMail.ts)) out.push({key:'draft', label:`Concept in Gmail ${dShort(lastDraft.ts.slice(0, 10))}`, cls:'info'});
  const lastCall = (cs.actions || []).find(a => a.type === 'call' && a.date && pd(a.date) >= now);
  if (lastCall) out.push({key:'call', label:'Beltaak ' + dShort(lastCall.date), cls:'info'});
  return out;
}
function visibleCustomers(adm){
  const f = FILTERS[adm.division], q = f.q.trim().toLowerCase();
  return adm.customers.filter(c => {
    if (c.open <= 0 && !(c.claims_total > 0) && !(f.status === 'credit' && c.invoices.some(i => i.credit))) return false;
    if (f.due === 'over' && c.overdue <= 0) return false;
    if (f.due === 'notdue' && c.overdue > 0) return false;
    if (f.bucket != null && !(c.buckets[f.bucket] > 0)) return false;
    if (f.prof !== 'all' && c.profile.key !== f.prof) return false;
    if (f.stage && c.stage.key !== f.stage) return false;
    if (f.status !== 'all'){
      const st = statusOf(adm, c).map(x => x.key);
      if (f.status === 'blocked' && !c.blocked) return false;
      if (f.status === 'nomail' && !(c.overdue > 0 && !c.email)) return false;
      if (f.status === 'soon' && !c.invoices.some(i => i.days_over >= -7 && i.days_over <= 0)) return false;
      if (f.status === 'longterm' && !c.invoices.some(i => i.pdays > 30)) return false;
      if (f.status === 'receipts' && !(c.receipts_total > 0)) return false;
      if (f.status === 'uncertain' && !c.invoices.some(i => i.pred_cert === 'onzeker')) return false;
      if (f.status === 'credit' && !c.invoices.some(i => i.credit)) return false;
      if (['pause','dispute','plan','promise','escalated'].includes(f.status) && !st.includes(f.status)) return false;
      if (f.status === 'none' && st.length) return false;
    }
    if (q){
      const hay = [c.name, c.code, c.city, c.email, ...c.invoices.map(i => `${i.number} ${i.desc}`)].join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  }).sort((a, b) => {
    const dir = f.dir === 'asc' ? 1 : -1;
    const key = f.sort;
    const val = c => key === 'prio' ? c.priority : key === 'overdue' ? c.overdue : key === 'open' ? c.open : key === 'maxover' ? c.max_over : key === 'name' ? c.name.toLowerCase() : key === 'expected' ? (nextPred(c) || '9999') : c.priority;
    const va = val(a), vb = val(b);
    if (va < vb) return -1 * dir; if (va > vb) return 1 * dir; return b.open - a.open;
  });
}
function dueIn(n){ return n <= 0 ? 'vervalt vandaag' : n === 1 ? 'vervalt morgen' : `vervalt over ${n} dagen`; }
function nextPred(c){ const ps = c.invoices.map(i => i.pred).filter(Boolean).sort(); return ps[0] || null; }

/* ===================== weergave per administratie ===================== */
function renderAll(){
  const tabs = $('#tabs'), panels = $('#panels');
  tabs.innerHTML = ''; panels.innerHTML = '';
  D.admins.forEach((adm, idx) => {
    loadState(adm); FILTERS[adm.division] = defaultFilter();
    if (D.admins.length > 1){
      const t = el('button', 'tab', adm.name); t.type = 'button'; t.setAttribute('role', 'tab'); t.setAttribute('aria-selected', idx === 0 ? 'true' : 'false');
      t.addEventListener('click', () => { $$('.tab', tabs).forEach(x => x.setAttribute('aria-selected', 'false')); t.setAttribute('aria-selected', 'true'); $$('.panel', panels).forEach(p => p.classList.remove('active')); $('#panel-' + adm.division).classList.add('active'); ACTIVE = adm; updateBar(adm); });
      tabs.appendChild(t); tabs.hidden = false;
    }
    const p = el('div', 'panel' + (idx === 0 ? ' active' : '')); p.id = 'panel-' + adm.division;
    panels.appendChild(p);
    renderPanel(adm, p);
  });
  ACTIVE = D.admins[0]; updateBar(ACTIVE);
  renderFooter();
}
let ACTIVE = null;
function updateBar(adm){
  const S = srcOf(adm);
  $('#sub').textContent = (adm.demo ? `${adm.name} · fictieve demo-administratie · peildatum ${dLong(D.asof)}` : `${adm.name} · ${S.name} · peildatum ${dLong(D.asof)}`) + (adm.from_date ? ` · boekingen vanaf ${dLong(adm.from_date)}` : '');
  $('#period').textContent = `Stand ${dShort(D.asof)}`;
  $('#demo-chip').hidden = !adm.demo;
}

function renderPanel(adm, root){
  const k = adm.kpi;
  root.appendChild(renderFilters(adm));
  root.appendChild(renderKpis(adm));
  root.appendChild(renderStages(adm));
  // aandachtspunten
  const h1 = html('h2', 'sec', `Aandachtspunten <span class="cnt">${adm.signals.filter(s => s.sev !== 'ok').length} signalen op ${esc(dShort(D.asof))}</span>`);
  root.appendChild(h1);
  root.appendChild(renderSignals(adm));
  // grafieken
  root.appendChild(html('h2', 'sec', 'Positie en verwachting'));
  const g1 = el('div', 'grid2');
  g1.appendChild(cardAging(adm));
  g1.appendChild(cardForecast(adm));
  root.appendChild(g1);
  const g2 = el('div', 'grid2'); g2.style.marginTop = '14px';
  g2.appendChild(cardDso(adm));
  g2.appendChild(cardCohort(adm));
  root.appendChild(g2);
  const g3 = el('div', 'grid2'); g3.style.marginTop = '14px';
  g3.appendChild(cardConcentration(adm));
  g3.appendChild(cardBehaviour(adm));
  root.appendChild(g3);
  // werklijst
  const h2 = html('h2', 'sec', `Werklijst <span class="cnt" id="wl-count-${adm.division}"></span>`);
  root.appendChild(h2);
  const wl = el('div', 'card'); wl.id = 'worklist-' + adm.division;
  wl.appendChild(html('div', 'selsum', '')); wl.querySelector('.selsum').id = 'selsum-' + adm.division;
  const tw = el('div', 'tbl'); tw.appendChild(el('table')); wl.appendChild(tw);
  root.appendChild(wl);
  // ontvangsten zonder factuur + aansluiting
  root.appendChild(html('h2', 'sec', 'Aflettering en aansluiting'));
  const g4 = el('div', 'grid2');
  g4.appendChild(cardUnmatched(adm));
  g4.appendChild(cardReconciliation(adm));
  root.appendChild(g4);
  // rekenhulp
  root.appendChild(html('h2', 'sec', 'Rekenhulp incassokosten en rente'));
  root.appendChild(cardLegal(adm));
  renderWorklist(adm);
}

/* ---------- filterbalk ---------- */
function renderFilters(adm){
  const f = FILTERS[adm.division];
  const bar = el('div', 'filters');
  const q = el('input'); q.type = 'search'; q.id = 'q-' + adm.division; q.placeholder = 'Zoek relatie, plaats, factuurnummer of omschrijving'; q.setAttribute('aria-label', 'Zoeken');
  q.addEventListener('input', () => { f.q = q.value; renderWorklist(adm); });
  bar.appendChild(q);
  const seg = el('div', 'seg'); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'Vervallen of niet');
  [['all', 'Alles'], ['over', 'Vervallen'], ['notdue', 'Niet vervallen']].forEach(([v, l]) => { const b = el('button', null, l); b.type = 'button'; b.dataset.v = v; b.setAttribute('aria-pressed', f.due === v ? 'true' : 'false'); b.addEventListener('click', () => { f.due = v; if (v !== 'all') f.bucket = null; syncFilterUi(adm); renderWorklist(adm); }); seg.appendChild(b); });
  seg.id = 'seg-' + adm.division; bar.appendChild(seg);
  const sp = el('select'); sp.id = 'prof-' + adm.division; sp.setAttribute('aria-label', 'Betaalprofiel');
  sp.innerHTML = `<option value="all">Alle betaalprofielen</option><option value="goed">Betaalt op tijd</option><option value="gemiddeld">Betaalt wisselend</option><option value="slecht">Betaalt structureel laat</option><option value="onbekend">Geen betaalhistorie</option>`;
  sp.addEventListener('change', () => { f.prof = sp.value; renderWorklist(adm); }); bar.appendChild(sp);
  const ss = el('select'); ss.id = 'status-' + adm.division; ss.setAttribute('aria-label', 'Status');
  ss.innerHTML = `<option value="all">Alle statussen</option><option value="none">Zonder lokale status</option><option value="pause">Gepauzeerd</option><option value="dispute">Dispuut</option><option value="plan">Betalingsregeling</option><option value="promise">Toezegging</option><option value="escalated">Bij incasso</option><option value="blocked">Geblokkeerd in ${esc(srcOf(adm).short)}</option><option value="nomail">Vervallen zonder e-mailadres</option><option value="soon">Vervalt binnen 7 dagen</option><option value="longterm">Betaaltermijn langer dan 30 dagen</option><option value="receipts">Ontvangst zonder factuur</option><option value="uncertain">Onzekere betaling</option><option value="credit">Openstaande creditnota</option>`;
  ss.addEventListener('change', () => { f.status = ss.value; renderWorklist(adm); }); bar.appendChild(ss);
  const so = el('select'); so.id = 'sort-' + adm.division; so.setAttribute('aria-label', 'Sortering');
  so.innerHTML = `<option value="prio">Sorteer op prioriteit</option><option value="overdue">Vervallen bedrag</option><option value="open">Openstaand bedrag</option><option value="maxover">Oudste vervallen post</option><option value="expected">Verwachte betaling</option><option value="name">Naam</option>`;
  so.addEventListener('change', () => { f.sort = so.value; f.dir = so.value === 'name' || so.value === 'expected' ? 'asc' : 'desc'; renderWorklist(adm); }); bar.appendChild(so);
  const rs = el('button', 'reset', 'Filters wissen'); rs.type = 'button'; rs.addEventListener('click', () => { FILTERS[adm.division] = defaultFilter(); q.value = ''; syncFilterUi(adm); renderWorklist(adm); }); bar.appendChild(rs);
  const cnt = el('span', 'count'); cnt.id = 'count-' + adm.division; bar.appendChild(cnt);
  return bar;
}
function syncFilterUi(adm){
  const f = FILTERS[adm.division];
  $$('#seg-' + adm.division + ' button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === f.due ? 'true' : 'false'));
  const sp = $('#prof-' + adm.division); if (sp) sp.value = f.prof;
  const ss = $('#status-' + adm.division); if (ss) ss.value = f.status;
  const so = $('#sort-' + adm.division); if (so) so.value = f.sort;
  const q = $('#q-' + adm.division); if (q && q.value !== f.q) q.value = f.q;
  $$('#stages-' + adm.division + ' .stage').forEach(b => b.setAttribute('aria-pressed', b.dataset.stage === f.stage ? 'true' : 'false'));
  $$('#aging-' + adm.division + ' .aging-legend div').forEach(d => d.setAttribute('aria-pressed', String(+d.dataset.b) === String(f.bucket) ? 'true' : 'false'));
  $$('#aging-' + adm.division + ' .aging-bar span').forEach(s => s.classList.toggle('dim', f.bucket != null && String(+s.dataset.b) !== String(f.bucket)));
}
function setFilter(adm, patch){ Object.assign(FILTERS[adm.division], patch); syncFilterUi(adm); renderWorklist(adm); const w = $('#worklist-' + adm.division); if (w) w.scrollIntoView({behavior:'smooth', block:'start'}); }

/* ---------- KPI's ---------- */
function kpiTile(cls, label, value, detail, info, spark){
  const t = el('div', 'kpi' + (cls ? ' ' + cls : ''));
  const lb = html('div', 'lb', `<span>${esc(label)}</span>` + (info ? `<span class="i" tabindex="0" aria-label="Toelichting">i</span>` : ''));
  t.appendChild(lb);
  if (info) bindTip(lb.querySelector('.i'), () => esc(info));
  const v = html('div', 'v', `<span class="txt">${value}</span>`);
  if (spark) { const s = el('span', 'spark'); s.appendChild(spark); v.appendChild(s); }
  t.appendChild(v);
  t.appendChild(html('div', 'd', detail));
  return t;
}
function renderKpis(adm){
  const k = adm.kpi;
  const g = el('div', 'kpis');
  g.appendChild(kpiTile('', 'Openstaand', eur(k.open_total), `${k.open_count} facturen bij ${k.debtor_count} debiteuren`, `Som van alle openstaande verkoopfacturen (${srcOf(adm).openLabel}) op de peildatum. Ontvangen geld dat nog niet aan een factuur is gekoppeld staat hier niet in.`));
  g.appendChild(kpiTile(k.overdue_pct > 30 ? 'err' : (k.overdue_pct > 15 ? 'warn' : ''), 'Vervallen', eur(k.overdue_total), `${pct(k.overdue_pct)} van het saldo · ${k.overdue_count} facturen · gewogen ${num(k.weighted_age)} dagen over`, 'Facturen waarvan de vervaldatum vóór de peildatum ligt. Gewogen ouderdom: gemiddeld aantal dagen na de vervaldatum, gewogen op bedrag.'));
  const dsoDelta = (k.dso != null && k.dso_prev != null) ? k.dso - k.dso_prev : null;
  const dsoDet = k.dso == null ? 'Geen factuurhistorie' : (dsoDelta == null ? '' : (Math.abs(Math.round(dsoDelta)) < 1 ? 'gelijk aan vorige maand' : `<span class="${dsoDelta > 0 ? 'up' : 'down'}">${dsoDelta > 0 ? '+' : ''}${num(dsoDelta)} dagen</span> t.o.v. vorige maand`) + (k.dso_prev_distorted ? ' (vertekend)' : '')) + ` · BPDSO ${num(k.bpdso)} · ADD ${num(k.add)}`;
  g.appendChild(kpiTile(k.dso != null && k.dso > 60 ? 'warn' : '', 'DSO', k.dso == null ? '–' : `${num(k.dso)} <small>dagen</small>`, dsoDet, 'Days Sales Outstanding volgens de countback-methode: het aantal dagen gefactureerde omzet dat in het debiteurensaldo zit. BPDSO (best possible) rekent alleen met de niet-vervallen posten; ADD (average days delinquent) is het verschil en zegt hoeveel dagen klanten gemiddeld te laat zijn.', sparkline(adm.dso_trend.filter(x => !x.distorted && x.dso != null).map(x => x.dso))));
  const beh = k.ontime_pct == null ? '–' : `${pct(k.ontime_pct)}`;
  g.appendChild(kpiTile(k.ontime_pct != null && k.ontime_pct < 70 ? 'warn' : '', 'Op tijd betaald', beh, k.behav_n ? `${k.behav_n} betalingen bekend · te late betalers gemiddeld ${num(k.dbt)} dagen over` : 'Nog geen betaalhistorie in deze administratie', 'Aandeel van de afgeletterde facturen dat uiterlijk op de vervaldatum betaald was. Massale afletterdagen (opschoning) tellen niet mee.'));
  g.appendChild(kpiTile('', 'Verwacht binnen 30 dagen', eur(k.expected_30), `7 dagen ${eur0(k.expected_7)} · 60 dagen ${eur0(k.expected_60)}` + (k.uncertain > 0 ? ` · <span class="up">onzeker ${eur0(k.uncertain)}</span>` : ''), 'Verwachte ontvangsten op basis van de vervaldatum plus de mediane overschrijding per klant (of van de portefeuille). Posten die structureel laat of al lang vervallen zijn, tellen als onzeker.'));
  g.appendChild(kpiTile(k.cei != null && k.cei < 80 ? 'warn' : 'ok', 'Collection Effectiveness', k.cei == null ? '–' : `${num(k.cei, 1)}<small>%</small>`, `dit jaar · ${eur0(k.sales_ytd)} gefactureerd · 80% of hoger is goed`, 'CEI = (beginsaldo + gefactureerd dit jaar − eindsaldo totaal) / (beginsaldo + gefactureerd − eindsaldo niet vervallen) × 100. Meet hoeveel van het inbare geld ook echt is geïnd.'));
  g.appendChild(kpiTile(k.top5_share >= 50 ? 'warn' : '', 'Concentratie top 5', pct(k.top5_share), k.top1_name ? `grootste: ${esc(k.top1_name)} (${pct(k.top1_share)})` : '', 'Aandeel van de vijf grootste debiteuren in het openstaande saldo. Hoe hoger, hoe afhankelijker de cashflow van enkele klanten.'));
  const unm = kpiTile(!k.unmatched_checked ? 'warn' : k.unmatched_total > 0 ? 'err' : 'ok', 'Ontvangen, niet gekoppeld', k.unmatched_checked ? eur(k.unmatched_total) : '–', !k.unmatched_checked ? 'Niet gecontroleerd: de lijst is niet opgehaald' : k.unmatched_count ? `${k.unmatched_count} ontvangsten zonder factuur · netto positie grootboek ${eur0(k.gl_net)}` : 'Alle ontvangsten zijn aan facturen gekoppeld', srcOf(adm).unmatchedTip);
  unm.style.cursor = 'pointer'; unm.addEventListener('click', () => { const c = $('#unmatched-' + adm.division); if (c) c.scrollIntoView({behavior:'smooth', block:'start'}); });
  g.appendChild(unm);
  return g;
}

/* ---------- fasestrip ---------- */
function renderStages(adm){
  const wrap = el('div', 'stages'); wrap.id = 'stages-' + adm.division;
  wrap.appendChild(el('span', 'lbl', 'Debiteuren per fase:'));
  STAGES.forEach(s => {
    const n = adm.kpi.stages[s.key] || 0;
    const b = html('button', 'stage', `<span class="dot st${s.n}"></span>${esc(s.short)} <b>${n}</b>`); b.type = 'button'; b.dataset.stage = s.key; b.setAttribute('aria-pressed', 'false');
    b.addEventListener('click', () => { const f = FILTERS[adm.division]; f.stage = f.stage === s.key ? null : s.key; setFilter(adm, {}); });
    wrap.appendChild(b);
  });
  return wrap;
}

/* ---------- aandachtspunten ---------- */
function renderSignals(adm){
  const c = el('div', 'card attn');
  const ul = el('ul');
  const sigs = adm.signals;
  if (!sigs.length || (sigs.length === 1 && sigs[0].sev === 'ok')) { c.appendChild(html('div', 'ok', '<span class="badge ok">In orde</span> Geen aandachtspunten op de peildatum.')); return c; }
  const LBL = {err:'Actie', warn:'Aandacht', info:'Info', ok:'In orde'};
  sigs.forEach((s, idx) => {
    const li = el('li'); if (idx >= 6) li.hidden = true;
    li.appendChild(html('span', `badge ${s.sev}`, LBL[s.sev]));
    const mid = el('div');
    mid.appendChild(el('div', 't', s.title));
    if (s.detail) mid.appendChild(el('div', 'x', s.detail));
    if (s.action) mid.appendChild(html('div', 'adv', `<b>Actie</b>${esc(s.action)}`));
    li.appendChild(mid);
    if (s.target){
      const b = el('button', 'btn sm jump', s.target.type === 'customer' ? 'Dossier' : 'Bekijk'); b.type = 'button';
      b.addEventListener('click', () => jumpTo(adm, s.target));
      li.appendChild(b);
    } else li.appendChild(el('span'));
    ul.appendChild(li);
  });
  c.appendChild(ul);
  if (sigs.length > 6){ const m = el('button', 'btn sm more', `Toon alle ${sigs.length} signalen`); m.type = 'button'; m.addEventListener('click', () => { $$('li', ul).forEach(li => li.hidden = false); m.remove(); }); c.appendChild(m); }
  return c;
}
function jumpTo(adm, t){
  if (t.type === 'customer') return openDossier(adm, t.id);
  if (t.type === 'filter'){
    const f = defaultFilter();
    if (t.id === 'b2') f.stage = 'aanm';
    else if (['blocked','nomail','soon','longterm','receipts','uncertain','credit'].includes(t.id)) f.status = t.id;
    else if (/^b[1-4]$/.test(t.id)) f.bucket = +t.id[1];
    FILTERS[adm.division] = f; setFilter(adm, {}); return;
  }
  const map = {unmatched:'unmatched-', conc:'conc-', dso:'dso-', behaviour:'beh-', legal:'legal-', worklist:'worklist-'};
  const node = $('#' + (map[t.id] || t.id + '-') + adm.division); if (node) node.scrollIntoView({behavior:'smooth', block:'start'});
}

/* ---------- werklijst ---------- */
function renderWorklist(adm){
  const f = FILTERS[adm.division];
  const vis = visibleCustomers(adm);
  const all = adm.customers.filter(c => c.open > 0);
  $('#count-' + adm.division).textContent = `${vis.length} van ${all.length} debiteuren`;
  $('#wl-count-' + adm.division).textContent = `gesorteerd op ${ {prio:'prioriteit', overdue:'vervallen bedrag', open:'openstaand', maxover:'oudste post', expected:'verwachte betaling', name:'naam'}[f.sort] }`;
  const sum = $('#selsum-' + adm.division);
  const so = vis.reduce((s, c) => s + c.open, 0), sv = vis.reduce((s, c) => s + c.overdue, 0), ni = vis.reduce((s, c) => s + c.n_open, 0);
  sum.innerHTML = `<span>Selectie: <b>${vis.length}</b> debiteuren</span><span>openstaand <b>${esc(eur(so))}</b></span><span>vervallen <b>${esc(eur(sv))}</b></span><span>facturen <b>${ni}</b></span>` + (f.bucket != null || f.due !== 'all' || f.prof !== 'all' || f.status !== 'all' || f.stage || f.q ? `<span><button type="button" class="btn link" id="clr-${adm.division}">filters wissen</button></span>` : '');
  const clr = $('#clr-' + adm.division); if (clr) clr.addEventListener('click', () => { FILTERS[adm.division] = defaultFilter(); syncFilterUi(adm); renderWorklist(adm); });
  const table = $('#worklist-' + adm.division + ' table'); table.className = 'wl';
  table.innerHTML = '';
  const thead = el('thead'); const tr = el('tr');
  const cols = [['#', 'prio', 'n'], ['Debiteur en status', 'name', ''], ['Betaalprofiel', null, ''], ['Openstaand', 'open', 'n'], ['Vervallen', 'overdue', 'n'], ['Ouderdom', 'maxover', ''], ['Fase', null, ''], ['Verwachte betaling', 'expected', ''], ['Volgende actie', null, ''], ['', null, '']];
  cols.forEach(([lbl, key, cls]) => { const th = el('th', cls + (key ? ' sort' : ''), lbl); if (key){ if (f.sort === key) th.setAttribute('aria-sort', f.dir === 'asc' ? 'ascending' : 'descending'); th.addEventListener('click', () => { if (f.sort === key) f.dir = f.dir === 'asc' ? 'desc' : 'asc'; else { f.sort = key; f.dir = (key === 'name' || key === 'expected') ? 'asc' : 'desc'; } syncFilterUi(adm); renderWorklist(adm); }); } tr.appendChild(th); });
  thead.appendChild(tr); table.appendChild(thead);
  const tb = el('tbody');
  if (!vis.length){ tb.innerHTML = '<tr><td colspan="10" class="empty">Geen debiteuren binnen deze selectie.</td></tr>'; }
  vis.forEach(c => {
    const tr = el('tr', 'row l' + c.stage.n); tr.tabIndex = 0; tr.dataset.id = c.id;
    tr.appendChild(el('td', 'n num', String(c.rank)));
    const td1 = el('td');
    const nm = el('div', 'name', c.name);
    td1.appendChild(nm);
    const meta = el('div', 'meta', [c.code ? 'nr ' + c.code : '', c.city].filter(Boolean).join(' · '));
    td1.appendChild(meta);
    const chips = el('div');
    if (c.claims_total > 0) chips.appendChild(el('span', 'chip err', 'Storno of losse vordering ' + eur0(c.claims_total)));
    if (c.in_collection > 0) chips.appendChild(el('span', 'chip info', 'In incasso-opdracht ' + eur0(c.in_collection)));
    if (c.blocked) chips.appendChild(el('span', 'chip warn', 'Geblokkeerd in ' + srcOf(adm).short));
    if (!c.email) chips.appendChild(el('span', 'chip err', 'Geen e-mailadres'));
    if (c.receipts_total > 0) chips.appendChild(el('span', 'chip info', 'Ontvangst niet gekoppeld ' + eur0(c.receipts_total)));
    if (c.invoices.some(i => i.credit)) chips.appendChild(el('span', 'chip', 'Creditnota ' + eur0(-c.invoices.filter(i => i.credit).reduce((a, i) => a + i.open, 0))));
    statusOf(adm, c).forEach(x => chips.appendChild(el('span', 'chip ' + x.cls, x.label)));
    if (chips.childNodes.length) td1.appendChild(chips);
    tr.appendChild(td1);
    tr.appendChild(profileCell(c));
    tr.appendChild(el('td', 'n num', eur(c.open)));
    const tdo = el('td', 'n num' + (c.overdue > 0 ? ' late' : ''), c.overdue > 0 ? eur(c.overdue) : '–'); tr.appendChild(tdo);
    const tda = el('td'); tda.appendChild(miniAging(c)); tda.appendChild(el('div', 'meta', c.max_over > 0 ? `oudste ${c.max_over} dagen over` : (c.invoices.length ? dueIn(-Math.max(...c.invoices.map(i => i.days_over))) : ''))); tr.appendChild(tda);
    const tdf = el('td'); tdf.appendChild(el('span', 'pill f' + c.stage.n, c.stage.short)); tr.appendChild(tdf);
    const tdp = el('td'); const np = nextPred(c); const unc = c.invoices.filter(i => i.pred_cert === 'onzeker');
    if (np){ tdp.appendChild(el('div', 'num', dShort(np))); const s = c.invoices.filter(i => i.pred === np); tdp.appendChild(el('div', 'meta', `${eur0(s.reduce((a, i) => a + i.open, 0))} · ${s[0].pred_basis === 'incasso' ? 'via incasso' : s[0].pred_basis === 'klant' ? 'op klantgedrag' : s[0].pred_basis === 'portefeuille' ? 'op vervaldatum' : 'na opvolging'}`)); }
    if (unc.length) tdp.appendChild(el('span', 'chip err', `${unc.length === c.invoices.length ? 'Onzeker' : 'Deels onzeker'} ${eur0(unc.reduce((a, i) => a + i.open, 0))}`));
    if (!np && !unc.length) tdp.textContent = '–';
    tr.appendChild(tdp);
    const tdn = el('td', 'act'); tdn.appendChild(el('div', 'meta', c.next_action)); tr.appendChild(tdn);
    const tdb = el('td'); const b = el('button', 'btn sm', 'Dossier'); b.type = 'button'; b.addEventListener('click', e => { e.stopPropagation(); openDossier(adm, c.id); }); tdb.appendChild(b); tr.appendChild(tdb);
    tr.addEventListener('click', () => openDossier(adm, c.id));
    tr.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' '){ e.preventDefault(); openDossier(adm, c.id); } });
    tb.appendChild(tr);
  });
  table.appendChild(tb);
}
function profileCell(c){
  const td = el('td'); const p = PROF[c.profile.key] || PROF.onbekend;
  const s = html('span', 'prof', `<i class="p-${c.profile.key}"></i><span>${esc(p.label)}</span>`);
  td.appendChild(s);
  const det = c.profile.n_paid ? `${c.profile.n_paid} betaling${c.profile.n_paid === 1 ? '' : 'en'}, mediaan ${c.profile.median_late > 0 ? '+' + c.profile.median_late : c.profile.median_late} dgn${c.profile.conf === 'laag' ? ', beperkt' : ''}` : (c.max_over > 60 ? 'wel langdurig vervallen' : 'nog geen afgeletterde facturen');
  td.appendChild(el('div', 'meta', det));
  return td;
}
function miniAging(c){
  const m = el('div', 'mini'); const tot = c.buckets.reduce((a, b) => a + Math.max(b, 0), 0) || 1;
  c.buckets.forEach((v, i) => { if (v > 0){ const s = el('span', 'sw' + i); s.style.flex = `${v / tot} 1 0`; s.title = `${BUCKET_LABELS[i]}: ${eur(v)}`; m.appendChild(s); } });
  return m;
}

/* ---------- ontvangsten zonder factuur ---------- */
function cardUnmatched(adm){
  const c = el('div', 'card'); c.id = 'unmatched-' + adm.division;
  const k = adm.kpi;
  c.appendChild(html('h3', null, `Ontvangsten zonder gekoppelde factuur <span class="right">${adm.unmatched.length} regels</span>`));
  c.appendChild(html('p', 'sub', `Geld dat op de bank is binnengekomen en op een debiteur staat, maar nog niet aan een factuur is afgeletterd. Samen ${esc(eur(k.unmatched_total))}${k.unmatched_old_count ? `, waarvan ${k.unmatched_old_count} ontvangsten ouder dan 30 dagen` : ''}. Zolang dit open staat, lijkt de klant niet betaald te hebben en klopt de vervallen-lijst niet.`));
  if (!adm.unmatched.length){ c.appendChild(el('div', 'empty', k.unmatched_checked ? 'Alle ontvangsten zijn gekoppeld.' : 'Niet gecontroleerd: de lijst met ontvangsten zonder factuur is niet opgehaald.')); return c; }
  // per relatie
  const per = new Map();
  adm.unmatched.forEach(u => { const k2 = u.account || u.name; const o = per.get(k2) || {name:u.name, account:u.account, n:0, amount:0, oldest:u.date}; o.n++; o.amount += u.amount; if (u.date < o.oldest) o.oldest = u.date; per.set(k2, o); });
  const rows = [...per.values()].sort((a, b) => b.amount - a.amount);
  const tw = el('div', 'tbl'); const t = el('table');
  t.innerHTML = `<thead><tr><th>Relatie</th><th class="n">Niet gekoppeld</th><th class="n">Open facturen</th><th></th></tr></thead>`;
  const tb = el('tbody');
  rows.forEach(r => {
    const cu = adm.customers.find(x => x.id === r.account);
    const tr = el('tr');
    const tdn = el('td'); tdn.appendChild(el('div', 'name', r.name)); tdn.appendChild(el('div', 'meta', `${r.n} ontvangst${r.n === 1 ? '' : 'en'} · oudste ${dShort(r.oldest)}`)); tr.appendChild(tdn);
    tr.appendChild(el('td', 'n num', eur(r.amount)));
    tr.appendChild(el('td', 'n num', cu && cu.open ? eur(cu.open) : '–'));
    const td = el('td'); if (cu){ const b = el('button', 'btn sm', 'Dossier'); b.type = 'button'; b.addEventListener('click', () => openDossier(adm, cu.id)); td.appendChild(b); } tr.appendChild(td);
    tb.appendChild(tr);
  });
  t.appendChild(tb); tw.appendChild(t); c.appendChild(tw);
  const det = el('details', 'more'); det.appendChild(el('summary', null, 'Alle regels tonen'));
  const tw2 = el('div', 'tbl'); const t2 = el('table'); t2.innerHTML = '<thead><tr><th>Datum</th><th>Relatie</th><th>Omschrijving</th><th>Dagboek</th><th class="n">Boekstuk</th><th class="n">Bedrag</th></tr></thead>';
  const tb2 = el('tbody'); adm.unmatched.forEach(u => { const tr = el('tr'); tr.appendChild(el('td', 'num', dShort(u.date))); tr.appendChild(el('td', null, u.name || '')); tr.appendChild(el('td', null, u.description)); tr.appendChild(el('td', null, u.journal)); tr.appendChild(el('td', 'n num', String(u.entry || ''))); tr.appendChild(el('td', 'n num', eur(u.amount))); tb2.appendChild(tr); });
  t2.appendChild(tb2); tw2.appendChild(t2); det.appendChild(tw2); c.appendChild(det);
  return c;
}

/* ---------- aansluiting ---------- */
function cardReconciliation(adm){
  const c = el('div', 'card'); c.id = 'recon-' + adm.division;
  const k = adm.kpi, r = adm.reconciliation; const S = srcOf(adm);
  c.appendChild(html('h3', null, `Aansluiting met ${esc(S.name)} ${r.ok === true ? '<span class="badge ok">Sluit aan</span>' : r.ok === false ? '<span class="badge warn">Verschil</span>' : '<span class="badge na">Niet gecontroleerd</span>'}`));
  c.appendChild(html('p', 'sub', 'De cockpit rekent met bruto openstaande facturen. Exact toont per debiteur het saldo ná aftrek van ontvangen maar nog niet gekoppeld geld. Beide sluiten op elkaar aan.'));
  const f = el('div', 'facts');
  const fact = (lb, v, small) => { const d = el('div'); d.appendChild(el('div', 'lb', lb)); d.appendChild(html('div', 'v', esc(v) + (small ? ` <small>${esc(small)}</small>` : ''))); return d; };
  f.appendChild(fact('Open facturen', eur(k.open_total)));
  f.appendChild(fact('Ontvangen, niet gekoppeld', k.unmatched_checked ? '− ' + eur(k.unmatched_total) : 'niet gecontroleerd'));
  if (k.claims_total > 0) f.appendChild(fact('Storno of losse vordering', '+ ' + eur(k.claims_total)));
  f.appendChild(fact('Netto positie', eur(k.gl_net), `saldo debiteuren in ${S.short}`));
  if (r.exact_total != null) f.appendChild(fact('Exact ouderdomslijst', eur(r.exact_total), r.ok ? 'zelfde bedrag' : 'afwijkend'));
  c.appendChild(f);
  if (k.exact_overview){ const eo = k.exact_overview; c.appendChild(html('div', 'note', `Exact meldt in het overzicht openstaande posten <b>${eo.outstanding_receivable_count} regels</b> (facturen én losse ontvangsten samen) met een netto saldo van <b>${esc(eur(eo.outstanding_receivable_amount))}</b>. De ouderdomsgroepen in Exact zijn op factuurdatum gebaseerd; deze cockpit rekent met dagen na de vervaldatum, zoals gebruikelijk in debiteurenbeheer.`)); }
  if (r.rows && r.rows.length){
    const det = el('details', 'more'); det.appendChild(el('summary', null, 'Aansluiting per relatie tonen'));
    const tw = el('div', 'tbl'); const t = el('table'); t.innerHTML = `<thead><tr><th>Relatie</th><th class="n">Open facturen</th><th class="n">Niet gekoppeld</th><th class="n">Netto</th><th class="n">${esc(S.short)}</th><th class="n">Verschil</th></tr></thead>`;
    const tb = el('tbody'); r.rows.sort((a, b) => Math.abs(b.net) - Math.abs(a.net)).forEach(x => { const tr = el('tr'); tr.appendChild(el('td', null, x.name)); tr.appendChild(el('td', 'n num', eur(x.open))); tr.appendChild(el('td', 'n num', x.receipts || x.claims ? eur(x.receipts - x.claims) : '–')); tr.appendChild(el('td', 'n num', eur(x.net))); tr.appendChild(el('td', 'n num', x.exact == null ? '–' : eur(x.exact))); tr.appendChild(el('td', 'n num' + (x.diff && Math.abs(x.diff) >= 0.01 ? ' late' : ''), x.diff == null ? '–' : (Math.abs(x.diff) < 0.01 ? '0' : eur(x.diff)))); tb.appendChild(tr); });
    t.appendChild(tb); tw.appendChild(t); det.appendChild(tw); c.appendChild(det);
  }
  return c;
}

/* ---------- rekenhulp ---------- */
function rateOn(list, date){ let r = null; for (const x of list){ if (pd(x.from) <= date) r = x.pct; } return r == null ? list[0].pct : r; }
function interest(amount, from, to, list){
  // enkelvoudige rente per tariefperiode
  if (!(to > from) || amount <= 0) return {amount:0, segments:[]};
  const bounds = list.map(x => pd(x.from)).filter(d => d > from && d < to).sort((a, b) => a - b);
  const pts = [from, ...bounds, to]; let tot = 0; const seg = [];
  for (let i = 0; i < pts.length - 1; i++){ const a = pts[i], b = pts[i+1]; const days = daysBetween(a, b); const r = rateOn(list, a); const v = amount * r / 100 * days / 365; tot += v; seg.push({from:a, to:b, days, pct:r, amount:v}); }
  return {amount:tot, segments:seg};
}
function collectionCosts(amount, withVat){
  const L = D.legal; let rest = Math.max(0, amount), prev = 0, tot = 0;
  for (const s of L.staffel){ const cap = s.tot == null ? Infinity : s.tot; const part = Math.max(0, Math.min(amount, cap) - prev); tot += part * s.pct / 100; prev = cap; if (amount <= cap) break; }
  tot = Math.min(Math.max(tot, amount > 0 ? L.staffel_min : 0), L.staffel_max);
  if (withVat) tot *= 1.21;
  return tot;
}
function cardLegal(adm){
  const c = el('div', 'card'); c.id = 'legal-' + adm.division;
  const L = D.legal;
  c.appendChild(html('h3', null, 'Incassokosten en rente berekenen'));
  c.appendChild(html('p', 'sub', 'Buitengerechtelijke incassokosten volgens de wettelijke staffel en rente vanaf de vervaldatum. Voor bedrijven geldt de wettelijke handelsrente, voor consumenten de wettelijke rente. Bij consumenten mag je incassokosten pas rekenen na een correcte veertiendagenbrief.'));
  const form = el('div', 'calc');
  form.innerHTML = `
    <div class="field"><label for="lc-amt-${adm.division}">Hoofdsom</label><input id="lc-amt-${adm.division}" inputmode="decimal" value="5.000,00"></div>
    <div class="field"><label for="lc-due-${adm.division}">Vervaldatum</label><input id="lc-due-${adm.division}" type="date" value="${esc(iso(addDays(ASOF, -45)))}"></div>
    <div class="field"><label for="lc-to-${adm.division}">Berekenen tot</label><input id="lc-to-${adm.division}" type="date" value="${esc(D.asof)}"></div>
    <div class="field"><label for="lc-type-${adm.division}">Debiteur</label><select id="lc-type-${adm.division}"><option value="b2b">Bedrijf (handelsrente)</option><option value="b2c">Consument (wettelijke rente)</option></select></div>
    <div class="field"><label for="lc-vat-${adm.division}">Btw over incassokosten</label><select id="lc-vat-${adm.division}"><option value="0">Nee</option><option value="1">Ja</option></select></div>`;
  c.appendChild(form);
  const out = el('div', 'calc-out'); c.appendChild(out);
  const tbl = html('details', 'more', `<summary>Staffel en tarieven</summary>`);
  const tw = el('div', 'tbl'); const t = el('table');
  let rows = ''; let prev = 0; L.staffel.forEach(s => { rows += `<tr><td>${s.tot == null ? 'boven ' + esc(eur0(prev)) : (prev ? 'van ' + esc(eur0(prev)) + ' tot ' : 'tot ') + esc(eur0(s.tot))}</td><td class="n num">${s.pct}%</td></tr>`; prev = s.tot; });
  t.innerHTML = `<thead><tr><th>Deel van de hoofdsom</th><th class="n">Percentage</th></tr></thead><tbody>${rows}<tr><td>Minimum ${esc(eur0(L.staffel_min))}, maximum ${esc(eur0(L.staffel_max))}</td><td></td></tr></tbody>`;
  tw.appendChild(t); tbl.appendChild(tw);
  const t2 = el('table'); t2.innerHTML = `<thead><tr><th>Vanaf</th><th class="n">Handelsrente (bedrijven)</th><th class="n">Wettelijke rente (consumenten)</th></tr></thead><tbody>${L.handelsrente.map(h => `<tr><td class="num">${esc(dShort(h.from))}</td><td class="n num">${h.pct}%</td><td class="n num">${(L.wettelijke_rente.find(w => w.from === h.from) || {}).pct != null ? (L.wettelijke_rente.find(w => w.from === h.from).pct + '%') : ''}</td></tr>`).join('')}</tbody>`;
  const tw2 = el('div', 'tbl'); tw2.style.marginTop = '8px'; tw2.appendChild(t2); tbl.appendChild(tw2);
  tbl.appendChild(html('p', 'sub', esc(L.toelichting) + ' Veertiendagenbrief (consumenten): noem de exacte incassokosten en gebruik de formulering "' + esc(L.wik_zin) + '".'));
  c.appendChild(tbl);
  const calc = () => {
    const amt = parseAmount($('#lc-amt-' + adm.division, form).value);
    const due = pd($('#lc-due-' + adm.division, form).value) || ASOF; const to = pd($('#lc-to-' + adm.division, form).value) || ASOF;
    const b2c = $('#lc-type-' + adm.division, form).value === 'b2c'; const vat = $('#lc-vat-' + adm.division, form).value === '1';
    const list = b2c ? L.wettelijke_rente : L.handelsrente;
    const r = interest(amt, due, to, list); const cost = collectionCosts(amt, vat);
    const days = Math.max(0, daysBetween(due, to));
    out.innerHTML = `
      <div><div class="lb">Dagen te laat</div><div class="v">${days}</div></div>
      <div><div class="lb">Rente</div><div class="v">${esc(eur(r.amount))}</div><div class="meta">${r.segments.map(s => s.pct + '% over ' + s.days + ' dgn').join(' + ') || 'nog niet vervallen'}</div></div>
      <div><div class="lb">Incassokosten</div><div class="v">${esc(eur(cost))}</div><div class="meta">${vat ? 'inclusief 21% btw' : 'exclusief btw'}${b2c ? ' · pas na veertiendagenbrief' : ''}</div></div>
      <div><div class="lb">Totaal te vorderen</div><div class="v">${esc(eur(amt + r.amount + cost))}</div></div>`;
  };
  $$('input,select', form).forEach(i => i.addEventListener('input', calc));
  calc();
  return c;
}

/* ---------- voettekst ---------- */
function renderFooter(){
  const f = $('#foot'); const adm0 = D.admins[0]; const S = srcOf(adm0);
  f.innerHTML = `
    <h4>Werkwijze</h4>
    <p>Deze cockpit is een momentopname uit ${esc(S.name)} op ${esc(dLong(D.asof))} (gegenereerd ${esc(D.generated.replace('T', ' om '))}), opgehaald via ${esc(S.connector)}. ${esc(S.werkwijze)}${adm0.from_date ? ` De cockpit kijkt naar boekingen vanaf ${esc(dLong(adm0.from_date))}.` : ''} Ouderdom wordt gerekend in dagen na de vervaldatum. Notities, toezeggingen, disputen, regelingen en verzonden herinneringen die je hier vastlegt, blijven alleen in deze browser bewaard en staan niet in Exact.</p>
    <h4>Definities</h4>
    <dl>
      <dt>DSO</dt><dd>Days Sales Outstanding, countback-methode: het aantal dagen gefactureerde omzet dat in het debiteurensaldo zit. Robuust bij wisselend factuurvolume.</dd>
      <dt>BPDSO en ADD</dt><dd>Best possible DSO rekent alleen met niet-vervallen posten; ADD (average days delinquent) is DSO min BPDSO.</dd>
      <dt>CEI</dt><dd>Collection Effectiveness Index over het lopende jaar: het deel van het inbare geld dat ook echt geïnd is. 80% of hoger geldt als goed.</dd>
      <dt>Betaalprofiel</dt><dd>Op basis van afgeletterde facturen: op tijd (mediaan uiterlijk 3 dagen na vervaldatum en minder dan een derde te laat), wisselend, of structureel laat (mediaan meer dan 15 dagen te laat of meer dan twee derde te laat). Massale afletterdagen tellen niet mee. Een klant met posten langer dan 30 dagen vervallen is nooit "op tijd".</dd>
      <dt>Verwachte betaling</dt><dd>Vervaldatum plus de mediane overschrijding van de klant (minimaal twee betalingen bekend), anders die van de portefeuille. Vervallen posten zonder betaling krijgen een inhaaldatum na opvolging; posten langer dan 60 dagen vervallen of van structureel late betalers tellen als onzeker.</dd>
      <dt>Incasso-opdracht</dt><dd>Posten die in een incasso-opdracht zijn verwerkt maar nog niet zijn ontvangen (status 40) tellen als openstaand. Ze sturen geen fase of prioriteit en staan niet in de herinneringen.</dd>
      <dt>Fase</dt><dd>Opvolgfase op de oudste vervallen post die niet al via incasso loopt: 1 tot 14 dagen eerste herinnering, 15 tot 30 tweede herinnering, 31 tot 60 aanmaning, 61 tot 90 ingebrekestelling, daarna incasso.</dd>
      <dt>Prioriteit</dt><dd>Vervallen bedrag, gewogen met ouderdom (1 + dagen/30) en betaalprofiel (structureel laat ×1,3, op tijd ×0,8), plus een klein gewicht voor posten die binnen een week vervallen.</dd>
    </dl>
    <p>Bedragen in euro, stand per peildatum; de analyse-omgeving kan tot een dag achterlopen op Exact. De rekenhulp geeft indicaties en vervangt geen juridisch advies.</p>` +
    (D.admins.some(a => a.demo) ? `<p><b>Demo.</b> Deze cockpit toont een volledig fictieve administratie met verzonnen bedrijfsnamen, bedragen en betaalgedrag, bedoeld om de werking te laten zien. Overeenkomsten met bestaande bedrijven zijn toeval. Op een echte administratie komen alle cijfers rechtstreeks uit ${esc(S.name)}.</p>` : '');
}
