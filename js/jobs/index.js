// All overhaul jobs, in the order an engineer meets them. The 3D of each is built only when it is opened.
import unit from './unit.js'; import head from './head.js'; import valves from './valves.js'; import rockers from './rockers.js'; import piston from './piston.js'; import liner from './liner.js';
import injector from './injector.js'; import pump from './pump.js'; import fofilter from './fofilter.js';
import bigend from './bigend.js'; import mains from './mains.js'; import crank from './crank.js';
import cam from './cam.js'; import gears from './gears.js';
import lopump from './lopump.js'; import prelub from './prelub.js'; import lofilter from './lofilter.js'; import centri from './centri.js'; import locooler from './locooler.js';
import cwpump from './cwpump.js'; import thermo from './thermo.js';
import turbo from './turbo.js'; import aircooler from './aircooler.js';
import govlink from './govlink.js'; import startair from './startair.js'; import covers from './covers.js';
import parts from '../content/jobparts.js'; import catalogue from '../content/catalogue.js'; import { byItem } from '../content/tcparts.js';

export const jobs = [unit, head, valves, rockers, piston, liner, injector, pump, fofilter, bigend, mains, crank, cam, gears, lopump, prelub, lofilter, centri, locooler, cwpump, thermo, turbo, aircooler, govlink, startair, covers];
export const jobById = new Map(jobs.map(j => [j.id, j]));
export const groupsOf = () => { const g = new Map(); for (const j of jobs) g.set(j.group, [...(g.get(j.group) || []), j]); return [...g]; };
export { parts };
/** Look up a catalogue number such as A15000-191 or TC-77005: [name, quantity, seal]. */
export const item = no => { const [s, i] = no.split('-'); return s === 'TC' ? byItem[i] : catalogue[s]?.i[i]; };
export const per = no => catalogue[no.split('-')[0]]?.per === 'cylinder' ? 'per cylinder' : 'per engine';
/** Every catalogue number a loose part stands for. */
export const itemsOf = p => [p.item, ...(p.also || [])].filter(Boolean);
/** Seals of a job: [{no, name, n, per}] */
export const seals = id => parts[id].filter(p => p.seal).flatMap(p => itemsOf(p).map(no => { const c = item(no); return { no, name: c?.[0] || p.name, n: c?.[1] ?? p.n, per: per(no), part: p.id }; })).filter((x, i, a) => a.findIndex(y => y.no === x.no) === i);
/** Everything on the sheets this job uses that is not already a loose part of it. */
export const rest = id => { const used = new Set(parts[id].flatMap(itemsOf)), sheets = [...new Set([...used].map(n => n.split('-')[0]))].filter(s => s !== 'TC'); return sheets.map(s => [s, Object.entries(catalogue[s].i).filter(([i]) => !used.has(`${s}-${i}`)).map(([i, c]) => ({ no: `${s}-${i}`, name: c[0], n: c[1], seal: c[2] }))]).filter(x => x[1].length); };
