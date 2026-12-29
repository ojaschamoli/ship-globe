// Full-text search over everything in the app. Ranking: BM25 with extra weight for titles.
import { modules } from './content/index.js'; import names from './content/partnames.js'; import procedures from './content/procedures.js'; import { alarms, hydraulic, torques, replace, manhours } from './content/plant.js';
const SYN = { tc: 'turbocharger', turbo: 'turbocharger', turbocharge: 'turbocharger', lo: 'lubricating oil', luboil: 'lubricating oil', lub: 'lubricating', lube: 'lubricating', fo: 'fuel', hfo: 'heavy fuel', mdo: 'diesel', mgo: 'gas oil', ae: 'engine', dg: 'engine', genset: 'engine', generator: 'alternator', conrod: 'connecting rod', bigend: 'big end', tdc: 'top dead centre', avr: 'voltage excitation', fip: 'fuel pump injection', jcw: 'cooling water', cw: 'cooling water', temp: 'temperature', temps: 'temperature', press: 'pressure', egt: 'exhaust temperature', lnb: 'big end', hunting: 'hunting unstable', smoke: 'smoke', trip: 'trip stop', tappet: 'valve clearance', pmax: 'firing pressure', sfoc: 'consumption', blackout: 'blackout emergency start', gear: 'gear', cracked: 'crack', torque: 'tighten', tightening: 'tighten', leaking: 'leak', scavenge: 'charge air' };
const STOP = new Set('a an and are as at be but by can do does for from how i in is it its me my of on or so that the then there this to up was we what when where which who why will with you your should if not no have has much many about tell explain give'.split(' '));
export const stem = w => w.length < 4 ? w : w.replace(/(?:ies)$/, 'y').replace(/(?<=..)(?:ings?|edly|ed)$/, '').replace(/(?<=[^s])s$/, '').replace(/([^aeiouls])\1$/, '$1').replace(/e$/, '');
export function words(s, query) {
  let w = s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').match(/[a-z]+\d*|\d+(?:\.\d+)?/g) || [];
  if (query) w = w.filter(x => !STOP.has(x)).flatMap(x => SYN[x] ? [x, ...SYN[x].split(' ')] : [x]); return w.map(stem);
}
let docs, df, avg; const extra = [];
/** More documents, from pages that load later. */
export function extend(list) { extra.push(...list); docs = null; }
export function docsAll() {
  if (docs) return docs; docs = []; const add = (kind, mod, title, text, to, ref) => docs.push({ kind, mod, title, text, to, ref });
  for (const m of modules) {
    const t = m.title; add('Overview', t, t, [m.line, ...m.intro, m.like].join(' '), m.id, m.refs[0]); m.specs.forEach(([a, b]) => add('Figure', t, a, b, m.id, m.refs[0]));
    names[m.id].forEach(p => { const [x, spec, r] = m.parts[p.ids[0]]; add('Part', t, p.name, spec ? `${x} ${spec}` : x, `${m.id}-part-${p.ids[0]}`, r); });
    if (m.systems) for (const k in m.systems) add('System', t, k === 'ht' || k === 'lt' ? k.toUpperCase() + ' water system' : k + ' system', m.systems[k], m.id);
    m.how.forEach(s => add('How it works', t, s.t, s.x, m.id + '-how')); for (const [k, n] of [['before', 'Before starting'], ['running', 'While running'], ['stop', 'When stopping'], ['never', 'Never']]) add('Operate', t, `${n}: ${t}`, m.operate[k].join(' '), m.id + '-operate');
    m.limits.forEach(l => add('Limit', t, l[0], [`Normal ${l[1]}`, l[2] !== '–' && `alarm ${l[2]}`, l[3] !== '–' && `trip ${l[3]}`].filter(Boolean).join(', '), m.id + '-limits', l[4])); m.maint.forEach(([a, b, r]) => add('Upkeep', t, b, `Every: ${a}`, m.id + '-upkeep', r));
    m.faults.forEach(([s, c, r]) => add('Fault', t, s, c.map(x => `${x[0]}: ${x[1]}`).join('. '), m.id + '-faults', r)); m.quiz.forEach(q => add('Fact', t, q[0], `${q[1][0]}. ${q[2]}`, m.id, q[3])); m.oral.forEach(q => add('Question', t, q[0], q[1], m.id));
  }
  for (const p of procedures) add('Procedure', 'Operate', p.title, [p.note, ...p.steps.map((s, i) => `${i + 1}. ${s.join(' ')}`)].filter(Boolean).join(' '), 'operate-' + p.id, p.ref);
  alarms.forEach(a => add('Limit', 'Numbers', a[0], `Normal ${a[1]}, alarm ${a[2]}, trip ${a[3]}`, 'numbers-limits', 'G01400')); hydraulic.forEach(a => add('Tightening', 'Numbers', a[0], `Hydraulic: tighten at ${a[2]} bar, loosen at ${a[3]} bar`, 'numbers-tightening', 'G09400'));
  torques.forEach(a => add('Tightening', 'Numbers', a[0], `${a[1] === '–' ? '' : a[1] + ' '}${a[2]} Nm, tighten with a torque wrench. ${a[3]}`, 'numbers-tightening', a[4])); replace.forEach(a => add('Upkeep', 'Numbers', `Renew at ${a[0]} hours`, a[1], 'numbers-hours', 'G09101')); manhours.forEach(a => add('Upkeep', 'Numbers', `Time to overhaul: ${a[0]}`, `${a[1]} ${a[1] > 1 ? 'people' : 'person'}, ${a[2]} h`, 'numbers-hours', 'G09110'));
  docs.push(...extra.map(d => ({ ...d }))); df = new Map(); let sum = 0; for (const d of docs) { d.tf = new Map(); const tw = words(d.title), bw = words(d.text), mw = words(d.mod); for (const [ws, k] of [[tw, 3], [bw, 1], [mw, 1.5]]) for (const w of ws) d.tf.set(w, (d.tf.get(w) || 0) + k); d.len = tw.length * 3 + bw.length + mw.length; sum += d.len; for (const w of d.tf.keys()) df.set(w, (df.get(w) || 0) + 1); } avg = sum / docs.length; return docs;
}
/** Best matches for a question. only: keep one kind, such as 'Fault'. */
export function search(q, limit = 20, only) {
  const all = docsAll(), qs = [...new Set(words(q, true))]; if (!qs.length) return []; const vocab = [...df.keys()], terms = qs.map(w => df.has(w) ? [w] : w.length > 2 ? vocab.filter(v => v.startsWith(w)).slice(0, 12) : []);
  const res = []; for (const d of all) { if (only && d.kind !== only) continue; let s = 0, hit = 0; for (const t of terms) { let best = 0; for (const w of t) { const f = d.tf.get(w); if (f) best = Math.max(best, Math.log(1 + (all.length - df.get(w) + 0.5) / (df.get(w) + 0.5)) * f * 2.2 / (f + 1.2 * (0.25 + 0.75 * d.len / avg))); } if (best) hit++; s += best; } if (s) res.push([s * (0.4 + 0.6 * hit / terms.length), d]); }
  const seen = new Set(); return res.sort((a, b) => b[0] - a[0]).map(r => r[1]).filter(d => { const k = d.title + d.text; if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, limit);
}
