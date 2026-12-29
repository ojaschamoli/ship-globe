// Helpers for the strip-down models. Every part carries its item number from the parts list; everything that must be renewed is orange.
import cat from '../content/catalogue.js'; import { byItem as extra } from '../content/tcparts.js';
export function rig(k, sheet) {
  const P = [], { part, mesh, join, at, lathe, ring, cyl, pin, bolt, cap, stud, hex, THREE } = k;
  /** id, item ("116" on this sheet or "A15000-191"), geometry, paint, where it sits, where it goes when pulled off. */
  const add = (id, item, geo, paint, { at: home, out = [0, 0, 0], via, name, n, label, rot, clip } = {}) => {
    if (!item) { const p = part(id, name, [mesh(Array.isArray(geo) ? join(geo) : geo, paint || 'yellow')], { at: home, rot, explode: out, label, clip }); p.item = null; p.n = n ?? 1; p.strip = true; if (via) p.via = new THREE.Vector3(...via); P.push(p); return p; }
    const [s, i] = item.includes('-') ? item.split('-') : [sheet, item], c = s === 'TC' ? extra[i] : cat[s]?.i[i]; if (!c) throw new Error(`no item ${s}-${i}`);
    const p = part(id, name || c[0], [mesh(Array.isArray(geo) ? join(geo) : geo, paint || (c[2] ? 'seal' : 'steel'))], { at: home, rot, explode: out, label, clip }); p.item = `${s}-${i}`; p.n = n ?? c[1]; p.seal = !!c[2]; p.strip = true; if (via) p.via = new THREE.Vector3(...via); P.push(p); return p;
  };
  /** Things that are only there to show where the parts belong. */
  const ghost = (id, name, geo, paint = 'grey', o = {}) => { const p = part(id, name, [mesh(Array.isArray(geo) ? join(geo) : geo, paint, o.over)], { at: o.at, rot: o.rot, explode: [0, 0, 0], clip: o.clip }); p.strip = true; p.base = true; P.push(p); return p; };
  /** O-ring of centre diameter d and cord t, lying flat at height y. */
  const oring = (d, t = 0.06, y = 0, seg = 48) => lathe(Array.from({ length: 10 }, (_, i) => [d / 2 + t / 2 * Math.cos(i * Math.PI / 5), y + t / 2 * Math.sin(i * Math.PI / 5)]), seg);
  const flat = (di, d, t = 0.03, y = 0) => at(ring(di / 2, d / 2, t), [0, y, 0]);
  const nut = (d, h = d * 0.85) => at(lathe([[d / 2, 0], [d * 0.86, 0], [d * 0.86, h], [d / 2, h]], 6), [0, 0, 0]);
  const four = (x, z, g) => [-1, 1].flatMap(a => [-1, 1].map(b => at(g, [a * x, 0, b * z])));
  const two = (x, g) => [-1, 1].map(a => at(g, [a * x, 0, 0]));
  return { P, add, ghost, oring, flat, nut, four, two, done: (o = {}) => ({ parts: P, view: [0.9, 0.5, 1.4], section: { n: [0, 0, -1], through: [0, 0, 0] }, floor: false, ...o, strip: true }) };
}
/** The 3D model of one job: every part of it, each with a place to go when it is taken off. */
export async function jobModel(job, k) { const S = await import('../models/shared.js'), R = rig(k, job.sheet || null), o = job.rig(R, k, S) || {}; return R.done(o); }
