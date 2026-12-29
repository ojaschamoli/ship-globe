// From a photo to a short list of parts, on the phone itself. The picture never leaves the page.
import { embed } from './net.js'; import { classes, scale, bias, head } from './head.js'; import { store } from '../ui.js';
const bytes = s => { const b = atob(s), a = new Int8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; }; let H; const N = 1280, MAX = 80;
/** How likely each class is for one picture description. */
export function odds(v) { H ??= bytes(head); const z = classes.map((_, c) => { let s = 0; for (let i = 0; i < N; i++) s += H[c * N + i] * v[i]; return s * scale[c] + bias[c]; }), m = Math.max(...z), e = z.map(x => Math.exp(x - m)), t = e.reduce((a, b) => a + b); return e.map(x => x / t); }
/** A canvas no larger than `max`, the right way up. */
export async function open(file, max = 900) {
  let img; try { img = await createImageBitmap(file); } catch { const u = URL.createObjectURL(file); img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = u; }).finally(() => URL.revokeObjectURL(u)); }
  const k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * k) || 1; c.height = Math.round(img.height * k) || 1; const g = c.getContext('2d'); g.fillStyle = '#dcdfe4'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height); img.close?.(); return c;
}
function crop(src, part) { const c = document.createElement('canvas'); c.width = c.height = 224; const g = c.getContext('2d', { willReadFrequently: true }), s = Math.min(src.width, src.height) * part; g.imageSmoothingQuality = 'high'; g.drawImage(src, (src.width - s) / 2, (src.height - s) / 2, s, s, 0, 0, 224, 224); return g.getImageData(0, 0, 224, 224).data; }

/* What the user has shown it: a small description of each confirmed photo, kept on this device. */
const pack = v => { const a = new Uint8Array(N); for (let i = 0; i < N; i++) a[i] = Math.max(-127, Math.min(127, Math.round(v[i] * 600))) & 255; let s = ''; for (const x of a) s += String.fromCharCode(x); return btoa(s); };
export const taught = () => store.get('taught', []);
export function teach(use, vec) { const t = taught().filter(x => x.u !== use || near(unit(x.v), vec) < 0.97); t.push({ u: use, v: pack(vec) }); store.set('taught', t.slice(-MAX)); }
export const forget = () => store.set('taught', []);
const unit = s => { const a = bytes(s); let n = 0; for (const x of a) n += x * x; n = Math.sqrt(n) || 1; return Float32Array.from(a, x => x / n); }, near = (a, b) => { let s = 0; for (let i = 0; i < N; i++) s += a[i] * b[i]; return s; };
/** Mixes the trained answer with what the user taught it. p: odds by class. Returns [[kind, chance, use or null]], best first, and the chance that it is no engine part. */
export function rank(p, vec, mine = taught()) {
  const other = p[classes.indexOf('other')], rest = 1 - other || 1, best = new Map(classes.map((c, i) => [c, [p[i] / rest, null]])); best.delete('other'); let known = 0;
  for (const m of mine) { const s = near(unit(m.v), vec), b = Math.max(0, Math.min(1, (s - 0.55) / 0.3)), kind = m.u.split(':')[0], at = best.get(kind); if (!at || !b) continue; const v = at[0] * (1 - b) + b; if (v > at[0]) { best.set(kind, [v, m.u]); known = Math.max(known, b); } }
  return { list: [...best].map(([k, [v, u]]) => [k, v, u]).sort((a, b) => b[1] - a[1]), other: other * (1 - known) };
}
/** canvas: from open(). onStep: 0 to 1. */
export async function recognise(canvas, onStep) {
  const views = [1, 0.75], ps = [], vs = []; for (const [i, k] of views.entries()) { const v = await embed(crop(canvas, k), undefined, s => onStep?.((i + s) / views.length)); vs.push(v); ps.push(odds(v)); }
  const p = ps[0].map((x, i) => (x + ps[1][i]) / 2), vec = vs[0].map((x, i) => x + vs[1][i]); let n = 0; for (const x of vec) n += x * x; n = Math.sqrt(n) || 1; const v = vec.map(x => x / n); return { ...rank(p, v), vec: v };
}
