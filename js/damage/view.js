// Damage pictures as cards. Shared by the picture key and the assistant.
import { h } from '../ui.js'; import { draw } from './draw.js'; import damage, { levels } from '../content/damage.js';
export const damageById = new Map(damage.map(d => [d.id, d]));
export const picture = (id, alt = '') => { const s = h('span.dpic'); s.innerHTML = draw(id, alt); return s; };
export const level = d => h('b.lvl.' + d.level, null, levels[d.level][1]);
export const grid = list => h('ul.dgrid', null, list.map(d => h('li', null, h('a', { href: '#damage-' + d.id }, picture(d.id), h('b', null, d.t), h('small', null, d.look)))));
