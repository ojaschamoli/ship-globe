// Modelling kit: small, closed (watertight) solids so that section cuts can be capped.
// Lengths are in decimetres unless a model says otherwise. Cylinders and lathes stand on the Y axis.
import * as THREE from '../../vendor/three/three.module.min.js';
import { mergeGeometries } from '../../vendor/three/addons/BufferGeometryUtils.js';

export { THREE };
const { PI, sin, cos, hypot, max, min, abs } = Math;
export const TAU = PI * 2;

/* Pipe colours follow ISO 14726, the code painted on ship's piping. */
export const FLOW = {
  fuel: 0x8a5a2b, lube: 0xe8b600, ht: 0x1f6fd0, lt: 0x49b3e6, air: 0x9fb4c4, start: 0x8d99a3, gas: 0xe0562f, sea: 0x2f9e5b, spray: 0xf08a24,
};

const PAINT = {
  steel: [0xc3c8cd, 0.95, 0.28], polished: [0xe3e6e9, 1, 0.14], dark: [0x5b6167, 0.8, 0.42], forged: [0x8b9197, 0.85, 0.4],
  iron: [0x787d82, 0.45, 0.62], ductile: [0x656c74, 0.5, 0.55], alu: [0xd3d7da, 0.75, 0.38], brass: [0xc99a3f, 0.95, 0.3],
  bronze: [0xa8703a, 0.9, 0.36], copper: [0xc7683a, 0.95, 0.3], bearing: [0xd6cfc4, 0.7, 0.35], rubber: [0x22262b, 0, 0.85],
  blue: [0x5069a6, 0.1, 0.5], blueDark: [0x3a4f88, 0.1, 0.52], white: [0xf3f4f5, 0.05, 0.42], grey: [0xaab0b6, 0.2, 0.5],
  orange: [0xee7a1a, 0.1, 0.42], red: [0xc8372d, 0.1, 0.45], yellow: [0xe9b51f, 0.1, 0.45], green: [0x3f9a5b, 0.1, 0.5],
  black: [0x2b2f34, 0.2, 0.55], hot: [0x8d5b45, 0.7, 0.45], paper: [0xe9dcc0, 0, 0.9], winding: [0xb5642c, 0.6, 0.45],
  laminate: [0x8f979f, 0.6, 0.55], screen: [0x15323a, 0.1, 0.2], glass: [0xbfe0ea, 0, 0.08], wax: [0xe6c36a, 0, 0.6], seal: [0xff6a13, 0, 0.55],
};
export function mat(key, over = {}) {
  const [color, metalness, roughness] = PAINT[key] || PAINT.steel;
  const m = new THREE.MeshStandardMaterial({ color, metalness, roughness, side: THREE.FrontSide, ...over });
  if (key === 'glass') { m.transparent = true; m.opacity = 0.35; m.depthWrite = false; }
  return m;
}
export const paintColor = key => (PAINT[key] || PAINT.steel)[0];

/* Curve detail: the whole engine is built with fewer facets than the close-up models. */
let Q = 1;
export const detail = q => { Q = q; };
const facets = (n, low = 8) => Q === 1 ? n : Math.max(low, Math.round(n * Q));

/* ---------- geometry ---------- */
function raw(pos, nor) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}
function clean(g) {
  const n = g.index ? g.toNonIndexed() : g;
  for (const a of Object.keys(n.attributes)) if (a !== 'position' && a !== 'normal') n.deleteAttribute(a);
  n.morphAttributes = {}; n.clearGroups();
  return n;
}
/** Move, turn (radians, XYZ) and scale a geometry. */
export function at(g, p = [0, 0, 0], r = [0, 0, 0], s = 1) {
  if (Array.isArray(g)) g = join(g);
  const S = Array.isArray(s) ? s : [s, s, s];
  const m = new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(...S));
  const c = clean(g.clone()); c.applyMatrix4(m);
  if (S[0] * S[1] * S[2] < 0) flip(c);
  return c;
}
function flip(g) {
  for (const k of ['position', 'normal']) {
    const a = g.attributes[k].array;
    for (let i = 0; i < a.length; i += 9) for (let j = 0; j < 3; j++) { const t = a[i + 3 + j]; a[i + 3 + j] = a[i + 6 + j]; a[i + 6 + j] = t; }
  }
}
export const join = (...gs) => mergeGeometries(gs.flat(9).filter(Boolean).map(clean));
/** Copies of g turned about an axis. */
export const around = (n, f, axis = 'y', from = 0, sweep = TAU) => Array.from({ length: n }, (_, i) => {
  const a = from + sweep * i / n, r = axis === 'y' ? [0, a, 0] : axis === 'x' ? [a, 0, 0] : [0, 0, a];
  return at(typeof f === 'function' ? f(i, a) : f, [0, 0, 0], r);
});
/** Copies of g set out along a line. */
export const row = (n, step, g, p0 = [0, 0, 0]) => Array.from({ length: n }, (_, i) => at(g, p0.map((v, k) => v + step[k] * i)));

