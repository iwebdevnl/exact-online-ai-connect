
/* ===================== klantdossier ===================== */
let DOS = null; // {adm, c, selected:Set, tab}
function openDossier(adm, id){
  const c = adm.customers.find(x => x.id === id); if (!c) return;
  const prev = DOS && DOS.c && DOS.c.id === id ? DOS : null;
  DOS = {adm, c, selected: prev ? prev.selected : new Set(c.invoices.filter(i => i.days_over > 0 && !i.collecting).map(i => i.id)), tab: prev ? prev.tab : 'over', edited:false};
  if (!DOS.selected.size) c.invoices.forEach(i => { if (!i.collecting) DOS.selected.add(i.id); });
  renderDossier();
  const dlg = $('#dlg-cust'); if (!dlg.open) dlg.showModal(); dlg.querySelector('.dlg-bd').scrollTop = 0;
}
function renderDossier(){
  const {adm, c} = DOS; const cs = custState(adm, c.id); const p = PROF[c.profile.key] || PROF.onbekend;
  $('#dc-title').textContent = c.name;
  $('#dc-meta').textContent = [c.code ? 'Relatienummer ' + c.code : '', c.city, c.contact && c.contact.name ? 'Contact ' + c.contact.name : ''].filter(Boolean).join(' · ');
  const bd = $('#dc-badges'); bd.innerHTML = '';
  bd.appendChild(html('span', `badge ${p.cls}`, esc(p.label)));
  bd.appendChild(el('span', 'pill f' + c.stage.n, c.stage.label));
  const S = srcOf(adm);
  if (c.blocked) bd.appendChild(el('span', 'chip warn', 'Geblokkeerd in ' + S.short));
  if (cs.b2c) bd.appendChild(el('span', 'chip', 'Consument'));
  statusOf(adm, c).forEach(x => bd.appendChild(el('span', 'chip ' + x.cls, x.label)));
  if (c.exact_url){ const a = el('a', 'exact-link', 'Relatiekaart in Exact Online'); a.href = c.exact_url; a.target = '_blank'; a.rel = 'noopener'; a.style.marginLeft = '6px'; bd.appendChild(a); }
  const facts = $('#dc-facts'); facts.innerHTML = '';
  const fact = (lb, v, small) => { const d = el('div'); d.appendChild(el('div', 'lb', lb)); d.appendChild(html('div', 'v', esc(v) + (small ? ` <small>${esc(small)}</small>` : ''))); facts.appendChild(d); };
  fact('Openstaand', eur(c.open), `${c.n_open} factuur${c.n_open === 1 ? '' : 'en'}`);
  fact('Vervallen', c.overdue ? eur(c.overdue) : '–', c.max_over > 0 ? `oudste ${c.max_over} dagen` : '');
  fact('Verwacht binnen 30 dagen', eur0(c.expected_30));
  fact('Omzet dit jaar', eur0(c.revenue_ytd), c.revenue_share ? `${pct(c.revenue_share, 1)} van totaal` : '');
  const lim = cs.credit_limit != null ? cs.credit_limit : c.credit_limit;
  fact('Kredietlimiet', lim ? eur0(lim) : 'geen', lim ? `${pct(c.open / lim * 100)} benut` : (cs.credit_limit == null ? `niet ingesteld in ${S.short}` : ''));
  if (c.claims_total > 0) fact('Storno of losse vordering', eur(c.claims_total), 'zonder factuur');
  if (c.receipts_total > 0) fact('Ontvangen, niet gekoppeld', eur(c.receipts_total), 'mogelijk al betaald');
  $('#dc-cnt-inv').textContent = c.n_open; $('#dc-cnt-beh').textContent = c.profile.n_paid; $('#dc-cnt-tl').textContent = timelineEvents(adm, c).length;
  renderDossierTabs();
  $$('#dc-tabs button').forEach(b => { b.setAttribute('aria-selected', b.dataset.tab === DOS.tab ? 'true' : 'false'); b.onclick = () => { DOS.tab = b.dataset.tab; renderDossierTabs(); $$('#dc-tabs button').forEach(x => x.setAttribute('aria-selected', x === b ? 'true' : 'false')); }; });
}
function renderDossierTabs(){
  $$('#dlg-cust .tabpane').forEach(p => p.classList.toggle('active', p.dataset.pane === DOS.tab));
  const fn = {over:paneOverview, inv:paneInvoices, beh:paneBehaviour, act:paneActions, tl:paneTimeline}[DOS.tab];
  const pane = $('#dc-' + DOS.tab); pane.innerHTML = ''; fn(pane);
}
function kvRow(dl, k, v, href){ dl.appendChild(el('dt', null, k)); const dd = el('dd'); if (!v) dd.appendChild(el('span', 'none', 'niet ingevuld')); else if (href){ const a = el('a', null, v); a.href = href; a.target = '_blank'; a.rel = 'noopener'; dd.appendChild(a); } else dd.textContent = v; dl.appendChild(dd); }

