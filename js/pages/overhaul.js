// The overhaul workshop: every job on the engine, taken apart and put back in 3D, guided or as an examination.
import { h, ref, store, table, announce, shuffle } from '../ui.js'; import * as B from '../bench.js'; import { jobs, jobById, groupsOf, parts, item, itemsOf, per, seals, rest } from '../jobs/index.js'; import { makeExam } from '../jobs/exam.js'; import { byId } from '../content/index.js';
const TABS = [['', 'Guided'], ['do', 'Do it yourself'], ['parts', 'Parts and seals'], ['limits', 'Limits'], ['mistakes', 'Mistakes']];
const flat = matchMedia('(max-width: 899px)'), hours = j => `${j.time[0]} ${j.time[0] > 1 ? 'people' : 'person'}, ${j.time[1]} h`, best = id => store.get('jobs', {})[id];
const from = r => r === 'practice' ? h('span.ref.gen', { title: 'General marine practice, not from a sheet of this engine' }, 'general practice') : ref(r);

export default function overhaulPage(id, tab) { return jobById.has(id) ? jobPage(jobById.get(id), tab) : listPage(); }

function listPage() {
  const n = jobs.reduce((s, j) => s + seals(j.id).length, 0);
  const el = h('article.plain', null, h('header.title', null, h('div.wrap', null, h('h1', { tabindex: -1 }, 'Overhaul workshop'), h('p.line', null, `${jobs.length} jobs. Strip each one in 3D, see all ${n} kinds of seal, then do it alone and be marked.`))), h('section.pane.wrap', null, groupsOf().map(([g, js]) => h('section.group', null, h('h2', null, g), h('ul.cards', null, js.map(j => { const s = best(j.id), k = seals(j.id).length; return h('li', null, h('a', { href: '#overhaul-' + j.id }, h('img', { src: globalThis.PICS?.['job-' + j.id] || `img/job-${j.id}.webp`, alt: '', width: 400, height: 300, loading: 'lazy' }), h('span', null, h('b', null, j.title), h('small', null, j.line), h('em', null, [`${hours(j)}`, k ? `${k} ${k > 1 ? 'kinds of seal' : 'seal'}` : 'no seals', s && `best ${s}%`].filter(Boolean).join(' · '))))); })))),
    h('p.note', null, 'Times are the sheet G09110 man-hours where it lists the job, otherwise an estimate. Models show how parts fit together. They are not to scale.')));
  el.go = b => !b || !jobById.has(b); return el;
}

/** The job as one line of stages: get ready, strip steps, measure, build steps, prove it. */
export const stagesOf = j => [{ kind: 'ready', t: 'Before you touch it' }, ...j.strip.map(s => ({ ...s, kind: 'off', ids: s.off })), { kind: 'check', t: 'Measure and judge' }, ...j.build.map(s => ({ ...s, kind: 'on', ids: s.on })), { kind: 'after', t: 'Prove it' }];