/** Solid of revolution about Y from a closed [radius, y] outline. Hard edges stay hard. */
export function lathe(pts, seg = 56) {
  seg = facets(seg, 10);
  let area = 0; const n = pts.length;
  for (let i = 0; i < n; i++) { const [a, b] = pts[i], [c, d] = pts[(i + 1) % n]; area += a * d - c * b; }
  const P = area < 0 ? [...pts].reverse() : pts;
  const N = P.map((p, i) => { const q = P[(i + 1) % n], dx = q[0] - p[0], dy = q[1] - p[1], l = hypot(dx, dy) || 1; return [dy / l, -dx / l]; });
  const mix = (a, b) => { if (a[0] * b[0] + a[1] * b[1] < 0.8) return null; const x = a[0] + b[0], y = a[1] + b[1], l = hypot(x, y); return [x / l, y / l]; };
  const pos = [], nor = [];
  for (let i = 0; i < n; i++) {
    const p = P[i], q = P[(i + 1) % n];
    if (p[0] < 1e-6 && q[0] < 1e-6) continue;
    const na = mix(N[(i + n - 1) % n], N[i]) || N[i], nb = mix(N[i], N[(i + 1) % n]) || N[i];
    for (let k = 0; k < seg; k++) {
      const a = TAU * k / seg, b = TAU * (k + 1) / seg;
      const v = (pt, nn, t) => { pos.push(pt[0] * cos(t), pt[1], -pt[0] * sin(t)); nor.push(nn[0] * cos(t), nn[1], -nn[0] * sin(t)); };
      if (q[0] > 1e-6) { v(p, na, a); v(q, nb, b); v(q, nb, a); }
      if (p[0] > 1e-6) { v(p, na, a); v(p, na, b); v(q, nb, b); }
    }
  }
  const g = raw(pos, nor); fixWinding(g); return g;
}
/** Revolve about Y with an outline that may change with angle: fn(t) for t in 0..1. Ends are capped, so spirals are watertight. */
export function revolve(fn, { from = 0, to = TAU, seg = 60 } = {}) {
  seg = facets(seg, 12);
  const S = Array.from({ length: seg + 1 }, (_, i) => fn(i / seg)), n = S[0].length, pos = [], nor = [];
  let area = 0; S[0].forEach((p, i) => { const q = S[0][(i + 1) % n]; area += p[0] * q[1] - q[0] * p[1]; }); const sg = area < 0 ? -1 : 1;
  const V = (p, a) => [p[0] * cos(a), p[1], -p[0] * sin(a)], put = (v, m) => { pos.push(...v); nor.push(...m); };
  const nrm = (P, i) => { const e = j => { const p = P[(j + n) % n], q = P[(j + 1) % n], x = q[0] - p[0], y = q[1] - p[1], l = hypot(x, y) || 1; return [sg * y / l, -sg * x / l]; }; const a = e(i - 1), b = e(i), c = e(i + 1), m = (u, v) => { if (u[0] * v[0] + u[1] * v[1] < .8) return b; const l = hypot(u[0] + v[0], u[1] + v[1]); return [(u[0] + v[0]) / l, (u[1] + v[1]) / l]; }; return [m(a, b), m(b, c)]; };
  for (let k = 0; k < seg; k++) { const a = from + (to - from) * k / seg, b = from + (to - from) * (k + 1) / seg, A = S[k], B = S[k + 1]; for (let i = 0; i < n; i++) { const j = (i + 1) % n, [n0, n1] = nrm(A, i), N = (m, t) => [m[0] * cos(t), m[1], -m[0] * sin(t)]; put(V(A[i], a), N(n0, a)); put(V(B[i], b), N(n0, b)); put(V(B[j], b), N(n1, b)); put(V(A[i], a), N(n0, a)); put(V(B[j], b), N(n1, b)); put(V(A[j], a), N(n1, a)); } }
  if (abs(to - from) < TAU - 1e-3 || S[0].some((p, i) => hypot(p[0] - S[seg][i][0], p[1] - S[seg][i][1]) > 1e-3)) for (const [P, t, d] of [[S[0], from, 1], [S[seg], to, -1]]) {
    const c = P.map(p => new THREE.Vector2(...p)); const nn = [sin(t) * d, 0, cos(t) * d]; for (const f of THREE.ShapeUtils.triangulateShape(sg < 0 ? [...c].reverse() : c, [])) for (const i of f) put(V(sg < 0 ? P[n - 1 - i] : P[i], t), nn);
  }
  const g = raw(pos, nor); fixWinding(g); return g;
}
/** Lathe on the X axis from [x, radius] points. */
export const ax = (pts, seg) => at(lathe(pts.map(([x, r]) => [r, x]), seg), [0, 0, 0], [0, 0, -PI / 2]);
/** Put a Y-axis solid on the X axis at x, facing +X (or -X). */
export const onX = (g, x = 0, back = false) => at(g, [x, 0, 0], [0, 0, back ? PI / 2 : -PI / 2]);
/** Put a Y-axis solid on the Z axis at z. */
export const onZ = (g, z = 0) => at(g, [0, 0, z], [PI / 2, 0, 0]);
function fixWinding(g) { // make triangle winding agree with normals
  const p = g.attributes.position.array, n = g.attributes.normal.array;
  for (let i = 0; i < p.length; i += 9) {
    const ax = p[i + 3] - p[i], ay = p[i + 4] - p[i + 1], az = p[i + 5] - p[i + 2], bx = p[i + 6] - p[i], by = p[i + 7] - p[i + 1], bz = p[i + 8] - p[i + 2];
    const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx;
    const d = cx * (n[i] + n[i + 3] + n[i + 6]) + cy * (n[i + 1] + n[i + 4] + n[i + 7]) + cz * (n[i + 2] + n[i + 5] + n[i + 8]);
    if (d < 0) for (const a of [p, n]) for (let j = 0; j < 3; j++) { const t = a[i + 3 + j]; a[i + 3 + j] = a[i + 6 + j]; a[i + 6 + j] = t; }
  }
}
export const cyl = (r, h, seg = 40, r2 = r) => lathe([[0, -h / 2], [r, -h / 2], [r2, h / 2], [0, h / 2]], seg);
/** Cylinder with small chamfers, reads as machined. */
export const pin = (r, h, seg = 40, c = min(r, h) * 0.12) => lathe([[0, -h / 2], [r - c, -h / 2], [r, -h / 2 + c], [r, h / 2 - c], [r - c, h / 2], [0, h / 2]], seg);
export const ring = (ri, ro, h, seg = 56, c = min(ro - ri, h) * 0.1) => lathe([[ri, -h / 2], [ro - c, -h / 2], [ro, -h / 2 + c], [ro, h / 2 - c], [ro - c, h / 2], [ri, h / 2]], seg);
export const ball = (r, seg = 24) => clean(new THREE.SphereGeometry(r, seg, Math.ceil(seg * 0.7)));
export const box = (w, h, d) => clean(new THREE.BoxGeometry(w, h, d));