/* ---------- overzicht ---------- */
function paneOverview(pane){
  const {adm, c} = DOS; const cs = custState(adm, c.id);
  const two = el('div', 'two');
  const left = el('div');
  left.appendChild(html('h4', null, 'Gegevens uit ' + srcOf(adm).short)); left.querySelector('h4').style.cssText = 'margin:0 0 8px;color:var(--title);font-size:13.5px';
  const dl = el('dl', 'kv');
  kvRow(dl, 'E-mail', c.email, c.email ? 'mailto:' + c.email : null);
  if (c.email && c.email_source === 'contactpersoon') { dl.lastChild.appendChild(el('span', 'meta', ' (van contactpersoon)')); }
  kvRow(dl, 'Telefoon', c.phone, c.phone ? 'tel:' + String(c.phone).replace(/[^+\d]/g, '') : null);
  kvRow(dl, 'Contactpersoon', c.contact ? [c.contact.name, c.contact.job].filter(Boolean).join(', ') : '');
  if (c.contact && c.contact.email && c.contact.email !== c.email) kvRow(dl, 'E-mail contact', c.contact.email, 'mailto:' + c.contact.email);
  kvRow(dl, 'Adres', c.address); kvRow(dl, 'Btw-nummer', c.vat); kvRow(dl, 'Betaalconditie', c.payment_condition || (c.invoices[0] ? `${c.invoices[0].pdays} dagen (uit factuur)` : ''));
  kvRow(dl, 'Klant sinds', c.customer_since ? dShort(c.customer_since) : ''); kvRow(dl, 'Taal', c.language);
  kvRow(dl, 'Laatste factuur', c.last_invoice_date ? dShort(c.last_invoice_date) : ''); kvRow(dl, 'Laatste betaling', c.last_payment_date ? dShort(c.last_payment_date) : '');
  if (c.remarks) kvRow(dl, 'Opmerkingen', c.remarks);
  left.appendChild(dl);
  // ouderdom per groep
  const ag = el('div'); ag.style.marginTop = '14px'; ag.appendChild(html('h4', null, 'Ouderdom openstaande posten')); ag.querySelector('h4').style.cssText = 'margin:0 0 6px;color:var(--title);font-size:13.5px';
  const bar = el('div', 'aging-bar'); const tot = c.buckets.reduce((a, b) => a + Math.max(0, b), 0) || 1;
  c.buckets.forEach((v, i) => { if (v > 0){ const s = el('span', 'sw' + i); s.style.flex = `${v / tot} 1 0`; bindTip(s, () => `<b>${esc(BUCKET_LABELS[i])}</b><br>${esc(eur(v))}`); bar.appendChild(s); } });
  ag.appendChild(bar);
  ag.appendChild(legend(c.buckets.map((v, i) => ({label:BUCKET_LABELS[i], cls:'sw' + i, value:eur0(v)})).filter(x => x.value !== eur0(0))));
  left.appendChild(ag);
  two.appendChild(left);
  const right = el('div');
  const nb = html('div', 'box', `<h4>Voorgestelde volgende stap</h4><p>${esc(c.next_action)}</p>`);
  const tone = toneFor(adm, c);
  nb.appendChild(html('p', null, `Fase <b>${esc(c.stage.label.toLowerCase())}</b>, aanbevolen toon <b>${esc(tone)}</b>${c.profile.n_paid ? ` op basis van ${c.profile.n_paid} eerdere betaling${c.profile.n_paid === 1 ? '' : 'en'}` : ' (geen betaalhistorie)'}.`));
  const nbA = el('div', 'actions');
  const b1 = el('button', 'btn primary', c.stage.n === 0 ? 'Betaalbericht opstellen' : c.stage.label + ' opstellen'); b1.type = 'button'; b1.addEventListener('click', () => { DOS.tab = 'act'; renderDossier(); }); nbA.appendChild(b1);
  const b2 = el('button', 'btn', 'Beltaak plannen'); b2.type = 'button'; b2.addEventListener('click', () => openAction('call')); nbA.appendChild(b2);
  nb.appendChild(nbA); right.appendChild(nb);
  // statussen
  const sb = html('div', 'box', '<h4>Status van de opvolging</h4>'); sb.style.marginTop = '10px';
  const st = statusOf(adm, c);
  sb.appendChild(html('p', null, st.length ? st.map(x => `<span class="chip ${x.cls}">${esc(x.label)}</span>`).join(' ') : 'Geen bijzonderheden vastgelegd. Alles wat je hier vastlegt blijft in deze browser bewaard.'));
  if (cs.promise) sb.appendChild(html('p', null, `Toezegging: ${esc(eur(+cs.promise.amount || 0))} op ${esc(dShort(cs.promise.date))}${cs.promise.note ? ', ' + esc(cs.promise.note) : ''}.`));
  if (cs.dispute) sb.appendChild(html('p', null, `Dispuut (${esc(cs.dispute.reason)}): ${esc(cs.dispute.text || '')}${cs.dispute.invoice ? ' · factuur ' + esc(cs.dispute.invoice) : ''}${cs.dispute.owner ? ' · eigenaar ' + esc(cs.dispute.owner) : ''}.`));
  if (cs.plan) sb.appendChild(html('p', null, `Betalingsregeling: ${cs.plan.n} termijnen van ${esc(eur(cs.plan.amount / cs.plan.n))} vanaf ${esc(dShort(cs.plan.start))}, ${cs.plan.freq === '14' ? 'elke twee weken' : 'maandelijks'}.`));
  if (cs.pause) sb.appendChild(html('p', null, `Opvolging gepauzeerd tot ${esc(dShort(cs.pause.until))}${cs.pause.reason ? ': ' + esc(cs.pause.reason) : ''}.`));
  const sa = el('div', 'actions');
  [['promise', cs.promise ? 'Toezegging wijzigen' : 'Toezegging vastleggen'], ['dispute', cs.dispute ? 'Dispuut wijzigen' : 'Dispuut registreren'], ['plan', cs.plan ? 'Regeling wijzigen' : 'Betalingsregeling'], ['pause', cs.pause ? 'Pauze wijzigen' : 'Opvolging pauzeren']].forEach(([t, l]) => { const b = el('button', 'btn sm', l); b.type = 'button'; b.addEventListener('click', () => openAction(t)); sa.appendChild(b); });
  if (cs.promise || cs.dispute || cs.plan || cs.pause || cs.escalated){ const b = el('button', 'btn sm link', 'Statussen wissen'); b.type = 'button'; b.addEventListener('click', () => { cs.promise = null; cs.dispute = null; cs.plan = null; cs.pause = null; cs.escalated = false; saveState(adm); logAction(adm, c.id, 'note', 'Statussen gewist'); afterStateChange(); }); sa.appendChild(b); }
  sb.appendChild(sa); right.appendChild(sb);
  // instellingen per klant
  const ib = html('div', 'box', '<h4>Instellingen voor deze relatie</h4>'); ib.style.marginTop = '10px';
  const f1 = html('div', 'field', `<label for="dc-b2c">Type debiteur</label><select id="dc-b2c"><option value="0">Bedrijf (handelsrente, geen veertiendagenbrief)</option><option value="1">Consument (wettelijke rente, veertiendagenbrief)</option></select>`);
  const f2 = html('div', 'field', `<label for="dc-limit">Kredietlimiet (lokaal, overschrijft ${esc(srcOf(adm).short)})</label><input id="dc-limit" inputmode="decimal" placeholder="${esc(c.credit_limit ? eur0(c.credit_limit) : 'geen limiet in ' + srcOf(adm).short)}">`);
  const fl = el('div', 'fields'); fl.appendChild(f1); fl.appendChild(f2); ib.appendChild(fl);
  $('#dc-b2c', ib).value = cs.b2c ? '1' : '0'; $('#dc-b2c', ib).addEventListener('change', e => { cs.b2c = e.target.value === '1'; saveState(adm); renderDossier(); });
  $('#dc-limit', ib).value = cs.credit_limit != null ? num(cs.credit_limit, 2) : ''; $('#dc-limit', ib).addEventListener('change', e => { const v = parseAmount(e.target.value); cs.credit_limit = !v || v <= 0 ? null : v; saveState(adm); renderDossier(); });
  right.appendChild(ib);
  two.appendChild(right); pane.appendChild(two);
}
function toneFor(adm, c){ const s = STATE[adm.division].settings; if (s.tone && s.tone !== 'auto') return s.tone; return (PROF[c.profile.key] || PROF.onbekend).tone; }

/* ---------- facturen ---------- */
function paneInvoices(pane){
  const {adm, c} = DOS; const cs = custState(adm, c.id); const L = D.legal;
  pane.appendChild(html('p', 'sub', 'Vink aan welke facturen in de herinnering komen. Rente is de wettelijke ' + (cs.b2c ? 'rente' : 'handelsrente') + ' vanaf de vervaldatum tot de peildatum; incassokosten volgens de wettelijke staffel over het factuurbedrag.'));
  const tw = el('div', 'tbl'); const t = el('table');
  t.innerHTML = '<thead><tr><th></th><th>Factuur</th><th>Datum</th><th>Vervaldatum</th><th class="n">Dagen</th><th class="n">Open</th><th>Verwachte betaling</th><th class="n">Rente</th><th class="n">Incassokosten</th></tr></thead>';
  const tb = el('tbody'); let sumOpen = 0, sumInt = 0, sumCost = 0;
  c.invoices.forEach(i => {
    const tr = el('tr');
    const tdc = el('td'); const cb = el('input'); cb.type = 'checkbox'; cb.checked = DOS.selected.has(i.id); cb.setAttribute('aria-label', 'Factuur ' + i.number + ' opnemen'); cb.addEventListener('change', () => { cb.checked ? DOS.selected.add(i.id) : DOS.selected.delete(i.id); DOS.edited = false; renderTotals(); }); tdc.appendChild(cb); tr.appendChild(tdc);
    const tdn = el('td'); tdn.appendChild(el('div', 'num', String(i.number || i.entry || '–'))); if (i.desc) tdn.appendChild(el('div', 'meta', i.desc)); tr.appendChild(tdn);
    tr.appendChild(el('td', 'num', dShort(i.date)));
    tr.appendChild(el('td', 'num', dShort(i.due)));
    tr.appendChild(el('td', 'n num' + (i.days_over > 0 && !i.credit ? ' late' : ''), i.credit ? '–' : (i.days_over > 0 ? '+' + i.days_over : String(i.days_over))));
    const tdo = el('td', 'n num' + (i.credit ? ' neg' : ''), eur(i.open)); if (i.collecting) tdo.appendChild(el('div', 'meta', 'in incasso-opdracht')); else if (i.credit) tdo.appendChild(el('div', 'meta', 'creditnota')); else if (i.orig > i.open + 0.01) tdo.appendChild(el('div', 'meta', 'van ' + eur(i.orig) + ', deels betaald')); tr.appendChild(tdo);
    const tdp = el('td'); if (i.credit) tdp.appendChild(el('span', 'meta', 'te verrekenen')); else if (i.pred){ tdp.appendChild(el('div', 'num', dShort(i.pred))); tdp.appendChild(el('div', 'meta', i.pred_basis === 'incasso' ? 'via incasso' : i.pred_basis === 'klant' ? 'op klantgedrag' : i.pred_basis === 'portefeuille' ? (i.pred === i.due ? 'op vervaldatum' : 'op portefeuille') : 'na opvolging')); } else tdp.appendChild(el('span', 'chip err', 'Onzeker')); tr.appendChild(tdp);
    const rate = cs.b2c ? L.wettelijke_rente : L.handelsrente; const late = i.days_over > 0 && !i.credit && !i.collecting; const it = late ? interest(i.open, pd(i.due), ASOF, rate).amount : 0; const cost = late ? collectionCosts(i.open, STATE[adm.division].settings.vat === '1') : 0;
    sumOpen += i.open; if (late){ sumInt += it; sumCost += cost; }
    tr.appendChild(el('td', 'n num', late ? eur(it) : '–'));
    tr.appendChild(el('td', 'n num', late ? eur(cost) : '–'));
    tb.appendChild(tr);
  });
  t.appendChild(tb);
  const tf = el('tfoot'); tf.innerHTML = `<tr><td colspan="5"><span class="meta">Totaal open, rente en incassokosten (per factuur berekend)</span></td><td class="n num"><b>${esc(eur(sumOpen))}</b></td><td></td><td class="n num">${esc(eur(sumInt))}</td><td class="n num">${esc(eur(sumCost))}</td></tr>`; t.appendChild(tf);
  tw.appendChild(t); pane.appendChild(tw);
  const tot = el('div', 'facts'); tot.id = 'dc-inv-tot'; pane.appendChild(tot);
  const renderTotals = () => { const sel = c.invoices.filter(i => DOS.selected.has(i.id)); const s = sel.reduce((a, i) => a + i.open, 0); tot.innerHTML = `<div><div class="lb">Geselecteerd voor herinnering</div><div class="v">${sel.length} <small>factuur${sel.length === 1 ? '' : 'en'}</small></div></div><div><div class="lb">Bedrag</div><div class="v">${esc(eur(s))}</div></div>`; };
  renderTotals();
  const acts = el('div', 'actions');
  const ba = el('button', 'btn sm', 'Alles selecteren'); ba.type = 'button'; ba.addEventListener('click', () => { c.invoices.forEach(i => { if (!i.collecting) DOS.selected.add(i.id); }); renderDossierTabs(); }); acts.appendChild(ba);
  const bo = el('button', 'btn sm', 'Alleen vervallen'); bo.type = 'button'; bo.addEventListener('click', () => { DOS.selected = new Set(c.invoices.filter(i => i.days_over > 0 && !i.collecting).map(i => i.id)); renderDossierTabs(); }); acts.appendChild(bo);
  const bc = el('button', 'btn sm', 'Overzicht kopiëren als tekst'); bc.type = 'button'; bc.addEventListener('click', () => copyText(invoiceListText(c.invoices.filter(i => DOS.selected.has(i.id))))); acts.appendChild(bc);
  const bn = el('button', 'btn sm primary', 'Naar herinnering'); bn.type = 'button'; bn.addEventListener('click', () => { DOS.tab = 'act'; renderDossier(); }); acts.appendChild(bn);
  pane.appendChild(acts);
  if (c.claims && c.claims.length){
    const cb = html('div', 'note', `<b>Storno of losse vordering: ${esc(eur(c.claims_total))}.</b> Dit bedrag moet de klant nog betalen, maar het hangt niet aan een factuur. De oorspronkelijke factuur kan als betaald in de historie staan. Het staat niet automatisch in de herinnering.`);
    const ul = el('ul'); ul.style.cssText = 'margin:6px 0 0;padding-left:18px'; c.claims.forEach(r => ul.appendChild(el('li', null, `${dShort(r.date)} · ${eur(r.amount)} · ${r.description}${r.entry ? ' · boekstuk ' + r.entry : ''}`))); cb.appendChild(ul); pane.appendChild(cb);
  }
  if (c.receipts && c.receipts.length){
    const rb = html('div', 'note', `<b>Ontvangen zonder gekoppelde factuur: ${esc(eur(c.receipts_total))}.</b> Deze bedragen staan op de relatie maar zijn nog niet afgeletterd. Controleer eerst of de vervallen facturen hiermee al betaald zijn voordat je een herinnering stuurt.`);
    const ul = el('ul'); ul.style.cssText = 'margin:6px 0 0;padding-left:18px'; c.receipts.forEach(r => ul.appendChild(el('li', null, `${dShort(r.date)} · ${eur(r.amount)} · ${r.description}${r.entry ? ' · boekstuk ' + r.entry : ''}`))); rb.appendChild(ul);
    pane.appendChild(rb);
  }
}
function invoiceListText(sel){ return sel.map(i => i.credit ? `Creditnota ${i.number || i.entry} van ${dShort(i.date)}: ${eur(i.open)}` : `Factuur ${i.number || i.entry} van ${dShort(i.date)}, vervallen op ${dShort(i.due)}: ${eur(i.open)}`).join('\n') + (sel.length > 1 ? `\nTotaal: ${eur(sel.reduce((a, i) => a + i.open, 0))}` : ''); }

