// The assistant: photo or question in, part numbers, tightness and overhaul steps out. Works without internet.
import { h, ref, store, table, announce } from '../ui.js'; import { reply, card, uses, useOf, KINDS } from '../chat/engine.js'; import { byId } from '../content/index.js'; import { faultRow } from './module.js'; import { grid, damageById } from '../damage/view.js'; import { canAsk, canSee, ask, look } from '../ask.js';
const key = u => `${u.kind}:${u.n ?? 0}`, pic = u => { const id = u.job ? 'job-' + u.job : KINDS[u.kind].page === 'numbers' ? 'control' : KINDS[u.kind].page; return h('img', { src: globalThis.PICS?.[id] || `img/${id}.webp`, alt: '', width: 80, height: 60, loading: 'lazy' }); };
const ICON = { camera: 'M4 7h3l1.5-2.5h7L17 7h3v12H4zM12 16.5a3.7 3.7 0 1 0 0-7.4 3.7 3.7 0 0 0 0 7.4z', picture: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.5 9.5h.01', send: 'M4 12h15M13 6l6 6-6 6' }, icon = n => { const s = h('span.ic'); s.innerHTML = `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="${ICON[n]}"/></svg>`; return s; };
const START = [['Torque for the big end', 'torque for the big end'], ['Seals for a cylinder head', 'seals for cylinder head'], ['Valve clearance', 'valve clearance'], ['One cylinder is hot', 'high exhaust temperature on one cylinder'], ['Oil mist alarm', 'oil mist alarm'], ['Change an injector', 'how to overhaul the injector'], ['Part number of the plunger', 'part number of plunger']];
const mem = {}, past = []; let log = null, turns = store.get('chat', []), busy = false;
const keep = t => { turns = [...turns, t].slice(-8); store.set('chat', turns); };

function block(b) {
  if (b.k === 'h') return h('h3' + (b.hot ? '.hot' : ''), null, b.t);
  if (b.k === 'p') return h('p', null, b.t);
  if (b.k === 'link') return h('p', null, h('a', { href: b.to }, b.t));
  if (b.k === 'ol' || b.k === 'ul') return h(b.k, null, b.items.map(i => h('li', null, typeof i === 'string' ? i : [h('b', null, i.b.replace(/[.\s]*$/, '. ')), i.t, i.tq && h('strong.tqi', null, i.tq)])));
  if (b.k === 'act') return h('ol.now', null, b.items.map(t => h('li', null, t)));
  if (b.k === 'table') return table(b.head, b.rows, null, b.head[0] === 'Number');
  if (b.k === 'fold') return h('details.tool', { open: b.open }, h('summary', null, b.t), b.blocks.map(block));
  if (b.k === 'chips') return h('div.chips', null, b.items.map(([t, q]) => h('button', { type: 'button', onclick: () => say(q) }, t)));
  if (b.k === 'uses') return choices(uses.filter(u => u.kind === b.kind), u => { bubble(h('p', null, u.name)); keep({ u: key(u) }); show(card(u), u); });
  if (b.k === 'damage') return grid(b.ids.map(i => damageById.get(i)).filter(Boolean));
  if (b.k === 'note') { const f = b.kind === 'Fault' && byId.get(b.to.slice(1).split('-')[0])?.faults.find(x => x[0] === b.t); if (f) return h('div.hit', null, h('small', null, b.mod), faultRow(f, 1)); return h('a.hit', { href: b.to }, h('small', null, `${b.kind} · ${b.mod}`), h('b', null, b.t), h('span', null, b.x.length > 280 ? b.x.slice(0, b.x.lastIndexOf(' ', 270)) + '…' : b.x), b.ref && h('small', null, 'Sheet ' + b.ref)); }
  return null;
}
const choices = (list, pick) => h('ul.guess', null, list.map(u => h('li', null, h('button', { type: 'button', onclick: () => pick(u) }, pic(u), h('span', null, h('b', null, u.name || KINDS[u.kind].name), u.how && h('small', null, u.how))))));
const scroll = el => requestAnimationFrame(() => el.isConnected && el.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }));
function bubble(...kids) { const el = h('div.me', null, kids); log.append(el); return el; }
function answer(...kids) { const el = h('div.ans', null, kids); log.append(el); return el; }
/** Shows blocks. u: the part they are about, remembered for the next question. */
function show(blocks, u, q, quiet) {
  if (u?.job) Object.assign(mem, { job: u.job, use: u, part: null }); const el = answer(blocks.map(block)); if (q) more(el, q); if (!quiet) { scroll(el.previousElementSibling || el); announce('Answer ready'); } return el;
}
function more(el, q) { canAsk().then(y => { if (!y) return; const text = h('div.text', { 'aria-live': 'polite' }), b = h('button', { type: 'button', onclick: async () => { b.disabled = true; el.append(text); const t = await ask(q, past, text); b.disabled = false; if (t) { b.remove(); past.push({ role: 'user', content: q }, { role: 'assistant', content: t }); } } }, 'Ask Claude for more'); el.append(h('div.row', null, b)); }); }
function say(q, quiet) { q = q.trim(); if (!q) return; bubble(h('p', null, q)); if (!quiet) keep({ q }); show(reply(q, mem), null, quiet ? null : q, quiet); }