export function shape(pts, holes = []) {
  if (THREE.ShapeUtils.area(pts.map(p => new THREE.Vector2(...p))) < 0) pts = [...pts].reverse();
  const s = new THREE.Shape(pts.map(p => new THREE.Vector2(...p)));
  for (const h of holes) {
    const p = new THREE.Path();
    if (h.r) p.absarc(h.x || 0, h.y || 0, h.r, 0, TAU, true); else p.setFromPoints(h.map(q => new THREE.Vector2(...q)));
    s.holes.push(p);
  }
  return s;
}
export function circleShape(r, holes = [], seg) { const s = new THREE.Shape(); s.absarc(0, 0, r, 0, TAU, false); for (const h of holes) { const p = new THREE.Path(); p.absarc(h.x || 0, h.y || 0, h.r, 0, TAU, true); s.holes.push(p); } return s; }
export function rrect(w, h, r, holes = []) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2; r = min(r, w / 2 - 1e-3, h / 2 - 1e-3);
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -PI / 2, 0); s.lineTo(x + w, y + h - r); s.absarc(x + w - r, y + h - r, r, 0, PI / 2);
  s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, PI / 2, PI); s.lineTo(x, y + r); s.absarc(x + r, y + r, r, PI, PI * 1.5);
  for (const q of holes) { const p = new THREE.Path(); p.absarc(q.x || 0, q.y || 0, q.r, 0, TAU, true); s.holes.push(p); }
  return s;
}
/** Extrude a shape along Z, centred. */
export function slab(s, d, bevel = 0, seg = 20) {
  seg = facets(seg, 5); if (Q < 0.7) bevel = 0;
  const g = new THREE.ExtrudeGeometry(s, { depth: d - 2 * bevel, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: seg });
  g.translate(0, 0, -(d - 2 * bevel) / 2); return clean(g);
}
export const rbox = (w, h, d, r = 0.06, bevel = min(0.04, r * 0.5, d * 0.2)) => slab(rrect(w, h, r), d, bevel, 8);

