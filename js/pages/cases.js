// Case files. You see what they saw, choose the next step, then read what had really happened.
import { h, store, shuffle, announce } from '../ui.js'; import cases, { kinds } from '../content/cases.js'; import { jobById } from '../jobs/index.js'; import { source } from './damage.js'; import { faultNav } from './others.js';
const byId = new Map(cases.map(c => [c.id, c])), done = () => store.get('cases', {});
export default function casesPage(id) { return byId.has(id) ? one(byId.get(id)) : listPage(); }
function listPage() {
  const d = done(), names = { report: 'Accidents and claims', maker: 'Letters from the maker', pattern: 'How it usually goes' };
  const row = c => h('li', null, h('a', { href: '#cases-' + c.id }, h('b', null, c.t), h('small', null, c.where), d[c.id] && h('em', null, d[c.id] > 1 ? 'solved' : 'read')));
  const part = k => h('section.group', null, h('h2', null, names[k]), h('ul.rows', null, cases.filter(c => c.type === k).map(row)));
  const el = h('article.plain', null, h('header.title', null, h('div.wrap', null, h('h1', { tabindex: -1 }, 'Real cases'), h('p.line', null, 'What happened on other ships, what the maker warned about, and how you would have caught it.'))), faultNav('cases'), h('section.pane.wrap', null, Object.keys(kinds).map(part), h('p.note', null, 'Letters are for certain engine numbers and years. Ask the maker which ones apply to yours. For several of them we know only the title or the summary, and the case says so.')));
  el.go = b => !byId.has(b); return el;
}
function one(c) {
  const next = cases[(cases.indexOf(c) + 1) % cases.length], rest = h('div', { 'aria-live': 'polite' }), j = jobById.get(c.job);
  const tell = ok => { const d = done(); d[c.id] = Math.max(d[c.id] || 0, ok ? 2 : 1); store.set('cases', d); rest.replaceChildren(h('p.' + (ok ? 'yes' : 'no'), null, h('b', null, ok ? 'Right.' : `Not first. Better: ${c.a[0]}`)), h('h2', null, 'What had happened'), h('ol.chain', null, c.chain.map(t => h('li', null, t))), h('h2', null, 'How it was put right'), h('p', null, c.fix), h('h2', null, 'How you avoid it'), h('ul', null, c.avoid.map(t => h('li', null, t))), h('h2', null, 'The early sign'), h('p', null, c.early), j && h('p', null, h('a.big', { href: '#overhaul-' + j.id }, 'Overhaul: ' + j.title)), source(c.src), h('div.row', null, h('a.go', { href: '#cases-' + next.id }, 'Next case'), h('a', { href: '#cases' }, 'All cases'))); announce(ok ? 'Right' : 'Not first'); };
  const opts = h('div.opts', null, shuffle(c.a).map((o, k) => h('button', { type: 'button', onclick: e => { for (const b of opts.children) { b.disabled = true; if (b.lastChild.textContent === c.a[0]) b.classList.add('right'); else if (b === e.currentTarget) b.classList.add('wrong'); } tell(o === c.a[0]); } }, h('b', null, 'ABCD'[k]), h('span', null, o))));
  return h('article.plain', null, h('header.title', null, h('div.wrap', null, h('p.crumb', null, h('a', { href: '#cases' }, 'Real cases'), ' / ' + kinds[c.type]), h('h1', { tabindex: -1 }, c.t), h('p.line', null, c.where))), h('section.pane.wrap', null, h('h2', null, 'What they saw'), h('p.lead', null, c.seen), h('div.exam', null, h('h2', null, c.q), opts, h('div.verdict.long', null, rest))));
}
