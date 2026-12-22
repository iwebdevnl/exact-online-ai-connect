#!/usr/bin/env node
// Draait adapter en rekenkern van de cockpit in node op <werkmap>/dashboard_calls.json en print de kern voor de
// samenvatting in de chat; schrijft <werkmap>/summary.json. Gebruik: node scripts/check.js <werkmap> [--thr 1]
const fs = require('fs');
const path = require('path');
const args = process.argv.slice(2);
const WORK = args.find((a) => !a.startsWith('--')) || '.';
const thr = args.includes('--thr') ? parseFloat(args[args.indexOf('--thr') + 1]) : 1;
const strip = (s) => s.replace(/^\s*<script>/, '').replace(/<\/script>\s*$/, '');
const parts = path.join(__dirname, '..', 'assets', 'parts');
for (const f of ['03_adapter.js', '04_engine.js']) new Function(strip(fs.readFileSync(path.join(parts, f), 'utf8')))();
const IC = globalThis.IC;
const fixture = JSON.parse(fs.readFileSync(path.join(WORK, 'dashboard_calls.json'), 'utf8'));
const M = IC.adapt(fixture);
const asof = M.asof; const ym = asof.getUTCFullYear() * 12 + asof.getUTCMonth();
const R = IC.analyse(M, { from: asof.getUTCFullYear() * 12, to: ym, threshold: thr });
const m = IC.fmt.money;
const sevRank = { err: 0, warn: 1, info: 2 };
console.log(`Peildatum ${IC.fmt.fmtDate(asof)}, periode boekjaar ${asof.getUTCFullYear()} t/m ${IC.fmt.MONTHS_LONG[asof.getUTCMonth()]}, drempel ${m(thr)}`);
console.log('Administraties:', M.divisions.map((d) => `${d.short} (${d.code})`).join(', '));
for (const d of M.divisions) console.log(`  ${d.short}: ${M.rel[d.code].filter((r) => r.counterparty).length}/${M.rel[d.code].length} groepsrelaties, RC ${M.rc[d.code].map((a) => `${a.code}→${a.counterparty ? M.byCode[a.counterparty].short : '?'}${a.kind === 'loan' ? ' (lening)' : ''}`).join(', ') || 'geen'}`);
console.log('\nParen:');
for (const P of R.pairList) console.log(`  ${P.an} en ${P.bn}: positie ${m(P.posA)} tegenover spiegel ${m(-P.posB)}, verschil ${m(P.diff)} (RC ${m(P.diffRC)}, lening ${m(P.diffLoan)}, facturen ${m(P.diffAB)} / ${m(P.diffBA)}), status ${P.status}, verklaard ${m(P.explained)}, onverklaard ${m(P.unexplained)}`);
console.log('\nOmzet tegenover kosten (periode):');
for (const D of R.dirList) if (D.active) console.log(`  ${D.sn} → ${D.bn}: omzet ${m(D.totRev)}, kosten ${m(D.totCost)}, verschil ${m(D.totDiff)}, onverklaard ${m(D.totUnexplained)}`);
const shown = R.findings.filter((f) => f.show && f.material).sort((a, b) => sevRank[a.sev] - sevRank[b.sev] || b.amount - a.amount);
console.log(`\nBevindingen (${shown.length}):`);
for (const f of shown) console.log(`  [${f.sev}] ${f.label}: ${f.title} ${f.amount ? '(' + m(f.amount) + ')' : ''}`);
console.log('\nKPI:', JSON.stringify(Object.fromEntries(Object.entries(R.kpi).filter(([k]) => k !== 'rcDiffTotal'))));
console.log('Bronnen:'); for (const s of R.sources) console.log(`  ${s.short}: relaties ${s.mapped}/${s.relations}, RC ${s.rc.length}, saldi ${s.rb}, W&V ${s.wv}, regels ${s.lines}, deb ${s.recv}, cred ${s.pay}, verkoop ${s.sales}, inkoop ${s.purch}; aansluiting saldi ${s.rc.every((c) => c.ok) ? 'ok' : 'AFWIJKING'}`);
if (R.failures.length) console.log('Mislukt:', R.failures);
fs.writeFileSync(path.join(WORK, 'summary.json'), JSON.stringify({ asof: asof.toISOString().slice(0, 10), pairs: R.pairList.map((P) => ({ pair: `${P.an} en ${P.bn}`, posA: P.posA, mirror: -P.posB, diff: P.diff, status: P.status, explained: P.explained, unexplained: P.unexplained })), dirs: R.dirList.filter((D) => D.active).map((D) => ({ dir: `${D.sn} → ${D.bn}`, rev: D.totRev, cost: D.totCost, diff: D.totDiff, unexplained: D.totUnexplained })), findings: shown.map((f) => ({ sev: f.sev, type: f.type, title: f.title, amount: f.amount, action: f.action })), kpi: R.kpi }, null, 1));
