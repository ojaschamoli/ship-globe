// One component: its model, and everything there is to know about it, in tabs.
import { h, ref, list, table, announce } from '../ui.js';
import * as B from '../bench.js'; import { byId, modules, groups } from '../content/index.js'; import names from '../content/partnames.js';
import { quizStart } from './quizrun.js'; import { loadPanel, governorSim } from './numbers.js';
export const TABS = [['', 'Overview'], ['parts', 'Parts'], ['how', 'How it works'], ['operate', 'Operate'], ['limits', 'Limits'], ['upkeep', 'Upkeep'], ['faults', 'Faults'], ['quiz', 'Quiz']];
const flat = matchMedia('(max-width: 899px)');

export default function modulePage(id) {
  const m = byId.get(id), group = groups.find(g => g.modules.includes(m)), parts = names[id], partOf = pid => parts.find(p => p.ids.includes(pid));
  let tab = null, step = 0, ready, tapped = false, settled = false;
  const slot = h('div.slot'), pane = h('section.pane', { tabindex: -1 }), tabs = h('nav.tabs.scroll', { 'aria-label': 'About this component' }, TABS.map(([t, n]) => h('a', { href: '#' + id + (t && '-' + t) }, n)));
  const el = h('article.module', { 'data-module': id }, h('header.title', null, h('div.wrap', null, h('p.crumb', null, id === 'engine' ? 'HiMSEN 6H21/32' : [h('a', { href: '#parts' }, 'Parts'), ' / ' + group.name]), h('h1', { tabindex: -1 }, m.title), h('p.line', null, m.line))), h('div.desk.wrap', null, slot, h('div.side', null, tabs, pane)));

  const onPick = pid => {
    if (tab === 'quiz') return el.quiz?.pick(pid); const st = B.theStage(); if (!pid) return st.select(null);
    if (tab === 'how') { st.select(pid); announce(partOf(pid)?.name || ''); return; }
    tapped = true; st.select(pid); location.hash === `#${id}-part-${pid}` ? openPart(pid) : location.hash = `${id}-part-${pid}`;
  };
  // a part chosen from the list may sit deep inside: the rest turns to glass
  const focusPart = async (pid, glass) => { const s = await ready; if (!s || tab !== 'parts') return; s.focus(glass ? partOf(pid).ids : null); s.select(pid); };

  function openPart(pid, scroll = true) {
    const p = partOf(pid); if (!p) return; for (const b of pane.querySelectorAll('.part')) { const on = b.dataset.part === p.ids[0]; b.classList.toggle('on', on); b.firstChild.setAttribute('aria-expanded', on); b.lastChild.hidden = !on; if (on && scroll) { const to = () => b.scrollIntoView({ block: 'start', behavior: 'smooth' }); requestAnimationFrame(to); if (!settled) ready.then(() => setTimeout(to, 60)); } }
    focusPart(pid, !tapped); tapped = false;
  }
  const partRow = p => {
    const [text, spec, r] = m.parts[p.ids[0]], more = h('div.more', { hidden: true, id: `more-${p.ids[0]}` }, h('p', null, text), spec && h('p.spec', null, spec), ref(r), p.module && p.module !== id && h('p', null, h('a', { href: '#' + p.module }, `Open the module: ${byId.get(p.module).title}`)));
    return h('li.part', { 'data-part': p.ids[0] }, h('button', { type: 'button', 'aria-expanded': 'false', 'aria-controls': more.id, onclick: e => { const open = e.currentTarget.getAttribute('aria-expanded') === 'true'; if (open) { e.currentTarget.setAttribute('aria-expanded', 'false'); more.hidden = true; e.currentTarget.parentNode.classList.remove('on'); B.reset(); } else openPart(p.ids[0], false); } }, h('i', null, p.n), h('span', null, p.name)), more);
  };

  function systems() {
    const text = h('p.systext', { 'aria-live': 'polite' }, 'Choose a system. The model shows only its parts, with arrows for the direction of flow.'); let on = null; const box = h('div.chips');
    const SYS = [['fuel', 'Fuel', '#8a5a2b'], ['lube', 'Lubricating oil', '#e8b600'], ['ht', 'HT water', '#1f6fd0'], ['lt', 'LT water', '#49b3e6'], ['air', 'Charge air', '#9fb4c4'], ['gas', 'Exhaust gas', '#e0562f'], ['start', 'Starting air', '#8d99a3']];
    SYS.forEach(([sid, name, color]) => { const b = h('button', { type: 'button', 'aria-pressed': 'false', onclick: async () => { on = on === sid ? null : sid; for (const x of box.children) x.setAttribute('aria-pressed', String(x === b && !!on)); text.textContent = on ? m.systems[sid] : 'All parts are shown again.'; const s = await ready; if (!s) return; const y = B.cur.model.systems.find(q => q.id === sid); on ? s.focus(y.parts, y.flows) : s.focus(null, null); } }, h('b', { style: `background:${color}` }), name); box.append(b); });
    return [h('h2', null, 'Follow one system'), box, text];
  }
  function how() {
    const n = m.how.length, title = h('h2'), text = h('p.steptext'), count = h('p.count'), back = h('button', { type: 'button', onclick: () => show(step - 1) }, 'Back'), next = h('button.go', { type: 'button', onclick: () => step === n - 1 ? location.hash = id + '-quiz' : show(step + 1) });
    const all = h('ol.steps', null, m.how.map((s, i) => h('li', null, h('button', { type: 'button', onclick: () => show(i, true) }, s.t))));
    async function show(i, jump) {
      step = Math.max(0, Math.min(n - 1, i)); const s = m.how[step]; title.textContent = s.t; text.textContent = s.x; count.textContent = `Step ${step + 1} of ${n}`; back.disabled = !step; next.textContent = step === n - 1 ? 'Now the quiz' : 'Next step'; [...all.children].forEach((li, k) => k === step ? li.setAttribute('aria-current', 'step') : li.removeAttribute('aria-current')); if (jump && flat.matches) pane.scrollIntoView({ block: 'start', behavior: 'smooth' });
      const st = await ready; if (!st || tab !== 'how' || s !== m.how[step]) return; const sys = s.system && B.cur.model.systems.find(q => q.id === s.system); st.select(null); st.focus(sys ? sys.parts : s.parts, sys ? sys.flows : s.flows || null); s.set ? B.glide(s.set) : B.play();
    }
    show(step); return [h('div.player', null, count, title, text, h('div.row', null, back, next)), id === 'governor' && governorSim(), h('h2.sub', null, 'All steps'), all];
  }
  const jobLinks = mod => { const box = h('ul.links'); import('../jobs/index.js').then(({ jobs }) => box.append(...jobs.filter(j => j.mod === mod).map(j => h('li', null, h('a.big', { href: '#overhaul-' + j.id }, 'Overhaul: ' + j.title))))); return box; };
  const panes = {
    '': () => [m.intro.map(t => h('p', null, t)), h('h2', null, 'Think of it like this'), h('p', null, m.like), id === 'engine' && systems(), id === 'engine' && loadPanel('home'), h('h2', null, 'Main figures'), h('dl.specs', null, m.specs.map(([a, b]) => h('div', null, h('dt', null, a), h('dd', null, b)))), h('p.note', null, 'Manual sheets: ', m.refs.join(', '))],
    parts: () => [h('p', null, 'Tap a part on the model, or a name here. The numbers match the labels on the model.'), h('ul.parts', null, parts.map(partRow))],
    how, operate: () => [['before', 'Before you start'], ['running', 'While it runs'], ['stop', 'When you stop'], ['never', 'Never']].map(([k, t]) => [h('h2', null, t), list(m.operate[k], k === 'never' ? 'never' : '')]).concat(id === 'engine' ? [h('p', null, h('a.big', { href: '#operate' }, 'Step-by-step checklists for start, load, stop, blackout and fuel change'))] : []),
    limits: () => [table(['What', 'Normal', 'Alarm', 'Trip', 'Sheet'], m.limits), h('p.note', null, 'Set points on your own panel and alarm list come first.')],
    upkeep: () => [jobLinks(id), h('dl.jobs', null, m.maint.map(([a, b, r]) => h('div', null, h('dt', null, a), h('dd', null, b, ' ', ref(r)))))],
    faults: () => m.faults.map(faultRow),
    quiz: () => { const q = quizStart(m, ready); el.quiz = q; return q.el; },
  };
  el.show = (t, sub) => {
    if (t === 'part') { sub = sub && partOf(sub) ? sub : null; t = 'parts'; }
    if (t !== tab) {
      const first = tab === null; el.quiz?.stop?.(); el.quiz = null; tab = t; el.dataset.tab = t || 'overview'; [...tabs.children].forEach((a, i) => TABS[i][0] === t ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
      const cur = tabs.querySelector('[aria-current]'); requestAnimationFrame(() => tabs.scrollTo({ left: cur.offsetLeft - tabs.clientWidth / 2 + cur.offsetWidth / 2, behavior: first ? 'auto' : 'smooth' }));
      pane.setAttribute('aria-label', TABS.find(x => x[0] === t)[1]);
      if (!first) B.reset(); pane.replaceChildren(...[panes[t]()].flat(9).filter(Boolean));
      const i = TABS.findIndex(x => x[0] === t), nx = TABS[i + 1], at = modules.indexOf(m), nm = modules[(at + 1) % modules.length];
      if (t !== 'quiz' && t !== 'how') pane.append(h('p.next', null, h('a.go', { href: `#${id}-${nx[0]}` }, `Next: ${nx[1]}`)));
      if (t === 'quiz') pane.append(h('p.next', null, h('a', { href: '#' + nm.id }, `Next component: ${nm.title}`)));
      if (!first) { if (flat.matches) tabs.scrollIntoView({ block: 'start' }); else if (pane.getBoundingClientRect().top < 0) pane.scrollIntoView({ block: 'start' }); }
    }
    if (sub) requestAnimationFrame(() => openPart(sub));
  };
  const ro = new ResizeObserver(() => el.style.setProperty('--desk', slot.offsetHeight + 'px'));
  el.mount = () => { ro.observe(slot); ready = B.show(slot, id, { onPick }); ready.then(() => { settled = true; }); };
  return el;
}
export const faultRow = ([sym, causes, r], i) => h('details.fault', { open: i === 0 }, h('summary', null, sym), h('ol', null, causes.map(([c, a]) => h('li', null, h('b', null, c), h('span', null, a)))), ref(r));