const words = v => v > 0.75 ? 'very likely' : v > 0.4 ? 'likely' : v > 0.12 ? 'possible' : 'a guess';
async function photo(file) {
  if (!file || busy) return; busy = true; let el;
  try {
    const v = await import('../vision/classify.js'); let canvas; try { canvas = await v.open(file); } catch { bubble(h('p', null, file.name || 'Photo')); show([{ k: 'p', t: 'This file did not open as a picture. Take the photo again, or save it as JPG first.' }]); return; }
    canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', 'Your photo'); const me = bubble(canvas), bar = h('i'); el = answer(h('p', null, 'Looking at it…'), h('div.meter', null, bar)); scroll(me);
    const r = await v.recognise(canvas, s => { bar.style.width = s * 100 + '%'; }); const top = r.list.slice(0, 3), from = ([kind, p, u]) => { const [, n] = (u || ':0').split(':'), k = KINDS[kind], many = k.uses?.length > 1 && !u; return { ...(k.uses ? useOf(kind, +n) : { kind, name: k.name }), many, ...(many ? { name: k.name } : {}), how: u ? 'you showed me this one before' : words(p) }; };
    const out = h('div', { 'aria-live': 'polite' }), done = (u, learn) => { if (learn) { v.teach(key(u), r.vec); keep({ u: key(u) }); } if (u.job) Object.assign(mem, { job: u.job, use: u, part: null }); out.replaceChildren(...card(u).map(block)); if (learn) announce(u.name); };
    const pick = u => { if (!u.many) return done(u, true); out.replaceChildren(h('h3', null, `Which ${KINDS[u.kind].name.toLowerCase()} is it?`), choices(uses.filter(x => x.kind === u.kind), x => done(x, true))); scroll(out); };
    const all = h('select', { id: 'pick-kind', onchange: () => { const u = all.value.includes(':') ? useOf(...all.value.split(':').map((x, i) => i ? +x : x)) : { kind: all.value, name: KINDS[all.value].name }; if (all.value) done(u, true); } }, h('option', { value: '' }, 'Choose the part'), Object.entries(KINDS).map(([k, x]) => x.uses ? x.uses.map(([n], i) => h('option', { value: `${k}:${i}` }, n)) : h('option', { value: k }, x.name)));
    el.replaceChildren(...[r.other > 0.6 && h('p', null, 'I am not sure that this is an engine part. If it is, these are the closest:'), h('h3', null, r.other > 0.6 ? 'Closest parts' : 'It looks like this'), choices(top.map(from), pick), h('label.field', { for: 'pick-kind' }, h('span', null, 'Not in the list?'), h('span.box', null, all)), h('p.note', null, 'Tap the right one, even if it is already open below. I remember your photo on this device and know the part next time. I name the kind of part. I cannot measure it or see a crack.')].filter(Boolean));
    const see = h('div'); el.append(see, out); canSee().then(y => { if (!y) return; const text = h('div.text', { 'aria-live': 'polite' }), b = h('button', { type: 'button', onclick: async () => { b.disabled = true; see.append(text); const kind = KINDS[mem.use?.kind || top[0][0]].name; await look(await new Promise(ok => canvas.toBlob(ok, 'image/jpeg', 0.88)), kind, text); b.disabled = false; b.textContent = 'Look again'; } }, 'Let Claude judge the damage'); see.append(h('div.row', null, b)); });
    const best = from(top[0]); if (top[0][1] > 0.6 && r.other < 0.6) best.many ? pick(best) : done(best); scroll(me);
  } catch { el?.replaceChildren(h('p', null, 'The picture reader did not load. Check that the app is saved for offline use, or type the name of the part.')); } finally { busy = false; }
}