/** Pipe along points. Corners are rounded by `bend`; `ri` makes it hollow. Always capped. */
export function pipe(pts, r, { ri = 0, bend = r * 2.2, seg = 18, smooth = false, steps } = {}) {
  seg = facets(seg, 5); if (steps) steps = facets(steps);
  const curve = smooth ? new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))) : bentPath(pts, bend);
  const n = steps || max(8, Math.ceil(smooth ? pts.length * 8 : pts.length * 9));
  return sweep(curve, n, r, ri, seg);
}
export function bentPath(pts, bend) {
  const V = pts.map(p => new THREE.Vector3(...p)), path = new THREE.CurvePath(); let prev = V[0];
  for (let i = 1; i < V.length - 1; i++) {
    const a = V[i].clone().sub(V[i - 1]), b = V[i + 1].clone().sub(V[i]), l = min(bend, a.length() * 0.48, b.length() * 0.48);
    const s = V[i].clone().sub(a.normalize().multiplyScalar(l)), e = V[i].clone().add(b.normalize().multiplyScalar(l));
    if (s.distanceTo(prev) > 1e-4) path.add(new THREE.LineCurve3(prev, s));
    path.add(new THREE.QuadraticBezierCurve3(s, V[i], e)); prev = e;
  }
  path.add(new THREE.LineCurve3(prev, V[V.length - 1]));
  return path;
}
function sweep(curve, n, r, ri, seg) {
  const rad0 = typeof r === 'function' ? r : () => r;
  // sample each sub-curve so that corners are kept round
  let P = [];
  if (curve.curves) { curve.curves.forEach((c, i) => { const m = c.isLineCurve3 ? 1 : 7; for (let k = i ? 1 : 0; k <= m; k++) P.push(c.getPoint(k / m)); }); }
  else for (let i = 0; i <= n; i++) P.push(curve.getPoint(i / n));
  P = P.filter((p, i) => !i || p.distanceTo(P[i - 1]) > 1e-5);
  const T = P.map((p, i) => P[min(i + 1, P.length - 1)].clone().sub(P[max(i - 1, 0)]).normalize());
  let N = new THREE.Vector3(0, 1, 0); if (abs(T[0].dot(N)) > 0.9) N.set(1, 0, 0);
  N.sub(T[0].clone().multiplyScalar(N.dot(T[0]))).normalize();
  const F = P.map((p, i) => { if (i) { N = N.clone().sub(T[i].clone().multiplyScalar(N.dot(T[i]))).normalize(); } return [N, T[i].clone().cross(N)]; });
  const pos = [], nor = [];
  const pt = (i, k, rad) => { const a = TAU * k / seg, d = F[i][0].clone().multiplyScalar(cos(a)).add(F[i][1].clone().multiplyScalar(sin(a))); return [P[i].clone().add(d.clone().multiplyScalar(rad)), d]; };
  const tri = (a, b, c, na, nb, nc) => { for (const v of [a, b, c]) pos.push(v.x, v.y, v.z); for (const v of [na, nb, nc]) nor.push(v.x, v.y, v.z); };
  for (const [rad, sgn] of ri ? [[r, 1], [ri, -1]] : [[r, 1]])
    for (let i = 0; i < P.length - 1; i++) for (let k = 0; k < seg; k++) {
      const [a, na] = pt(i, k, rad), [b, nb] = pt(i, k + 1, rad), [c, nc] = pt(i + 1, k + 1, rad), [d, nd] = pt(i + 1, k, rad), s = v => v.clone().multiplyScalar(sgn);
      tri(a, b, c, s(na), s(nb), s(nc)); tri(a, c, d, s(na), s(nc), s(nd));
    }
  for (const [i, sgn] of [[0, -1], [P.length - 1, 1]]) for (let k = 0; k < seg; k++) {
    const q = T[i].clone().multiplyScalar(sgn), a = pt(i, k, r)[0], b = pt(i, k + 1, r)[0];
    if (!ri) tri(P[i], a, b, q, q, q); else { const c = pt(i, k, ri)[0], d = pt(i, k + 1, ri)[0]; tri(c, a, b, q, q, q); tri(c, b, d, q, q, q); }
  }
  const g = raw(pos, nor); fixWinding(g); return g;
}
export function spring(r, wire, turns, h, seg = 10) {
  const n = Math.ceil(turns * 22), pts = [];
  for (let i = 0; i <= n; i++) { const t = i / n, a = t * turns * TAU, e = min(1, min(t, 1 - t) * turns); const y = -h / 2 + wire + (h - 2 * wire) * (t < .5 ? t - (1 - e) * 0 : t); pts.push([r * cos(a), y, r * sin(a)]); }
  return pipe(pts, wire, { smooth: true, steps: n, seg });
}
/** Spur gear on Z, or helical when `twist` is set. */
export function gear(r, w, teeth, bore = r * 0.3, { web = 0, holes = 0 } = {}) {
  const m = r / teeth * 2, ra = r + m * 0.95, rf = r - m * 1.15, s = new THREE.Shape(), step = TAU / teeth;
  for (let i = 0; i < teeth; i++) {
    const a = i * step, P = [[rf, -0.5], [rf, -0.29], [r, -0.235], [ra, -0.12], [ra, 0.12], [r, 0.235], [rf, 0.29]];
    P.forEach(([q, f], j) => { const x = q * cos(a + f * step), y = q * sin(a + f * step); i || j ? s.lineTo(x, y) : s.moveTo(x, y); });
  }
  const H = web ? rf - m * 1.4 : bore;
  const p = new THREE.Path(); p.absarc(0, 0, H, 0, TAU, true); s.holes.push(p);
  const parts = [slab(s, w, 0, 28)];
  if (web) {
    const hs = [{ r: bore }]; for (let i = 0; i < holes; i++) hs.push({ x: (H + bore) * 0.54 * cos(i * TAU / holes), y: (H + bore) * 0.54 * sin(i * TAU / holes), r: (H - bore) * 0.2 });
    parts.push(slab(circleShape(H + 0.002, hs), web, 0, 32), at(ring(bore, bore * 1.45, w), [0, 0, 0], [PI / 2, 0, 0]));
  }
  return join(parts);
}
export const hex = (af, h) => { const g = new THREE.CylinderGeometry(af / 1.732, af / 1.732, h, 6); return clean(g.toNonIndexed ? flat(g) : g); };
function flat(g) { const n = g.toNonIndexed(); n.computeVertexNormals(); return n; }
/** Hex bolt: head up, shank down, seat at y = 0. */
export const bolt = (d, l) => join(at(hex(d * 1.65, d * 0.65), [0, d * 0.33, 0]), at(cyl(d / 2, l, 14), [0, -l / 2, 0]));
export const cap = (d, l) => join(at(lathe([[d * .3, 0], [d * .78, 0], [d * .78, d * .85], [d * .7, d * .95], [d * .42, d * .95], [d * .42, d * .5], [0, d * .5], [0, .001], [d * .3, .001]], 18), [0, 0, 0]), at(cyl(d / 2, l, 14), [0, -l / 2, 0]));
/** Stud with nut, seat at y = 0. */
export const stud = (d, l, over = d * 0.55) => join(at(hex(d * 1.6, d * 0.85), [0, d * 0.43, 0]), at(pin(d / 2, l + d * 0.85 + over, 16), [0, (d * 0.85 + over - l) / 2, 0]));
export const boltCircle = (n, R, g, y = 0, from = 0) => around(n, at(g, [R, y, 0]), 'y', from);

