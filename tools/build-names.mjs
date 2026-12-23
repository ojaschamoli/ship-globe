// Writes js/content/partnames.js: the name and number of every part on every model, so lists and search work before (or without) 3D.
import fs from 'node:fs'; import { fileURLToPath } from 'node:url'; import * as K from '../js/three/kit.js'; import { modelNames } from './check-models.mjs';
export async function names() {
  const out = {};
  for (const m of modelNames().sort()) { const model = (await import(`../js/models/${m}.js`)).default(K), seen = new Map(); model.parts.forEach((p, i) => { const e = seen.get(p.name); if (e) e.ids.push(p.id); else seen.set(p.name, { ids: [p.id], name: p.name, n: i + 1, ...(p.module ? { module: p.module } : {}), ...(p.cap === false ? { loose: 1 } : {}) }); }); out[m] = [...seen.values()]; }
  return '// Made by tools/build-names.mjs from the models. Do not edit by hand.\nexport default ' + JSON.stringify(out).replace(/\],"/g, '],\n"') + ';\n';
}
if (process.argv[1] === fileURLToPath(import.meta.url)) fs.writeFileSync(new URL('../js/content/partnames.js', import.meta.url), await names());