export default function chatPage() {
  const fresh = !log; log ??= h('div.log', { role: 'log', 'aria-label': 'Conversation' });
  const input = h('input', { id: 'chat-q', type: 'text', placeholder: 'Part, torque, alarm…', 'aria-label': 'Your question', autocomplete: 'off', enterkeyhint: 'send' }), file = (id, name, ic, extra) => { const f = h('input.sr', { type: 'file', id, accept: 'image/*', ...extra, onchange: () => { const x = f.files[0]; f.value = ''; photo(x); } }); return h('span.shot', null, f, h('label', { for: id, title: name }, icon(ic), h('span.sr', null, name))); };
  const form = h('form.compose', { onsubmit: e => { e.preventDefault(); const q = input.value; input.value = ''; say(q); } }, file('shoot', 'Take a photo', 'camera', { capture: 'environment' }), file('choose', 'Choose a picture', 'picture'), input, h('button.go', { type: 'submit', 'aria-label': 'Send' }, icon('send')));
  if (fresh) { log.append(h('div.ans', null, h('p', null, 'Take a photo of one part, close enough to fill the picture. I tell you what it is, its part numbers, how tight it goes and how to overhaul it. Or ask in your own words. No internet needed.'), block({ k: 'chips', items: START }))); for (const t of turns) { if (t.q) say(t.q, true); else { const u = t.u.includes(':') && uses.find(x => key(x) === t.u) || { kind: t.u.split(':')[0] }; bubble(h('p', null, 'Photo: ' + (u.name || KINDS[u.kind]?.name))); if (KINDS[u.kind]) show(card(u), u, null, true); } } }
  const wipe = h('button.link', { type: 'button', onclick: async () => { turns = []; store.set('chat', []); past.length = 0; for (const k in mem) delete mem[k]; while (log.children.length > 1) log.lastChild.remove(); } }, 'Clear the talk'), un = h('button.link', { type: 'button', onclick: () => { store.set('taught', []); un.hidden = true; announce('Forgotten'); } }, 'Forget the photos I showed you'); un.hidden = !store.get('taught', []).length;
  const el = h('article.plain.chat', null, h('header.title', null, h('div.wrap', null, h('h1', { tabindex: -1 }, 'Ask'), h('p.line', null, 'Photo or question in, part numbers, tightness and overhaul steps out.'))), h('section.pane.wrap', null, log, form, h('p.note', null, 'Answers come from your manuals and this app. The sheet on board comes first. ', wipe, ' ', un)));
  el.focusField = () => { if (matchMedia('(min-width: 900px)').matches) input.focus({ preventScroll: true }); }; el.go = b => !b; el.photo = photo; return el;
}