/** Radial compressor or pump wheel on Y: hub plus backswept blades. */
export function impeller({ r = 1, h = 0.6, rh = 0.22, eye = 0.62, blades = 9, splitter = true, sweep: sw = 0.9, t = 0.022, disc = 0.05 }) {
  const N = 14, prof = u => [rh + (r - rh) * u ** 2.6, h * (1 - u) ** 1.7]; // hub line
  const shroud = u => [eye + (r - eye) * u ** 2.2, h * (0.13 + 0.87 * (1 - u) ** 1.6)];
  const pts = []; for (let i = 0; i <= N; i++) pts.push(prof(i / N));
  const hub = lathe([[0, -disc], [r, -disc], ...[...pts].reverse(), [rh, h * 1.12], [0, h * 1.12]].map(([a, b]) => [a, b]), 64);
  const blade = (u0) => {
    const pos = [], nor = [], th = (u, v) => sw * u ** 1.3 + 0.55 * (1 - u) ** 3 * v;
    const P = (u, v, s) => { const [r0, y0] = prof(u), [r1, y1] = shroud(u), rr = r0 + (r1 - r0) * v, y = y0 + (y1 - y0) * v - 0.002, a = th(u, v) + s * t * (1 - v * 0.55) / max(rr, 0.12) / 2; return new THREE.Vector3(rr * cos(a), y, rr * sin(a)); };
    const q = (a, b, c, d) => { const n = b.clone().sub(a).cross(d.clone().sub(a)).normalize(); for (const v of [a, b, c, a, c, d]) { pos.push(v.x, v.y, v.z); nor.push(n.x, n.y, n.z); } };
    const M = 12; for (let i = 0; i < M; i++) { const a = u0 + (1 - u0) * i / M, b = u0 + (1 - u0) * (i + 1) / M; q(P(a, 0, 1), P(b, 0, 1), P(b, 1, 1), P(a, 1, 1)); q(P(a, 0, -1), P(a, 1, -1), P(b, 1, -1), P(b, 0, -1)); q(P(a, 1, 1), P(b, 1, 1), P(b, 1, -1), P(a, 1, -1)); q(P(a, 0, 1), P(a, 0, -1), P(b, 0, -1), P(b, 0, 1)); }
    q(P(u0, 0, -1), P(u0, 0, 1), P(u0, 1, 1), P(u0, 1, -1)); q(P(1, 0, 1), P(1, 0, -1), P(1, 1, -1), P(1, 1, 1));
    return raw(pos, nor);
  };
  const full = around(blades, blade(0)), split = splitter ? around(blades, blade(0.42), 'y', TAU / blades / 2) : [];
  return join(hub, full, split);
}
/** Ring of simple curved vanes between two radii, on Y. */
export function vanes({ n = 18, r0 = 1, r1 = 1.3, h = 0.1, t = 0.03, lean = 0.6, y = 0 }) {
  const one = () => { const s = new THREE.Shape(), K = 6, up = [], lo = []; for (let i = 0; i <= K; i++) { const u = i / K, r = r0 + (r1 - r0) * u, a = lean * u * (1 - 0.3 * u), w = t * (sin(PI * min(1, u * 0.9 + 0.12)) * 0.8 + 0.2) / r / 2; up.push([r * cos(a + w), r * sin(a + w)]); lo.push([r * cos(a - w), r * sin(a - w)]); } [...lo, ...up.reverse()].forEach((p, i) => i ? s.lineTo(...p) : s.moveTo(...p)); return at(slab(s, h, 0, 4), [0, y, 0], [-PI / 2, 0, 0]); };
  return join(around(n, one()));
}

