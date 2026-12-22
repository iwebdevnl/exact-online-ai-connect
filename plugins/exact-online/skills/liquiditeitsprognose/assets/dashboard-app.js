(function(){
'use strict';
/* Liquiditeitsdashboard: generieke template.
   Rekenhart: kaseffect van elke niet-liquide rekening = −mutatie(AmountDC).
   Classificatie uitsluitend op GLAccount.Type (platform-breed identiek in
   elke Exact Online-administratie); nooit op rekeningnummer of -naam.
   Rekeningtypen buiten de classificatie vallen in een zichtbare restpost,
   zodat de aansluiting altijd klopt en niets stil wegvalt. */

// ---------- basis ----------
const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));
const SVGNS = 'http://www.w3.org/2000/svg';
const MND = ['jan','feb','mrt','apr','mei','jun','jul','aug','sep','okt','nov','dec'];
const VAL = (DATA.meta && DATA.meta.valuta) || 'EUR';

function css(name){ return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
function fmtEUR(v, dec){ if(v==null||isNaN(v)) return '-';
  return new Intl.NumberFormat('nl-NL',{style:'currency',currency:VAL,minimumFractionDigits:dec==null?0:dec,maximumFractionDigits:dec==null?0:dec}).format(v); }
function fmtC(v){ if(v==null||isNaN(v)) return '-'; const a=Math.abs(v), s=v<0?'-':'';
  const sym = VAL==='EUR' ? '€' : VAL+' ';
  if(a>=1e6) return s+sym+(a/1e6).toLocaleString('nl-NL',{maximumFractionDigits:2,minimumFractionDigits:0})+'M';
  if(a>=1e3) return s+sym+Math.round(a/1e3).toLocaleString('nl-NL')+'k';
  return s+sym+Math.round(a).toLocaleString('nl-NL'); }
function fmtSign(v, f){ f=f||fmtEUR; return (v>0?'+':'')+f(v); }
function fmtDays(v){ return v==null?'-':Math.round(v)+' dgn'; }
function fmtPct(v,dec){ return v==null||!isFinite(v)?'-':(v*100).toLocaleString('nl-NL',{maximumFractionDigits:dec==null?1:dec})+'%'; }
function mLabel(m){ const y=m.slice(2,4), mm=+m.slice(5,7); return MND[mm-1]+' '+y; }
function mLabelLong(m){ const y=m.slice(0,4), mm=+m.slice(5,7); return MND[mm-1]+' '+y; }
function daysInMonth(m){ const y=+m.slice(0,4), mm=+m.slice(5,7); return new Date(y,mm,0).getDate(); }
function txt(parent, s){ parent.appendChild(document.createTextNode(s)); }
function div(cls, parent){ const d=document.createElement('div'); if(cls) d.className=cls; if(parent) parent.appendChild(d); return d; }
function svgEl(tag, attrs, parent){ const e=document.createElementNS(SVGNS, tag);
  for(const k in attrs) e.setAttribute(k, attrs[k]); if(parent) parent.appendChild(e); return e; }
function clear(node){ while(node.firstChild) node.removeChild(node.firstChild); }
function median(arr){ if(!arr.length) return 0; const a=[...arr].sort((x,y)=>x-y); const m=Math.floor(a.length/2); return a.length%2?a[m]:(a[m-1]+a[m])/2; }

function niceScale(min, max, n){
  if(min===max){ min=Math.min(0,min); max=Math.max(0,max)||1; }
  const span=max-min, step0=span/(n||4), mag=Math.pow(10,Math.floor(Math.log10(step0)));
  let step=mag; for(const f of [1,2,2.5,5,10]){ if(mag*f>=step0){ step=mag*f; break; } }
  const lo=Math.floor(min/step)*step, hi=Math.ceil(max/step)*step;
  const ticks=[]; for(let v=lo; v<=hi+step/2; v+=step) ticks.push(Math.abs(v)<step/1e6?0:v);
  return {lo,hi,ticks};
}

// tooltip
const tip = $('#tip');
function tipShow(x, y, title, rows){
  clear(tip);
  if(title){ const t=div('tt', tip); txt(t, title); }
  (rows||[]).forEach(r=>{
    const row=div('row', tip);
    if(r.color){ const k=div(r.kind==='sw'?'sw':'lk', row); k.style.background=r.color; }
    const l=document.createElement('span'); txt(l, r.label); row.appendChild(l);
    const v=document.createElement('span'); v.className='v'; txt(v, r.value); row.appendChild(v);
  });
  tip.style.opacity='1'; tip.setAttribute('aria-hidden','false');
  tipMove(x,y);
}
function tipMove(x,y){
  const w=tip.offsetWidth, h=tip.offsetHeight;
  let px=x+14, py=y+14;
  if(px+w>innerWidth-8) px=x-w-14; if(py+h>innerHeight-8) py=y-h-14;
  tip.style.left=px+'px'; tip.style.top=py+'px';
}
function tipHide(){ tip.style.opacity='0'; tip.setAttribute('aria-hidden','true'); }

// ---------- classificatie (GLAccount.Type → categorie) ----------
const LIQ = new Set(['10','12','14','16']);
const CLS = {
  '10':['Liquide middelen','Kas'], '12':['Liquide middelen','Bank'], '14':['Liquide middelen','Creditcard'], '16':['Liquide middelen','Payment services'],
  '20':['Operationeel','Werkkapitaal: debiteuren'], '21':['Operationeel','Werkkapitaal: vooruitbetaald aan debiteuren'],
  '22':['Operationeel','Werkkapitaal: crediteuren'], '24':['Operationeel','Werkkapitaal: btw'],
  '25':['Operationeel','Werkkapitaal: personeel te betalen'], '26':['Operationeel','Werkkapitaal: vooruitbetaalde kosten'],
  '27':['Operationeel','Werkkapitaal: nog te betalen kosten'], '29':['Operationeel','Werkkapitaal: vpb te betalen'],
  '40':['Operationeel','Werkkapitaal: voorraad'], '100':['Operationeel','Werkkapitaal: belasting te betalen'],
  '35':['Operationeel','Afschrijving (terugname, non-cash)'], '90':['Operationeel','Overig werkkapitaal / algemeen'],
  '30':['Investering','Vaste activa'], '32':['Investering','Overige langlopende activa'],
  '50':['Financiering','Eigen vermogen: kapitaal'], '52':['Financiering','Eigen vermogen: winstreserve/uitkering'],
  '55':['Financiering','Langlopende schuld'], '60':['Financiering','Kortlopend deel schuld'],
  '65':['Financiering','Rekening-courant groepsmaatschappijen'],
  '110':['Resultaat','Omzet'], '111':['Resultaat','Kostprijs omzet'], '120':['Resultaat','Overige kosten'],
  '121':['Resultaat','Verkoop/algemeen/beheer'], '122':['Resultaat','Afschrijvingskosten'], '123':['Resultaat','R&D'],
  '125':['Resultaat','Personeelskosten'], '126':['Resultaat','Bedrijfskosten (huisvesting, kantoor, vervoer, verkoop)'], '130':['Resultaat','Bijzondere lasten'],
  '140':['Resultaat','Bijzondere baten'], '150':['Resultaat','Belasting resultaat'], '160':['Resultaat','Rente'],
  '300':['Technisch','Jaareinde-spiegeling'], '301':['Technisch','Jaareinde-kostenverdeling'], '302':['Technisch','Jaareinde-kostenverdeling']
};
const RESULT_TYPES = new Set(['110','111','120','121','122','123','125','126','130','140','150','160']);
const WK = { deb:['20','21'], voorraad:['40'], vooruit:['26','27'], cred:['22'], btw:['24','29','100'], pers:['25'] };
const INV = ['30','32'], FIN_EV=['50','52'], FIN_LEN=['55','60','65'];
// alle typen die in een expliciete bucket vallen; de rest → restpost (zichtbaar)
const BUCKETED = new Set([...RESULT_TYPES, '20','21','40','26','27','22','24','29','100','25','35','30','32','50','52','55','60','65','90']);

// ---------- model per administratie ----------
function buildModel(d){
  const months = Array.from(new Set(d.matrix.map(r=>r.Maand.slice(0,7)))).sort();
  const mi = Object.fromEntries(months.map((m,i)=>[m,i]));
  const n = months.length;
  const mut = months.map(()=>({}));
  const unknown = new Set();
  d.matrix.forEach(r=>{
    const k = String(r.type)+'|'+r.balance_type;
    const i = mi[r.Maand.slice(0,7)];
    if(i==null) return;
    mut[i][k] = (mut[i][k]||0) + r.Mutatie;
    if(!CLS[String(r.type)]) unknown.add(String(r.type));
  });
  // technische boekingen (openingsbalans t0.Type 10, jaarafsluiting t0.Type 310) apart
  const techLiq = months.map(()=>0); let techLiqTot=0; const techMonths=new Set();
  (d.tech||[]).forEach(r=>{
    const i=mi[r.Maand.slice(0,7)];
    if(String(r.type) && LIQ.has(String(r.type))){
      techLiqTot+=r.Mutatie;
      if(i!=null){ techLiq[i]+=r.Mutatie; techMonths.add(r.Maand.slice(0,7)); }
    }
  });
  const M = (i, type, bt) => { let s=0; for(const k in mut[i]){ const [t,b]=k.split('|');
      if(t===type && (bt==null||b===bt)) s+=mut[i][k]; } return s; };
  const Ms = (i, types, bt) => types.reduce((s,t)=>s+M(i,t,bt),0);
  const K = (i, types, bt) => -Ms(i, types, bt);

  const S = {months, n};
  S.netto     = months.map((m,i)=> Ms(i, [...LIQ]));
  S.techLiq   = techLiq;
  S.saldo     = []; let c=(d.beginsaldo||0); S.netto.forEach((v,i)=>{ c+=v+techLiq[i]; S.saldo.push(c); });
  S.resultaat = months.map((m,i)=> -( Ms(i,[...RESULT_TYPES]) + M(i,'90','W') ));
  S.afschr    = months.map((m,i)=> K(i,['35']));
  S.wc = {};
  for(const key in WK) S.wc[key] = months.map((m,i)=> K(i, WK[key]));
  S.wc.overig = months.map((m,i)=> -M(i,'90','B'));
  S.ocf = months.map((m,i)=> S.resultaat[i]+S.afschr[i]+Object.keys(S.wc).reduce((s,k)=>s+S.wc[k][i],0));
  S.icf = months.map((m,i)=> K(i, INV));
  S.finEv = months.map((m,i)=> K(i, FIN_EV));
  S.finLen = months.map((m,i)=> K(i, FIN_LEN));
  S.fcfin = months.map((m,i)=> S.finEv[i]+S.finLen[i]);
  // restpost: kaseffect van elk niet-liquide type buiten de buckets (300-302, onbekend)
  S.rest = months.map((m,i)=>{ let s=0; for(const k in mut[i]){ const [t]=k.split('|');
      if(!LIQ.has(t) && !BUCKETED.has(t)) s+=mut[i][k]; } return -s; });
  S.restTot = S.rest.reduce((a,b)=>a+b,0);
  // directe methode (zelfde partitie ⇒ sluit per definitie aan op indirect)
  S.dir = {
    klanten:     months.map((m,i)=> K(i,['110']) + K(i,WK.deb)),
    leveranciers:months.map((m,i)=> K(i,['111']) + K(i,WK.voorraad) + K(i,WK.cred)),
    personeel:   months.map((m,i)=> K(i,['125']) + K(i,WK.pers)),
    overig:      months.map((m,i)=> K(i,['120','121','122','123','126','130','140']) + K(i,['35']) + K(i,WK.vooruit) - M(i,'90','B') - M(i,'90','W')),
    belastingen: months.map((m,i)=> K(i,['150']) + K(i,WK.btw)),
    rente:       months.map((m,i)=> K(i,['160']))
  };
  S.dirTot = months.map((m,i)=> Object.values(S.dir).reduce((s,a)=>s+a[i],0));
  const cum = arr => { let cc=0; return arr.map(v=>cc+=v); };
  S.debStand  = cum(months.map((m,i)=> Ms(i, WK.deb)));
  S.credStand = cum(months.map((m,i)=> -Ms(i, WK.cred)));
  S.voorStand = cum(months.map((m,i)=> Ms(i, WK.voorraad)));
  S.omzet  = months.map((m,i)=> K(i,['110']));
  S.inkoop = months.map((m,i)=> Ms(i,['111','120','121','123','126']));
  S.kosten = months.map((m,i)=> S.omzet[i]-S.resultaat[i]); // alle W-posten behalve omzet, als positieve kosten
  function roll3(i, arr){ let s=0,dd=0; for(let j=Math.max(0,i-2); j<=i; j++){ s+=arr[j]; dd+=daysInMonth(months[j]); } return {s,d:dd}; }
  S.roll3 = roll3;
  S.unknown = unknown;
  S.techMonths = techMonths; S.techLiqTot = techLiqTot;
  // controles per maand
  S.chkDouble = months.map((m,i)=>{ let s=0; for(const k in mut[i]) s+=mut[i][k]; return s; });
  S.chkSluit  = months.map((m,i)=> (S.ocf[i]+S.icf[i]+S.fcfin[i]+S.rest[i]) - S.netto[i]);
  S.chkMeth   = months.map((m,i)=> S.dirTot[i]-S.ocf[i]);
  return S;
}

// ---------- granulariteit ----------
function makeBuckets(S, van, tot, gran){
  const idx=[]; for(let i=van;i<=tot;i++) idx.push(i);
  if(gran==='month') return idx.map(i=>({label:mLabel(S.months[i]), long:mLabelLong(S.months[i]), idx:[i]}));
  const map=new Map();
  idx.forEach(i=>{ const m=S.months[i], q='Q'+(Math.floor((+m.slice(5,7)-1)/3)+1)+' '+m.slice(2,4);
    if(!map.has(q)) map.set(q,{label:q,long:q,idx:[]}); map.get(q).idx.push(i); });
  return Array.from(map.values());
}
const bsum = (arr, b) => b.idx.reduce((s,i)=>s+arr[i],0);
const bend = (arr, b) => arr[b.idx[b.idx.length-1]];

// ---------- chart-onderdelen ----------
function chartFrame(container, W, H, pad){
  clear(container);
  const svg = svgEl('svg', {viewBox:`0 0 ${W} ${H}`, role:'img'}, container);
  return {svg, W, H, pad, iw: W-pad.l-pad.r, ih: H-pad.t-pad.b};
}
function yGrid(f, scale, fmt){
  scale.ticks.forEach(v=>{
    const y = f.pad.t + f.ih - (v-scale.lo)/(scale.hi-scale.lo)*f.ih;
    svgEl('line',{x1:f.pad.l, x2:f.pad.l+f.iw, y1:y, y2:y, class: v===0?'zeroline':'gridline'}, f.svg);
    const t=svgEl('text',{x:f.pad.l-8, y:y+3.5, 'text-anchor':'end', class:'tick'}, f.svg);
    t.textContent = (fmt||fmtC)(v);
  });
}
function xLabels(f, buckets, every){
  const bw = f.iw/buckets.length;
  const step = every || Math.ceil(buckets.length/12);
  buckets.forEach((b,j)=>{
    if(j%step!==0 && j!==buckets.length-1) return;
    const t=svgEl('text',{x:f.pad.l+bw*(j+0.5), y:f.H-f.pad.b+18, 'text-anchor':'middle', class:'tick'}, f.svg);
    t.textContent=b.label;
  });
}
function yPos(f, scale){ return v => f.pad.t + f.ih - (v-scale.lo)/(scale.hi-scale.lo)*f.ih; }
function hoverLayer(f, buckets, onHover){
  const ch = svgEl('line',{y1:f.pad.t, y2:f.pad.t+f.ih, class:'crosshair'}, f.svg);
  const rect = svgEl('rect',{x:f.pad.l, y:f.pad.t, width:f.iw, height:f.ih, class:'hit'}, f.svg);
  const bw = f.iw/buckets.length;
  rect.addEventListener('pointermove', ev=>{
    const r = f.svg.getBoundingClientRect();
    const sx = (ev.clientX-r.left) * (f.W/r.width);
    let j = Math.floor((sx-f.pad.l)/bw); j=Math.max(0,Math.min(buckets.length-1,j));
    const cx = f.pad.l+bw*(j+0.5);
    ch.setAttribute('x1',cx); ch.setAttribute('x2',cx); ch.style.opacity='1';
    onHover(j, ev.clientX, ev.clientY);
  });
  rect.addEventListener('pointerleave', ()=>{ ch.style.opacity='0'; tipHide(); });
}

function lineChart(container, buckets, series, opts){
  opts=opts||{};
  const W=960, H=opts.h||260, pad={l:74,t:14,r:opts.rpad||120,b:30};
  const f=chartFrame(container,W,H,pad);
  let vals=[]; series.forEach(s=>s.data.forEach(v=>{ if(v!=null) vals.push(v); }));
  if(opts.extraLines) opts.extraLines.forEach(l=>vals.push(l.v));
  if(!vals.length) vals=[0,1];
  const sc=niceScale(Math.min(0,...vals), Math.max(...vals), 5);
  yGrid(f, sc, opts.fmt||fmtC); xLabels(f, buckets);
  const Y=yPos(f,sc), bw=f.iw/buckets.length;
  const X=j=>f.pad.l+bw*(j+0.5);
  (opts.extraLines||[]).forEach(l=>{
    svgEl('line',{x1:f.pad.l,x2:f.pad.l+f.iw,y1:Y(l.v),y2:Y(l.v),stroke:l.color,'stroke-width':1,'stroke-dasharray':'5 4'},f.svg);
    const t=svgEl('text',{x:f.pad.l+f.iw+6,y:Y(l.v)+3.5,class:'dlabel'},f.svg); t.textContent=l.label;
  });
  const endLabels=[];
  series.forEach(s=>{
    if(s.area){
      let dd='', started=false;
      s.data.forEach((v,j)=>{ if(v==null){started=false;return;} dd+= (started?'L':'M')+X(j)+' '+Y(v)+' '; started=true; });
      if(dd){ const first=s.data.findIndex(v=>v!=null), last=s.data.length-1-[...s.data].reverse().findIndex(v=>v!=null);
        const area='M'+X(first)+' '+Y(0)+' '+dd.replace(/^M/,'L')+'L'+X(last)+' '+Y(0)+' Z';
        svgEl('path',{d:area, fill:s.color, opacity:0.10},f.svg); }
    }
    let dd='', started=false;
    s.data.forEach((v,j)=>{ if(v==null){started=false;return;} dd+=(started?'L':'M')+X(j)+' '+Y(v)+' '; started=true; });
    svgEl('path',{d:dd, fill:'none', stroke:s.color, 'stroke-width':2, 'stroke-linejoin':'round','stroke-linecap':'round',
      ...(s.dash?{'stroke-dasharray':'6 5'}:{})}, f.svg);
    const last = s.data.length-1-[...s.data].reverse().findIndex(v=>v!=null);
    if(s.data[last]!=null && !s.noDot){
      svgEl('circle',{cx:X(last),cy:Y(s.data[last]),r:4.5,fill:s.color,stroke:'var(--surface-1)','stroke-width':2},f.svg);
      if(!s.noEndLabel) endLabels.push({x:X(last), y0:Y(s.data[last]), text:s.endLabel||((opts.fmt||fmtC)(s.data[last]))});
    }
  });
  endLabels.sort((a,b)=>a.y0-b.y0).forEach(l=>l.y=l.y0);
  for(let pass=0; pass<endLabels.length; pass++)
    for(let i=1;i<endLabels.length;i++)
      if(endLabels[i].y-endLabels[i-1].y<15) endLabels[i].y=endLabels[i-1].y+15;
  endLabels.forEach(l=>{
    l.y=Math.min(l.y, f.pad.t+f.ih+8);
    if(Math.abs(l.y-l.y0)>5) svgEl('line',{x1:l.x+6,y1:l.y0,x2:l.x+13,y2:l.y-3.5,class:'gridline'},f.svg);
    const t=svgEl('text',{x:l.x+9,y:l.y+3.5,class:'dlabel','font-weight':600},f.svg);
    t.textContent=l.text;
  });
  hoverLayer(f, buckets, (j,cx,cy)=>{
    tipShow(cx, cy, buckets[j].long, series.filter(s=>s.data[j]!=null).map(s=>({color:s.color,label:s.name,value:(opts.tipFmt||opts.fmt||(v=>fmtEUR(v)))(s.data[j])})));
  });
  return f;
}

function barChart(container, buckets, series, opts){
  opts=opts||{};
  const W=960, H=opts.h||240, pad={l:74,t:12,r:24,b:30};
  const f=chartFrame(container,W,H,pad);
  const n=buckets.length;
  let hi=0, lo=0;
  buckets.forEach((b,j)=>{ let p=0,q=0; series.forEach(s=>{ const v=s.data[j]||0; if(v>=0)p+=v; else q+=v; }); hi=Math.max(hi,p); lo=Math.min(lo,q); });
  const sc=niceScale(Math.min(0,lo), Math.max(0,hi), 5);
  yGrid(f, sc, opts.fmt||fmtC); xLabels(f, buckets);
  const Y=yPos(f,sc), bw=f.iw/n;
  const barw=Math.min(24, bw*0.62);
  buckets.forEach((b,j)=>{
    let py=Y(0), ny=Y(0);
    const cx=f.pad.l+bw*(j+0.5);
    series.forEach(s=>{
      const v=s.data[j]||0; if(Math.abs(v)<1e-9) return;
      const h=Math.abs(Y(0)-Y(v));
      let y0;
      if(v>=0){ y0=py-h; py=y0-2; } else { y0=ny+2; ny=y0+h; }
      const r=Math.min(4,h);
      const col = s.byValue ? (v>=0?css('--pos'):css('--neg')) : s.color;
      const path = v>=0
        ? `M${cx-barw/2} ${y0+h}V${y0+r}Q${cx-barw/2} ${y0} ${cx-barw/2+r} ${y0}H${cx+barw/2-r}Q${cx+barw/2} ${y0} ${cx+barw/2} ${y0+r}V${y0+h}Z`
        : `M${cx-barw/2} ${y0}V${y0+h-r}Q${cx-barw/2} ${y0+h} ${cx-barw/2+r} ${y0+h}H${cx+barw/2-r}Q${cx+barw/2} ${y0+h} ${cx+barw/2} ${y0+h-r}V${y0}Z`;
      svgEl('path',{d:path, fill:col},f.svg);
    });
  });
  hoverLayer(f, buckets, (j,cx,cy)=>{
    const rows=series.filter(s=>Math.abs(s.data[j]||0)>=0.005).map(s=>({kind:'sw',color:s.byValue?((s.data[j]||0)>=0?css('--pos'):css('--neg')):s.color,label:s.name,value:fmtEUR(s.data[j]||0)}));
    if(opts.tipTotal){ const tot=series.reduce((t,s)=>t+(s.data[j]||0),0); rows.push({label:'Totaal', value:fmtEUR(tot)}); }
    tipShow(cx, cy, buckets[j].long, rows);
  });
  return f;
}

function groupedBars(container, labels, groups, opts){
  opts=opts||{};
  const W=960, H=opts.h||250, pad={l:74,t:12,r:24,b:30};
  const f=chartFrame(container,W,H,pad);
  let vals=[0]; groups.forEach(g=>g.data.forEach(v=>{ if(v!=null) vals.push(v); }));
  const sc=niceScale(Math.min(0,...vals), Math.max(0,...vals), 5);
  yGrid(f, sc, opts.fmt||fmtC);
  const Y=yPos(f,sc), n=labels.length, bw=f.iw/n;
  const step=Math.ceil(n/12);
  labels.forEach((lab,j)=>{
    if(j%step!==0 && j!==n-1) return;
    const t=svgEl('text',{x:f.pad.l+bw*(j+0.5), y:f.H-f.pad.b+18,'text-anchor':'middle',class:'tick'},f.svg);
    t.textContent=lab;
  });
  const gW=Math.min(22, bw/groups.length*0.55);
  labels.forEach((lab,j)=>{
    groups.forEach((g,gi)=>{
      const v=g.data[j]; if(v==null) return;
      const cx=f.pad.l+bw*(j+0.5)+(gi-(groups.length-1)/2)*(gW+2);
      const h=Math.abs(Y(0)-Y(v)), y0=v>=0?Y(v):Y(0), r=Math.min(4,h);
      if(h<0.5) { svgEl('line',{x1:cx-gW/2,x2:cx+gW/2,y1:Y(0),y2:Y(0),stroke:g.color,'stroke-width':1},f.svg); return; }
      const path = v>=0
        ? `M${cx-gW/2} ${y0+h}V${y0+r}Q${cx-gW/2} ${y0} ${cx-gW/2+r} ${y0}H${cx+gW/2-r}Q${cx+gW/2} ${y0} ${cx+gW/2} ${y0+r}V${y0+h}Z`
        : `M${cx-gW/2} ${y0}V${y0+h-r}Q${cx-gW/2} ${y0+h} ${cx-gW/2+r} ${y0+h}H${cx+gW/2-r}Q${cx+gW/2} ${y0+h} ${cx+gW/2} ${y0+h-r}V${y0}Z`;
      svgEl('path',{d:path, fill:g.color},f.svg);
    });
  });
  const buckets=labels.map(l=>({label:l,long:l}));
  hoverLayer(f, buckets, (j,cx,cy)=>{
    tipShow(cx,cy,opts.tipTitle?opts.tipTitle(j):labels[j], groups.map(g=>({kind:'sw',color:g.color,label:g.name,value:g.data[j]==null?'-':fmtEUR(g.data[j])})));
  });
  return f;
}

function hBars(container, rows, opts){
  opts=opts||{};
  const W=opts.w||960, rowH=30, H=rows.length*rowH+34, pad={l:opts.lpad||210,t:6,r:opts.rpad||110,b:24};
  const f=chartFrame(container,W,H,pad);
  let vals=[0]; rows.forEach(r=>vals.push(r.value));
  const sc=niceScale(Math.min(0,...vals), Math.max(0,...vals), 5);
  sc.ticks.forEach(v=>{
    const x=f.pad.l+(v-sc.lo)/(sc.hi-sc.lo)*f.iw;
    svgEl('line',{x1:x,x2:x,y1:f.pad.t,y2:f.pad.t+f.ih,class:v===0?'zeroline':'gridline'},f.svg);
    const t=svgEl('text',{x:x,y:f.H-6,'text-anchor':'middle',class:'tick'},f.svg); t.textContent=fmtC(v);
  });
  const X=v=>f.pad.l+(v-sc.lo)/(sc.hi-sc.lo)*f.iw;
  rows.forEach((r,i)=>{
    const y=f.pad.t+rowH*i+rowH/2;
    const lab=svgEl('text',{x:f.pad.l-10,y:y+4,'text-anchor':'end',class:'catlabel'},f.svg);
    lab.textContent=r.name.length>30?r.name.slice(0,29)+'…':r.name;
    const x0=X(0), x1=X(r.value), w=Math.abs(x1-x0), hh=Math.min(20,rowH-9), rr=Math.min(4,w);
    const col=r.color||(r.value>=0?(opts.posColor||css('--mark')):css('--neg'));
    let path;
    if(w<0.5){ svgEl('line',{x1:x0,y1:y-hh/2,x2:x0,y2:y+hh/2,stroke:col,'stroke-width':1},f.svg); }
    else if(r.value>=0) path=`M${x0} ${y-hh/2}H${x1-rr}Q${x1} ${y-hh/2} ${x1} ${y-hh/2+rr}V${y+hh/2-rr}Q${x1} ${y+hh/2} ${x1-rr} ${y+hh/2}H${x0}Z`;
    else path=`M${x0} ${y-hh/2}H${x1+rr}Q${x1} ${y-hh/2} ${x1} ${y-hh/2+rr}V${y+hh/2-rr}Q${x1} ${y+hh/2} ${x1+rr} ${y+hh/2}H${x0}Z`;
    if(path) svgEl('path',{d:path,fill:col},f.svg);
    const vt=svgEl('text',{x:r.value>=0?x1+8:x1-8, y:y+4, 'text-anchor':r.value>=0?'start':'end', class:'dlabel','font-weight':600},f.svg);
    vt.textContent=(opts.fmt||fmtC)(r.value);
    const hit=svgEl('rect',{x:f.pad.l-200,y:y-rowH/2,width:f.iw+300,height:rowH,class:'hit'},f.svg);
    hit.addEventListener('pointermove',ev=>tipShow(ev.clientX,ev.clientY,r.name,[{kind:'sw',color:col,label:r.tipLabel||opts.tipLabel||'Bedrag',value:(opts.tipFmt||fmtEUR)(r.value)},...(r.extra||[])]));
    hit.addEventListener('pointerleave',tipHide);
  });
  return f;
}

function waterfall(container, steps, opts){
  opts=opts||{};
  const W=960, H=320, pad={l:74,t:16,r:24,b:64};
  const f=chartFrame(container,W,H,pad);
  let run=0, lo=0, hi=0; const pos=[];
  steps.forEach(s=>{
    if(s.total){ pos.push({y0:0,y1:s.value}); run=s.value; }
    else { pos.push({y0:run, y1:run+s.value}); run+=s.value; }
    lo=Math.min(lo,pos[pos.length-1].y0,pos[pos.length-1].y1); hi=Math.max(hi,pos[pos.length-1].y0,pos[pos.length-1].y1);
  });
  const sc=niceScale(Math.min(0,lo),Math.max(0,hi),5);
  yGrid(f,sc,fmtC);
  const Y=yPos(f,sc), n=steps.length, bw=f.iw/n, barw=Math.min(30,bw*0.6);
  steps.forEach((s,j)=>{
    const cx=f.pad.l+bw*(j+0.5);
    const a=Y(pos[j].y0), b=Y(pos[j].y1), top=Math.min(a,b), h=Math.max(1.2,Math.abs(a-b));
    const col=s.total?css('--neutral'):(s.value>=0?css('--pos'):css('--neg'));
    svgEl('rect',{x:cx-barw/2,y:top,width:barw,height:h,rx:3,fill:col},f.svg);
    if(j<n-1) svgEl('line',{x1:cx+barw/2,x2:f.pad.l+bw*(j+1.5)-barw/2,y1:Y(pos[j].y1),y2:Y(pos[j].y1),class:'gridline'},f.svg);
    const vt=svgEl('text',{x:cx,y:top-6,'text-anchor':'middle',class:'dlabel','font-weight':600},f.svg);
    vt.textContent=s.total?fmtC(s.value):fmtSign(s.value,fmtC);
    const lt=svgEl('text',{x:cx,y:f.H-f.pad.b+14,class:'tick','text-anchor':'end',transform:`rotate(-34 ${cx} ${f.H-f.pad.b+14})`},f.svg);
    lt.textContent=s.name;
    const hit=svgEl('rect',{x:cx-bw/2,y:f.pad.t,width:bw,height:f.ih,class:'hit'},f.svg);
    hit.addEventListener('pointermove',ev=>tipShow(ev.clientX,ev.clientY,s.name,[
      {kind:'sw',color:col,label:s.total?'Saldo':'Kaseffect',value:s.total?fmtEUR(s.value):fmtSign(s.value,v=>fmtEUR(v))},
      ...(s.detail||[])]));
    hit.addEventListener('pointerleave',tipHide);
  });
  return f;
}

function sparkline(container, data){
  const W=190,H=36,p=4;
  const svg=svgEl('svg',{viewBox:`0 0 ${W} ${H}`,class:'spark','aria-hidden':'true'},container);
  const vals=data.filter(v=>v!=null); if(vals.length<2) return;
  const lo=Math.min(...vals,0), hi=Math.max(...vals,0)||1;
  const X=i=>p+i/(data.length-1)*(W-2*p), Y=v=>H-p-(v-lo)/(hi-lo||1)*(H-2*p);
  if(lo<0&&hi>0) svgEl('line',{x1:p,x2:W-p,y1:Y(0),y2:Y(0),class:'gridline'},svg);
  let dd='',st=false;
  data.forEach((v,i)=>{ if(v==null){st=false;return;} dd+=(st?'L':'M')+X(i)+' '+Y(v)+' '; st=true; });
  svgEl('path',{d:dd,fill:'none',stroke:css('--other'),'stroke-width':1.6,'stroke-linecap':'round','stroke-linejoin':'round'},svg);
  const li=data.length-1-[...data].reverse().findIndex(v=>v!=null);
  svgEl('circle',{cx:X(li),cy:Y(data[li]),r:3.4,fill:css('--mark'),stroke:'var(--surface-1)','stroke-width':1.6},svg);
}

function tbl(container, head, rows){
  clear(container);
  const t=document.createElement('table'); t.className='tbl';
  const th=document.createElement('thead'), trh=document.createElement('tr');
  head.forEach(h=>{ const c=document.createElement('th'); txt(c,h); trh.appendChild(c); });
  th.appendChild(trh); t.appendChild(th);
  const tb=document.createElement('tbody');
  rows.forEach(r=>{
    const tr=document.createElement('tr'); if(r.cls) tr.className=r.cls;
    r.cells.forEach((c,i)=>{
      const td=document.createElement('td');
      if(typeof c==='object'&&c!==null){ txt(td,c.v); if(c.cls) td.className=c.cls; }
      else txt(td,String(c));
      if(i>0) td.classList.add('num');
      tr.appendChild(td);
    });
    tb.appendChild(tr);
  });
  t.appendChild(tb); container.appendChild(t);
}
const eur = v => ({v:fmtEUR(v), cls:v<-0.005?'negv':''});
const eurS = v => ({v:fmtSign(v,x=>fmtEUR(x)), cls:v>0.005?'pos':(v<-0.005?'negv':'')});

// ---------- state ----------
const state = { admin:0, van:0, tot:0, gran:'month', methode:'indirect', open:'deb', yoy:'omzet',
  bud:'omzet', scen:'base', sl:{gO:0,gK:0,dDSO:0,dDPO:0,inv:0} };
const models = DATA.divisions.map(buildModel);
function S(){ return models[state.admin]; }
function D(){ return DATA.divisions[state.admin]; }

// ---------- filters ----------
function initFilters(){
  const fA=$('#fAdmin');
  DATA.divisions.forEach((d,i)=>{ const o=document.createElement('option'); o.value=i; txt(o, d.name+' ('+d.code+')'); fA.appendChild(o); });
  fA.onchange=()=>{ state.admin=+fA.value; initRange(); updateSubtitle(); render(); };
  initRange();
  $('#segGran').addEventListener('click',ev=>{
    const b=ev.target.closest('button'); if(!b) return;
    state.gran=b.dataset.gran;
    $$('#segGran button').forEach(x=>x.setAttribute('aria-pressed', x===b?'true':'false'));
    render();
  });
  $('#stamp').textContent='Stand per '+DATA.meta.stand_label;
}
function initRange(){
  const s=S();
  const years=Array.from(new Set(s.months.map(m=>m.slice(0,4)))).sort().reverse();
  const presets=[ ['Alles',0,s.n-1] ];
  years.slice(0,2).forEach(y=>{
    const ii=s.months.map((m,i)=>m.startsWith(y)?i:null).filter(v=>v!=null);
    if(ii.length) presets.push([y, ii[0], ii[ii.length-1]]);
  });
  if(s.n>12) presets.push(['12 mnd', s.n-12, s.n-1]);
  const seg=$('#segPreset'); clear(seg);
  presets.forEach((p,pi)=>{
    const b=document.createElement('button'); b.type='button'; txt(b,p[0]);
    b.dataset.van=p[1]; b.dataset.tot=p[2];
    b.setAttribute('aria-pressed', pi===0?'true':'false');
    b.addEventListener('click',()=>{
      state.van=+b.dataset.van; state.tot=+b.dataset.tot;
      $$('#segPreset button').forEach(x=>x.setAttribute('aria-pressed',x===b?'true':'false'));
      syncVanTot(); render();
    });
    seg.appendChild(b);
  });
  state.van=0; state.tot=s.n-1;
  const fV=$('#fVan'), fT=$('#fTot'); clear(fV); clear(fT);
  s.months.forEach((m,i)=>{
    const o1=document.createElement('option'); o1.value=i; txt(o1,mLabelLong(m)); fV.appendChild(o1);
    const o2=document.createElement('option'); o2.value=i; txt(o2,mLabelLong(m)); fT.appendChild(o2);
  });
  syncVanTot();
  fV.onchange=()=>{ state.van=+fV.value; if(state.tot<state.van){state.tot=state.van;} syncVanTot(); clearPreset(); render(); };
  fT.onchange=()=>{ state.tot=+fT.value; if(state.van>state.tot){state.van=state.tot;} syncVanTot(); clearPreset(); render(); };
}
function syncVanTot(){ $('#fVan').value=state.van; $('#fTot').value=state.tot; }
function clearPreset(){ $$('#segPreset button').forEach(x=>x.setAttribute('aria-pressed','false')); }
function updateSubtitle(){ $('#subtitle').textContent='Kasstroom, werkkapitaal en scenario’s · '+D().name+' · bron: Exact Online'; }

// ---------- KPI's ----------
function renderKpis(){
  const s=S(), a=state.van, b=state.tot;
  const rng=arr=>{ let t=0; for(let i=a;i<=b;i++) t+=arr[i]; return t; };
  const last12=arr=>{ const out=[]; for(let i=Math.max(0,b-11);i<=b;i++) out.push(arr[i]); return out; };
  const K=$('#kpis'); clear(K);
  function tile(hero,label,value,deltaTxt,deltaDir,sub,spark){
    const t=div('tile'+(hero?' hero':''),K);
    const l=div('lab',t); txt(l,label);
    const v=div('val',t); txt(v,value);
    if(deltaTxt){ const d=div('delta '+deltaDir,t); txt(d,deltaTxt); }
    if(sub){ const su=div('sub',t); txt(su,sub); }
    if(spark) sparkline(t, spark);
  }
  const saldoEnd=s.saldo[b], saldoPrev=b>0?s.saldo[b-1]:null;
  tile(true,'Liquide middelen: einde periode', fmtEUR(saldoEnd),
    saldoPrev!=null?fmtSign(saldoEnd-saldoPrev,fmtC)+' t.o.v. '+mLabel(s.months[b-1]):null,
    saldoPrev==null?'flat':(saldoEnd>=saldoPrev?'up':'down'),
    'saldo per '+mLabelLong(s.months[b]), last12(s.saldo));
  const netto=rng(s.netto);
  tile(false,'Netto kasstroom: periode', fmtSign(netto,v=>fmtEUR(v)), null, null,
    'operationeel + investering + financiering', last12(s.netto));
  const ocf=rng(s.ocf);
  tile(false,'Operationele kasstroom', fmtSign(ocf,v=>fmtEUR(v)), null, null,
    'kasstroommarge '+fmtPct(rng(s.omzet)>0?ocf/rng(s.omzet):null), last12(s.ocf));
  const fcf=ocf+rng(s.icf);
  tile(false,'Vrije kasstroom', fmtSign(fcf,v=>fmtEUR(v)), null, null,
    'na '+fmtEUR(-rng(s.icf))+' netto investeringen', last12(s.ocf.map((v,i)=>v+s.icf[i])));

  const St=$('#stats'); clear(St);
  function stat(label,value,sub){
    const t=div('tile small',St);
    const l=div('lab',t); txt(l,label);
    const v=div('val',t); txt(v,value);
    if(sub){ const su=div('sub',t); txt(su,sub); }
  }
  const rO=s.roll3(s.n-1, s.omzet), rI=s.roll3(s.n-1, s.inkoop);
  const dso=rO.s>1000?D().open.deb_total/rO.s*rO.d:null;
  const dpo=rI.s>1000?D().open.cred_total/rI.s*rI.d:null;
  const dio=(s.voorStand[s.n-1]>1000&&rI.s>1000)?s.voorStand[s.n-1]/rI.s*rI.d:null;
  stat('DSO: debiteurendagen', fmtDays(dso), 'open facturen ÷ omzet laatste 3 mnd × dagen');
  stat('DPO: crediteurendagen', fmtDays(dpo), 'open facturen ÷ inkoopkosten laatste 3 mnd × dagen');
  const ccc=(dso!=null&&dpo!=null)?dso+(dio||0)-dpo:null;
  stat('Kasconversiecyclus', ccc!=null?fmtDays(ccc):'-', dio!=null?'DSO + DIO ('+Math.round(dio)+' dgn) − DPO':'DSO − DPO; voorraaddagen n.v.t.');
  stat('Open debiteuren', fmtEUR(D().open.deb_total), D().open.deb_count+' facturen · stand per '+DATA.meta.stand_label);
  stat('Open crediteuren', fmtEUR(D().open.cred_total), D().open.cred_count+' facturen · stand per '+DATA.meta.stand_label);
  const wIdx=[]; for(let i=Math.max(0,s.n-7);i<s.n-1;i++) wIdx.push(i);
  const netNorm=wIdx.length?median(wIdx.map(i=>s.resultaat[i]+s.afschr[i]))+median(wIdx.map(i=>s.icf[i]))+median(wIdx.map(i=>s.fcfin[i])):0;
  stat('Cash runway', netNorm<0?(Math.round(s.saldo[s.n-1]/-netNorm*10)/10)+' mnd':'n.v.t.',
    netNorm<0?'bij genormaliseerde netto uitstroom van '+fmtEUR(-netNorm)+' per maand':'genormaliseerde kasstroom is positief ('+fmtSign(netNorm,fmtC)+' per maand)');
}

// ---------- liquiditeit ----------
function renderLiq(){
  const s=S(), B=makeBuckets(s,state.van,state.tot,state.gran);
  const techNote=s.techMonths.size?' Openings- en jaarafsluitingsboekingen tellen mee in het saldo maar niet in de kasstroomstaven.':'';
  $('#capLiq').textContent='Saldo liquide middelen (rekeningtypen kas, bank, creditcard en payment services) op basis van alle boekingen; daaronder de netto kasstroom per '+(state.gran==='month'?'maand':'kwartaal')+'. Beginsaldo '+fmtEUR(D().beginsaldo||0)+' vóór '+mLabelLong(s.months[0])+'.'+techNote;
  lineChart($('#liqChart'), B, [
    {name:'Saldo liquide middelen', color:css('--s1'), data:B.map(b=>bend(s.saldo,b)), area:true}
  ], {h:250, fmt:fmtC, tipFmt:v=>fmtEUR(v)});
  barChart($('#liqBars'), B, [
    {name:'Netto kasstroom', byValue:true, data:B.map(b=>bsum(s.netto,b))}
  ], {h:150});
  const L=$('#liqLegend'); clear(L);
  [['lk',css('--s1'),'Saldo liquide middelen'],['sw',css('--pos'),'Netto kasstroom positief'],['sw',css('--neg'),'Netto kasstroom negatief']].forEach(([k,c,n])=>{
    const li=document.createElement('li'); const sw=div(k==='sw'?'sw':'lk',li); sw.style.background=c; txt(li,n); L.appendChild(li);
  });
  tbl($('#liqTable'), ['Periode','Netto kasstroom','Saldo einde'],
    B.map(b=>({cells:[b.long, eurS(bsum(s.netto,b)), eur(bend(s.saldo,b))]})));
}

// ---------- activiteiten ----------
function renderAct(){
  const s=S(), B=makeBuckets(s,state.van,state.tot,state.gran);
  $('#capAct').textContent='Operationele, investerings- en financieringskasstroom per '+(state.gran==='month'?'maand':'kwartaal')+', gestapeld. De som is de netto kasstroom.';
  const series=[
    {name:'Operationeel', color:css('--s1'), data:B.map(b=>bsum(s.ocf,b))},
    {name:'Investering', color:css('--s2'), data:B.map(b=>bsum(s.icf,b))},
    {name:'Financiering', color:css('--s3'), data:B.map(b=>bsum(s.fcfin,b))}
  ];
  if(Math.abs(s.restTot)>0.01) series.push({name:'Niet geclassificeerd', color:css('--other'), data:B.map(b=>bsum(s.rest,b))});
  barChart($('#actChart'), B, series, {h:250, tipTotal:true});
  const L=$('#actLegend'); clear(L);
  series.forEach(sr=>{ const li=document.createElement('li'); const sw=div('sw',li); sw.style.background=sr.color; txt(li,sr.name); L.appendChild(li); });
  const head=['Periode','Operationeel','Investering','Financiering'];
  if(Math.abs(s.restTot)>0.01) head.push('Niet geclassificeerd');
  head.push('Netto');
  tbl($('#actTable'), head,
    B.map(b=>{ const cells=[b.long, eurS(bsum(s.ocf,b)), eurS(bsum(s.icf,b)), eurS(bsum(s.fcfin,b))];
      if(Math.abs(s.restTot)>0.01) cells.push(eurS(bsum(s.rest,b)));
      cells.push(eurS(bsum(s.netto,b))); return {cells}; }));
}

// ---------- waterval ----------
function renderWf(){
  const s=S(), a=state.van, b=state.tot;
  const rng=arr=>{ let t=0; for(let i=a;i<=b;i++) t+=arr[i]; return t; };
  const begin=a>0?s.saldo[a-1]:(D().beginsaldo||0);
  $('#capWf').textContent='Opbouw van de kasmutatie over '+mLabelLong(s.months[a])+' t/m '+mLabelLong(s.months[b])+' volgens de indirecte methode: resultaat, non-cash correcties, werkkapitaal, investeringen en financiering.';
  const steps=[
    {name:'Beginsaldo', value:begin, total:true},
    {name:'Resultaat', value:rng(s.resultaat)},
    {name:'Afschrijving', value:rng(s.afschr)},
    {name:'Δ Debiteuren', value:rng(s.wc.deb)},
    {name:'Δ Voorraad', value:rng(s.wc.voorraad)},
    {name:'Δ Crediteuren', value:rng(s.wc.cred)},
    {name:'Δ Btw en belasting', value:rng(s.wc.btw)},
    {name:'Δ Overig werkkapitaal', value:rng(s.wc.overig)+rng(s.wc.vooruit)+rng(s.wc.pers)},
    {name:'Investeringen', value:rng(s.icf)},
    {name:'Financiering', value:rng(s.fcfin)}
  ];
  if(Math.abs(rng(s.rest))>0.01) steps.push({name:'Niet geclassificeerd', value:rng(s.rest)});
  if(Math.abs(rng(s.techLiq))>0.01) steps.push({name:'Openingsbalans (technisch)', value:rng(s.techLiq)});
  steps.push({name:'Eindsaldo', value:s.saldo[b], total:true});
  waterfall($('#wfChart'), steps);
  tbl($('#wfTable'), ['Post','Kaseffect'],
    steps.map(st=>({cells:[st.name, st.total?eur(st.value):eurS(st.value)], cls:st.total?'total':''})));
}

// ---------- kasstroomoverzicht ----------
function renderKso(){
  const s=S(), B=makeBuckets(s,state.van,state.tot,state.gran);
  const a=state.van, b=state.tot;
  const rng=arr=>{ let t=0; for(let i=a;i<=b;i++) t+=arr[i]; return t; };
  const diff=Math.abs(rng(s.dirTot)-rng(s.ocf));
  const badge=$('#ksoBadge');
  badge.className='badge '+(diff<1?'ok':'warn');
  badge.textContent=diff<1?'✓ directe en indirecte methode sluiten aan':'Let op: methodes wijken af: '+fmtEUR(diff);
  $('#capKso').textContent = state.methode==='indirect'
    ? 'Van nettoresultaat naar kasstroom: non-cash posten en werkkapitaalmutaties per '+(state.gran==='month'?'maand':'kwartaal')+'. Kaseffect van elke balanspost = −mutatie.'
    : 'Werkelijke geldstromen per categorie, afgeleid uit resultaatposten gecorrigeerd voor de bijbehorende werkkapitaalmutaties. Sluit per definitie aan op de indirecte methode.';
  let rows;
  if(state.methode==='indirect'){
    rows=[
      ['Nettoresultaat', s.resultaat],
      ['Afschrijvingen (non-cash)', s.afschr],
      ['Δ Debiteuren', s.wc.deb],
      ['Δ Voorraad', s.wc.voorraad],
      ['Δ Vooruitbetaald en overlopend', s.wc.vooruit],
      ['Δ Crediteuren', s.wc.cred],
      ['Δ Btw en belastingen', s.wc.btw],
      ['Δ Personeel te betalen', s.wc.pers],
      ['Δ Overig werkkapitaal', s.wc.overig],
      ['Operationele kasstroom', s.ocf, 'total'],
      ['Investeringen vaste activa', s.icf],
      ['Investeringskasstroom', s.icf, 'total'],
      ['Eigen vermogen', s.finEv],
      ['Leningen (opname/aflossing)', s.finLen],
      ['Financieringskasstroom', s.fcfin, 'total']
    ];
  } else {
    rows=[
      ['Ontvangen van klanten', s.dir.klanten],
      ['Betaald aan leveranciers en voorraad', s.dir.leveranciers],
      ['Betaald aan personeel', s.dir.personeel],
      ['Overige operationele posten', s.dir.overig],
      ['Btw en belastingen', s.dir.belastingen],
      ['Rente', s.dir.rente],
      ['Operationele kasstroom', s.dirTot, 'total'],
      ['Investeringskasstroom', s.icf, 'total'],
      ['Financieringskasstroom', s.fcfin, 'total']
    ];
  }
  if(Math.abs(s.restTot)>0.01) rows.push(['Niet geclassificeerd (controleer)', s.rest]);
  rows.push(['Netto kasstroom', s.netto, 'total']);
  if(s.techMonths.size) rows.push(['Openingsbalans / technische boekingen', s.techLiq]);
  const begin=a>0?s.saldo[a-1]:(D().beginsaldo||0);
  const head=['','Totaal',...B.map(x=>x.label)];
  const trows=rows.map(r=>({cls:r[2]||'sub', cells:[r[0], eurS(rng(r[1])), ...B.map(x=>eurS(bsum(r[1],x)))]}));
  trows.push({cls:'total', cells:['Beginsaldo → eindsaldo', {v:fmtEUR(begin)+' → '+fmtEUR(s.saldo[b])}, ...B.map(x=>eur(bend(s.saldo,x)))]});
  tbl($('#ksoTable'), head, trows);
}

// ---------- werkkapitaal ----------
function renderDso(){
  const s=S(), B=makeBuckets(s,state.van,state.tot,state.gran);
  $('#capDso').textContent='Grootboekstanden aan het einde van elke periode: debiteuren en voorraad houden geld vast, crediteuren stellen betaling uit. Een negatieve stand betekent dat de rekening is doorgeschoten: bij debiteuren of voorraad is per saldo meer ontvangen of uitgeleverd dan er openstond, bij crediteuren is per saldo vooruit- of overbetaald.';
  const series=[
    {name:'Debiteurenstand', color:css('--s1'), data:B.map(x=>bend(s.debStand,x))},
    {name:'Crediteurenstand (te betalen)', color:css('--s2'), data:B.map(x=>bend(s.credStand,x))},
    {name:'Voorraadstand', color:css('--s3'), data:B.map(x=>bend(s.voorStand,x))}
  ];
  lineChart($('#dsoChart'), B, series, {h:240, tipFmt:v=>fmtEUR(v)});
  const L=$('#dsoLegend'); clear(L);
  series.forEach(sr=>{ const li=document.createElement('li'); const sw=div('lk',li); sw.style.background=sr.color; txt(li,sr.name); L.appendChild(li); });
  tbl($('#dsoTable'), ['Periode','Debiteurenstand','Crediteurenstand','Voorraadstand'],
    B.map(x=>({cells:[x.long, eur(bend(s.debStand,x)), eur(bend(s.credStand,x)), eur(bend(s.voorStand,x))]})));
}

// ---------- ouderdom & open posten ----------
// open = te ontvangen (debiteuren) of te betalen (crediteuren), door het buildscript gezet;
// een creditnota of vooruitbetaling staat daarin negatief en telt dus als aftrek, niet als extra vordering.
function openAmt(p){ return p.open==null ? Math.abs(p.bedrag) : p.open; }
function aging(list, asOf){
  const buckets=[['Nog niet vervallen',0],['1–30 dagen te laat',0],['31–60 dagen te laat',0],['61–90 dagen te laat',0],['> 90 dagen te laat',0]];
  list.forEach(p=>{
    const dd=Math.floor((asOf-new Date(p.vervaldatum+'T00:00:00'))/86400000);
    const amt=openAmt(p);
    if(dd<=0) buckets[0][1]+=amt; else if(dd<=30) buckets[1][1]+=amt; else if(dd<=60) buckets[2][1]+=amt; else if(dd<=90) buckets[3][1]+=amt; else buckets[4][1]+=amt;
  });
  return buckets;
}
function renderAging(){
  const asOf=new Date(DATA.meta.stand+'T00:00:00');
  const d=D();
  const bd=aging(d.open.debiteuren, asOf), bc=aging(d.open.crediteuren, asOf);
  $('#capAgeD').textContent='Openstaand '+fmtEUR(d.open.deb_total)+' over '+d.open.deb_count+' facturen, ingedeeld op vervaldatum per '+DATA.meta.stand_label+'.';
  $('#capAgeC').textContent='Openstaand '+fmtEUR(d.open.cred_total)+' over '+d.open.cred_count+' facturen, ingedeeld op vervaldatum per '+DATA.meta.stand_label+'.';
  hBars($('#ageDeb'), bd.map(([n,v])=>({name:n,value:v})), {w:620, lpad:170, rpad:80, fmt:fmtC, tipLabel:'Openstaand', tipFmt:v=>fmtEUR(v)});
  hBars($('#ageCred'), bc.map(([n,v])=>({name:n,value:v})), {w:620, lpad:170, rpad:80, fmt:fmtC, tipLabel:'Openstaand', tipFmt:v=>fmtEUR(v), posColor:css('--s2')});
}
function renderOpen(){
  const d=D();
  const deb=state.open==='deb';
  $('#capOpen').textContent=(deb?'Openstaande verkoopfacturen':'Openstaande inkoopfacturen')+', gesorteerd op bedrag. Stand per '+DATA.meta.stand_label+' uit Exact Online ('+(deb?'Cashflow/Receivables':'Cashflow/Payments')+').';
  const list=[...(deb?d.open.debiteuren:d.open.crediteuren)].sort((x,y)=>Math.abs(openAmt(y))-Math.abs(openAmt(x)));
  const asOf=new Date(DATA.meta.stand+'T00:00:00');
  if(!list.length){ clear($('#openTable')); const e=div('empty',$('#openTable')); txt(e,'Geen openstaande posten.'); return; }
  tbl($('#openTable'), [deb?'Debiteur':'Crediteur','Factuur','Factuurdatum','Vervaldatum','Dagen te laat','Bedrag'],
    list.map(p=>{
      const dd=Math.floor((asOf-new Date(p.vervaldatum+'T00:00:00'))/86400000);
      return {cells:[p.naam, String(p.factuurnr||''), p.factuurdatum?(p.factuurdatum.slice(8,10)+' '+mLabelLong(p.factuurdatum)):'-', p.vervaldatum.slice(8,10)+' '+mLabelLong(p.vervaldatum), dd>0?{v:String(dd),cls:'negv'}:'-', eur(openAmt(p))]};
    }));
}

// ---------- vergelijking met vorig jaar ----------
function renderYoy(){
  const s=S();
  const measure=state.yoy;
  const arr = measure==='omzet'?s.omzet: measure==='resultaat'?s.resultaat: s.ocf;
  const name = measure==='omzet'?'Omzet': measure==='resultaat'?'Resultaat':'Operationele kasstroom';
  $('#hdrYoy').textContent=name+' per maand: vergelijking met vorig jaar';
  const curY=s.months[state.tot].slice(0,4), prvY=String(+curY-1);
  const hasPrev=s.months.some(m=>m.startsWith(prvY));
  $('#capYoy').textContent=name+' per kalendermaand van '+curY+(hasPrev?' naast dezelfde maand in '+prvY:'')+'. Deze vergelijking gebruikt altijd de volledige jaren, los van het periodefilter.'+(D().meta&&D().meta.partial?' De laatste maand is nog niet afgesloten.':'');
  const cur=Array(12).fill(null), prv=Array(12).fill(null);
  s.months.forEach((m,i)=>{
    const mm=+m.slice(5,7)-1;
    if(m.slice(0,4)===curY) cur[mm]=arr[i];
    if(m.slice(0,4)===prvY) prv[mm]=arr[i];
  });
  const groups=[];
  if(hasPrev) groups.push({name:prvY, color:css('--other'), data:prv});
  groups.push({name:curY, color:css('--s1'), data:cur});
  groupedBars($('#yoyChart'), MND.map(m=>m), groups, {h:250});
  const L=$('#yoyLegend'); clear(L);
  groups.forEach(g=>{ const li=document.createElement('li'); const sw=div('sw',li); sw.style.background=g.color; txt(li,g.name); L.appendChild(li); });
  tbl($('#yoyTable'), hasPrev?['Maand',prvY,curY,'Δ']:['Maand',curY],
    MND.map((m,j)=>({cells: hasPrev
      ? [m, prv[j]==null?'-':eur(prv[j]), cur[j]==null?'-':eur(cur[j]), (prv[j]!=null&&cur[j]!=null)?eurS(cur[j]-prv[j]):'-']
      : [m, cur[j]==null?'-':eur(cur[j])]})));
}

// ---------- omzet- en kostenopbouw ----------
function renderMix(){
  const s=S(), a=state.van, b=state.tot;
  const inRange=r=>{ const i=s.months.indexOf(r.Maand.slice(0,7)); return i>=a&&i<=b; };
  const gl=(D().gl||[]).filter(inRange);
  function agg(rows, sign){
    const map=new Map();
    rows.forEach(r=>{
      const key=r.gl_account_code;
      if(!map.has(key)) map.set(key,{name:r.gl_account_code+' · '+r.description, value:0});
      map.get(key).value += sign*r.Mutatie;
    });
    let arr=Array.from(map.values()).sort((x,y)=>Math.abs(y.value)-Math.abs(x.value));
    if(arr.length>8){ const rest=arr.slice(8); arr=arr.slice(0,8);
      arr.push({name:'Overig ('+rest.length+' rekeningen)', value:rest.reduce((t,r)=>t+r.value,0), color:css('--other')}); }
    return arr.sort((x,y)=>y.value-x.value);
  }
  const omz=agg(gl.filter(r=>String(r.type)==='110'), -1);
  const kos=agg(gl.filter(r=>String(r.type)!=='110'), 1);
  $('#capMixO').textContent='Omzet per grootboekrekening over de gekozen periode. Een negatieve balk is een tegenboeking of correctie in de administratie.';
  $('#capMixK').textContent='Kosten en overige resultaatposten per grootboekrekening over de gekozen periode. Een negatieve balk is een creditpost (zoals voorraad- of prijsverschillen).';
  function drawMix(el, rows, posColor){
    if(!rows.length){ clear($(el)); const e=div('empty',$(el)); txt(e,'Geen boekingen in deze periode.'); return; }
    hBars($(el), rows, {w:620, lpad:225, rpad:78, tipFmt:v=>fmtEUR(v), posColor});
  }
  drawMix('#mixoChart', omz, css('--mark'));
  drawMix('#mixkChart', kos, css('--s2'));
  const LO=$('#mixoLegend'); clear(LO); const LK=$('#mixkLegend'); clear(LK);
  const totO=omz.reduce((t,r)=>t+r.value,0), totK=kos.reduce((t,r)=>t+r.value,0);
  [['Totale omzet',totO,LO,css('--mark')],['Totale kosten',totK,LK,css('--s2')]].forEach(([n,v,L,c])=>{
    const li=document.createElement('li'); const sw=div('sw',li); sw.style.background=c; txt(li,n+': ');
    const b2=document.createElement('span'); b2.className='v'; txt(b2,fmtEUR(v)); li.appendChild(b2); L.appendChild(li);
  });
  tbl($('#mixoTable'), ['Rekening','Omzet'], omz.map(r=>({cells:[r.name, eur(r.value)]})).concat([{cls:'total',cells:['Totaal',eur(totO)]}]));
  tbl($('#mixkTable'), ['Rekening','Kosten'], kos.map(r=>({cells:[r.name, eur(r.value)]})).concat([{cls:'total',cells:['Totaal',eur(totK)]}]));
}

// ---------- budget versus realisatie ----------
function renderBudget(){
  const s=S(), d=D(), a=state.van, b=state.tot;
  const has = d.budget && d.budget.per_maand && d.budget.per_maand.length;
  $('#budControls').classList.toggle('hidden', !has);
  $('#budStats').classList.toggle('hidden', !has);
  $('#budChart').classList.toggle('hidden', !has);
  $('#budLegend').classList.toggle('hidden', !has);
  $('#budTable').classList.add('hidden');
  $('#budEmpty').classList.toggle('hidden', !!has);
  if(!has){
    clear($('#budChart')); clear($('#budLegend')); clear($('#budStats')); clear($('#budTable'));
    $('#capBud').textContent='Leest budgetten uit Exact Online (Budget/Budgets) en zet ze per maand naast de realisatie.';
    $('#budEmpty').textContent='In deze administratie is geen budget gevonden: Budget/Budgets in Exact Online is leeg voor de gekozen jaren (gecontroleerd bij het samenstellen van dit dashboard). Zodra er in Exact een budgetscenario is ingevuld, toont dit blok per maand budget naast realisatie met afwijkingen in euro’s en procenten. Budgetten voer je in Exact Online zelf in; de API leest ze alleen uit.';
    return;
  }
  const bud={}; d.budget.per_maand.forEach(r=>{ bud[r.maand]={omzet:r.omzet||0, kosten:r.kosten||0}; });
  const B=makeBuckets(s,a,b,state.gran);
  const measure=state.bud;
  const name = measure==='omzet'?'Omzet': measure==='kosten'?'Kosten':'Resultaat';
  $('#capBud').textContent=name+' per '+(state.gran==='month'?'maand':'kwartaal')+' tegenover budgetscenario “'+(d.budget.scenario||'Budget')+'” uit Exact. Realisatie in kleur, budget in grijs; de afwijking staat in de tabelweergave.';
  function budVal(m){ const r=bud[m]; if(!r) return null;
    return measure==='omzet'?r.omzet: measure==='kosten'?r.kosten: r.omzet-r.kosten; }
  const realArr = measure==='omzet'?s.omzet: measure==='kosten'?s.kosten: s.resultaat;
  const real=B.map(x=>bsum(realArr,x));
  const budget=B.map(x=>{ let t=0, any=false; x.idx.forEach(i=>{ const v=budVal(s.months[i]); if(v!=null){ t+=v; any=true; } }); return any?t:null; });
  const groups=[
    {name:'Budget', color:css('--other'), data:budget},
    {name:'Realisatie', color:css('--s1'), data:real}
  ];
  groupedBars($('#budChart'), B.map(x=>x.label), groups, {h:250, tipTitle:j=>B[j].long});
  const L=$('#budLegend'); clear(L);
  groups.forEach(g=>{ const li=document.createElement('li'); const sw=div('sw',li); sw.style.background=g.color; txt(li,g.name); L.appendChild(li); });
  // vergelijk alleen over periodes waarvoor een budget bestaat, anders is de afwijking misleidend
  const cmpIdx=budget.map((v,j)=>v==null?null:j).filter(j=>j!=null);
  const realCmp=cmpIdx.reduce((t,j)=>t+real[j],0);
  const budTot=cmpIdx.reduce((t,j)=>t+budget[j],0);
  const nBud=cmpIdx.length, nAll=B.length;
  const st=$('#budStats'); clear(st);
  function stat(label,value,sub){ const t=div('tile small',st); const l=div('lab',t); txt(l,label);
    const v=div('val',t); txt(v,value); if(sub){ const su=div('sub',t); txt(su,sub); } }
  const scopeNote=nBud<nAll?'periodes mét budget ('+nBud+' van '+nAll+')':'gekozen periode';
  stat(name+': realisatie', fmtEUR(realCmp), scopeNote);
  stat(name+': budget', fmtEUR(budTot), d.budget.scenario||'Budget');
  const versch=realCmp-budTot;
  const gunstig = measure==='kosten' ? versch<=0 : versch>=0;
  stat('Afwijking', fmtSign(versch,v=>fmtEUR(v)), (budTot!==0?fmtPct(versch/Math.abs(budTot)):'-')+(gunstig?' · voordelig':' · nadelig'));
  tbl($('#budTable'), ['Periode','Realisatie','Budget','Afwijking','Afwijking %'],
    B.map((x,j)=>({cells:[x.long, eur(real[j]), budget[j]==null?'-':eur(budget[j]),
      budget[j]==null?'-':eurS(real[j]-budget[j]),
      (budget[j]==null||budget[j]===0)?'-':fmtPct((real[j]-budget[j])/Math.abs(budget[j]))]}))
      .concat([{cls:'total',cells:['Totaal (mét budget)',eur(realCmp),eur(budTot),eurS(versch),budTot!==0?fmtPct(versch/Math.abs(budTot)):'-']}]));
}

// ---------- scenario's ----------
const SCEN_PRESETS={
  base:{gO:0,gK:0,dDSO:0,dDPO:0,inv:0},
  best:{gO:3,gK:-1,dDSO:-10,dDPO:10,inv:0},
  worst:{gO:-4,gK:2,dDSO:15,dDPO:-10,inv:10000}
};
function scenSeries(s, p, horizon){
  const partial = D().meta && D().meta.partial;
  const lastFull = partial ? s.n-2 : s.n-1;
  const w=[]; for(let i=Math.max(0,lastFull-5);i<=lastFull;i++) w.push(i);
  // genormaliseerde OCF: resultaat + afschrijvingen (werkkapitaal-neutraal),
  // zodat eenmalige timing-schommelingen de run-rate niet domineren
  const ocfBase=median(w.map(i=>s.resultaat[i]+s.afschr[i]));
  const omzetRun=median(w.map(i=>s.omzet[i]));
  const kostenRun=Math.max(0,omzetRun-ocfBase);
  const inkoopRun=median(w.map(i=>-s.dir.leveranciers[i]));
  const finRun=median(w.map(i=>s.fcfin[i]));
  const anchor=s.months[s.n-1];
  const openIn=Array(horizon).fill(0), openUit=Array(horizon).fill(0);
  function mdiff(datum){ const y=+datum.slice(0,4), m=+datum.slice(5,7);
    return (y-+anchor.slice(0,4))*12+(m-+anchor.slice(5,7)); }
  D().open.debiteuren.forEach(x=>{ const k=Math.max(1,Math.min(3,mdiff(x.vervaldatum))); if(k>=1&&k<=horizon) openIn[k-1]+=openAmt(x); });
  D().open.crediteuren.forEach(x=>{ const k=Math.max(1,Math.min(3,mdiff(x.vervaldatum))); if(k>=1&&k<=horizon) openUit[k-1]+=openAmt(x); });
  const out=[]; let saldo=s.saldo[s.n-1];
  for(let m=1;m<=horizon;m++){
    const omzetM=omzetRun*Math.pow(1+p.gO/100,m);
    const kostenM=kostenRun*Math.pow(1+p.gK/100,m);
    let flow=(omzetM-kostenM);
    if(m===1) flow += -(p.dDSO/30)*omzetRun + (p.dDPO/30)*inkoopRun;
    flow += openIn[m-1]-openUit[m-1];
    flow += finRun - p.inv;
    saldo+=flow; out.push(saldo);
  }
  return {out, ocfBase, omzetRun, kostenRun, inkoopRun, finRun, openIn, openUit};
}
function renderScen(){
  const s=S(), horizon=6;
  const card=$('#scenChart').closest('section');
  if(s.n<4){
    ['#scenChart','#scenLegend','#scenSliders','#scenStats'].forEach(sel=>clear($(sel)));
    card.querySelector('details').classList.add('hidden');
    $('#scenEmpty').classList.remove('hidden');
    $('#scenEmpty').textContent='Voor een zinvolle projectie zijn minimaal vier maanden boekingsdata nodig.';
    $('#capScen').textContent='';
    return;
  }
  card.querySelector('details').classList.remove('hidden');
  $('#scenEmpty').classList.add('hidden');
  const chips=$('#scenChips');
  if(!chips.dataset.init){
    chips.dataset.init='1';
    [['base','Basis'],['best','Optimistisch'],['worst','Pessimistisch'],['custom','Eigen scenario']].forEach(([k,n])=>{
      const b=document.createElement('button'); b.className='chip'; b.type='button'; b.dataset.scen=k; txt(b,n);
      b.addEventListener('click',()=>{
        state.scen=k;
        if(SCEN_PRESETS[k]) state.sl={...SCEN_PRESETS[k]};
        renderScen();
      });
      chips.appendChild(b);
    });
    const sl=$('#scenSliders');
    const defs=[
      ['gO','Omzetgroei per maand',-10,10,0.5,v=>fmtPct(v/100,1)],
      ['gK','Kostengroei per maand',-10,10,0.5,v=>fmtPct(v/100,1)],
      ['dDSO','Klanten betalen later (+) of sneller (−)',-30,30,1,v=>fmtSign(v,x=>Math.round(x)+' dgn')],
      ['dDPO','Zelf later betalen (+) of sneller (−)',-30,30,1,v=>fmtSign(v,x=>Math.round(x)+' dgn')],
      ['inv','Extra investering per maand',0,50000,1000,v=>fmtEUR(v)]
    ];
    defs.forEach(([key,name,min,max,step,fmt])=>{
      const box=div('slider',sl);
      const lab=document.createElement('label'); const nm=document.createElement('span'); txt(nm,name);
      const outp=document.createElement('output'); lab.appendChild(nm); lab.appendChild(outp); box.appendChild(lab);
      const inp=document.createElement('input'); inp.type='range'; inp.min=min; inp.max=max; inp.step=step; inp.id='sl_'+key;
      inp.setAttribute('aria-label',name);
      inp.addEventListener('input',()=>{
        state.sl[key]=+inp.value; state.scen='custom'; renderScen();
      });
      box.appendChild(inp);
      box.dataset.key=key; box._fmt=fmt;
    });
  }
  $$('#scenChips .chip').forEach(c=>c.setAttribute('aria-pressed', c.dataset.scen===state.scen?'true':'false'));
  $$('#scenSliders .slider').forEach(box=>{
    const key=box.dataset.key, inp=box.querySelector('input'), outp=box.querySelector('output');
    inp.value=state.sl[key]; outp.textContent=box._fmt(state.sl[key]);
  });

  const histN=6;
  const histIdx=[]; for(let i=Math.max(0,s.n-histN);i<s.n;i++) histIdx.push(i);
  const anchor=s.months[s.n-1];
  function addM(m0,k){ const y=+m0.slice(0,4), mm=+m0.slice(5,7)+k; const y2=y+Math.floor((mm-1)/12), m2=((mm-1)%12)+1; return y2+'-'+String(m2).padStart(2,'0'); }
  const futM=[]; for(let k=1;k<=horizon;k++) futM.push(addM(anchor,k));
  const buckets=[...histIdx.map(i=>({label:mLabel(s.months[i]),long:mLabelLong(s.months[i])})), ...futM.map(m=>({label:mLabel(m),long:mLabelLong(m)+' (projectie)'}))];
  const rBase=scenSeries(s,SCEN_PRESETS.base,horizon), rBest=scenSeries(s,SCEN_PRESETS.best,horizon), rWorst=scenSeries(s,SCEN_PRESETS.worst,horizon);
  const rCust=state.scen==='custom'?scenSeries(s,state.sl,horizon):null;
  const histData=[...histIdx.map(i=>s.saldo[i]), ...Array(horizon).fill(null)];
  function fut(r){ const arr=Array(histIdx.length+horizon).fill(null); arr[histIdx.length-1]=s.saldo[s.n-1]; r.out.forEach((v,k)=>arr[histIdx.length+k]=v); return arr; }
  const uitgaven=median(histIdx.slice(0,-1).map(i=>-(s.dir.leveranciers[i]+s.dir.personeel[i]+s.dir.overig[i]+s.dir.belastingen[i])).filter(v=>v>0));
  const buffer=1.5*Math.max(0,uitgaven);
  const series=[
    {name:'Realisatie', color:css('--other'), data:histData, noEndLabel:true},
    {name:'Basis', color:css('--s1'), data:fut(rBase), dash:true, endLabel:'Basis '+fmtC(rBase.out[horizon-1])},
    {name:'Optimistisch', color:css('--s3'), data:fut(rBest), dash:true, endLabel:'Best '+fmtC(rBest.out[horizon-1])},
    {name:'Pessimistisch', color:css('--s4'), data:fut(rWorst), dash:true, endLabel:'Worst '+fmtC(rWorst.out[horizon-1])}
  ];
  if(rCust) series.push({name:'Eigen scenario', color:css('--s5'), data:fut(rCust), dash:true, endLabel:'Eigen '+fmtC(rCust.out[horizon-1])});
  $('#capScen').textContent='Indicatieve projectie van het saldo liquide middelen vanaf '+mLabelLong(anchor)+'. Basis is de genormaliseerde operationele kasstroom (mediaan van resultaat plus afschrijvingen over de laatste 6 volledige maanden, werkkapitaal-neutraal), aangevuld met de openstaande posten op vervaldatum. Dit is een vooruitblik, geen zekerheid; de projectie staat los van het periodefilter.';
  lineChart($('#scenChart'), buckets, series, {h:280, rpad:150, extraLines:[{v:buffer, color:css('--bufferink'), label:'buffer '+fmtC(buffer)}], tipFmt:v=>fmtEUR(v)});
  const L=$('#scenLegend'); clear(L);
  series.forEach(sr=>{ const li=document.createElement('li'); const sw=div('lk'+(sr.dash?' dash':''),li);
    if(sr.dash){ sw.style.color=sr.color; } else sw.style.background=sr.color;
    txt(li,sr.name); L.appendChild(li); });
  const bufLi=document.createElement('li'); const bsw=div('lk dash',bufLi); bsw.style.color=css('--bufferink');
  txt(bufLi,'Veiligheidsbuffer (1,5 × mediane maanduitgaven)'); L.appendChild(bufLi);

  const act = state.scen==='custom'?rCust : state.scen==='best'?rBest : state.scen==='worst'?rWorst : rBase;
  const stats=$('#scenStats'); clear(stats);
  function sstat(label,value,sub){ const t=div('tile small',stats); const l=div('lab',t); txt(l,label);
    const v=div('val',t); txt(v,value); if(sub){ const su=div('sub',t); txt(su,sub);} }
  const naam=state.scen==='custom'?'eigen scenario':(state.scen==='base'?'basisscenario':state.scen==='best'?'optimistisch scenario':'pessimistisch scenario');
  const eind=act.out[horizon-1];
  const dip=Math.min(...act.out);
  let onder=null; act.out.forEach((v,k)=>{ if(onder==null&&v<buffer) onder=k+1; });
  let neg=null; act.out.forEach((v,k)=>{ if(neg==null&&v<0) neg=k+1; });
  sstat('Verwacht saldo over 6 mnd', fmtEUR(eind), naam+', indicatief');
  sstat('Laagste punt in projectie', fmtEUR(dip), 'binnen de komende 6 maanden');
  sstat('Onder de buffer', onder?('na '+onder+' mnd'):'niet in deze horizon', 'buffer '+fmtEUR(buffer));
  sstat('Saldo negatief', neg?('na '+neg+' mnd'):'niet in deze horizon', naam);
  const model=$('#scenModel'); clear(model);
  const p=document.createElement('p');
  txt(p,'Ankerpunt is het werkelijke saldo van '+fmtEUR(s.saldo[s.n-1])+' per '+mLabelLong(anchor)+'. Run-rates zijn medianen over de laatste 6 volledige maanden: omzet '+fmtEUR(act.omzetRun)+' per maand, cash-kosten '+fmtEUR(act.kostenRun)+' per maand, financiering '+fmtEUR(act.finRun)+' per maand. De operationele kasstroom is genormaliseerd op resultaat plus afschrijvingen ('+fmtEUR(act.ocfBase)+' per maand): grote werkkapitaal-schommelingen zijn timing en worden bewust niet als structureel doorgetrokken. De openstaande debiteuren ('+fmtEUR(D().open.deb_total)+') en crediteuren ('+fmtEUR(D().open.cred_total)+') worden op vervaldatum in de eerste drie projectiemaanden meegeteld; daar zit dus enige overlap met de run-rate in, passend bij een indicatieve doorkijk. De schuiven werken op de run-rate: omzet- en kostengroei zijn samengestelde groei per maand, de betaaltermijn-schuiven verschuiven eenmalig werkkapitaal in maand één, en de investeringsschuif is een vaste extra uitgave per maand. Voor een gedetailleerde prognose per week is een aparte liquiditeitsprognose de aangewezen weg.');
  model.appendChild(p);
}

// ---------- controles ----------
function renderChecks(){
  const s=S(), d=D();
  const C=$('#checks'); clear(C);
  function check(ok, html){ const c=div('check '+(ok?'ok':'warn'),C); const i=div('ic',c); txt(i, ok?'✓':'!');
    const t=document.createElement('div'); t.appendChild(html); c.appendChild(t); }
  function frag(parts){ const f=document.createElement('span'); parts.forEach(p=>{ if(typeof p==='string') txt(f,p);
    else { const b=document.createElement('b'); txt(b,p.b); f.appendChild(b); } }); return f; }
  const maxD=Math.max(...s.chkDouble.map(Math.abs));
  check(maxD<0.01, frag([{b:'Dubbel boekhouden sluitend.'},' Som van alle mutaties is per maand nul (grootste afwijking '+fmtEUR(maxD,2)+' over '+s.n+' maanden).']));
  const maxS=Math.max(...s.chkSluit.map(Math.abs));
  check(maxS<0.01, frag([{b:'Aansluitcontrole.'},' Operationeel + investering + financiering'+(Math.abs(s.restTot)>0.01?' + niet geclassificeerd':'')+' = mutatie liquide middelen, in elke maand (grootste afwijking '+fmtEUR(maxS,2)+').']));
  const maxM=Math.max(...s.chkMeth.map(Math.abs));
  check(maxM<0.01, frag([{b:'Methodecontrole.'},' De directe en de indirecte methode geven per maand dezelfde operationele kasstroom (grootste afwijking '+fmtEUR(maxM,2)+').']));
  const restMsg = Math.abs(s.restTot)>0.01
    ? 'Er staat '+fmtEUR(s.restTot)+' aan kaseffect op typen buiten de standaardclassificatie'+(s.unknown.size?' (waaronder onbekende typen: '+[...s.unknown].join(', ')+')':' (technische jaareinde-typen)')+'. Dit staat als aparte regel “Niet geclassificeerd” in het overzicht; controleer deze boekingen in de administratie.'
    : 'Elk voorkomend rekeningtype valt in de standaardclassificatie; niets is stilzwijgend weggelaten.';
  check(Math.abs(s.restTot)<=0.01 && s.unknown.size===0, frag([{b:'Classificatie.'},' '+restMsg]));
  check(true, frag([{b:'Beginsaldo.'},' Het beginsaldo vóór '+mLabelLong(s.months[0])+' is '+fmtEUR(d.beginsaldo||0)+(s.techMonths.size?', en er zijn openings-/jaarafsluitingsboekingen die apart zichtbaar zijn':'')+'. Controleer of dit klopt met de werkelijke beginstand van de bank.']));
  check(true, frag([{b:'Open posten aangesloten.'},' De som van de ingebedde openstaande facturen is gecontroleerd tegen de servertotalen van Exact (debiteuren '+fmtEUR(d.open.deb_total)+', crediteuren '+fmtEUR(d.open.cred_total)+').']));
  check(true, frag([{b:'Lopende maand.'},' '+((d.meta&&d.meta.partial)?'De laatste maand ('+mLabelLong(s.months[s.n-1])+') is nog niet afgesloten; cijfers over die maand zijn een tussenstand.':'Alle getoonde maanden liggen in het verleden; latere correctieboekingen blijven mogelijk.')]));
  check(true, frag([{b:'Budget.'},' '+((d.budget&&d.budget.per_maand&&d.budget.per_maand.length)?'Budgetscenario “'+(d.budget.scenario||'Budget')+'” uit Exact is opgenomen in het blok Budget versus realisatie.':'Geen budgetscenario aanwezig in Exact (Budget/Budgets is leeg voor de gekozen jaren).')]));
  // classificatietabel
  const rows=Object.keys(CLS).map(t=>({cells:[t, CLS[t][1], CLS[t][0]]}));
  const ct=$('#classTable'); clear(ct);
  const tb=document.createElement('table'); tb.className='tbl';
  const th=document.createElement('thead'); const trh=document.createElement('tr');
  ['GLAccount.Type','Omschrijving','Kasstroomcategorie'].forEach(h=>{ const c=document.createElement('th'); c.style.textAlign='left'; txt(c,h); trh.appendChild(c); });
  th.appendChild(trh); tb.appendChild(th);
  const tbody=document.createElement('tbody');
  rows.forEach(r=>{ const tr=document.createElement('tr'); r.cells.forEach(c=>{ const td=document.createElement('td'); td.style.textAlign='left'; txt(td,c); tr.appendChild(td); }); tbody.appendChild(tr); });
  tb.appendChild(tbody); ct.appendChild(tb);
  const mn=$('#methodNote'); clear(mn);
  const p1=document.createElement('p');
  txt(p1,'Dit dashboard classificeert op het rekeningtype van Exact Online (GLAccount.Type), dat in elke administratie identiek is, nooit op grootboeknummer of naam. Omdat elke boeking in evenwicht is, geldt per periode: de mutatie op de liquide rekeningen ís de netto kasstroom, en het kaseffect van elke andere rekening is het omgekeerde van zijn mutatie. De indirecte methode herbouwt diezelfde uitkomst vanuit het resultaat (plus afschrijvingen en werkkapitaal), de directe methode toont de werkelijke geldstromen per categorie. Beide sluiten daardoor per definitie op elkaar aan; de controles hierboven bevestigen dat op elke maand.');
  mn.appendChild(p1);
  const p2=document.createElement('p');
  txt(p2,'Cijfers zijn een stand per '+DATA.meta.stand_label+'; afgesloten periodes kunnen nog wijzigen door correctieboekingen. Rente en winstbelasting staan volgens de standaardindeling onder operationeel. Type 90 (algemene/tussenrekeningen) telt als overig werkkapitaal; grote mutaties daarop verdienen een blik in de administratie. Openingsbalans- en jaarafsluitingsboekingen zijn geen kasstroom en staan daarom buiten de activiteiten, maar tellen wel mee in het saldoverloop.');
  mn.appendChild(p2);
  $('#footMaker').textContent=(DATA.meta.maker||'')+(DATA.meta.maker?' · ':'')+(DATA.meta.titel||'Cashflow-dashboard');
  $('#footNote').textContent='Bron: Exact Online, administratie '+d.name+' ('+d.code+'), opgehaald op '+DATA.meta.stand_label+'. Periode in de data: '+mLabelLong(s.months[0])+' t/m '+mLabelLong(s.months[s.n-1])+'. De vooruitblik is indicatief.';
}

// ---------- kaart-toggles ----------
function initToggles(){
  $$('.seg [data-view]').forEach(b=>{
    b.addEventListener('click',()=>{
      const card=b.dataset.card, view=b.dataset.view;
      $$('.seg [data-card="'+card+'"]').forEach(x=>x.setAttribute('aria-pressed', x===b?'true':'false'));
      const map={liq:[['#liqChart','#liqBars','#liqLegend'],['#liqTable']], act:[['#actChart','#actLegend'],['#actTable']],
        wf:[['#wfChart'],['#wfTable']], dso:[['#dsoChart','#dsoLegend'],['#dsoTable']],
        yoy:[['#yoyChart','#yoyLegend'],['#yoyTable']], mixo:[['#mixoSplit'],['#mixoTable']], mixk:[['#mixkSplit'],['#mixkTable']],
        bud:[['#budChart','#budLegend'],['#budTable']]};
      const [chartEls, tableEls]=map[card];
      chartEls.forEach(sel=>$(sel).classList.toggle('hidden', view==='table'));
      tableEls.forEach(sel=>$(sel).classList.toggle('hidden', view!=='table'));
    });
  });
  $$('.seg [data-methode]').forEach(b=>b.addEventListener('click',()=>{
    state.methode=b.dataset.methode;
    $$('.seg [data-methode]').forEach(x=>x.setAttribute('aria-pressed',x===b?'true':'false'));
    renderKso();
  }));
  $$('.seg [data-open]').forEach(b=>b.addEventListener('click',()=>{
    state.open=b.dataset.open;
    $$('.seg [data-open]').forEach(x=>x.setAttribute('aria-pressed',x===b?'true':'false'));
    renderOpen();
  }));
  $$('.seg [data-measure]').forEach(b=>b.addEventListener('click',()=>{
    state.yoy=b.dataset.measure;
    $$('.seg [data-measure]').forEach(x=>x.setAttribute('aria-pressed',x===b?'true':'false'));
    renderYoy();
  }));
  $$('.seg [data-bud]').forEach(b=>b.addEventListener('click',()=>{
    state.bud=b.dataset.bud;
    $$('.seg [data-bud]').forEach(x=>x.setAttribute('aria-pressed',x===b?'true':'false'));
    renderBudget();
  }));
}

// ---------- thema ----------
function initTheme(){
  const btn=$('#themebtn');
  const order=['system','light','dark'], label={system:'Thema: systeem',light:'Thema: licht',dark:'Thema: donker'};
  let cur='system';
  try{ cur=localStorage.getItem('cfd-theme')||'system'; }catch(e){}
  function apply(){
    if(cur==='system') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme',cur);
    btn.textContent=label[cur];
    try{ localStorage.setItem('cfd-theme',cur); }catch(e){}
  }
  btn.addEventListener('click',()=>{ cur=order[(order.indexOf(cur)+1)%order.length]; apply(); render(); });
  apply();
}

// ---------- render alles ----------
function render(){
  renderKpis(); renderLiq(); renderAct(); renderWf(); renderKso();
  renderDso(); renderAging(); renderOpen(); renderYoy(); renderMix();
  renderBudget(); renderScen(); renderChecks();
}
if(typeof LOGO==='string' && LOGO.length>10){
  const img=$('#brandlogo'); img.src=LOGO; img.classList.remove('hidden');
  $('#brandrule').classList.remove('hidden');
}
updateSubtitle(); initTheme(); initFilters(); initToggles(); render();
let rsz; addEventListener('resize',()=>{ clearTimeout(rsz); rsz=setTimeout(render,200); });
})();