/* ---------- betaalgedrag ---------- */
function paneBehaviour(pane){
  const {adm, c} = DOS; const p = c.profile;
  const facts = el('div', 'facts');
  const fact = (lb, v, small) => { const d = el('div'); d.appendChild(el('div', 'lb', lb)); d.appendChild(html('div', 'v', esc(v) + (small ? ` <small>${esc(small)}</small>` : ''))); facts.appendChild(d); };
  fact('Profiel', (PROF[p.key] || PROF.onbekend).label, p.conf === 'geen' ? '' : `betrouwbaarheid ${p.conf}`);
  fact('Betalingen bekend', String(p.n_paid));
  fact('Mediaan na vervaldatum', p.median_late == null ? '–' : (p.median_late > 0 ? '+' : '') + num(p.median_late), p.median_late == null ? '' : 'dagen');
  fact('Te laat betaald', p.pct_late == null ? '–' : pct(p.pct_late));
  fact('Dagen tot betaling', p.median_ttp == null ? '–' : num(p.median_ttp), p.median_ttp == null ? '' : 'mediaan vanaf factuurdatum');
  if (p.trend) fact('Trend', p.trend);
  if (c.pattern && c.pattern.dom_median) fact('Betaalt meestal rond de', num(c.pattern.dom_median) + 'e', 'van de maand');
  pane.appendChild(facts);
  const hist = c.history.filter(h => !h.bulk);
  if (hist.length){
    const W = 640, H = 200, ml = 40, mr = 12, mt = 14, mb = 34; const iw = W - ml - mr, ih = H - mt - mb;
    const vals = hist.map(h => h.days_late); let yMin = Math.min(0, ...vals), yMax = Math.max(0, ...vals); const pad = Math.max(3, (yMax - yMin) * 0.12); yMin -= pad; yMax += pad;
    const s = svg('svg', {viewBox:`0 0 ${W} ${H}`, role:'img', 'aria-label':'Dagen te laat per betaalde factuur'});
    const y = v => mt + (yMax - v) / (yMax - yMin) * ih; const slot = iw / hist.length; const bw = Math.min(28, slot * 0.6);
    s.appendChild(svg('line', {x1:ml, x2:W - mr, y1:y(0), y2:y(0), class:'axis'}));
    const tks = niceTicks(Math.max(Math.abs(yMin), Math.abs(yMax)), 3);
    tks.forEach(t => [t, -t].forEach(v => { if (v <= yMin || v >= yMax || v === 0) return; s.appendChild(svg('line', {x1:ml, x2:W - mr, y1:y(v), y2:y(v), class:'grid'})); const tx = svg('text', {x:ml - 6, y:y(v) + 3.5, 'text-anchor':'end', class:'lbl'}); tx.textContent = num(v); s.appendChild(tx); }));
    hist.forEach((h, i) => { const x = ml + slot * i + (slot - bw) / 2; const v = h.days_late; const r = svg('rect', {x, y:Math.min(y(0), y(v)), width:bw, height:Math.max(1.5, Math.abs(y(0) - y(v))), fill: v > 0 ? 'var(--a2)' : 'var(--s1)', rx:2}); bindTip(r, () => `<b>Factuur ${esc(String(h.number || ''))}</b> · ${esc(eur(h.amount))}<br>Factuurdatum ${esc(dShort(h.date))}, vervallen ${esc(dShort(h.due))}<br>Betaald ${esc(dShort(h.paid))}: ${v > 0 ? v + ' dagen te laat' : v < 0 ? Math.abs(v) + ' dagen eerder' : 'op de vervaldatum'}`); s.appendChild(r); const lx = svg('text', {x:x + bw / 2, y:H - mb + 16, 'text-anchor':'middle', class:'lbl'}); lx.textContent = dMid(h.paid).replace('.', ''); s.appendChild(lx); });
    const holder = el('div', 'chart'); holder.appendChild(s); pane.appendChild(holder);
    pane.appendChild(legend([{label:'Te laat', color:'var(--a2)'}, {label:'Op tijd of eerder', color:'var(--s1)'}]));
  }
  if (c.history.length){
    const det = el('details', 'more'); det.open = hist.length <= 8; det.appendChild(el('summary', null, `Alle ${c.history.length} afgeletterde facturen`));
    const tw = el('div', 'tbl'); const t = el('table'); t.innerHTML = '<thead><tr><th>Factuur</th><th>Datum</th><th>Vervaldatum</th><th>Betaald</th><th class="n">Dagen na vervaldatum</th><th class="n">Bedrag</th><th></th></tr></thead>';
    const tb = el('tbody'); c.history.slice().reverse().forEach(h => { const tr = el('tr'); const tdn = el('td'); tdn.appendChild(el('div', 'num', String(h.number || ''))); if (h.desc) tdn.appendChild(el('div', 'meta', h.desc)); tr.appendChild(tdn); tr.appendChild(el('td', 'num', dShort(h.date))); tr.appendChild(el('td', 'num', dShort(h.due))); tr.appendChild(el('td', 'num', dShort(h.paid))); tr.appendChild(el('td', 'n num' + (h.days_late > 0 && !h.bulk ? ' late' : ''), (h.days_late > 0 ? '+' : '') + h.days_late)); tr.appendChild(el('td', 'n num', eur(h.amount))); const tdf = el('td'); if (h.bulk) tdf.appendChild(el('span', 'chip', 'massaal afgeletterd')); tr.appendChild(tdf); tb.appendChild(tr); });
    t.appendChild(tb); tw.appendChild(t); det.appendChild(tw); pane.appendChild(det);
  } else pane.appendChild(html('div', 'note', 'Nog geen afgeletterde facturen voor deze relatie. Het profiel is daarom onbekend; de verwachte betaaldatum volgt de portefeuille.'));
  if (adm.bulk_note && c.history.some(h => h.bulk)) pane.appendChild(html('div', 'note', esc(adm.bulk_note.text)));
}

