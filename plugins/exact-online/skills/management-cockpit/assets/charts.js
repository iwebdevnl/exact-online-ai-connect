/* Charts — kleine SVG-toolkit volgens de dataviz-vormregels:
   staven ≤ 24px met 4px afgeronde datakop en vierkante voet op de nullijn, 2px lijnen met ronde uiteinden,
   eindpunten ≥ 8px met een ring in de vlakkleur, 2px vlak-tussenruimte in stapels, doorgetrokken haarlijnraster,
   tekst in tekstkleuren (nooit de seriekleur), selectieve labels, crosshair-tooltip, en voor elke grafiek een tabeltwin. */
const Charts = (() => {
  const NS = 'http://www.w3.org/2000/svg';
  function svgEl(tag, attrs = {}, style = {}) {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) if (attrs[k] !== undefined && attrs[k] !== null) e.setAttribute(k, attrs[k]);
    for (const k in style) e.style[k] = style[k];
    return e;
  }
  function text(x, y, str, opts = {}) {
    const t = svgEl('text', { x, y, 'text-anchor': opts.anchor || 'start', 'dominant-baseline': opts.baseline || 'middle' },
      { fill: opts.color || 'var(--text-secondary)', fontSize: (opts.size || 11.5) + 'px', fontWeight: opts.weight || 400, fontVariantNumeric: 'tabular-nums' });
    t.textContent = str;
    return t;
  }
  function niceStep(range, count) {
    const raw = range / Math.max(1, count);
    const mag = Math.pow(10, Math.floor(Math.log10(raw || 1)));
    const norm = raw / mag;
    const step = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10;
    return step * mag;
  }
  function ticks(min, max, count = 5) {
    if (min > 0) min = 0;
    if (max < 0) max = 0;
    if (min < 0 && max > 0 && -min < 0.03 * max) min = 0;
    if (max > 0 && min < 0 && max < 0.03 * -min) max = 0;
    if (min === max) { max = min + 1; }
    const step = niceStep(max - min, count);
    const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step;
    const out = [];
    for (let v = lo; v <= hi + step / 2; v += step) out.push(Math.abs(v) < step / 1e6 ? 0 : +v.toFixed(10));
    return { ticks: out, lo, hi: out[out.length - 1] };
  }

  // ---- gedeelde tooltip
  let tipEl = null;
  function tip() {
    if (!tipEl) { tipEl = document.createElement('div'); tipEl.className = 'tip'; document.body.appendChild(tipEl); }
    return tipEl;
  }
  function showTip(x, y, title, rows) {
    const t = tip();
    t.textContent = '';
    const h = document.createElement('div'); h.className = 't'; h.textContent = title; t.appendChild(h);
    for (const r of rows) {
      const d = document.createElement('div'); d.className = 'r';
      const k = document.createElement('span'); k.className = 'k';
      if (r.color) { const i = document.createElement('i'); i.style.borderTopColor = r.color; if (r.dash) i.style.borderTopStyle = 'dashed'; k.appendChild(i); }
      const kn = document.createElement('span'); kn.textContent = r.name; k.appendChild(kn);
      const v = document.createElement('span'); v.className = 'v'; v.textContent = r.value;
      d.appendChild(k); d.appendChild(v); t.appendChild(d);
    }
    t.style.display = 'block';
    const w = t.offsetWidth, hgt = t.offsetHeight;
    let left = x + 14, top = y + 14;
    if (left + w > window.innerWidth - 8) left = x - w - 14;
    if (top + hgt > window.innerHeight - 8) top = y - hgt - 14;
    t.style.left = left + 'px'; t.style.top = top + 'px';
  }
  function hideTip() { if (tipEl) tipEl.style.display = 'none'; }

  function barPath(x, y0, y1, w, r) {
    // staaf van y0 (nullijn) naar y1 (datakop); afgeronde kop, vierkante voet
    const up = y1 < y0;
    const top = Math.min(y0, y1), bot = Math.max(y0, y1);
    const h = bot - top;
    r = Math.min(r, w / 2, h);
    if (h <= 0.5) return `M${x},${y0}h${w}v0.5h${-w}z`;
    if (up) return `M${x},${bot}V${top + r}q0,${-r} ${r},${-r}h${w - 2 * r}q${r},0 ${r},${r}V${bot}z`;
    return `M${x},${top}V${bot - r}q0,${r} ${r},${r}h${w - 2 * r}q${r},0 ${r},${-r}V${top}z`;
  }

  /**
   * xyChart — categorieën op de x-as, één y-schaal, series van soort 'bar' (optioneel gestapeld via stack) of 'line'.
   * opts: { categories:[label], series:[{name,color,kind,values,stack,dash,area,hidden}], height, yFormat, valueFormat,
   *         partialIndex (index van lopende/onvolledige periode), labelEnds (boolean), zeroBase }
   */
  function xyChart(container, opts) {
    container.textContent = '';
    const width = Math.max(320, container.clientWidth || 640);
    const plotH = opts.height || 220;
    const cats = opts.categories;
    const n = cats.length;
    const series = opts.series.filter(s => !s.hidden);
    const yFormat = opts.yFormat || (v => String(v));
    const valueFormat = opts.valueFormat || yFormat;
    // schaal
    let min = 0, max = 0;
    const stacks = {};
    for (const s of series) {
      if (s.kind === 'bar' && s.stack) {
        s.values.forEach((v, i) => {
          const k = s.stack + ':' + i;
          const cur = stacks[k] || { pos: 0, neg: 0 };
          if (v >= 0) cur.pos += v; else cur.neg += v;
          stacks[k] = cur;
          max = Math.max(max, cur.pos); min = Math.min(min, cur.neg);
        });
      } else {
        for (const v of s.values) { if (v == null || isNaN(v)) continue; max = Math.max(max, v); min = Math.min(min, v); }
      }
    }
    if (opts.yMax != null) max = Math.max(max, opts.yMax);
    const T = ticks(min, max, 5);
    const mL = Math.max(34, Math.max(...T.ticks.map(t => yFormat(t).length)) * 6.6 + 10);
    const mR = opts.labelEnds ? 62 : 14, mT = 12, mB = 28;
    const plotW = width - mL - mR;
    const H = plotH + mT + mB;
    const svg = svgEl('svg', { viewBox: `0 0 ${width} ${H}`, width, height: H, role: 'img', 'aria-label': opts.aria || '' });
    const y = v => mT + plotH - (v - T.lo) / (T.hi - T.lo) * plotH;
    const slot = plotW / n;
    const xc = i => mL + slot * (i + 0.5);

    // raster
    for (const t of T.ticks) {
      const yy = y(t);
      svg.appendChild(svgEl('line', { x1: mL, x2: mL + plotW, y1: yy, y2: yy }, { stroke: t === 0 ? 'var(--axis)' : 'var(--grid)', strokeWidth: 1 }));
      svg.appendChild(text(mL - 6, yy, yFormat(t), { anchor: 'end', size: 11 }));
    }
    // x-labels selectief
    const every = Math.max(1, Math.ceil(n * 40 / plotW));
    cats.forEach((c, i) => {
      if ((n - 1 - i) % every === 0) svg.appendChild(text(xc(i), mT + plotH + 14, c, { anchor: 'middle', size: 11 }));
    });
    // lopende periode markeren (wash)
    if (opts.partialIndex != null && opts.partialIndex >= 0) {
      svg.appendChild(svgEl('rect', { x: mL + slot * opts.partialIndex, y: mT, width: slot, height: plotH }, { fill: 'var(--wash)' }));
    }
    // staven
    const barSeries = series.filter(s => s.kind === 'bar');
    const stackNames = [...new Set(barSeries.map(s => s.stack || ('__' + s.name)))];
    const groups = stackNames.length;
    const inner = slot * 0.72;
    const bw = Math.min(24, Math.max(3, (inner - (groups - 1) * 2) / groups));
    const groupW = groups * bw + (groups - 1) * 2;
    const acc = {}; // stack accumulators
    const barLayer = svgEl('g');
    for (const s of barSeries) {
      const gi = stackNames.indexOf(s.stack || ('__' + s.name));
      s.values.forEach((v, i) => {
        if (v == null || isNaN(v)) return;
        const x = xc(i) - groupW / 2 + gi * (bw + 2);
        let base = 0;
        if (s.stack) {
          const k = s.stack + ':' + i + ':' + (v >= 0 ? 'p' : 'n');
          base = acc[k] || 0; acc[k] = base + v;
        }
        const y0 = y(base), y1 = y(base + v);
        // 2px tussenruimte in stapels: kop van elk segment 2px ingekort (behalve als segment kleiner is)
        let yTop = Math.min(y0, y1), yBot = Math.max(y0, y1);
        if (s.stack && base !== 0 && yBot - yTop > 3) { if (v >= 0) yBot -= 2; else yTop += 2; }
        const d = v >= 0 ? barPath(x, yBot, yTop, bw, s.stack && (acc[s.stack + ':' + i + ':p'] !== v) ? 0 : 4)
                         : barPath(x, yTop, yBot, bw, 4);
        const p = svgEl('path', { d }, { fill: s.color });
        if (s.opacity != null) p.style.opacity = s.opacity;
        if (opts.partialIndex === i) p.style.opacity = Math.min(0.6, s.opacity != null ? s.opacity : 1);
        barLayer.appendChild(p);
      });
    }
    svg.appendChild(barLayer);
    // lijnen
    const lineLayer = svgEl('g');
    const endLabels = [];
    for (const s of series.filter(s => s.kind === 'line')) {
      const pts = [];
      s.values.forEach((v, i) => { if (v != null && !isNaN(v)) pts.push([xc(i), y(v), i]); });
      if (!pts.length) continue;
      if (s.area) {
        const d = `M${pts[0][0]},${y(0)} ` + pts.map(p => `L${p[0]},${p[1]}`).join(' ') + ` L${pts[pts.length - 1][0]},${y(0)}z`;
        lineLayer.appendChild(svgEl('path', { d }, { fill: s.color, opacity: 0.1 }));
      }
      // onderbrekingen bij null: teken per aaneengesloten reeks
      let segs = [], cur = [];
      s.values.forEach((v, i) => { if (v == null || isNaN(v)) { if (cur.length) segs.push(cur); cur = []; } else cur.push([xc(i), y(v)]); });
      if (cur.length) segs.push(cur);
      for (const seg of segs) {
        if (seg.length === 1) { lineLayer.appendChild(svgEl('circle', { cx: seg[0][0], cy: seg[0][1], r: 4 }, { fill: s.color })); continue; }
        const d = seg.map((p, k) => (k ? 'L' : 'M') + p[0] + ',' + p[1]).join(' ');
        lineLayer.appendChild(svgEl('path', { d, 'stroke-dasharray': s.dash ? '6 5' : null }, { fill: 'none', stroke: s.color, strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' }));
      }
      const last = pts[pts.length - 1];
      lineLayer.appendChild(svgEl('circle', { cx: last[0], cy: last[1], r: 5.5 }, { fill: 'var(--surface-1)' }));
      lineLayer.appendChild(svgEl('circle', { cx: last[0], cy: last[1], r: 4 }, { fill: s.color }));
      if (opts.labelEnds) endLabels.push({ y: last[1], x: last[0], str: valueFormat(s.values[last[2]]) });
    }
    svg.appendChild(lineLayer);
    // eindlabels (ontdubbeld: minimaal 13px uit elkaar)
    endLabels.sort((a, b) => a.y - b.y);
    for (let i = 1; i < endLabels.length; i++) if (endLabels[i].y - endLabels[i - 1].y < 13) endLabels[i].y = endLabels[i - 1].y + 13;
    for (const l of endLabels) svg.appendChild(text(l.x + 9, l.y, l.str, { size: 11, color: 'var(--text-primary)', weight: 600 }));

    // crosshair + hover
    const cross = svgEl('line', { x1: 0, x2: 0, y1: mT, y2: mT + plotH }, { stroke: 'var(--axis)', strokeWidth: 1, display: 'none' });
    svg.appendChild(cross);
    const hoverDots = svgEl('g'); svg.appendChild(hoverDots);
    const hit = svgEl('rect', { x: mL, y: mT, width: plotW, height: plotH }, { fill: 'transparent', cursor: 'crosshair' });
    svg.appendChild(hit);
    function onMove(ev) {
      const r = svg.getBoundingClientRect();
      const px = (ev.clientX - r.left) * (width / r.width);
      let i = Math.floor((px - mL) / slot); i = Math.max(0, Math.min(n - 1, i));
      cross.setAttribute('x1', xc(i)); cross.setAttribute('x2', xc(i)); cross.style.display = 'block';
      hoverDots.textContent = '';
      const rows = [];
      for (const s of series) {
        const v = s.values[i];
        if (v == null || isNaN(v)) continue;
        rows.push({ name: s.name, value: valueFormat(v), color: s.color, dash: s.dash });
        if (s.kind === 'line') {
          hoverDots.appendChild(svgEl('circle', { cx: xc(i), cy: y(v), r: 6 }, { fill: 'var(--surface-1)' }));
          hoverDots.appendChild(svgEl('circle', { cx: xc(i), cy: y(v), r: 4.5 }, { fill: s.color }));
        }
      }
      if (opts.tooltipExtra) rows.push(...opts.tooltipExtra(i));
      showTip(ev.clientX, ev.clientY, (opts.tooltipTitle ? opts.tooltipTitle(i) : cats[i]) + (opts.partialIndex === i ? ' · lopend' : ''), rows);
    }
    hit.addEventListener('pointermove', onMove);
    hit.addEventListener('pointerleave', () => { cross.style.display = 'none'; hoverDots.textContent = ''; hideTip(); });
    container.appendChild(svg);

    // tabeltwin
    const table = document.createElement('table'); table.className = 'tbl';
    const thead = document.createElement('thead'); const trh = document.createElement('tr');
    const th0 = document.createElement('th'); th0.textContent = opts.catLabel || 'Periode'; trh.appendChild(th0);
    for (const s of series) { const th = document.createElement('th'); th.textContent = s.name; trh.appendChild(th); }
    thead.appendChild(trh); table.appendChild(thead);
    const tb = document.createElement('tbody');
    cats.forEach((c, i) => {
      const tr = document.createElement('tr'); const td0 = document.createElement('td'); td0.textContent = c; tr.appendChild(td0);
      for (const s of series) { const td = document.createElement('td'); const v = s.values[i]; td.textContent = (v == null || isNaN(v)) ? '–' : valueFormat(v); tr.appendChild(td); }
      tb.appendChild(tr);
    });
    table.appendChild(tb);
    return { svg, table };
  }

  /** hBarChart — horizontale staven; divergerend (pos/neg) zodra er negatieve waarden zijn. rows: [{label, value, sub, color, onClick}] */
  function hBarChart(container, opts) {
    container.textContent = '';
    const width = Math.max(320, container.clientWidth || 640);
    const rows = opts.rows;
    const format = opts.format || (v => String(v));
    const rowH = opts.rowH || 28, barH = 16;
    const labelW = Math.min(220, Math.max(90, Math.max(...rows.map(r => r.label.length)) * 6.4 + 10));
    const mL = labelW + 8, mR = 74, mT = 6, mB = 6;
    const plotW = width - mL - mR;
    const H = rows.length * rowH + mT + mB;
    const svg = svgEl('svg', { viewBox: `0 0 ${width} ${H}`, width, height: H, role: 'img', 'aria-label': opts.aria || '' });
    const vals = rows.map(r => r.value || 0);
    const min = Math.min(0, ...vals), max = Math.max(0, ...vals);
    const diverging = min < 0;
    const x = v => mL + (v - min) / ((max - min) || 1) * plotW;
    const x0 = x(0);
    svg.appendChild(svgEl('line', { x1: x0, x2: x0, y1: mT, y2: H - mB }, { stroke: 'var(--axis)', strokeWidth: 1 }));
    rows.forEach((r, i) => {
      const yy = mT + i * rowH + rowH / 2;
      const lbl = text(mL - 8, yy, r.label.length > 34 ? r.label.slice(0, 33) + '…' : r.label, { anchor: 'end', size: 12, color: 'var(--text-primary)' });
      svg.appendChild(lbl);
      const v = r.value || 0;
      const xa = Math.min(x0, x(v)), xb = Math.max(x0, x(v));
      const w = Math.max(1, xb - xa);
      const color = r.color || (diverging ? (v >= 0 ? 'var(--pos)' : 'var(--neg)') : 'var(--s1)');
      // afgeronde datakop (rechts bij positief, links bij negatief), vierkante voet op de nullijn
      const rr = Math.min(4, w / 2);
      let d;
      if (v >= 0) d = `M${xa},${yy - barH / 2}H${xb - rr}q${rr},0 ${rr},${rr}V${yy + barH / 2 - rr}q0,${rr} ${-rr},${rr}H${xa}z`;
      else d = `M${xb},${yy - barH / 2}H${xa + rr}q${-rr},0 ${-rr},${rr}V${yy + barH / 2 - rr}q0,${rr} ${rr},${rr}H${xb}z`;
      const p = svgEl('path', { d }, { fill: color });
      svg.appendChild(p);
      if (r.marker != null) { // vergelijkingsmarker (bijv. vorig jaar)
        const mx = x(r.marker);
        svg.appendChild(svgEl('line', { x1: mx, x2: mx, y1: yy - barH / 2 - 3, y2: yy + barH / 2 + 3 }, { stroke: 'var(--text-secondary)', strokeWidth: 2 }));
      }
      const valTxt = text(v >= 0 ? xb + 6 : x0 + 6, yy, format(v), { anchor: 'start', size: 11.5, color: 'var(--text-primary)', weight: 600 });
      svg.appendChild(valTxt);
      const hit = svgEl('rect', { x: 0, y: mT + i * rowH, width, height: rowH }, { fill: 'transparent', cursor: r.onClick ? 'pointer' : 'default' });
      hit.addEventListener('pointermove', ev => {
        p.style.opacity = 0.8;
        const trows = [{ name: opts.valueName || 'Waarde', value: format(v), color }];
        if (r.marker != null) trows.push({ name: opts.markerName || 'Vergelijking', value: format(r.marker), color: 'var(--text-secondary)' });
        if (r.extra) trows.push(...r.extra);
        showTip(ev.clientX, ev.clientY, r.label, trows);
      });
      hit.addEventListener('pointerleave', () => { p.style.opacity = 1; hideTip(); });
      if (r.onClick) hit.addEventListener('click', r.onClick);
      svg.appendChild(hit);
    });
    container.appendChild(svg);
    const table = document.createElement('table'); table.className = 'tbl';
    table.innerHTML = '<thead><tr><th></th><th></th>' + (rows.some(r => r.marker != null) ? '<th></th>' : '') + '</tr></thead>';
    table.querySelectorAll('th')[0].textContent = opts.catLabel || 'Naam';
    table.querySelectorAll('th')[1].textContent = opts.valueName || 'Waarde';
    if (rows.some(r => r.marker != null)) table.querySelectorAll('th')[2].textContent = opts.markerName || 'Vergelijking';
    const tb = document.createElement('tbody');
    for (const r of rows) {
      const tr = document.createElement('tr');
      const a = document.createElement('td'); a.textContent = r.label; tr.appendChild(a);
      const b = document.createElement('td'); b.textContent = format(r.value || 0); tr.appendChild(b);
      if (rows.some(r => r.marker != null)) { const c = document.createElement('td'); c.textContent = r.marker == null ? '–' : format(r.marker); tr.appendChild(c); }
      tb.appendChild(tr);
    }
    table.appendChild(tb);
    return { svg, table };
  }

  /** shareBar — 100%-staaf voor een verdeling (part-to-whole, ≤ 6 segmenten). */
  function shareBar(container, opts) {
    container.textContent = '';
    const width = Math.max(320, container.clientWidth || 640);
    const segs = opts.segments.filter(s => s.value > 0);
    const total = segs.reduce((a, s) => a + s.value, 0) || 1;
    const H = 46;
    const svg = svgEl('svg', { viewBox: `0 0 ${width} ${H}`, width, height: H, role: 'img', 'aria-label': opts.aria || '' });
    let x = 0;
    segs.forEach((s, i) => {
      const w = s.value / total * width;
      const gap = i < segs.length - 1 ? 2 : 0;
      const rect = svgEl('rect', { x, y: 8, width: Math.max(0, w - gap), height: 22, rx: i === 0 || i === segs.length - 1 ? 4 : 0 }, { fill: s.color });
      svg.appendChild(rect);
      const pct = s.value / total * 100;
      if (w > 46) svg.appendChild(text(x + w / 2, 19, pct.toFixed(0) + '%', { anchor: 'middle', size: 11.5, color: '#fff', weight: 600 }));
      const hit = svgEl('rect', { x, y: 0, width: w, height: H }, { fill: 'transparent' });
      hit.addEventListener('pointermove', ev => showTip(ev.clientX, ev.clientY, s.name, [{ name: 'Aandeel', value: pct.toFixed(1) + '%', color: s.color }, { name: opts.valueName || 'Bedrag', value: opts.format ? opts.format(s.value) : String(s.value) }]));
      hit.addEventListener('pointerleave', hideTip);
      svg.appendChild(hit);
      x += w;
    });
    container.appendChild(svg);
    const table = document.createElement('table'); table.className = 'tbl';
    table.innerHTML = '<thead><tr><th>Segment</th><th>Bedrag</th><th>Aandeel</th></tr></thead>';
    const tb = document.createElement('tbody');
    for (const s of segs) {
      const tr = document.createElement('tr');
      const a = document.createElement('td'); a.textContent = s.name;
      const b = document.createElement('td'); b.textContent = opts.format ? opts.format(s.value) : String(s.value);
      const c = document.createElement('td'); c.textContent = (s.value / total * 100).toFixed(1) + '%';
      tr.append(a, b, c); tb.appendChild(tr);
    }
    table.appendChild(tb);
    return { svg, table };
  }

  /** sparkline — 12-puntsmini-lijn in de gedempte kleur, laatste punt in accentkleur. */
  function sparkline(values, opts = {}) {
    const w = opts.width || 120, h = opts.height || 30;
    const vals = values.filter(v => v != null && !isNaN(v));
    const svg = svgEl('svg', { viewBox: `0 0 ${w} ${h}`, width: w, height: h, 'aria-hidden': 'true' });
    if (vals.length < 2) return svg;
    const min = Math.min(...vals), max = Math.max(...vals);
    const x = i => 4 + i / (values.length - 1) * (w - 8);
    const y = v => 4 + (h - 8) - (v - min) / ((max - min) || 1) * (h - 8);
    const pts = values.map((v, i) => (v == null || isNaN(v)) ? null : [x(i), y(v)]).filter(Boolean);
    const d = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ');
    svg.appendChild(svgEl('path', { d }, { fill: 'none', stroke: opts.color || 'var(--other)', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' }));
    const last = pts[pts.length - 1];
    svg.appendChild(svgEl('circle', { cx: last[0], cy: last[1], r: 3.5 }, { fill: 'var(--surface-1)' }));
    svg.appendChild(svgEl('circle', { cx: last[0], cy: last[1], r: 2.5 }, { fill: opts.accent || 'var(--s1)' }));
    return svg;
  }

  /** legend — lijst met vlak (bar) of lijnsleutel (line). */
  function legend(series, opts = {}) {
    const ul = document.createElement('ul'); ul.className = 'legend';
    for (const s of series) {
      if (s.hidden) continue;
      const li = document.createElement('li');
      const key = document.createElement('span');
      if (s.kind === 'line') { key.className = 'lk' + (s.dash ? ' dash' : ''); key.style.borderTopColor = s.color; key.style.color = s.color; }
      else { key.className = 'sw'; key.style.background = s.color; if (s.opacity != null) key.style.opacity = s.opacity; }
      li.appendChild(key);
      const name = document.createElement('span'); name.textContent = s.name; li.appendChild(name);
      if (opts.totals && s.values) { const v = document.createElement('span'); v.className = 'v'; v.textContent = opts.totals(s); li.appendChild(v); }
      ul.appendChild(li);
    }
    return ul;
  }

  return { xyChart, hBarChart, shareBar, sparkline, legend, hideTip };
})();