function jobPage(job, first) {
  const list = parts[job.id], partOf = pid => list.find(p => p.id === pid), stages = stagesOf(job), all = list.map(p => p.id), mod = byId.get(job.mod); let tab = null, at = 0, ready, exam = null;
  const slot = h('div.slot'), pane = h('section.pane', { tabindex: -1 }), href = t => `#overhaul-${job.id}${t && '-' + t}`, tabs = h('nav.tabs.scroll', { 'aria-label': 'About this job' }, TABS.map(([t, n]) => h('a', { href: href(t) }, n)));
  const el = h('article.module.job', { 'data-job': job.id }, h('header.title', null, h('div.wrap', null, h('p.crumb', null, h('a', { href: '#overhaul' }, 'Overhaul'), ' / ' + job.group), h('h1', { tabindex: -1 }, job.title), h('p.line', null, job.line))), h('div.desk.wrap', null, slot, h('div.side', null, tabs, pane)));
  const stage = f => ready.then(s => s && B.cur.id === 'job-' + job.id && f(s));
  const partLine = (p, mark = true) => { const no = itemsOf(p); return h('li' + (p.seal && mark ? '.seal' : ''), null, h('button', { type: 'button', onclick: () => stage(s => s.select(p.id)) }, h('span', null, p.name), h('small', null, [no.length ? no.join(', ') : 'no number on the sheets', p.n && `× ${p.n}`, p.seal && 'fit new'].filter(Boolean).join(' · ')))); };

  /** Parts already off before stage i. */
  const offAt = i => { const s = new Set(); for (const x of stages.slice(0, i)) for (const p of x.ids || []) x.kind === 'off' ? s.add(p) : s.delete(p); return s; };
  function pose(i, play = true) {
    stage(s => {
      const off = offAt(i), x = stages[i]; s.select(null); s.focus(null); s.move(all.filter(p => off.has(p)), 1, { now: true }); s.move(all.filter(p => !off.has(p)), 0, { now: true });
      const act = () => { if (stages[at] !== x && !exam) return; s.move(x.ids, x.kind === 'off' ? 1 : 0, { gap: Math.min(0.22, 1.6 / x.ids.length) }); };
      B.cur.look = () => x.ids?.length ? s.frame(false, x.ids) : s.frame(); s.touched = false; s.moving = null; B.cur.look(); s.applyLook(); if (x.ids?.length && play) setTimeout(act, 420); else s.kick();
    });
  }
  function guided() {
    const n = stages.length, count = h('p.count'), title = h('h2', { tabindex: -1 }), body = h('div.stepbody'), back = h('button', { type: 'button', onclick: () => show(at - 1) }, 'Back'), again = h('button', { type: 'button', onclick: () => pose(at) }, 'Show it again'), next = h('button.go', { type: 'button', onclick: () => at === n - 1 ? location.hash = href('do') : show(at + 1) }), meter = h('div.meter', { role: 'progressbar', 'aria-label': 'Progress through the job', 'aria-valuemin': 0, 'aria-valuemax': n - 1 }, h('i')); const jump = h('select', { id: 'stage-' + job.id, 'aria-label': 'Go to a step', onchange: () => show(+jump.value) }, stages.map((s, i) => h('option', { value: i }, `${s.kind === 'off' ? 'Off: ' : s.kind === 'on' ? 'Back: ' : ''}${s.t}`)));
    function show(i, quiet) {
      at = Math.max(0, Math.min(n - 1, i)); store.set('at-' + job.id, at); const x = stages[at], group = stages.filter(s => s.kind === x.kind);
      count.textContent = x.kind === 'off' ? `Take apart, step ${group.indexOf(x) + 1} of ${group.length}` : x.kind === 'on' ? `Put back, step ${group.indexOf(x) + 1} of ${group.length}` : x.kind === 'check' ? 'Between strip and rebuild' : x.kind === 'after' ? 'Last step' : `${hours(job)} · ${job.scope}${job.kg ? ` · heaviest lift ${job.kg} kg` : ''}`;
      title.textContent = x.t; back.disabled = !at; again.hidden = !x.ids?.length; next.textContent = at === n - 1 ? 'Now do it yourself' : 'Next'; meter.firstChild.style.width = at / (n - 1) * 100 + '%'; meter.setAttribute('aria-valuenow', at); jump.value = at;
      body.replaceChildren(...[content(x)].flat(9).filter(Boolean)); pose(at); if (quiet) return; title.focus({ preventScroll: true }); if (pane.getBoundingClientRect().top < 0 || flat.matches) pane.scrollIntoView({ block: 'start' });
    }
    const wrap = h('div.player', null, meter, count, title, body, h('div.row.stick', null, back, again, next), h('label.field.jump', { for: jump.id }, h('span', null, 'Go to a step'), h('span.box', null, jump))); show(store.get('at-' + job.id, 0), true); return wrap;
  }
  function content(x) {
    if (x.kind === 'ready') return [h('ul.must', null, job.stop.map(t => h('li', null, t))), h('h3', null, 'Tools'), h('ul.tools2', null, job.tools.map(([no, n]) => h('li', null, no !== '–' && h('b', null, no), ' ', n))), seals(job.id).length > 0 && h('p', null, h('a.big', { href: href('parts') }, `Order the kit first: ${seals(job.id).length} seals`)), from(job.ref)];
    if (x.kind === 'check') return [job.checks.map(checkCard)];
    if (x.kind === 'after') return [h('ol', null, job.after.map(t => h('li', null, t))), h('h3', null, 'Mistakes that were made here'), h('ul', null, job.slips.map(s => h('li', null, h('b', null, s[0] + '. '), s[1])))];
    const ps = (x.ids || []).map(partOf); return [x.tq && h('p.tq', null, h('b', null, x.tq)), h('ol', null, x.do.map(t => h('li', null, t))), x.why && h('p.why', null, h('b', null, 'Why: '), x.why), x.trap && h('p.trap', null, h('b', null, `Never ${x.trap[0]}. `), x.trap[1]), ps.length > 0 && [h('h3', null, x.kind === 'off' ? 'Comes off now' : 'Goes on now'), h('ul.pieces', null, ps.map(p => partLine(p)))], from(x.ref)];
  }
  const minus = v => String(v).replace('-', '−');
  const checkCard = c => h('div.check', null, h('h3', null, h('button.link', { type: 'button', onclick: () => stage(s => { s.select(c.part); s.focus([c.part]); s.touched = false; s.frame(false, [c.part]); }) }, c.t)), h('p', null, c.how), c.limit != null ? [h('p.tq', null, h('span', null, 'New ', h('b', null, `${minus(c.new)} ${c.unit}`)), h('span', null, 'Limit ', h('b', null, `${minus(c.limit)} ${c.unit}`))), c.act && h('p', null, c.act)] : [h('p', null, h('b.state.good', null, 'Good: '), c.ok), h('p', null, h('b.state.watch', null, 'Not good: '), c.bad)], from(c.ref));

  function partsTab() {
    const ks = seals(job.id), hard = list.filter(p => !p.seal), more = rest(job.id), row = (no, name, n, pid) => [no, pid ? h('button.link', { type: 'button', onclick: () => stage(s => { s.touched = false; s.select(pid); s.frame(false, [pid]); }) }, name) : name, String(n ?? '–'), no.startsWith('TC') ? 'one turbocharger' : per(no)];
    stage(s => { s.focus(null); s.move(all, 1, { gap: 0.02 }); B.cur.look = () => s.frame(false, all); s.touched = false; B.cur.look(); });
    return [ks.length ? [h('h2', null, `Seals to order: ${ks.length}`), h('p', null, 'All of them are new at every overhaul. Tap a name to see where it sits.'), table(['Number', 'Seal', 'Quantity', 'For'], ks.map(s => row(s.no, s.name, s.n, s.part)))] : h('p', null, 'This job has no seals.'), h('h2', null, 'Parts you handle'), table(['Number', 'Part', 'Quantity', 'For'], hard.flatMap(p => itemsOf(p).length ? itemsOf(p).map((no, i) => row(no, i ? item(no)?.[0] : p.name, item(no)?.[1] ?? p.n, p.id)) : [row('–', p.name, p.n, p.id)])),
      more.length > 0 && h('details.tool', null, h('summary', null, 'Everything else on the same sheets'), more.map(([s, xs]) => table(['Number', 'Part', 'Quantity'], xs.map(x => [x.no, x.name + (x.seal ? ' (seal)' : ''), String(x.n)]), 'Sheet ' + s))), h('p.note', null, 'The number is the sheet and the item on it. Order with your engine number and the full code from your own parts list, because the maker changes parts between engines.', job.id === 'turbo' ? ' TC numbers are from the turbocharger book.' : '')];
  }
  const limitsTab = () => [job.checks.filter(c => c.limit != null).length > 0 && table(['Measure', 'Limit', 'Sound, about', 'Then'], job.checks.filter(c => c.limit != null).map(c => [c.t, `${minus(c.limit)} ${c.unit}`, `${minus(c.new)} ${c.unit}`, c.act || 'Change it'])), job.checks.some(c => c.limit != null) && h('p.note', null, 'The limit is the figure on the sheet. “Sound, about” is the middle of the range on the sheet, or a typical reading where the sheet gives only the limit.'), h('h2', null, 'Tightness and settings'), table(['Step', 'Value', 'Sheet'], [...job.strip, ...job.build].filter(s => s.tq).map(s => [s.t, s.tq, s.ref])), h('h2', null, 'What you look for'), job.checks.filter(c => c.ok).map(checkCard)];
  const mistakesTab = () => [h('h2', null, 'What went wrong, and why'), job.slips.map(([a, b, c]) => h('div.slip', null, h('h3', null, a), h('p', null, b), h('p', null, h('b', null, 'Avoid it: '), c))), h('h2', null, 'Step by step'), h('ul', null, [...job.strip, ...job.build].filter(s => s.trap).map(s => h('li', null, h('b', null, `Never ${s.trap[0]}. `), s.trap[1])))];

  function doTab() {
    const box = h('div.exam'); let qs, i, right, wrong, off, alive = true;
    const start = () => { qs = makeExam(job, list, shuffle(jobs)); i = -1; right = 0; wrong = []; off = new Set(); stage(s => { s.focus(null); s.select(null); s.move(all, 0, { now: true }); s.moving = null; B.cur.look = () => s.frame(); s.touched = false; s.frame(); s.applyLook(); }); next(); };
    const asked = () => qs.filter(q => q.type !== 'move').length, act = q => { q.ids.forEach(p => q.dir ? off.delete(p) : off.add(p)); stage(s => { s.select(null); s.focus(null); s.touched = false; B.cur.look = () => s.frame(false, q.ids); B.cur.look(); s.move(q.ids, q.dir ? 0 : 1, { gap: Math.min(0.2, 1.4 / q.ids.length) }); }); };
    function next() {
      i++; exam = null; if (!alive) return; if (i >= qs.length) return end(); const q = qs[i]; if (q.type === 'move') { act(q); return next(); }
      const done = qs.slice(0, i).filter(x => x.type !== 'move').length, n = asked(), verdict = h('div.verdict', { 'aria-live': 'polite' }), go = h('button.go', { type: 'button', onclick: next }, done + 1 < n ? 'Next' : 'See the result'), title = h('h2', { tabindex: -1 }, q.q); let over = false;
      box.replaceChildren(h('div.meter', { role: 'progressbar', 'aria-label': 'Progress', 'aria-valuemin': 0, 'aria-valuemax': n, 'aria-valuenow': done }, h('i', { style: `width:${done / n * 100}%` })), h('p.count', null, `${q.type === 'order' ? (q.dir ? 'Rebuild' : 'Strip') : q.kind} · ${done + 1} of ${n}${done ? ` · ${right} right` : ''}`), title);
      const settle = (ok, note) => { if (over) return; over = true; exam = null; ok ? right++ : wrong.push(q); if (q.type === 'order') act(q); verdict.replaceChildren(h('p.' + (ok ? 'yes' : 'no'), null, h('b', null, ok ? 'Right.' : 'Not right.'), ' ', !ok && q.right ? `${q.right}. ` : '', note || q.why, ' ', from(q.ref) || ''), go); go.focus({ preventScroll: true }); go.scrollIntoView({ block: 'nearest' }); };
      if (q.type === 'set') { const boxes = q.list.map(p => { const id = 's-' + p.id, b = h('input', { type: 'checkbox', id }); return { p, b, li: h('li', null, h('label', { for: id }, b, h('span', null, p.name))) }; }), ok = h('button.go', { type: 'button', onclick: () => { let bad = 0; for (const x of boxes) { x.b.disabled = true; if (x.b.checked !== x.p.seal) { bad++; x.li.classList.add('miss'); x.li.append(h('small', null, x.p.seal ? 'must be new' : 'goes back if it measures well')); } } ok.hidden = true; settle(!bad, bad ? `${bad} wrong. ${q.why}` : q.why); } }, 'Check my list'); box.append(h('ul.ticks', null, boxes.map(x => x.li)), h('div.row', null, ok), verdict); }
      else {
        const opts = h('div.opts', null, q.options.map((o, k) => h('button', { type: 'button', onclick: e => { for (const b of opts.children) { b.disabled = true; if (b.lastChild.textContent === q.right) b.classList.add('right'); else if (b === e.currentTarget) b.classList.add('wrong'); } settle(o === q.right); } }, h('b', null, 'ABCD'[k]), h('span', null, o))));
        if (q.type === 'order') { box.append(h('p.count', null, 'Choose below, or tap the part on the model.')); exam = pid => { if (!pid || over || off.has(pid) !== !!q.dir) return; const ok = q.ids.includes(pid); for (const b of opts.children) { b.disabled = true; if (b.lastChild.textContent === q.right) b.classList.add('right'); } settle(ok, ok ? null : `You touched: ${partOf(pid)?.name || 'a fixed part'}. ${q.why}`); }; stage(s => { s.moving = null; s.applyLook(); }); }
        if (q.part) stage(s => { s.focus(null); s.select(q.part); s.touched = false; B.cur.look = () => s.frame(false, [q.part]); B.cur.look(); });
        box.append(opts, verdict);
      }
      if (done) { title.focus({ preventScroll: true }); if (box.getBoundingClientRect().top < 0) pane.scrollIntoView({ block: 'start' }); }
    }
    function end() {
      const n = asked(), pc = Math.round(right / n * 100), all2 = store.get('jobs', {}); if (pc > (all2[job.id] || 0)) { all2[job.id] = pc; store.set('jobs', all2); }
      box.replaceChildren(h('p.score', null, h('b', null, `${pc}%`), ` ${right} of ${n} right`), h('p', null, pc === 100 ? 'No mistake. Do it again in a week without the guide.' : pc >= 85 ? 'You could assist on this job. Go through what you missed.' : 'Do not open this alone yet. Go through the guided version once more.'), wrong.length > 0 && [h('h2', null, 'Go over these'), h('ul.missed', null, wrong.map(q => h('li', null, h('b', null, q.q), h('span', null, q.right || q.list.filter(p => p.seal).map(p => p.name).join(', ')), h('small', null, q.why))))], h('div.row', null, h('button.go', { type: 'button', onclick: start }, 'Do it again'), h('a', { href: href('') }, 'Back to the guide'))); announce(`${pc} percent`); pane.scrollIntoView({ block: 'start' });
    }
    el.quiz = { stop() { alive = false; exam = null; } };
    box.append(h('h2', null, 'Strip and rebuild it yourself'), h('p', null, 'No help this time. You choose what comes next, how tight it goes, whether a worn part may go back and which seals are new. Wrong answers show what would have happened.'), ...(best(job.id) ? [h('p.count', null, `Your best so far: ${best(job.id)}%`)] : []), h('button.go', { type: 'button', onclick: start }, 'Start the job')); return box;
  }
  const PANES = { '': guided, do: doTab, parts: partsTab, limits: limitsTab, mistakes: mistakesTab };
  function show(t) {
    if (!TABS.some(x => x[0] === t)) t = ''; if (t === tab) return; const was = tab; el.quiz?.stop(); el.quiz = null; exam = null; tab = t; el.dataset.tab = 'job' + t;
    [...tabs.children].forEach((a, i) => TABS[i][0] === t ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')); const c = tabs.querySelector('[aria-current]'); requestAnimationFrame(() => tabs.scrollTo({ left: c.offsetLeft - tabs.clientWidth / 2 + c.offsetWidth / 2 }));
    pane.setAttribute('aria-label', TABS.find(x => x[0] === t)[1]); if (was !== null && t !== '' && t !== 'parts') stage(s => { s.select(null); s.focus(null); }); pane.replaceChildren(...[PANES[t]()].flat(9).filter(Boolean)); pane.append(h('p.next', null, h('a', { href: '#' + job.mod }, `How it works: ${mod.title}`)));
    if (was !== null) { if (flat.matches) tabs.scrollIntoView({ block: 'start' }); else if (pane.getBoundingClientRect().top < 0) pane.scrollIntoView({ block: 'start' }); }
  }
  const ro = new ResizeObserver(() => el.style.setProperty('--desk', slot.offsetHeight + 'px'));
  el.mount = () => { ro.observe(slot); ready = B.show(slot, 'job-' + job.id, { onPick: pid => { if (exam) return exam(pid); stage(s => { s.select(pid); announce(partOf(pid)?.name || ''); }); } }); show(first || ''); };
  el.go = (b, c) => { if (b !== job.id) return false; show(c || ''); return true; }; el.leave = () => ro.disconnect(); return el;
}
