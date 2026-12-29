// A small neural network runner in plain JavaScript: no server, no WebAssembly. Turns a 224 x 224 picture into 1280 numbers that describe it.
import { input, layers, weights } from './weights.js';
let net;
function load() {
  if (net) return net; const s = atob(weights), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); const b = u.buffer;
  return net = layers.map(l => {
    if (l[0] === 'a') return l; const [t, from, to, k, stride, co, ci, qo, so, bo, act] = l, q = new Int8Array(b, qo, co * k * k * ci), sc = new Float32Array(b, so, co), bias = new Float32Array(b, bo, co); let w;
    if (t === 'd') { w = new Float32Array(k * k * co); for (let o = 0; o < co; o++) for (let i = 0; i < k * k; i++) w[i * co + o] = q[o * k * k + i] * sc[o]; }
    else { const g = Math.ceil(co / 4), n = k * k * ci; w = new Float32Array(g * 4 * n); for (let o = 0; o < co; o++) for (let i = 0; i < n; i++) w[(o >> 2) * 4 * n + i * 4 + (o & 3)] = q[o * n + i] * sc[o]; } // four outputs side by side
    return { t, from, to, k, stride, co, ci, w, bias, max: act === 3 ? 6 : Infinity, min: act ? 0 : -Infinity };
  });
}
const padOf = (n, k, s) => { const o = Math.ceil(n / s); return [o, Math.max(0, (o - 1) * s + k - n) >> 1]; };
function conv(l, x, n) {
  const { k, stride: s, co, ci, w, bias, max, min } = l, [o, p] = padOf(n, k, s), y = new Float32Array(o * o * co), groups = Math.ceil(co / 4), len = k * k * ci;
  for (let r = 0, at = 0; r < o; r++) for (let c = 0; c < o; c++, at += co) for (let g = 0; g < groups; g++) {
    let a0 = 0, a1 = 0, a2 = 0, a3 = 0; const base = g * 4 * len;
    for (let i = 0; i < k; i++) { const yy = r * s + i - p; if (yy < 0 || yy >= n) continue; for (let j = 0; j < k; j++) { const xx = c * s + j - p; if (xx < 0 || xx >= n) continue; let v = base + (i * k + j) * ci * 4, q = (yy * n + xx) * ci; for (const e = q + ci; q < e; q++, v += 4) { const z = x[q]; if (z === 0) continue; a0 += z * w[v]; a1 += z * w[v + 1]; a2 += z * w[v + 2]; a3 += z * w[v + 3]; } } }
    const b = g * 4, d = at + b; y[d] = Math.min(max, Math.max(min, a0 + bias[b])); if (b + 1 < co) y[d + 1] = Math.min(max, Math.max(min, a1 + bias[b + 1])); if (b + 2 < co) y[d + 2] = Math.min(max, Math.max(min, a2 + bias[b + 2])); if (b + 3 < co) y[d + 3] = Math.min(max, Math.max(min, a3 + bias[b + 3]));
  }
  return [y, o];
}
function depth(l, x, n) {
  const { k, stride: s, co, w, bias, max, min } = l, [o, p] = padOf(n, k, s), y = new Float32Array(o * o * co);
  for (let r = 0, at = 0; r < o; r++) for (let c = 0; c < o; c++, at += co) {
    for (let i = 0; i < k; i++) { const yy = r * s + i - p; if (yy < 0 || yy >= n) continue; for (let j = 0; j < k; j++) { const xx = c * s + j - p; if (xx < 0 || xx >= n) continue; const q = (yy * n + xx) * co, v = (i * k + j) * co; for (let m = 0; m < co; m++) y[at + m] += x[q + m] * w[v + m]; } }
    for (let m = 0; m < co; m++) { const z = y[at + m] + bias[m]; y[at + m] = z < min ? min : z > max ? max : z; }
  }
  return [y, o];
}
/** pixels: 224 x 224 x 4 bytes. rest: awaited now and then so that the page stays alive. */
export async function embed(pixels, rest = () => new Promise(r => setTimeout(r)), onStep) {
  const L = load(), T = new Map(), x = new Float32Array(224 * 224 * 3); for (let i = 0, j = 0; j < x.length; i += 4) { x[j++] = (pixels[i] - 127) / 128; x[j++] = (pixels[i + 1] - 127) / 128; x[j++] = (pixels[i + 2] - 127) / 128; }
  T.set(input, [x, 224]); let last, t = Date.now();
  for (let i = 0; i < L.length; i++) {
    const l = L[i]; if (Array.isArray(l)) { const [a, n] = T.get(l[1]), b = T.get(l[2])[0], y = new Float32Array(a.length); for (let j = 0; j < y.length; j++) y[j] = a[j] + b[j]; T.set(l[3], last = [y, n]); }
    else { T.set(l.to, last = (l.t === 'd' ? depth : conv)(l, ...T.get(l.from))); }
    for (const id of [...T.keys()]) if (!L.slice(i + 1).some(m => Array.isArray(m) ? m[1] === id || m[2] === id : m.from === id) && T.get(id) !== last) T.delete(id);
    if (Date.now() - t > 40) { onStep?.((i + 1) / L.length); await rest(); t = Date.now(); }
  }
  const [y, n] = last, d = y.length / n / n, out = new Float32Array(d); for (let i = 0; i < y.length; i++) out[i % d] += y[i]; let s = 0; for (const v of out) s += v * v; s = Math.sqrt(s) || 1; return out.map(v => v / s);
}
