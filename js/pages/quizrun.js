// The examiner: multiple choice, name-the-part, find-the-part and oral questions.
import { h, ref, shuffle, store, draft, announce } from '../ui.js'; import * as B from '../bench.js'; import names from '../content/partnames.js'; import { keyOf, mark, mastery } from '../progress.js'; import { grade, canAsk, dictate } from '../ask.js';
export const mcq = (m, q) => ({ type: 'mcq', mod: m, key: keyOf(q[0]), q: q[0], right: q[1][0], options: shuffle(q[1]), why: q[2], ref: q[3] });
export const oral = (m, q) => ({ type: 'oral', mod: m, key: keyOf(q[0]), q: q[0], answer: q[1] });
export function partQs(m, n) {
  const pool = names[m.id].filter(p => !p.loose), inside = shuffle(pool).slice(0, n);
  return inside.map((p, i) => i % 2 ? { type: 'find', mod: m, key: 'find-' + p.ids[0], q: `Tap this part on the model: ${p.name}`, part: p, why: m.parts[p.ids[0]][0] } : { type: 'name', mod: m, key: 'name-' + p.ids[0], q: 'Which part is lit in orange?', part: p, right: p.name, options: shuffle([p.name, ...shuffle(pool.filter(x => x !== p)).slice(0, 3).map(x => x.name)]), why: m.parts[p.ids[0]][0] });
}
const LET = ['A', 'B', 'C', 'D'];

/** Runs a list of questions inside `host`. ready: promise of the 3D stage, needed for part questions. */
export function run(host, qs, { ready, onEnd }) {
  let i = -1, right = 0, cur = null, done = false; const wrong = []; const total = qs.length;
  const next = h('button.go', { type: 'button', onclick: () => ask() }), body = h('div.exam'); host.replaceChildren(body);
  const keys = e => { if (e.target.closest('input,textarea,select') || e.ctrlKey || e.metaKey || !body.isConnected) return; const n = +e.key; if (n >= 1 && n <= 4 && !done) body.querySelectorAll('.opts button')[n - 1]?.click(); }; addEventListener('keydown', keys);
  const stage = async f => { const s = ready && await ready; if (s) f(s); };
  const clean = () => stage(s => { s.host.classList.remove('secret'); s.setExplode(0); s.focus(null); s.select(null); });

  function ask() {
    i++; if (i >= total) return end(); cur = qs[i]; done = false; const q = cur;
    const verdict = h('div.verdict', { 'aria-live': 'polite' }), head = [h('div.meter', { role: 'progressbar', 'aria-label': 'Progress', 'aria-valuemin': 0, 'aria-valuemax': total, 'aria-valuenow': i }, h('i', { style: `width:${i / total * 100}%` })), h('p.count', null, `Question ${i + 1} of ${total}`, i ? ` · ${right} right` : '', host.dataset.mixed ? ` · ${q.mod.title}` : '')], title = h('h2', { tabindex: -1 }, q.q);
    body.dataset.type = host.dataset.type = q.type; body.replaceChildren(...head, title); if (i) { title.focus({ preventScroll: true }); if (body.getBoundingClientRect().top < 0) body.scrollIntoView({ block: 'start' }); }
    if (q.type === 'oral') return oralQ(q, verdict);
    if (q.options) body.append(h('div.opts', null, q.options.map((o, k) => h('button', { type: 'button', onclick: e => answer(o === q.right, e.currentTarget) }, h('b', null, LET[k]), h('span', null, o)))));
    if (q.type === 'name') stage(s => { s.host.classList.add('secret'); s.setLabels(false); s.setSection(false); s.focus(q.part.ids); s.select(q.part.ids[0]); s.touched = false; s.frame(); });
    else if (q.type === 'find') { stage(s => { s.host.classList.add('secret'); s.setLabels(false); s.setSection(false); s.focus(null); s.select(null); s.setRunning(false); s.setExplode(1); s.touched = false; s.frame(); }); body.append(h('p', null, 'The model is pulled apart so you can reach everything. Turn it with one finger, pinch to zoom.'), h('button', { type: 'button', onclick: () => answer(false) }, 'I cannot find it')); }
    else stage(s => { s.host.classList.remove('secret'); });
    body.append(verdict);
  }
  function answer(ok, btn, note) {
    if (done) return; done = true; const q = cur; mark(q.mod.id, q.key, ok); ok ? right++ : wrong.push(q);
    for (const b of body.querySelectorAll('.opts button')) { b.disabled = true; if (b.lastChild.textContent === q.right) b.classList.add('right'); else if (b === btn) b.classList.add('wrong'); }
    if (q.type === 'name' || q.type === 'find') stage(s => { s.host.classList.remove('secret'); if (q.type === 'find' && !ok) s.focus(q.part.ids); s.select(q.part.ids[0]); });
    next.textContent = i + 1 < total ? 'Next question' : 'See the result'; body.querySelector('.verdict').replaceChildren(h('p.' + (ok ? 'yes' : 'no'), null, h('b', null, ok ? 'Right.' : 'Not right.'), ' ', note || q.why, ' ', ref(q.ref) || ''), next); next.focus({ preventScroll: true }); next.scrollIntoView({ block: 'nearest' });
  }
  function oralQ(q, verdict) {
    const id = 'oral-' + q.key, box = h('textarea', { id, rows: 5, placeholder: 'Write what you would say', oninput: () => draft.set(id, box.value) }, draft.get(id, '')), out = h('div.examiner', { 'aria-live': 'polite' });
    const settle = ok => { draft.set(id, ''); if (done) return; done = true; mark(q.mod.id, q.key, ok); ok ? right++ : wrong.push(q); ask(); };
    const model = () => { if (verdict.childNodes.length) return; verdict.append(h('h3', null, 'Model answer'), h('p', null, q.answer), h('p', null, 'Compare honestly. Did you have the main points?'), h('div.row', null, h('button', { type: 'button', onclick: () => settle(false) }, 'Not yet'), h('button.go', { type: 'button', onclick: () => settle(true) }, 'Yes, I had it'))); reveal.hidden = true; };
    const reveal = h('button', { type: 'button', onclick: model }, 'Show the model answer'), check = h('button.go', { type: 'button', hidden: true, onclick: async () => { if (!box.value.trim()) { out.textContent = 'Write your answer first, then I can judge it.'; return; } check.disabled = true; await grade(q, box.value, out); check.disabled = false; model(); } }, 'Judge my answer');
    const speak = h('button', { type: 'button', hidden: true, 'aria-pressed': 'false' }, 'Speak'); dictate(speak, box); canAsk().then(y => { check.hidden = !y; }); body.append(h('label', { for: id }, 'Answer as you would to an examiner'), box, h('div.row', null, speak, check, reveal), out, verdict);
  }
  function end() {
    clean(); delete host.dataset.type; removeEventListener('keydown', keys); done = true; const pct = total ? right / total : 0; announce(`${right} of ${total} right`);
    body.replaceChildren(h('p.score', null, h('b', null, `${right}`), ` of ${total} right`), h('p', null, pct === 1 ? 'Nothing missed. Come back in a few days and do it again: that is what makes it stay.' : pct >= 0.8 ? 'Solid. Read the ones below once more and the component is yours.' : 'Read the explanations below, go through “How it works” again, then retry.'),
      wrong.length ? [h('h2', null, 'What you missed'), h('ul.missed', null, wrong.map(q => h('li', null, h('b', null, q.type === 'find' || q.type === 'name' ? q.part.name : q.q), h('span', null, q.type === 'mcq' ? `${q.right}. ${q.why}` : q.answer || q.why))))] : '', h('div.row', null, wrong.length ? h('button.go', { type: 'button', onclick: () => run(host, shuffle(wrong).map(again), { ready, onEnd }) }, `Ask me the ${wrong.length} again`) : null, h('button', { type: 'button', onclick: () => onEnd() }, 'Back to the quiz menu')));
  }
  const again = q => q.options ? { ...q, options: shuffle(q.options) } : q;
  if (!total) { onEnd(); return { pick() {}, stop() {} }; } ask();
  return { pick(pid) { if (!cur || done || cur.type !== 'find' || !pid) return; const ok = cur.part.ids.includes(pid), hit = names[cur.mod.id].find(p => p.ids.includes(pid)); answer(ok, null, ok ? cur.why : `That is the ${hit.name.toLowerCase()}. ${cur.part.name}, lit now: ${cur.why}`); }, stop() { removeEventListener('keydown', keys); done = true; clean(); } };
}

