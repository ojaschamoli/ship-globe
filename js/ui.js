// Small DOM and storage helpers. Text always goes in as text, never as markup.
export function h(tag, props, ...kids) {
  const [name, ...cls] = tag.split('.'), el = document.createElement(name || 'div'); if (cls.length) el.className = cls.join(' ');
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else if (k === 'class') el.className += ' ' + v; else if (k === 'style') el.style.cssText = v; else if (k === 'value') el.value = v; else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(9).filter(x => x != null && x !== false)); return el;
}
const KEY = 'h2132', mem = {}; let cache = null;
const load = () => { if (cache) return cache; try { cache = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { cache = mem; } return cache; };
export const store = {
  get: (k, d) => load()[k] ?? d,
  set(k, v) { load()[k] = v; save(); },
  dump: () => load(), merge(o) { Object.assign(load(), o); save(); },
};
function save() { try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch { /* private mode: kept until the page closes */ } }
/** What was typed or chosen in a field, kept by its id so a reload does not lose it. */
export const draft = { get: (id, d) => (store.get('fields', {})[id] ?? d), set(id, v) { const f = store.get('fields', {}); f[id] = v; store.set('fields', f); }, clear(prefix) { const f = store.get('fields', {}); for (const k in f) if (k.startsWith(prefix)) delete f[k]; store.set('fields', f); } };
export const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
export const ref = r => r ? h('span.ref', { title: 'Where this comes from' }, r) : null;
export const num = (v, d = 0) => v.toLocaleString('en-GB', { minimumFractionDigits: d, maximumFractionDigits: d }).replace(/,/g, '\u2009').replace('-', '−');
export const list = (items, cls = '') => h('ul' + (cls ? '.' + cls : ''), null, items.map(t => h('li', null, t)));
/** Table that turns into labelled rows on a phone, unless tight: then it stays a table. rows: arrays of text or nodes. */
export function table(head, rows, caption, tight) {
  return h('div.scroll', null, h(tight ? 'table.tight' : 'table.stack', null, caption && h('caption', null, caption), h('thead', null, h('tr', null, head.map(t => h('th', { scope: 'col' }, t)))), h('tbody', null, rows.map(r => h('tr', null, r.map((c, i) => i ? h('td', { 'data-l': head[i], class: c === '–' ? 'none' : '' }, c) : h('th', { scope: 'row' }, c)))))));
}
let ids = 0; export const uid = p => `${p}-${++ids}`;
/** Labelled number field. */
export function field(id, label, unit, value, on, attrs = {}) {
  const input = h('input', { id, type: 'number', inputmode: 'decimal', step: 'any', value: draft.get(id, value), ...attrs, oninput: () => { draft.set(id, input.value); on?.(); } });
  return Object.assign(h('label.field', { for: id }, h('span', null, label), h('span.box', null, input, unit && h('small', null, unit))), { input, get: () => input.value.trim() === '' ? NaN : +input.value });
}
export function range(id, label, min, max, step, value, fmt, on) {
  const out = h('output', { for: id }, fmt(value)), input = h('input', { id, type: 'range', min, max, step, value, oninput: () => { out.textContent = fmt(+input.value); on(+input.value); } });
  return Object.assign(h('div.range', null, h('label', { for: id }, label), input, out), { input, show(v) { input.value = v; out.textContent = fmt(v); } });
}
export const select = (id, label, options, value, on) => { const s = h('select', { id, onchange: () => { draft.set(id, s.value); on?.(); } }, options.map(([v, t]) => h('option', { value: v }, t))); s.value = draft.get(id, value); return Object.assign(h('label.field', { for: id }, h('span', null, label), h('span.box', null, s)), { get: () => s.value }); };
export const go = hash => { location.hash = hash; };
export const announce = t => { const l = document.getElementById('live'); if (l) l.textContent = t; };