/* ---------- parts ---------- */
export const mesh = (g, m, over) => { const o = new THREE.Mesh(Array.isArray(g) ? join(g) : g, typeof m === 'string' ? mat(m, over) : m); o.castShadow = o.receiveShadow = true; return o; };
/**
 * A named, selectable part.
 * at: rest position; explode: offset when pulled apart; clip:false keeps it whole in a section;
 * the inner group `anim` is free for animation.
 */
export function part(id, name, meshes, { at: p = [0, 0, 0], rot, explode = [0, 0, 0], clip = true, cap, label, color } = {}) {
  const g = new THREE.Group(), anim = new THREE.Group(); g.add(anim); anim.add(...[meshes].flat());
  g.position.set(...p); if (rot) g.rotation.set(...rot);
  const o = { id, name, group: g, anim, home: g.position.clone(), explode: new THREE.Vector3(...explode), clip, label };
  const first = [meshes].flat()[0].material; o.cap = cap ?? first.color.getHex(); if (cap === false) o.label = false; o.color = color;
  return o;
}
export const flow = (id, kind, pts, { n = 10, speed = 0.25, size = 0.09, bend = 0.25, smooth = false } = {}) => ({ id, color: FLOW[kind] ?? kind, curve: smooth ? new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))) : bentPath(pts, bend), n, speed, size });
