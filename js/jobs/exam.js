// Turns a job into an examination: what comes next, how tight, may this part go back, what must be new. Pure functions, so they can be tested.
/** Hard parts that must be new every time, and parts whose renewal depends on the reading, which are left out of the question. */
export const RENEW = { piston: ['nords', 'flame'], gears: ['crankbolts', 'cambolts'], lofilter: ['cartridge'], centri: ['insert'], injector: ['dowels'], govlink: ['pins'] };
const DEPENDS = { piston: ['ring1', 'ring2', 'ring3', 'circlips', 'springpin'], bigend: ['upshell', 'lowshell'], mains: ['upshell', 'lowshell', 'thrust'], cam: ['bearing'], cwpump: ['bearings'], valves: ['seatin', 'seatex', 'guides'], gears: ['idlebolts'], thermo: ['elements', 'oilelements'], turbo: ['verbus'], centri: ['bearing'], injector: ['nozzle', 'spring'], locooler: ['guard'], rockers: ['ballseats'], startair: ['screen'] };
const mix = (a, r) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const places = v => (String(v).split('.')[1] || '').length;
/** Wrong answers for a torque: the same words with every bar, Nm and degree figure moved by the same factor. */
export function twist(tq, f) {
  let hit = false; const t = tq.replace(/(\d[\d,.]*)((?:(?:, | and | to )\d[\d,.]*)*)( ?(?:bar|Nm|°))/g, (all, a, more, unit) => { hit = true; const g = s => { const v = +s.replace(/,/g, ''), n = v * f, q = v >= 1000 ? 10 : v >= 200 ? 10 : v >= 20 ? 5 : 1; let o = Math.round(n / q) * q; if (o === v) o += f > 1 ? q : -q; return o >= 1000 ? o.toLocaleString('en-GB') : String(o); }; return g(a) + more.replace(/\d[\d,.]*/g, g) + unit; });
  return hit ? t : null;
}
export function reading(c, bad, r) {
  const span = c.limit - c.new, v = bad ? c.limit + span * (0.12 + r() * 0.45) : c.new + span * (0.1 + r() * 0.65), d = Math.max(places(c.limit), places(c.new), Math.abs(span) < 1 ? 2 : Math.abs(span) < 3 ? 1 : 0), t = +v.toFixed(d);
  return bad && (c.limit > c.new ? t <= c.limit : t >= c.limit) ? +(c.limit + Math.sign(span) * 10 ** -d).toFixed(d) : t;
}
/** job: the job, parts: its loose parts, others: more jobs for wrong answers, r: random numbers 0..1 */
export function makeExam(job, parts, others, r = Math.random) {
  const out = [], pool = others.filter(o => o !== job), oks = pool.flatMap(o => o.checks.filter(c => c.ok).map(c => c.ok)), traps = [...job.strip, ...job.build].filter(s => s.trap), away = pool.flatMap(o => [...o.strip, ...o.build].filter(s => s.trap).map(s => s.trap[1]));
  const run = (steps, dir) => {
    const real = steps.filter(s => (s.off || s.on).length); steps.forEach(s => {
      const ids = s.off || s.on, k = real.indexOf(s), left = real.slice(k + 1);
      if (ids.length && left.length) out.push({ type: 'order', dir, step: s, ids, q: dir ? 'What goes back next?' : 'What do you take off next?', right: s.t, options: mix([s.t, ...mix(left, r).slice(0, 3).map(x => x.t)], r), why: s.why || (s.trap ? `If you ${s.trap[0]}: ${s.trap[1]}` : s.do[0]), ref: s.ref }); else if (ids.length) out.push({ type: 'move', dir, step: s, ids });
      if (s.tq) { const wrong = [...new Set(mix([0.62, 0.8, 1.22, 1.45], r).map(f => twist(s.tq, f)).filter(t => t && t !== s.tq))].slice(0, 3); if (wrong.length === 3) out.push({ type: 'pick', kind: 'Tightness', step: s, q: `${s.t}: how much?`, right: s.tq, options: mix([s.tq, ...wrong], r), why: s.why || 'This is the figure on the sheet. Learn it, then still read it off the sheet before you pump.', ref: s.ref }); }
    });
  };
  run(job.strip, 0);
  for (const c of job.checks) {
    if (c.limit != null) { const bad = r() < 0.5, v = reading(c, bad, r); out.push({ type: 'pick', kind: 'Measure', part: c.part, q: `${c.t}. You read ${String(v).replace('-', '−')} ${c.unit}.`, right: bad ? 'It does not go back' : 'It may go back', options: ['It may go back', 'It does not go back'], why: `A sound part reads about ${String(c.new).replace('-', '−')}, the limit is ${String(c.limit).replace('-', '−')} ${c.unit}. ${bad ? c.act || 'Change the part.' : 'Write the reading down for next time.'}`, ref: c.ref }); }
    else if (oks.length > 2) out.push({ type: 'pick', kind: 'Inspect', part: c.part, q: `${c.t}: what must you find before it goes back?`, right: c.ok, options: mix([c.ok, ...mix(oks.filter(o => o !== c.ok), r).slice(0, 3)], r), why: c.bad, ref: c.ref });
  }
  const seals = parts.filter(p => p.seal), must = RENEW[job.id] || [], hard = [...parts.filter(p => must.includes(p.id)), ...mix(parts.filter(p => !p.seal && !must.includes(p.id) && !(DEPENDS[job.id] || []).includes(p.id)), r)]; if (seals.length || must.length) out.push({ type: 'set', kind: 'Seals', q: 'Which of these must be new?', list: mix([...mix(seals, r).slice(0, 5), ...hard.slice(0, Math.max(3 + must.length, 8 - seals.length))], r).map(p => ({ id: p.id, name: p.name.replace(/, always new|, new/g, ''), seal: !!p.seal || must.includes(p.id) })), why: 'Every O-ring, gasket and sealing ring is new at every overhaul, even when it looks perfect.', ref: 'G09100' });
  run(job.build, 1);
  for (const s of mix(traps, r).slice(0, 3)) { const w = mix([...traps.filter(t => t !== s).map(t => t.trap[1]), ...mix(away, r).slice(0, 3)], r).filter(t => t !== s.trap[1]).slice(0, 3); out.push({ type: 'pick', kind: 'Consequence', q: `What happens if you ${s.trap[0]}?`, right: s.trap[1], options: mix([s.trap[1], ...w], r), why: s.do[0], ref: s.ref }); }
  return out;
}