/* ---------- acties ---------- */
function paneActions(pane){
  const {adm, c} = DOS; const cs = custState(adm, c.id); const SET = STATE[adm.division].settings; const S = srcOf(adm);
  const sel = c.invoices.filter(i => DOS.selected.has(i.id));
  const box = el('div', 'box');
  box.appendChild(html('h4', null, 'Herinnering, aanmaning of betaalbericht'));
  box.appendChild(html('p', null, `${sel.length} factuur${sel.length === 1 ? '' : 'en'} geselecteerd (${esc(eur(sel.reduce((a, i) => a + i.open, 0)))}). Kies fase en toon; de tekst wordt opnieuw opgebouwd. Afzendergegevens staan onder Instellingen.`));
  const fl = el('div', 'fields');
  const stageSel = html('div', 'field', `<label for="ac-stage">Fase</label><select id="ac-stage">${STAGES.map(s => `<option value="${s.key}">${esc(s.label)}</option>`).join('')}</select>`);
  const toneSel = html('div', 'field', `<label for="ac-tone">Toon</label><select id="ac-tone"><option value="vriendelijk">Vriendelijk</option><option value="neutraal">Neutraal</option><option value="streng">Streng</option></select>`);
  const linkSel = html('div', 'field', `<label for="ac-link">Betaallink</label><select id="ac-link"><option value="0">Niet opnemen</option><option value="1">Plaats voor betaallink opnemen</option></select>`);
  fl.appendChild(stageSel); fl.appendChild(toneSel); fl.appendChild(linkSel); box.appendChild(fl);
  const stage = $('#ac-stage', box), tone = $('#ac-tone', box), link = $('#ac-link', box);
  stage.value = DOS.stageKey || c.stage.key; tone.value = DOS.toneKey || toneFor(adm, c);
  const fs = html('div', 'field', '<label for="ac-subject">Onderwerp</label><input id="ac-subject">'); fs.style.marginTop = '8px'; box.appendChild(fs);
  const fb = html('div', 'field', '<label for="ac-body">Bericht</label><textarea id="ac-body"></textarea>'); fb.style.marginTop = '8px'; box.appendChild(fb);
  const subj = $('#ac-subject', box), body = $('#ac-body', box);
  const rebuild = () => { const L = composeLetter(adm, c, {stage:stage.value, tone:tone.value, b2c:cs.b2c, link:link.value === '1', sel}); subj.value = L.subject; body.value = L.body; DOS.edited = false; };
  rebuild();
  stage.addEventListener('change', () => { DOS.stageKey = stage.value; rebuild(); }); tone.addEventListener('change', () => { DOS.toneKey = tone.value; rebuild(); }); link.addEventListener('change', rebuild);
  body.addEventListener('input', () => DOS.edited = true);
  const acts = el('div', 'actions');
  const b1 = el('button', 'btn primary', 'Kopieer tekst'); b1.type = 'button'; b1.addEventListener('click', () => copyText(`Onderwerp: ${subj.value}\n\n${body.value}`)); acts.appendChild(b1);
  const b2 = el('button', 'btn', 'Open in e-mailprogramma'); b2.type = 'button'; b2.addEventListener('click', () => { const to = c.email || ''; const url = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subj.value)}&body=${encodeURIComponent(body.value)}`; window.open(url, '_self'); }); acts.appendChild(b2);
  if (MCP.gmail){ const b3 = el('button', 'btn primary', 'Concept in Gmail zetten'); b3.type = 'button'; b3.id = 'ac-gmail';
  b3.addEventListener('click', () => createGmailDraft(adm, c, {subject: subj.value, body: body.value, stageKey: stage.value, tone: tone.value, sel}, b3)); acts.appendChild(b3); }
  const b4 = el('button', 'btn', 'Opnieuw opbouwen'); b4.type = 'button'; b4.addEventListener('click', () => { rebuild(); toast('Tekst opnieuw opgebouwd'); }); acts.appendChild(b4);
  const b5 = el('button', 'btn', 'Vastleggen als verstuurd'); b5.type = 'button'; b5.addEventListener('click', () => { const st = STAGES.find(s => s.key === stage.value); logAction(adm, c.id, 'mail', `${st.label} verstuurd (${tone.value})`, {short:st.short, stage:st.key, invoices:sel.map(i => i.number), amount:sel.reduce((a, i) => a + i.open, 0), to:c.email}); toast('Vastgelegd in de tijdlijn'); afterStateChange(); }); acts.appendChild(b5);
  box.appendChild(acts);
  if (!c.email) box.appendChild(html('div', 'note', `Voor deze relatie is geen e-mailadres bekend in ${esc(S.short)}. Vul het aan op de ${esc(S.card)} of bel de klant.`));
  if (!adm.kpi.unmatched_checked) box.appendChild(html('div', 'note', '<b>Niet gecontroleerd of deze klant al betaald heeft.</b> De lijst met ontvangsten zonder factuur is niet opgehaald. Controleer dat eerst in Exact.'));
  else if (c.receipts_total > 0) box.appendChild(html('div', 'note', `<b>Eerst afletteren.</b> Van deze klant is ${esc(eur(c.receipts_total))} ontvangen dat nog niet aan een factuur is gekoppeld. Een of meer facturen hierboven zijn misschien al betaald. Verstuur nog niets voordat dit is uitgezocht.`));
  if (!['wacht', 'h1'].includes(stage.value) && !(cs.actions || []).some(a => a.type === 'mail')) box.appendChild(html('div', 'note', 'Deze tekst verwijst naar een eerdere herinnering, maar in deze cockpit is er geen vastgelegd. Is er nog geen verstuurd, kies dan de fase Eerste herinnering.'));
  const mcpNote = mcpStatusNote(); if (mcpNote) box.appendChild(mcpNote);
  if (cs.b2c && ['ingebr', 'incasso'].includes(stage.value)) box.appendChild(html('div', 'note', `Consument: deze tekst is opgesteld als veertiendagenbrief met de formulering "${esc(D.legal.wik_zin)}" en het exacte bedrag aan incassokosten. Verstuur per post of e-mail met bewijs van ontvangst en reken vanaf de dag na bezorging.`));
  pane.appendChild(box);
  // overige acties
  const grid = el('div', 'actgrid');
  const act = (title, text, btnLabel, fn, primary) => { const b = html('div', 'box', `<h4>${esc(title)}</h4><p>${esc(text)}</p>`); const bt = el('button', 'btn sm' + (primary ? ' primary' : ''), btnLabel); bt.type = 'button'; bt.addEventListener('click', fn); b.appendChild(bt); grid.appendChild(b); };
  act('Beltaak plannen', 'Zet een belafspraak met datum en gespreksnotitie in de tijdlijn.', 'Beltaak plannen', () => openAction('call'));
  act('Toezegging vastleggen', 'De klant zegt een betaaldatum toe. De toezegging verschijnt als markering in de weekverwachting en wordt bewaakt.', cs.promise ? 'Toezegging wijzigen' : 'Toezegging vastleggen', () => openAction('promise'));
  act('Dispuut registreren', 'Leg vast wat er betwist wordt en wie het oplost, zodat de herinneringen voor die factuur stoppen.', cs.dispute ? 'Dispuut wijzigen' : 'Dispuut registreren', () => openAction('dispute'));
  act('Betalingsregeling', `Verdeel het openstaande bedrag in termijnen en zie het schema. De regeling wordt niet in Exact vastgelegd.`, cs.plan ? 'Regeling wijzigen' : 'Regeling opstellen', () => openAction('plan'));
  act('Opvolging pauzeren', 'Tijdelijk geen herinneringen, bijvoorbeeld omdat er overleg loopt of een creditnota volgt.', cs.pause ? 'Pauze wijzigen' : 'Pauzeren', () => openAction('pause'));
  act('Overdragen aan incasso', 'Bereken incassokosten en rente en zet het dossier klaar voor overdracht aan een incassopartner.', cs.escalated ? 'Bij incasso (details)' : 'Incasso voorbereiden', () => openAction('escalate'));
  pane.appendChild(grid);
}

/* ---------- brieven ---------- */
function composeLetter(adm, c, o){
  const S = STATE[adm.division].settings; const L = D.legal; const cs = custState(adm, c.id);
  const sel = o.sel && o.sel.length ? o.sel : c.invoices.filter(i => !i.collecting);
  const total = sel.reduce((a, i) => a + i.open, 0);
  const many = sel.length > 1;
  const nrs = sel.map(i => i.number || i.entry).filter(Boolean);
  const ref = nrs.length === 1 ? `factuur ${nrs[0]}` : nrs.length ? `facturen ${nrs.join(', ')}` : 'de openstaande facturen';
  const days = parseInt(S.days, 10) || 14;
  const stage = STAGES.find(s => s.key === o.stage) || c.stage;
  const first = c.contact && c.contact.first ? c.contact.first : '';
  const g = c.contact && c.contact.gender; const last = c.contact && c.contact.last;
  const formeel = (g === 'M' || g === 'V') && last ? `Geachte ${g === 'M' ? 'heer' : 'mevrouw'} ${last},` : 'Geachte heer, mevrouw,';
  const aanhef = o.tone === 'vriendelijk' && first && !['ingebr', 'incasso'].includes(stage.key) ? `Beste ${first},` : formeel;
  const lijst = sel.map(i => i.credit ? `${i.number || i.entry}  creditnota ${dShort(i.date)}  ${eur(i.open)}` : `${i.number || i.entry}  factuurdatum ${dShort(i.date)}  vervaldatum ${dShort(i.due)}  ${eur(i.open)}`).join('\n') + (many ? `\nTotaal openstaand: ${eur(total)}` : '');
  const bedrijf = S.company || adm.name;
  const iban = S.iban ? `rekeningnummer ${S.iban}` : 'ons rekeningnummer';
  const verm = many ? 'de factuurnummers' : 'het factuurnummer';
  const linkZin = o.link ? '\nBetalen kan ook direct via de betaallink: [betaallink]' : '';
  const betaalMet = (aanloop) => `${aanloop} het bedrag van ${eur(total)} binnen ${days} dagen over te maken op ${iban} ten name van ${bedrijf} onder vermelding van ${verm}.${linkZin}`;
  const betaalKaal = `U kunt het bedrag van ${eur(total)} overmaken op ${iban} ten name van ${bedrijf} onder vermelding van ${verm}.${linkZin}`;
  const rateList = o.b2c ? L.wettelijke_rente : L.handelsrente; const pctNow = rateOn(rateList, ASOF);
  const rente = sel.reduce((a, i) => a + (i.days_over > 0 && !i.credit ? interest(i.open, pd(i.due), ASOF, rateList).amount : 0), 0);
  const kosten = collectionCosts(total, S.vat === '1');
  const oldest = sel.reduce((m, i) => i.credit ? m : Math.max(m, i.days_over), 0);
  const eerder = (cs.actions || []).filter(a => a.type === 'mail').map(a => dShort(a.ts.slice(0, 10)));
  const eerderTxt = eerder.length ? `Op ${eerder.slice(0, 3).join(' en ')} herinnerden wij u al aan ${many ? 'deze facturen' : 'deze factuur'}.` : `Eerder stuurden wij u ${many ? 'hiervoor' : 'hiervoor'} een herinnering.`;
  const vraag = o.tone === 'vriendelijk' ? '\n\nIs er een reden waarom de betaling uitblijft, bijvoorbeeld een vraag over de factuur of de levering, laat het ons dan weten. Dan kijken we samen naar een oplossing.' : (o.tone === 'neutraal' ? '\n\nHeeft u vragen over de factuur, neem dan contact met ons op.' : '');
  const alBetaald = o.tone === 'streng' ? '' : ` Heeft u inmiddels betaald, dan kunt u dit bericht als niet verzonden beschouwen.`;
  let subject, kern;
  switch (stage.key){
    case 'wacht':
      subject = `Betaalbericht: ${ref}`;
      kern = `Ter informatie sturen wij u een overzicht van ${ref}, ${many ? 'die binnenkort vervallen' : `die vervalt op ${dShort(sel[0].due)}`}. Zo heeft u alles alvast op een rij.\n\n${lijst}\n\n${betaalKaal}`;
      break;
    case 'h1':
      subject = `Herinnering: ${ref}`;
      kern = o.tone === 'vriendelijk'
        ? `Volgens onze administratie ${many ? 'zijn de onderstaande facturen' : `is factuur ${nrs[0]}`} nog niet betaald. Waarschijnlijk is dit aan uw aandacht ontsnapt.\n\n${lijst}\n\n${betaalMet('Wij vragen u')}${alBetaald}${vraag}`
        : o.tone === 'neutraal'
        ? `Uit onze administratie blijkt dat ${many ? 'de onderstaande facturen nog openstaan' : `factuur ${nrs[0]} nog openstaat`} terwijl de vervaldatum is verstreken.\n\n${lijst}\n\n${betaalMet('Wij verzoeken u')}${alBetaald}${vraag}`
        : `${many ? 'De onderstaande facturen zijn' : `Factuur ${nrs[0]} is`} vervallen en nog niet betaald.\n\n${lijst}\n\n${betaalMet('Wij verzoeken u')}`;
      break;
    case 'h2':
      subject = `Tweede herinnering: ${ref}`;
      kern = `${eerderTxt} Tot op heden hebben wij geen betaling ontvangen.\n\n${lijst}\n\n${betaalMet(o.tone === 'streng' ? 'Wij verzoeken u' : 'Wij vragen u')}${alBetaald}${vraag}`;
      if (o.tone === 'streng') kern += `\n\nBlijft betaling uit, dan sturen wij een aanmaning en brengen wij rente en incassokosten in rekening.`;
      break;
    case 'aanm':
      subject = `Aanmaning: ${ref}`;
      kern = `Ondanks eerdere herinneringen ${many ? 'zijn de onderstaande facturen' : `is factuur ${nrs[0]}`} nog niet betaald. De oudste post staat inmiddels ${oldest} dagen open na de vervaldatum.\n\n${lijst}\n\n${betaalMet('Wij verzoeken u dringend')}\n\nBlijft betaling uit, dan brengen wij de ${o.b2c ? 'wettelijke rente' : 'wettelijke handelsrente'} van ${num(pctNow, 2)}% per jaar vanaf de vervaldatum en buitengerechtelijke incassokosten in rekening${o.b2c ? ' en ontvangt u een laatste aanmaning met een termijn van veertien dagen' : ''}.${o.tone === 'vriendelijk' ? vraag : ''}`;
      break;
    case 'ingebr':
      if (o.b2c){
        subject = `Aanmaning (veertiendagenbrief): ${ref}`;
        kern = `Ondanks eerdere herinneringen heeft u ${many ? 'de onderstaande facturen' : `factuur ${nrs[0]}`} nog niet betaald.\n\n${lijst}\n\nWij verzoeken u het openstaande bedrag van ${eur(total)} alsnog te betalen ${L.wik_zin}, op ${iban} ten name van ${bedrijf} onder vermelding van ${verm}.${linkZin}\n\nBetaalt u niet binnen deze termijn, dan bent u naast het openstaande bedrag ook de wettelijke incassokosten van ${eur(kosten)}${S.vat === '1' ? ' inclusief btw' : ''} verschuldigd. Daarnaast kunnen wij de wettelijke rente van ${num(pctNow, 2)}% per jaar vanaf de vervaldatum in rekening brengen.`;
      } else {
        subject = `Ingebrekestelling: ${ref}`;
        kern = `Ondanks onze herinneringen en aanmaning heeft u ${many ? 'de onderstaande facturen' : `factuur ${nrs[0]}`} niet betaald. Hiermee stellen wij u formeel in gebreke.\n\n${lijst}\n\nWij geven u een laatste termijn van ${days} dagen om het bedrag van ${eur(total)} te voldoen op ${iban} ten name van ${bedrijf} onder vermelding van ${verm}.${linkZin}\n\nBetaalt u niet binnen deze termijn, dan dragen wij de vordering over aan een incassobureau. De buitengerechtelijke incassokosten van ${eur(kosten)} volgens de wettelijke staffel en de wettelijke handelsrente van ${num(pctNow, 2)}% per jaar vanaf de vervaldatum (tot vandaag ${eur(rente)}) komen dan voor uw rekening.`;
      }
      break;
    default:
      subject = `Laatste kennisgeving vóór incasso: ${ref}`;
      kern = `Ondanks herhaalde herinneringen en een ingebrekestelling is de onderstaande vordering niet betaald.\n\n${lijst}\n\nWij dragen het dossier over aan ons incassobureau als wij het bedrag van ${eur(total)} niet binnen ${days} dagen hebben ontvangen op ${iban} ten name van ${bedrijf} onder vermelding van ${verm}.${linkZin}\n\nVanaf de overdracht komen de kosten voor uw rekening: incassokosten van ${eur(kosten)} en ${o.b2c ? 'wettelijke rente' : 'wettelijke handelsrente'} van ${num(pctNow, 2)}% per jaar vanaf de vervaldatum, tot vandaag ${eur(rente)}.`;
  }
  const groet = (o.tone === 'vriendelijk' && !['ingebr', 'incasso'].includes(stage.key)) ? 'Alvast bedankt voor uw betaling.\n\nMet vriendelijke groet,' : 'Met vriendelijke groet,';
  const onder = [S.name, bedrijf, S.phone, S.email].filter(Boolean).join('\n');
  const body = `${aanhef}\n\n${kern}\n\n${groet}\n${onder}`;
  return {subject, body};
}

/* ---------- tijdlijn ---------- */
function timelineEvents(adm, c){
  const cs = custState(adm, c.id); const ev = [];
  c.invoices.forEach(i => ev.push({d:i.date, cls:'inv', text: i.credit ? `Creditnota ${i.number || i.entry}, ${eur(-i.open)}${i.desc ? ', ' + i.desc : ''}` : `Factuur ${i.number || i.entry} verstuurd, ${eur(i.orig)}${i.desc ? ', ' + i.desc : ''}, vervalt ${dShort(i.due)}`}));
  c.history.forEach(h => { ev.push({d:h.date, cls:'inv', text:`Factuur ${h.number} verstuurd, ${eur(h.amount)}${h.desc ? ', ' + h.desc : ''}`}); ev.push({d:h.paid, cls:'pay', text:`Factuur ${h.number} ${h.bulk ? 'afgeletterd (massale aflettering)' : 'betaald'}, ${eur(h.amount)}${h.bulk ? '' : (h.days_late > 0 ? `, ${h.days_late} dagen na de vervaldatum` : h.days_late < 0 ? `, ${Math.abs(h.days_late)} dagen vóór de vervaldatum` : ', op de vervaldatum')}`}); });
  (c.receipts || []).forEach(r => ev.push({d:r.date, cls:'rcpt', text:`Ontvangst ${eur(r.amount)} nog niet aan een factuur gekoppeld${r.description ? ', ' + r.description : ''}`}));
  (cs.actions || []).forEach((a, idx) => ev.push({d:a.ts.slice(0, 10), ts:a.ts, cls: a.type === 'note' ? 'note' : 'act', text:a.label + (a.detail ? ': ' + a.detail : '') + (a.date ? ` (${dShort(a.date)})` : ''), idx}));
  return ev.sort((a, b) => (b.d + (b.ts || '')) < (a.d + (a.ts || '')) ? -1 : 1);
}
function paneTimeline(pane){
  const {adm, c} = DOS; const cs = custState(adm, c.id);
  const add = el('div', 'box');
  add.appendChild(html('h4', null, 'Notitie toevoegen'));
  const f = html('div', 'field', '<label for="tl-note">Notitie</label><textarea id="tl-note" style="min-height:70px" placeholder="Bijvoorbeeld: gebeld met de administratie, factuur wordt deze week betaald"></textarea>');
  add.appendChild(f);
  const a = el('div', 'actions'); const b = el('button', 'btn primary sm', 'Opslaan'); b.type = 'button'; b.addEventListener('click', () => { const v = $('#tl-note', add).value.trim(); if (!v) return; logAction(adm, c.id, 'note', 'Notitie', {detail:v}); afterStateChange(); }); a.appendChild(b);
  add.appendChild(a); pane.appendChild(add);
  const ev = timelineEvents(adm, c);
  const ul = el('ul', 'timeline'); ul.style.marginTop = '14px';
  ev.forEach(e => { const li = el('li', e.cls); li.appendChild(el('span', 'when', dShort(e.d))); li.appendChild(document.createTextNode(e.text)); if (e.idx != null){ const d = el('button', 'del', 'verwijderen'); d.type = 'button'; d.addEventListener('click', () => { cs.actions.splice(e.idx, 1); saveState(adm); afterStateChange(); }); li.appendChild(d); } ul.appendChild(li); });
  if (!ev.length) ul.appendChild(el('li', null, 'Nog geen gebeurtenissen.'));
  pane.appendChild(ul);
}
function afterStateChange(){ if (DOS){ renderDossier(); } D.admins.forEach(adm => { renderWorklist(adm); const fh = $('#forecast-' + adm.division + ' .chart'); if (fh) drawForecast(adm, fh); }); }

/* ---------- actiedialoog ---------- */
function openAction(type){
  const {adm, c} = DOS; const cs = custState(adm, c.id); const dlg = $('#dlg-action'); const body = $('#da-body'); body.innerHTML = '';
  const S = STATE[adm.division].settings;
  const tomorrow = iso(addDays(ASOF, 1));
  const set = (t, m) => { $('#da-title').textContent = t; $('#da-meta').textContent = m; };
  const form = el('div'); const acts = el('div', 'actions'); const save = el('button', 'btn primary', 'Opslaan'); save.type = 'button'; const cancel = el('button', 'btn', 'Annuleren'); cancel.type = 'button'; cancel.addEventListener('click', () => dlg.close()); acts.appendChild(save); acts.appendChild(cancel);
  const field = (id, label, inner) => html('div', 'field', `<label for="${id}">${esc(label)}</label>${inner}`);
  if (type === 'call'){
    set('Beltaak plannen', c.name);
    form.appendChild(html('div', 'fields', '')); const fl = form.firstChild;
    fl.appendChild(field('da-date', 'Datum', `<input id="da-date" type="date" value="${tomorrow}">`));
    fl.appendChild(field('da-who', 'Wie belt', `<input id="da-who" value="${esc(S.name || '')}">`));
    form.appendChild(field('da-note', 'Waar gaat het gesprek over', `<textarea id="da-note" style="min-height:80px">${esc(c.overdue > 0 ? `Vervallen posten ${eur(c.overdue)}, oudste ${c.max_over} dagen. Vragen naar betaaldatum en eventuele bezwaren.` : 'Betaalafspraak bevestigen.')}</textarea>`));
    save.addEventListener('click', () => { logAction(adm, c.id, 'call', 'Beltaak gepland', {date:$('#da-date').value, detail:$('#da-note').value.trim(), who:$('#da-who').value}); dlg.close(); toast('Beltaak vastgelegd'); afterStateChange(); });
  } else if (type === 'promise'){
    set('Toezegging vastleggen', c.name);
    const fl = el('div', 'fields'); fl.appendChild(field('da-date', 'Toegezegde betaaldatum', `<input id="da-date" type="date" value="${esc(cs.promise ? cs.promise.date : iso(addDays(ASOF, 7)))}">`)); fl.appendChild(field('da-amt', 'Bedrag', `<input id="da-amt" inputmode="decimal" value="${esc(num(cs.promise ? cs.promise.amount : (c.overdue || c.open), 2))}">`)); form.appendChild(fl);
    form.appendChild(field('da-note', 'Toelichting', `<input id="da-note" value="${esc(cs.promise ? cs.promise.note || '' : '')}" placeholder="Bijvoorbeeld: toegezegd door de heer Jansen per telefoon">`));
    form.appendChild(html('p', 'sub', 'De toezegging verschijnt als groene markering in de weekverwachting. Komt het geld niet, dan zie je dat op de toegezegde datum in de tijdlijn.'));
    save.addEventListener('click', () => { const amt = parseAmount($('#da-amt').value); cs.promise = {date:$('#da-date').value, amount:amt, note:$('#da-note').value.trim(), ts:new Date().toISOString()}; saveState(adm); logAction(adm, c.id, 'promise', `Toezegging ${eur(amt)} op ${dShort(cs.promise.date)}`, {detail:cs.promise.note}); dlg.close(); toast('Toezegging vastgelegd'); afterStateChange(); });
    if (cs.promise){ const rm = el('button', 'btn link', 'Toezegging verwijderen'); rm.type = 'button'; rm.addEventListener('click', () => { cs.promise = null; saveState(adm); logAction(adm, c.id, 'note', 'Toezegging verwijderd'); dlg.close(); afterStateChange(); }); acts.appendChild(rm); }
  } else if (type === 'dispute'){
    set('Dispuut registreren', c.name);
    const fl = el('div', 'fields');
    fl.appendChild(field('da-inv', 'Factuur', `<select id="da-inv"><option value="">Alle openstaande facturen</option>${c.invoices.map(i => `<option value="${esc(String(i.number || i.entry))}">${esc(String(i.number || i.entry))} · ${esc(eur(i.open))}</option>`).join('')}</select>`));
    fl.appendChild(field('da-reason', 'Reden', `<select id="da-reason">${['Prijs of korting', 'Levering of kwaliteit', 'Ontbrekend inkoopordernummer', 'Dubbele factuur', 'Creditnota verwacht', 'Factuur niet ontvangen', 'Anders'].map(r => `<option>${r}</option>`).join('')}</select>`));
    fl.appendChild(field('da-owner', 'Eigenaar', `<input id="da-owner" value="${esc(cs.dispute ? cs.dispute.owner || '' : S.name || '')}">`));
    form.appendChild(fl);
    form.appendChild(field('da-note', 'Toelichting', `<textarea id="da-note" style="min-height:80px">${esc(cs.dispute ? cs.dispute.text || '' : '')}</textarea>`));
    if (cs.dispute){ $('#da-reason', form).value = cs.dispute.reason; $('#da-inv', form).value = cs.dispute.invoice || ''; }
    save.addEventListener('click', () => { cs.dispute = {reason:$('#da-reason').value, text:$('#da-note').value.trim(), invoice:$('#da-inv').value, owner:$('#da-owner').value.trim(), ts:new Date().toISOString()}; saveState(adm); logAction(adm, c.id, 'dispute', `Dispuut geregistreerd (${cs.dispute.reason})`, {detail:cs.dispute.text}); dlg.close(); toast('Dispuut vastgelegd'); afterStateChange(); });
    if (cs.dispute){ const rm = el('button', 'btn link', 'Dispuut opgelost'); rm.type = 'button'; rm.addEventListener('click', () => { cs.dispute = null; saveState(adm); logAction(adm, c.id, 'note', 'Dispuut opgelost'); dlg.close(); afterStateChange(); }); acts.appendChild(rm); }
  } else if (type === 'plan'){
    set('Betalingsregeling opstellen', c.name);
    const fl = el('div', 'fields');
    fl.appendChild(field('da-amt', 'Totaalbedrag', `<input id="da-amt" inputmode="decimal" value="${esc(num(cs.plan ? cs.plan.amount : c.open, 2))}">`));
    fl.appendChild(field('da-n', 'Aantal termijnen', `<input id="da-n" inputmode="numeric" value="${esc(String(cs.plan ? cs.plan.n : 3))}">`));
    fl.appendChild(field('da-date', 'Eerste termijn', `<input id="da-date" type="date" value="${esc(cs.plan ? cs.plan.start : iso(addDays(ASOF, 14)))}">`));
    fl.appendChild(field('da-freq', 'Frequentie', `<select id="da-freq"><option value="30">Maandelijks</option><option value="14">Elke twee weken</option></select>`));
    form.appendChild(fl); if (cs.plan) $('#da-freq', form).value = cs.plan.freq;
    const prev = el('div'); form.appendChild(prev);
    const upd = () => { const amt = parseAmount($('#da-amt', form).value); const n = Math.max(1, parseInt($('#da-n', form).value, 10) || 1); const start = pd($('#da-date', form).value) || ASOF; const fr = parseInt($('#da-freq', form).value, 10); let rows = ''; for (let k = 0; k < n; k++){ const d = fr === 30 ? new Date(start.getFullYear(), start.getMonth() + k, start.getDate()) : addDays(start, 14 * k); rows += `<tr><td>Termijn ${k + 1}</td><td class="num">${esc(dShort(d))}</td><td class="n num">${esc(eur(amt / n))}</td></tr>`; } prev.innerHTML = `<div class="tbl" style="margin-top:8px"><table><thead><tr><th>Termijn</th><th>Datum</th><th class="n">Bedrag</th></tr></thead><tbody>${rows}</tbody></table></div>`; };
    $$('input,select', fl).forEach(i => i.addEventListener('input', upd)); upd();
    save.addEventListener('click', () => { const amt = parseAmount($('#da-amt').value); const n = Math.max(1, parseInt($('#da-n').value, 10) || 1); cs.plan = {amount:amt, n, start:$('#da-date').value, freq:$('#da-freq').value, ts:new Date().toISOString()}; saveState(adm); logAction(adm, c.id, 'plan', `Betalingsregeling: ${n} termijnen van ${eur(amt / n)} vanaf ${dShort(cs.plan.start)}`); dlg.close(); toast('Regeling vastgelegd'); afterStateChange(); });
    if (cs.plan){ const rm = el('button', 'btn link', 'Regeling beëindigen'); rm.type = 'button'; rm.addEventListener('click', () => { cs.plan = null; saveState(adm); logAction(adm, c.id, 'note', 'Betalingsregeling beëindigd'); dlg.close(); afterStateChange(); }); acts.appendChild(rm); }
  } else if (type === 'pause'){
    set('Opvolging pauzeren', c.name);
    const fl = el('div', 'fields'); fl.appendChild(field('da-date', 'Pauzeren tot', `<input id="da-date" type="date" value="${esc(cs.pause ? cs.pause.until : iso(addDays(ASOF, 14)))}">`)); form.appendChild(fl);
    form.appendChild(field('da-note', 'Reden', `<input id="da-note" value="${esc(cs.pause ? cs.pause.reason || '' : '')}" placeholder="Bijvoorbeeld: creditnota in behandeling">`));
    save.addEventListener('click', () => { cs.pause = {until:$('#da-date').value, reason:$('#da-note').value.trim(), ts:new Date().toISOString()}; saveState(adm); logAction(adm, c.id, 'pause', `Opvolging gepauzeerd tot ${dShort(cs.pause.until)}`, {detail:cs.pause.reason}); dlg.close(); toast('Pauze vastgelegd'); afterStateChange(); });
    if (cs.pause){ const rm = el('button', 'btn link', 'Pauze opheffen'); rm.type = 'button'; rm.addEventListener('click', () => { cs.pause = null; saveState(adm); logAction(adm, c.id, 'note', 'Pauze opgeheven'); dlg.close(); afterStateChange(); }); acts.appendChild(rm); }
  } else if (type === 'escalate'){
    set('Overdragen aan incasso', c.name);
    const L = D.legal; const over = c.invoices.filter(i => i.days_over > 0 && !i.collecting); const hoofdsom = over.reduce((a, i) => a + i.open, 0);
    const rateList = cs.b2c ? L.wettelijke_rente : L.handelsrente; const rente = over.reduce((a, i) => a + interest(i.open, pd(i.due), ASOF, rateList).amount, 0); const kosten = collectionCosts(hoofdsom, S.vat === '1');
    form.appendChild(html('div', 'calc-out', `<div><div class="lb">Hoofdsom vervallen</div><div class="v">${esc(eur(hoofdsom))}</div></div><div><div class="lb">Rente tot vandaag</div><div class="v">${esc(eur(rente))}</div></div><div><div class="lb">Incassokosten</div><div class="v">${esc(eur(kosten))}</div></div><div><div class="lb">Totaal</div><div class="v">${esc(eur(hoofdsom + rente + kosten))}</div></div>`));
    form.appendChild(html('p', 'sub', `${over.length} vervallen factuur${over.length === 1 ? '' : 'en'}, oudste ${c.max_over} dagen. ${cs.b2c ? 'Bij een consument moet eerst een correcte veertiendagenbrief zijn verstuurd en verstreken.' : 'Controleer of een ingebrekestelling is verstuurd en de termijn is verstreken.'} Het dossier (facturen, herinneringen en tijdlijn) kun je met de knop hieronder als tekst kopiëren voor de incassopartner.`));
    const cp = el('button', 'btn', 'Dossier kopiëren als tekst'); cp.type = 'button'; cp.addEventListener('click', () => copyText(dossierText(adm, c))); acts.appendChild(cp);
    save.textContent = cs.escalated ? 'Overdracht ongedaan maken' : 'Markeren als overgedragen';
    save.addEventListener('click', () => { cs.escalated = !cs.escalated; saveState(adm); logAction(adm, c.id, 'escalate', cs.escalated ? `Overgedragen aan incasso (${eur(hoofdsom)})` : 'Overdracht ongedaan gemaakt'); dlg.close(); afterStateChange(); });
  }
  body.appendChild(form); body.appendChild(acts);
  if (!dlg.open) dlg.showModal();
}
function dossierText(adm, c){
  const cs = custState(adm, c.id);
  const lines = [`Debiteurendossier ${c.name}${c.code ? ' (relatienummer ' + c.code + ')' : ''}`, `Administratie ${adm.name}, peildatum ${dShort(D.asof)}`, '', `Openstaand ${eur(c.open)}, vervallen ${eur(c.overdue)}, oudste post ${c.max_over} dagen na vervaldatum`, c.email ? `E-mail ${c.email}` : '', c.phone ? `Telefoon ${c.phone}` : '', c.address ? `Adres ${c.address}` : '', c.vat ? `Btw-nummer ${c.vat}` : '', '', 'Openstaande facturen:', invoiceListText(c.invoices), '', 'Tijdlijn:'];
  timelineEvents(adm, c).forEach(e => lines.push(`${dShort(e.d)}  ${e.text}`));
  return lines.filter(l => l != null).join('\n');
}

/* ===================== koppelingen via de artifact-runtime (mcp-capability) ===================== */
/* Werkt alleen in een gepubliceerd artifact waar de kijker connectors heeft; anders blijft alles zoals het was. */
const MCP = {api:null, checked:false, gmail:false, gmailAuth:'unknown', reason:''};
async function initMcp(){
  try {
    if (!(window.claude && typeof window.claude.use === 'function')) { MCP.checked = true; MCP.reason = 'geen-runtime'; return updateMcpUi(); }
    const api = await window.claude.use('mcp');
    MCP.checked = true;
    if (!api) { MCP.reason = 'niet-beschikbaar'; return updateMcpUi(); }
    MCP.api = api;
    try {
      const res = await api.listTools();
      const g = (res && res.servers || []).find(s => (s.server || '').toLowerCase() === 'gmail');
      if (g){ MCP.gmailAuth = g.authStatus || 'unknown'; MCP.gmail = (g.tools || []).some(t => t.name === 'create_draft'); MCP.reason = MCP.gmail ? '' : 'geen-tool'; }
      else MCP.reason = 'niet-gekoppeld';
    } catch(e){ MCP.reason = (e && e.code) || 'fout'; }
  } catch(e){ MCP.checked = true; MCP.reason = 'fout'; }
  updateMcpUi();
}
function updateMcpUi(){
  const chip = $('#conn-chip'); if (chip){ chip.hidden = !MCP.gmail; chip.textContent = MCP.gmailAuth === 'needs_reauth' ? 'Gmail: opnieuw inloggen' : 'Gmail gekoppeld'; chip.classList.toggle('warn', MCP.gmailAuth === 'needs_reauth'); }
  if (DOS && DOS.tab === 'act' && $('#dlg-cust').open) renderDossierTabs();
}
function mcpStatusNote(){
  if (MCP.gmail){
    return html('div', 'note ok-note', MCP.gmailAuth === 'needs_reauth'
      ? 'Gmail is gekoppeld, maar de verbinding moet opnieuw worden bevestigd: ga in Claude naar Instellingen en dan Connectors en log opnieuw in bij Gmail.'
      : 'Gmail is gekoppeld: "Concept in Gmail zetten" maakt het bericht als concept aan in jouw mailbox, aan het adres van de relatie. Je controleert en verstuurt het zelf; de cockpit verstuurt niets.');
  }
  if (MCP.api && MCP.reason === 'niet-gekoppeld') return html('div', 'note', 'Deze cockpit kan concepten in Gmail zetten, maar Gmail is nog niet als connector aan je Claude-account gekoppeld. Voeg Gmail toe onder Instellingen en dan Connectors en open de cockpit opnieuw.');
  return null;
}
async function createGmailDraft(adm, c, o, btn){
  if (!MCP.api || !MCP.gmail) return;
  const st = STAGES.find(s => s.key === o.stageKey) || c.stage;
  const label = btn ? btn.textContent : ''; if (btn){ btn.disabled = true; btn.textContent = 'Concept aanmaken…'; }
  const input = {to: c.email ? [c.email] : [], subject: o.subject, body: o.body};
  try {
    const res = await MCP.api.callTool('Gmail', 'create_draft', input);
    const p = res && res.payload; const draft = (p && typeof p === 'object') ? (p.draft || p) : {};
    const draftId = draft.id || (draft.message && draft.message.id) || null;
    logAction(adm, c.id, 'draft', `${st.label} als concept in Gmail gezet (${o.tone})`, {short:st.short, stage:st.key, invoices:o.sel.map(i => i.number), amount:o.sel.reduce((a, i) => a + i.open, 0), to:c.email, draftId, detail: c.email ? `aan ${c.email}` : 'zonder geadresseerde, vul het adres in Gmail aan'});
    toast(c.email ? `Concept staat in Gmail voor ${c.email}` : 'Concept staat in Gmail (nog zonder geadresseerde)');
    afterStateChange();
    const box = $('#ac-gmail'); if (box){ const note = html('div', 'note ok-note', `Concept aangemaakt in Gmail${draftId ? ` (id ${esc(String(draftId))})` : ''}. <a href="https://mail.google.com/mail/#drafts" target="_blank" rel="noopener">Open de map Concepten</a>, controleer en verstuur. Druk daarna op "Vastleggen als verstuurd".`); box.closest('.box').appendChild(note); }
  } catch(e){
    const code = e && e.code; let msg;
    if (code === 'needs_reauth') msg = 'Gmail moet opnieuw worden gekoppeld: log opnieuw in via Instellingen en dan Connectors in Claude.';
    else if (code === 'server_not_connected' || code === 'selection_required') msg = 'Gmail is niet (eenduidig) gekoppeld aan je Claude-account. Voeg de connector toe onder Instellingen en dan Connectors.';
    else if (code === 'not_in_manifest' || code === 'consent_required' || code === 'blocked_by_policy' || code === 'approval_required') msg = 'Deze pagina heeft geen toestemming om Gmail te gebruiken. Geef toestemming bij de vraag van Claude of gebruik "Open in e-mailprogramma".';
    else if (code === 'tool_error') msg = 'Gmail weigerde het concept: ' + (e.message || 'onbekende fout') + '. Controleer het e-mailadres.';
    else msg = 'Het concept kon niet worden aangemaakt (' + (code || 'fout') + '). Probeer het opnieuw of gebruik "Kopieer tekst".';
    toast(msg);
    const box = $('#ac-gmail'); if (box) box.closest('.box').appendChild(html('div', 'note', esc(msg)));
  } finally {
    if (btn){ btn.disabled = false; btn.textContent = label; }
  }
}

/* ===================== instellingen ===================== */
function openSettings(){
  const adm = ACTIVE || D.admins[0]; const S = STATE[adm.division].settings;
  $('#s-company').value = S.company; $('#s-name').value = S.name; $('#s-email').value = S.email; $('#s-phone').value = S.phone; $('#s-iban').value = S.iban; $('#s-days').value = S.days; $('#s-tone').value = S.tone; $('#s-vat').value = S.vat;
  const dlg = $('#dlg-settings'); if (!dlg.open) dlg.showModal();
}
function saveSettings(){
  const adm = ACTIVE || D.admins[0]; const S = STATE[adm.division].settings;
  S.company = $('#s-company').value.trim(); S.name = $('#s-name').value.trim(); S.email = $('#s-email').value.trim(); S.phone = $('#s-phone').value.trim(); S.iban = $('#s-iban').value.trim(); S.days = $('#s-days').value.trim() || '14'; S.tone = $('#s-tone').value; S.vat = $('#s-vat').value;
  saveState(adm); toast('Instellingen opgeslagen'); if (DOS) renderDossier();
}

/* ===================== start ===================== */
function init(){
  renderAll();
  initMcp();
  $('#btn-settings').addEventListener('click', openSettings);
  $('#btn-legal-top').addEventListener('click', () => { const adm = ACTIVE || D.admins[0]; const n = $('#legal-' + adm.division); if (n) n.scrollIntoView({behavior:'smooth', block:'start'}); });
  $$('dialog [data-close]').forEach(b => b.addEventListener('click', () => b.closest('dialog').close()));
  $$('dialog').forEach(d => d.addEventListener('click', e => { if (e.target === d) d.close(); }));
  $('#settings-form').addEventListener('submit', e => { e.preventDefault(); saveSettings(); $('#dlg-settings').close(); });
  $('#s-reset').addEventListener('click', () => { const adm = ACTIVE || D.admins[0]; const keep = STATE[adm.division].settings; STATE[adm.division] = {settings:keep, cust:{}}; saveState(adm); toast('Lokale notities en acties gewist'); afterStateChange(); });
}
init();
})();
</script>