/** The quiz tab of one component. */
export function quizStart(m, ready) {
  const el = h('div.quiz'); let live = null;
  const start = qs => { live = run(el, qs, { ready, onEnd: menu }); };
  function menu() {
    live = null; const s = mastery(m), solid = names[m.id].filter(p => !p.loose).length, n = Math.min(6, solid);
    const opt = (t, d, f) => h('li', null, h('button', { type: 'button', onclick: f }, h('b', null, t), h('span', null, d)));
    el.replaceChildren(h('h2', null, 'Let me examine you'), h('p', null, s.right + s.wrong ? `${s.right} of ${s.total} questions stand right. ${s.wrong ? `${s.wrong} went wrong last time.` : ''}` : `${s.total} questions on this component, plus parts on the model and an oral exam.`), bar(s),
      h('ul.modes', null, opt('Grill me on everything', `${s.total} questions, ${n} parts on the model, ${m.oral.length} oral`, () => start([...shuffle(m.quiz).map(q => mcq(m, q)), ...partQs(m, n), ...m.oral.map(q => oral(m, q))])), opt('Quick five', 'Weak and unseen questions first', () => start(weak().slice(0, 5).map(q => mcq(m, q)))), opt('Parts on the model', 'Name it or find it, ten in a row', () => start(partQs(m, 10))), opt('Oral exam', 'Answer in your own words, as to a surveyor', () => start(m.oral.map(q => oral(m, q))))));
  }
  const weak = () => { const last = store.get('ans', {})[m.id] || {}, rank = q => { const r = last[keyOf(q[0])]; return !r ? 1 : r[0] ? 2 : 0; }; return shuffle(m.quiz).sort((x, y) => rank(x) - rank(y)); };
  menu(); return { el, pick: id => live ? live.pick(id) : B.theStage()?.select(id), stop: () => live?.stop() };
}
export const bar = s => h('div.mastery', { role: 'img', 'aria-label': `${s.right} right, ${s.wrong} wrong, ${s.total - s.right - s.wrong} not asked yet` }, s.right > 0 && h('i.r', { style: `width:${s.right / s.total * 100}%` }), s.wrong > 0 && h('i.w', { style: `width:${s.wrong / s.total * 100}%` }));
