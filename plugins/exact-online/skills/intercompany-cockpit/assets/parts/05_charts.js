<script>
/* Intercompany Cockpit: grafieken in eigen SVG (gegroepeerde staven met verschilpaneel, lijnen met kruisdraad, sparkline). */
(function (root) {
  const IC = root.IC;
  const NS = 'http://www.w3.org/2000/svg';
  const el = (tag, attrs, parent) => { const e = document.createElementNS(NS, tag); for (const k in attrs || {}) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; };
  const txt = (parent, x, y, s, attrs) => { const t = el('text', Object.assign({ x, y }, attrs || {}), parent); t.textContent = s; return t; };
  const money = IC.fmt.money;
  const compact = (v) => { const a = Math.abs(v); const sign = v < 0 ? '-' : ''; if (a >= 1e6) return sign + (a / 1e6).toLocaleString('nl-NL', { maximumFractionDigits: 1 }) + ' mln'; if (a >= 1e3) return sign + Math.round(a / 1e3).toLocaleString('nl-NL') + 'k'; return sign + Math.round(a).toLocaleString('nl-NL'); };
  IC.compact = compact;
  const niceMax = (v) => { if (v <= 0) return 1; const p = Math.pow(10, Math.floor(Math.log10(v))); const n = v / p; const m = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10; return m * p; };

  const tip = { node: null, show(html, x, y) { if (!this.node) this.node = document.getElementById('tip'); const t = this.node; t.replaceChildren(html); t.style.display = 'block'; const r = t.getBoundingClientRect(); const left = Math.min(x + 14, window.innerWidth - r.width - 8); const top = y + 16 + r.height > window.innerHeight ? y - r.height - 10 : y + 16; t.style.left = Math.max(8, left) + 'px'; t.style.top = Math.max(8, top) + 'px'; }, hide() { if (this.node) this.node.style.display = 'none'; } };
  IC.tip = tip;
  IC.tipRows = (title, rows) => { const frag = document.createDocumentFragment(); const b = document.createElement('b'); b.textContent = title; frag.appendChild(b); for (const r of rows) { const d = document.createElement('div'); d.className = 'r'; const l = document.createElement('span'); if (r.color) { const i = document.createElement('i'); i.style.background = r.color; l.appendChild(i); } l.appendChild(document.createTextNode(r.label)); const v = document.createElement('b'); v.textContent = r.value; d.append(l, v); frag.appendChild(d); } return frag; };

  /* gegroepeerde staven (omzet tegenover kosten) met een verschilpaneel eronder */
  IC.chartRevCost = function (container, data) {
    // data: { labels, rev, cost, diff, explained, unexplained }
    container.replaceChildren();
    const n = data.labels.length; if (!n) { container.textContent = 'Geen gegevens in deze periode.'; container.className = 'empty'; return; }
    const W = 920, padL = 62, padR = 16, top = 12, hMain = 190, gap = 34, hDiff = 90, bottom = 26;
    const H = top + hMain + gap + hDiff + bottom;
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Omzet tegenover kosten per maand' }, container);
    const plotW = W - padL - padR, band = plotW / n;
    const maxV = niceMax(Math.max(...data.rev, ...data.cost, 1));
    const y = (v) => top + hMain - (v / maxV) * hMain;
    // raster
    for (let i = 0; i <= 4; i++) { const v = (maxV / 4) * i; el('line', { x1: padL, x2: W - padR, y1: y(v), y2: y(v), class: 'grid' }, svg); txt(svg, padL - 8, y(v) + 3.5, compact(v), { 'text-anchor': 'end', class: 'lbl' }); }
    el('line', { x1: padL, x2: W - padR, y1: y(0), y2: y(0), class: 'axis' }, svg);
    const bw = Math.min(24, Math.max(6, (band - 8) / 2 - 1));
    const s1 = getComputedStyle(document.documentElement).getPropertyValue('--s1').trim() || '#006e93';
    const s2 = getComputedStyle(document.documentElement).getPropertyValue('--s2').trim() || '#cf8700';
    const bar = (x, v, color, parent) => { const hh = Math.max(0, (v / maxV) * hMain); if (hh <= 0) return; const r = Math.min(4, hh / 2); const yy = y(v); const path = `M${x},${yy + hh} V${yy + r} Q${x},${yy} ${x + r},${yy} H${x + bw - r} Q${x + bw},${yy} ${x + bw},${yy + r} V${yy + hh} Z`; el('path', { d: path, fill: color }, parent); };
    // verschilpaneel
    const maxD = niceMax(Math.max(...data.diff.map(Math.abs), 1));
    const dTop = top + hMain + gap, dMid = dTop + hDiff / 2;
    const yd = (v) => dMid - (v / maxD) * (hDiff / 2);
    el('line', { x1: padL, x2: W - padR, y1: dMid, y2: dMid, class: 'axis' }, svg);
    el('line', { x1: padL, x2: W - padR, y1: yd(maxD), y2: yd(maxD), class: 'grid' }, svg); el('line', { x1: padL, x2: W - padR, y1: yd(-maxD), y2: yd(-maxD), class: 'grid' }, svg);
    txt(svg, padL - 8, yd(maxD) + 3.5, '+' + compact(maxD), { 'text-anchor': 'end', class: 'lbl' }); txt(svg, padL - 8, yd(-maxD) + 3.5, '-' + compact(maxD), { 'text-anchor': 'end', class: 'lbl' }); txt(svg, padL - 8, dMid + 3.5, '0', { 'text-anchor': 'end', class: 'lbl' });
    txt(svg, padL, dTop - 8, 'Verschil omzet min kosten per maand', { class: 'lbl' });
    const err = getComputedStyle(document.documentElement).getPropertyValue('--err').trim(), warn = getComputedStyle(document.documentElement).getPropertyValue('--warn').trim();
    for (let i = 0; i < n; i++) {
      const x0 = padL + i * band + 4;
      const g = el('g', {}, svg);
      bar(x0, data.rev[i], s1, g); bar(x0 + bw + 2, data.cost[i], s2, g);
      // verschilstaaf
      const d = data.diff[i];
      if (Math.abs(d) > 0.005) { const yy = Math.min(yd(d), dMid), hh = Math.abs(yd(d) - dMid); const unexpl = Math.abs(data.unexplained[i]) > 0.5; el('rect', { x: x0 + (2 * bw + 2) / 2 - Math.min(bw, 14) / 2, y: yy, width: Math.min(bw, 14), height: Math.max(hh, 1.5), rx: 2, fill: unexpl ? err : warn }, g); }
      // x-labels (elke maand, korter bij veel maanden)
      if (n <= 14 || i % 2 === 0) txt(svg, x0 + bw + 1, H - 8, data.labels[i], { 'text-anchor': 'middle' });
      // hit
      const hit = el('rect', { x: padL + i * band, y: top, width: band, height: H - top - bottom, class: 'hit', tabindex: 0, role: 'img', 'aria-label': `${data.labels[i]}: omzet ${money(data.rev[i])}, kosten ${money(data.cost[i])}, verschil ${money(data.diff[i])}` }, g);
      const show = (ev) => { const rows = [{ label: 'Omzet bij verkoper', value: money(data.rev[i]), color: s1 }, { label: 'Kosten bij koper', value: money(data.cost[i]), color: s2 }, { label: 'Verschil', value: money(data.diff[i]) }]; if (Math.abs(data.diff[i]) > 0.005) rows.push({ label: 'Waarvan verklaard', value: money(data.explained[i]) }, { label: 'Onverklaard', value: money(data.unexplained[i]) }); const r = hit.getBoundingClientRect(); tip.show(IC.tipRows(data.labels[i], rows), ev && ev.clientX ? ev.clientX : r.left + r.width / 2, ev && ev.clientY ? ev.clientY : r.top + 40); g.setAttribute('opacity', '0.85'); };
      const hide = () => { tip.hide(); g.removeAttribute('opacity'); };
      hit.addEventListener('pointermove', show); hit.addEventListener('pointerleave', hide); hit.addEventListener('focus', show); hit.addEventListener('blur', hide);
    }
    container.className = 'chart';
  };

  /* lijnen: eigen boeken tegenover spiegel */
  IC.chartLines = function (container, data, opts) {
    // data: { labels, series: [{name, values, color, dash}], diff }
    opts = opts || {};
    container.replaceChildren();
    const n = data.labels.length; if (!n) { container.textContent = 'Geen gegevens.'; return; }
    const W = opts.width || 920, H = opts.height || 220, padL = 58, padR = 70, top = 12, bottom = 26;
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': opts.label || 'Verloop' }, container);
    const all = data.series.flatMap((s) => s.values);
    let lo = Math.min(0, ...all), hi = Math.max(0, ...all);
    if (hi - lo < 1) { hi = lo + 1; }
    const span = niceMax(Math.max(Math.abs(hi), Math.abs(lo)));
    const step = span / 4;
    lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step; if (hi === lo) hi = lo + step;
    const plotW = W - padL - padR, plotH = H - top - bottom;
    const x = (i) => padL + (n === 1 ? plotW / 2 : (i / (n - 1)) * plotW);
    const y = (v) => top + plotH - ((v - lo) / (hi - lo)) * plotH;
    for (let v = lo; v <= hi + 1e-9; v += step) { el('line', { x1: padL, x2: W - padR, y1: y(v), y2: y(v), class: Math.abs(v) < 1e-9 ? 'axis' : 'grid' }, svg); txt(svg, padL - 8, y(v) + 3.5, compact(v), { 'text-anchor': 'end', class: 'lbl' }); }
    const every = opts.short ? (n > 6 ? 2 : 1) : (n > 14 ? 2 : 1);
    const lab = (s) => (opts.short ? String(s).split(' ')[0] : s);
    for (let i = 0; i < n; i += every) txt(svg, x(i), H - 8, lab(data.labels[i]), { 'text-anchor': 'middle' });
    // afwijking als verticale markering
    const err = getComputedStyle(document.documentElement).getPropertyValue('--err').trim();
    if (data.diff) for (let i = 0; i < n; i++) if (Math.abs(data.diff[i]) > 0.5) { const a = data.series[0].values[i], b = data.series[1].values[i]; el('line', { x1: x(i), x2: x(i), y1: y(Math.min(a, b)), y2: y(Math.max(a, b)), stroke: err, 'stroke-width': 4, 'stroke-linecap': 'round', opacity: 0.55 }, svg); }
    const card = getComputedStyle(document.documentElement).getPropertyValue('--card').trim() || '#fff';
    data.series.forEach((s) => {
      const d = s.values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
      el('path', { d, fill: 'none', stroke: s.color, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', 'stroke-dasharray': s.dash ? '6 5' : null }, svg);
      const last = s.values.length - 1;
      el('circle', { cx: x(last), cy: y(s.values[last]), r: 5.5, fill: card }, svg); el('circle', { cx: x(last), cy: y(s.values[last]), r: 4, fill: s.color }, svg);
    });
    // eindlabels: alleen als ze uit elkaar liggen, anders één label
    const last = n - 1; const ys = data.series.map((s) => y(s.values[last]));
    if (data.series.length === 2 && Math.abs(ys[0] - ys[1]) < 12) txt(svg, x(last) + 9, ys[0] + 3.5, compact(data.series[0].values[last]), { class: 'lbl' });
    else data.series.forEach((s, k) => txt(svg, x(last) + 9, ys[k] + 3.5, compact(s.values[last]), { class: 'lbl' }));
    // kruisdraad
    const cross = el('line', { x1: 0, x2: 0, y1: top, y2: top + plotH, class: 'axis', visibility: 'hidden' }, svg);
    const hit = el('rect', { x: padL, y: top, width: plotW, height: plotH, class: 'hit' }, svg);
    const idxAt = (clientX) => { const r = hit.getBoundingClientRect(); const rel = (clientX - r.left) / r.width; return Math.max(0, Math.min(n - 1, Math.round(rel * (n - 1)))); };
    hit.addEventListener('pointermove', (ev) => { const i = idxAt(ev.clientX); cross.setAttribute('x1', x(i)); cross.setAttribute('x2', x(i)); cross.setAttribute('visibility', 'visible'); const rows = data.series.map((s) => ({ label: s.name, value: money(s.values[i]), color: s.color })); if (data.diff) rows.push({ label: 'Verschil', value: money(data.diff[i]) }); tip.show(IC.tipRows(data.labels[i], rows), ev.clientX, ev.clientY); });
    hit.addEventListener('pointerleave', () => { cross.setAttribute('visibility', 'hidden'); tip.hide(); });
    container.className = 'chart';
  };

  IC.sparkline = function (values, color) {
    const W = 90, H = 30; const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('aria-hidden', 'true');
    const n = values.length; if (n < 2) return svg;
    const hi = Math.max(...values, 1);
    const x = (i) => 3 + (i / (n - 1)) * (W - 6), y = (v) => H - 4 - (v / hi) * (H - 10);
    const d = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
    const area = document.createElementNS(NS, 'path'); area.setAttribute('d', d + ` L${x(n - 1).toFixed(1)},${H - 4} L${x(0).toFixed(1)},${H - 4} Z`); area.setAttribute('fill', color); area.setAttribute('opacity', '0.12'); svg.appendChild(area);
    const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); p.setAttribute('fill', 'none'); p.setAttribute('stroke', color); p.setAttribute('stroke-width', '2'); p.setAttribute('stroke-linejoin', 'round'); svg.appendChild(p);
    const c = document.createElementNS(NS, 'circle'); c.setAttribute('cx', x(n - 1)); c.setAttribute('cy', y(values[n - 1])); c.setAttribute('r', '3'); c.setAttribute('fill', color); svg.appendChild(c);
    return svg;
  };
})(window);
</script>
