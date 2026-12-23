// Builds every model and checks names, numbers and watertight solids. Usage: npm run models [name ...]
import fs from 'fs'; import * as K from '../js/three/kit.js';
export async function check(name) {
  const m = (await import(`../js/models/${name}.js`)).default(K), out = [], ids = new Set(); let tri = 0;
  for (const p of m.parts) {
    if (ids.has(p.id)) out.push(`duplicate part ${p.id}`); ids.add(p.id);
    p.anim.traverse(o => {
      if (!o.isMesh) return; const a = o.geometry.attributes.position.array; tri += a.length / 9; if (a.some(Number.isNaN)) out.push(`${p.id}: NaN`);
      let vol = 0; // signed volume must be positive: solids face outward
      const E = new Map(), key = i => [0, 1, 2].map(j => Math.round(a[i + j] * 2e3)).join();
      for (let i = 0; i < a.length; i += 9) {
        vol += (a[i] * (a[i + 4] * a[i + 8] - a[i + 5] * a[i + 7]) - a[i + 1] * (a[i + 3] * a[i + 8] - a[i + 5] * a[i + 6]) + a[i + 2] * (a[i + 3] * a[i + 7] - a[i + 4] * a[i + 6])) / 6;
        const k = [key(i), key(i + 3), key(i + 6)]; if (k[0] === k[1] || k[1] === k[2] || k[0] === k[2]) continue;
        for (let j = 0; j < 3; j++) { const u = k[j], v = k[(j + 1) % 3], f = u < v; const q = f ? u + '|' + v : v + '|' + u; E.set(q, (E.get(q) || 0) + (f ? 1 : -1)); }
      }
      const open = [...E.values()].filter(Boolean).length; if (vol <= 0) out.push(`${p.id}: inside out (${vol.toFixed(3)})`); if (p.clip !== false && open > a.length / 9 * 0.02 + 4) out.push(`${p.id}: ${open} open edges`);
    });
  }
  m.update?.(1, 0.016, { ...(m.state || {}) }, { running: true, time: 1, parts: new Map(m.parts.map(p => [p.id, p])) });
  for (const f of m.flows || []) f.curve.getPointAt(0.5);
  return { name, parts: m.parts.length, tri, out, ids: [...ids], flows: (m.flows || []).map(f => f.id) };
}
export const modelNames = () => fs.readdirSync(new URL('../js/models/', import.meta.url)).filter(f => f !== 'shared.js').map(f => f.slice(0, -3));
if (process.argv[1]?.endsWith('check-models.mjs')) for (const n of process.argv.slice(2).length ? process.argv.slice(2) : modelNames()) { const r = await check(n).catch(e => ({ name: n, out: [e.stack.split('\n').slice(0, 3).join(' ')] })); console.log(n.padEnd(14), r.parts, 'parts', Math.round(r.tri || 0), 'tri', r.out.length ? '\n   ' + r.out.join('\n   ') : 'ok'); }
