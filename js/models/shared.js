// Running-gear shapes shared by several models. Decimetres. Crank on X (generator end +X), cylinders up Y, camshaft side +Z.
// From the manual: bore 210, stroke 320, main journal 220, crank pin 190, piston pin 100, cylinder pitch 330 mm. Con-rod length is an estimate.
import * as k from '../three/kit.js';
const { at, join, lathe, cyl, pin, ring, box, slab, shape, circleShape, rbox, onX, onZ, ax, bolt, stud, around, boltCircle, gear, THREE } = k, { PI, sin, cos, sqrt, asin } = Math;
export const D = { bore: 1.05, r: 1.6, L: 6.4, pitch: 3.3, jr: 1.1, pr: 0.95 };
export const FIRING = [1, 4, 2, 6, 3, 5];
/** Crank angle (deg, in a 720 cycle) at which each cylinder reaches firing TDC. Cylinder 1 at 0. */
export const FIRE = { 1: 0, 4: 120, 2: 240, 6: 360, 3: 480, 5: 600 };
export const rad = d => d * PI / 180;
/** Piston-pin height above the crank centre for a crank angle after TDC. */
export const pinY = a => D.r * cos(a) + sqrt(D.L ** 2 - (D.r * sin(a)) ** 2);
export const rodTilt = a => asin(D.r * sin(a) / D.L);

export const web = () => { const s = new THREE.Shape(); s.absellipse(0, 0, 1.32, 1.35, PI * 1.08, PI * 1.92, false); s.lineTo(1.22, 1.5); s.absarc(0, 1.6, 1.2, 0.08, PI - 0.08, false); s.closePath(); return at(slab(s, 0.52, 0.05, 20), [0, 0, 0], [0, PI / 2, 0]); };
export const throwGeo = () => { const w = web(); return join(at(w, [-0.92, 0, 0]), at(w, [0.92, 0, 0]), onX(at(cyl(D.pr, 1.36, 40), [0, 0, 0]), 0).translate(0, D.r, 0)); };
export const counterweight = () => { const s = new THREE.Shape(); s.absarc(0, 0, 2.28, PI * 1.16, PI * 1.84, false); s.lineTo(1.3, -0.55); s.lineTo(1.0, -0.95); s.lineTo(-1.0, -0.95); s.lineTo(-1.3, -0.55); s.closePath(); const g = at(slab(s, 0.56, 0.05, 24), [0, 0, 0], [0, PI / 2, 0]); return join(g, ...[-0.55, 0.55].map(z => at(stud(0.3, 0.2), [0, -2.12, z], [PI, 0, 0]))); };
/** Whole crankshaft for n cylinders; offs = throw angle of each cylinder in degrees, x0 = first cylinder. */
export function crankshaft(offs, { x0 = 0, front = 1.5, back = 1.7 } = {}) {
  const t = throwGeo(), g = []; offs.forEach((o, i) => g.push(at(t, [x0 + i * D.pitch, 0, 0], [rad(o), 0, 0])));
  for (let i = 0; i <= offs.length; i++) g.push(onX(cyl(D.jr, 0.98, 40), x0 + (i - 0.5) * D.pitch));
  g.push(onX(cyl(0.95, front, 40), x0 - 0.5 * D.pitch - 0.45 - front / 2), onX(cyl(1.0, back, 40), x0 + (offs.length - 0.5) * D.pitch + 0.45 + back / 2), onX(cyl(1.65, 0.3, 48), x0 + (offs.length - 0.5) * D.pitch + 0.45 + back)); return join(g);
}
export const counterweights = (offs, x0 = 0) => { const c = counterweight(); return join(offs.flatMap((o, i) => [-0.92, 0.92].map(d => at(c, [x0 + i * D.pitch + d, 0, 0], [rad(o), 0, 0])))); };

/* piston: pin centre at the origin, crown top at 1.5 */
export const crown = () => lathe([[0, 1.34], [0.28, 1.3], [0.62, 1.22], [0.8, 1.27], [0.88, 1.5], [1.0, 1.5], [1.04, 1.46], [1.04, 1.3], [0.965, 1.3], [0.965, 1.236], [1.04, 1.236], [1.04, 1.12], [0.965, 1.12], [0.965, 1.066], [1.04, 1.066], [1.04, 0.95], [0.965, 0.95], [0.965, 0.888], [1.04, 0.888], [1.04, 0.74], [0.86, 0.74], [0.86, 1.14], [0.8, 1.2], [0.72, 1.12], [0.6, 1.06], [0.6, 0.74], [0.46, 0.74], [0.46, 1.02], [0.3, 1.12], [0, 1.16]], 56);
export const skirt = () => join(lathe([[1.043, 0.735], [0.62, 0.735], [0.62, 0.62], [0.92, 0.6], [0.92, -1.0], [1.043, -1.0]], 56), ...[-1, 1].map(s => at(slab(shape([[-0.62, 0.7], [-0.5, -0.35], [-0.28, -0.6], [0.28, -0.6], [0.5, -0.35], [0.62, 0.7]], [{ r: 0.505 }]), 0.42, 0, 24), [s * 0.71, 0, 0], [0, PI / 2, 0])));
export const pistonRing = (y, h, ri = 0.955) => { const s = new THREE.Shape(), g = 0.03; s.absarc(0, 0, 1.049, g, 2 * PI - g, false); s.absarc(0, 0, ri, 2 * PI - g, g, true); s.closePath(); return at(slab(s, h * 0.92, 0, 56), [0, y, 0], [-PI / 2, 0, 0]); };
export const pistonPin = () => onX(lathe([[0.22, -0.88], [0.5, -0.88], [0.5, 0.88], [0.22, 0.88]], 40), 0);
/* connecting rod: small end at the origin, big end at -L */
const eye = (ri, ro, w, s = 48) => onX(ring(ri, ro, w, s), 0);
export const rodShaft = () => { const L = D.L, s = shape([[-0.42, -0.45], [-0.36, -2.4], [-0.46, -4.05], [-0.98, -4.55], [-1.24, -4.62], [-1.24, -4.86], [1.24, -4.86], [1.24, -4.62], [0.98, -4.55], [0.46, -4.05], [0.36, -2.4], [0.42, -0.45]]); return join(eye(0.575, 0.86, 0.92), at(slab(s, 0.62, 0.05), [0, 0, 0], [0, PI / 2, 0])); };
export const bigEnd = up => { const L = D.L, s = new THREE.Shape(), y = up ? -4.93 + L : -1.55, R = 1.0; if (up) { s.moveTo(-1.5, 0); s.lineTo(-1.5, y - 0.5); s.lineTo(-1.24, y); s.lineTo(1.24, y); s.lineTo(1.5, y - 0.5); s.lineTo(1.5, 0); s.lineTo(R, 0); s.absarc(0, 0, R, 0, PI, false); } else { s.moveTo(-1.5, 0); s.lineTo(-R, 0); s.absarc(0, 0, R, PI, 2 * PI, false); s.lineTo(1.5, 0); s.lineTo(1.5, -0.62); s.lineTo(0.95, y); s.lineTo(-0.95, y); s.lineTo(-1.5, -0.62); } s.closePath(); return at(slab(s, 1.2, 0.04, 28), [0, -L, 0], [0, PI / 2, 0]); };
export const bigEndShell = up => at(slab(halfRing(0.952, 1.0, up), 1.16, 0, 32), [0, -D.L, 0], [0, PI / 2, 0]);
export const halfRing = (ri, ro, up) => { const s = new THREE.Shape(); if (up) { s.absarc(0, 0, ro, 0, PI, false); s.absarc(0, 0, ri, PI, 0, true); } else { s.absarc(0, 0, ro, PI, 2 * PI, false); s.absarc(0, 0, ri, 2 * PI, PI, true); } s.closePath(); return s; };
export const rodStuds = () => join(...[-1, 1].flatMap(x => [-1, 1].map(z => at(stud(0.2, 0.75), [x * 0.36, -4.62, z * 1.06]))));
export const bigEndStuds = () => join([-1, 1].map(z => at(stud(0.3, 1.9), [0, -D.L - 0.72, z * 1.22], [PI, 0, 0])));
export const rodLite = () => join(rodShaft(), bigEnd(true), bigEnd(false));
export const pistonLite = () => join(crown(), skirt());

/* liner: top face at y = 0, hanging down */
export const liner = () => lathe([[1.05, -0.62], [1.05, -5.6], [1.16, -5.7], [1.3, -5.7], [1.3, -2.7], [1.4, -2.6], [1.4, -2.3], [1.34, -2.2], [1.34, -0.6], [1.52, -0.5], [1.52, -0.02], [1.35, 0], [1.13, 0], [1.13, -0.62]], 64);
export const flameRing = () => lathe([[1.043, -0.02], [1.128, -0.02], [1.128, -0.61], [1.043, -0.61]], 64);
/* valve: seat face near y = 0, stem up */
export const valve = (R = 0.36, h = 3.2) => lathe([[0, -0.05], [R - 0.03, -0.05], [R, -0.02], [R, 0.02], [R - 0.07, 0.06], [0.16, 0.2], [0.09, 0.42], [0.08, 0.6], [0.08, h - 0.16], [0.065, h - 0.14], [0.065, h - 0.1], [0.08, h - 0.08], [0.08, h], [0, h]], 32);
/* cam outline: base circle b, lift l over an arc, on X axis */
export function camGeo(b, lift, half, w, bore = 0.5, flat = 0.25) { const o = [], n = 120; for (let i = 0; i < n; i++) { let a = i / n * 360; if (a > 180) a -= 360; const q = camLift(a, half, flat) * lift + b, t = rad(a); o.push([q * sin(t), q * cos(t)]); } const s = shape(o); const p = new THREE.Path(); p.absarc(0, 0, bore, 0, 2 * PI, true); s.holes.push(p); return at(slab(s, w, 0), [0, 0, 0], [0, PI / 2, 0]); }
export const camLift = (a, half, flat = 0.25) => { const u = Math.abs(a) / half; if (u >= 1) return 0; if (u < flat) return 1; const v = (u - flat) / (1 - flat); return 0.5 + 0.5 * cos(PI * v); };
export const wrap = (a, m = 720) => ((a % m) + m) % m;
/* Valve timing used to animate the models. Illustrative (Miller-type early inlet closing), not maker's data. Degrees after firing TDC. */
export const TIMING = { exOpen: 130, exClose: 400, inOpen: 325, inClose: 545, inj: -11, injEnd: 18 };
const bump = (a, o, c) => { const m = (o + c) / 2; return camLift(wrap(a - m + 360) - 360, (c - o) / 2, 0.2); };
export const valveLift = (a, which) => which === 'in' ? bump(wrap(a), TIMING.inOpen, TIMING.inClose) : bump(wrap(a), TIMING.exOpen, TIMING.exClose);
export const flywheel = () => join(onX(lathe([[0.5, -0.2], [2.2, -0.2], [2.6, -0.42], [3.9, -0.42], [3.9, 0.42], [2.6, 0.42], [2.2, 0.2], [0.5, 0.2]], 72), 0), at(gear(4.15, 0.36, 130, 3.88), [0.1, 0, 0], [0, PI / 2, 0]));

/* cylinder head: underside at y = 0, top deck at 2.3. Inlet pair at x = -0.48, exhaust pair at x = +0.48, exhaust side -Z. */
export const VX = 0.48, VZ = 0.47, HD = { w: 3.2, z0: -2.55, z1: 2.75 };
const plate = (y0, y1, holes, w = HD.w, z0 = HD.z0, z1 = HD.z1, r = 0.25) => at(slab(rrectAt(w, z1 - z0, r, -(z0 + z1) / 2, holes), y1 - y0, 0, 20), [0, (y0 + y1) / 2, 0], [-PI / 2, 0, 0]);
function rrectAt(w, h, r, cy, holes) { const s = k.rrect(w, h, r), t = new THREE.Shape(s.getPoints(6).map(p => new THREE.Vector2(p.x, p.y + cy))); for (const q of holes) { const p = new THREE.Path(); if (q.w) { const g = k.rrect(q.w, q.h, q.r || 0.2).getPoints(6).reverse(); p.setFromPoints(g.map(v => new THREE.Vector2(v.x + (q.x || 0), v.y + (q.y || 0)))); } else p.absarc(q.x || 0, q.y || 0, q.r, 0, 2 * PI, true); t.holes.push(p); } return t; }
export const plateAt = plate;
const four = r => [-1, 1].flatMap(x => [-1, 1].map(z => ({ x: x * VX, y: z * VZ, r })));
export const STUDS = [[-1.3, -1.32], [1.3, -1.32], [-1.3, 1.32], [1.3, 1.32]];
const studHoles = STUDS.map(([x, z]) => ({ x, y: -z, r: 0.22 }));
export const headCasting = () => join(plate(0, 0.42, [...four(0.4), { r: 0.33 }, ...studHoles, { x: -0.62, y: 2.12, r: 0.33 }]), plate(1.95, 2.3, [...four(0.15), { r: 0.36 }, ...studHoles, { x: -0.5, y: -2.42, r: 0.17 }, { x: 0.5, y: -2.42, r: 0.17 }]), plate(0.42, 1.95, [{ w: 2.8, h: 4.9, y: -0.1, r: 0.2 }]),
  at(k.pipe([[-VX, 1.12, 0.92], [-VX, 1.12, -1.7], [-0.62, 1.05, -2.12], [-0.62, 0.38, -2.12]], 0.4, { ri: 0.33, bend: 0.4, seg: 22 })), at(k.pipe([[VX, 1.12, 0.92], [VX, 1.12, -2.9]], 0.4, { ri: 0.33, seg: 22 })), ...[-1, 1].flatMap(x => [-1, 1].map(z => at(ring(0.33, 0.42, 0.42), [x * VX, 0.62, z * VZ]))), ...[-1, 1].map(x => at(cyl(0.4, 0.06), [x * VX, 1.12, 0.93], [PI / 2, 0, 0])), at(ring(0.33, 0.62, 0.14), [VX, 1.12, -2.9], [PI / 2, 0, 0]), at(ring(0.3, 0.4, 1.56), [0, 1.18, 0]));
export const seat = (R = 0.36) => lathe([[R - 0.07, 0.01], [R + 0.05, 0.01], [R + 0.05, 0.24], [R - 0.1, 0.24], [R - 0.1, 0.1]], 36);
export const guide = () => lathe([[0.083, 1.3], [0.16, 1.3], [0.16, 2.3], [0.2, 2.34], [0.2, 2.44], [0.13, 2.62], [0.083, 2.62]], 28);
export const pairs = (g, xs = [-1, 1]) => join(xs.flatMap(x => [-1, 1].map(z => at(g, [x * VX, 0, z * VZ]))));
/* water jacket around the liner top, y = 0 is its top face; air passage at the exhaust side */
export const jacket = () => { const air = { x: -0.62, y: 2.12, r: 0.33 }, pr = [{ x: -0.5, y: -2.42, r: 0.2 }, { x: 0.5, y: -2.42, r: 0.2 }]; return join(plate(-0.42, 0, [{ r: 1.525 }, ...studHoles, air, ...pr]), plate(-2.3, -0.42, [{ r: 1.58 }, ...studHoles.map(h => ({ ...h, x: h.x, y: h.y })), air, ...pr]), plate(-2.75, -2.3, [{ r: 1.345 }, ...studHoles, air, ...pr])); };
/* small injector used inside bigger models: tip at y = 0 */
export const injectorLite = () => lathe([[0, -0.06], [0.07, -0.05], [0.09, 0.02], [0.09, 0.2], [0.2, 0.24], [0.28, 0.34], [0.28, 2.6], [0.2, 2.7], [0.2, 3.0], [0, 3.0]], 30);
export const spray = (len = 0.86, n = 10) => join(around(n, at(cyl(0.012, len, 10, 0.075), [len / 2 * sin(rad(74)), -len / 2 * cos(rad(74)), 0], [0, 0, -PI / 2 - rad(16)])));
/* rocker gear heights: valve stem tip */
export const TIP = 3.95;
export const rotocap = () => lathe([[0.1, 3.45], [0.4, 3.45], [0.42, 3.5], [0.42, 3.6], [0.36, 3.66], [0.36, 3.78], [0.2, 3.8], [0.1, 3.6]], 36);
export const cotter = () => lathe([[0.083, 3.62], [0.13, 3.62], [0.19, 3.84], [0.083, 3.84]], 24);
export const yoke = () => { const s = shape([[-0.62, 0.02], [-0.62, 0.26], [-0.2, 0.4], [0.2, 0.4], [0.62, 0.26], [0.62, 0.02], [0.3, 0.02], [0.17, -0.55], [-0.17, -0.55], [-0.3, 0.02]]); return join(at(slab(s, 0.34, 0.03), [0, TIP, 0], [0, PI / 2, 0]), at(pin(0.07, 0.7, 16), [0, TIP + 0.18, VZ]), at(k.hex(0.2, 0.1), [0, TIP + 0.32, VZ])); };
export const ROCK = { y: TIP + 0.95, z: 1.25 };
export const rocker = () => { const s = shape([[-1.25, -0.4], [-1.42, -0.2], [-1.36, 0.02], [-0.42, 0.42], [0.42, 0.42], [1.1, 0.12], [1.36, 0.1], [1.42, -0.1], [1.3, -0.28], [0.95, -0.3], [0.36, -0.38], [-0.36, -0.42], [-0.95, -0.42]], [{ r: 0.27 }]); return join(at(slab(s, 0.36, 0.03, 22), [0, 0, 0], [0, PI / 2, 0]), at(pin(0.08, 0.75, 16), [0, 0, 1.17]), at(k.hex(0.24, 0.13), [0, 0.2, 1.17]), at(pin(0.13, 0.12, 18), [0, -0.46, -1.25])); };

/* engine block, crank centre at y = 0. Cam side +Z, charge-air duct on the exhaust side. */
export const CAM = [5.6, 3.3], DECK = 6.85, TOP = 9.6;
export const X = i => (i - 0.5) * D.pitch;
export const blockWeb = (t = 0.86) => { const s = new THREE.Shape(); s.moveTo(-3.1, -1.6); s.lineTo(-2.08, -1.6); s.lineTo(-2.08, 0); s.lineTo(-1.165, 0); s.absarc(0, 0, 1.165, PI, 0, true); s.lineTo(2.08, 0); s.lineTo(2.08, -1.6); s.lineTo(3.1, -1.6); s.lineTo(3.1, 3.7); s.lineTo(3.7, 4.0); s.lineTo(3.7, DECK); s.lineTo(-4.45, DECK); s.lineTo(-4.45, 4.4); s.lineTo(-3.1, 3.8); s.closePath(); const c = new THREE.Path(); c.absarc(-CAM[1], CAM[0], 0.98, 0, 2 * PI, true); const a = new THREE.Path(k.rrect(1.55, 2.0, 0.2).getPoints(5).reverse().map(v => new THREE.Vector2(v.x + 2.68, v.y + 5.4))); s.holes.push(c, a); return at(slab(s, t, 0, 24), [0, 0, 0], [0, PI / 2, 0]); };
export function blockGeo(n) {
  const x0 = X(0) - 0.43, x1 = X(n) + 0.43, L = x1 - x0, xm = (x0 + x1) / 2, bar = (y0, y1, z0, z1) => at(box(L, y1 - y0, z1 - z0), [xm, (y0 + y1) / 2, (z0 + z1) / 2]);
  const deck = (y0, y1, z0, z1, r) => { const s = shape([[x0, -z1], [x1, -z1], [x1, -z0], [x0, -z0]], Array.from({ length: n }, (_, i) => ({ x: i * D.pitch, y: 0, r }))); return at(slab(s, y1 - y0, 0, 28), [0, (y0 + y1) / 2, 0], [-PI / 2, 0, 0]); };
  return join(Array.from({ length: n + 1 }, (_, i) => at(blockWeb(), [X(i), 0, 0])), deck(6.5, DECK, -3.7, 4.45, 1.33), deck(3.95, 4.2, -1.75, 2.2, 1.32), bar(-1.6, -1.15, 2.82, 3.1), bar(-1.6, -1.15, -3.1, -2.82), bar(2.45, 3.9, 2.84, 3.1), bar(2.45, 4.0, -3.1, -2.84), bar(4.25, 4.5, 2.0, 4.45), bar(4.25, 4.75, 4.22, 4.45), bar(6.35, 6.6, 4.22, 4.45), bar(4.2, 6.6, 2.0, 2.2), bar(3.95, 4.2, -3.7, -1.6), bar(4.0, 6.6, -3.7, -3.48), bar(4.0, 6.6, -1.76, -1.6));
}
export const mainCap = () => { const s = new THREE.Shape(); s.moveTo(-2.06, -0.02); s.lineTo(-1.16, -0.02); s.absarc(0, 0, 1.16, PI, 2 * PI, false); s.lineTo(2.06, -0.02); s.lineTo(2.06, -1.35); s.lineTo(1.5, -2.0); s.lineTo(-1.5, -2.0); s.lineTo(-2.06, -1.35); s.closePath(); return at(slab(s, 0.84, 0.03, 28), [0, 0, 0], [0, PI / 2, 0]); };
export const door = (w, h, r = 0.3, t = 0.14) => join(at(slab(k.rrect(w, h, r), t, 0.04, 8), [0, 0, 0]), at(slab(k.rrect(w * 0.72, h * 0.66, r * 0.8), t, 0.05, 8), [0, 0, 0.09]), ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => at(k.hex(0.2, 0.14), [a * (w / 2 - 0.16), b * (h / 2 - 0.16), 0.12], [PI / 2, 0, 0])));
export const reliefValve = () => join(k.onZ(lathe([[0, 0], [0.95, 0], [0.95, 0.12], [0, 0.12]], 40)), k.onZ(lathe([[0.3, 0.42], [0.98, 0.42], [0.98, 0.52], [0.86, 0.62], [0, 0.62], [0, 0.42]], 40)), ...Array.from({ length: 5 }, (_, i) => k.onZ(ring(0.62, 0.86, 0.035, 40), 0.17 + i * 0.055)), around(4, at(k.onZ(pin(0.06, 0.6, 10), 0.3), [0.9, 0, 0]), 'z'));
/* base frame: two side girders, cross walls, oil sump floor */
export function baseFrame(x0, x1, top, bottom, halfW, step = 4.2) { const L = x1 - x0, xm = (x0 + x1) / 2, H = top - bottom, g = []; for (const s of [-1, 1]) g.push(at(box(L, H, 0.22), [xm, (top + bottom) / 2, s * (halfW - 0.3)]), at(box(L, 0.28, 1.0), [xm, top - 0.14, s * (halfW - 0.4)]), at(box(L, 0.22, 1.1), [xm, bottom + 0.11, s * (halfW - 0.35)])); g.push(at(box(L, 0.2, 2 * halfW - 0.6), [xm, bottom + 0.75, 0])); for (let x = x0 + 0.12; x <= x1; x += step) g.push(at(box(0.2, H - 0.3, 2 * halfW - 0.7), [x, (top + bottom) / 2, 0])); return join(g); }
export const mount = () => join(lathe([[0.25, 0], [1.05, 0], [1.05, 0.18], [0.7, 0.24], [0.62, 0.34], [0.25, 0.34]], 36), lathe([[0.2, 1.1], [0.55, 1.1], [0.95, 0.5], [1.05, 0.42], [1.05, 0.56], [0.72, 1.28], [0.2, 1.28]], 36));
export const mountRubber = () => lathe([[0.63, 0.25], [1.0, 0.44], [0.56, 1.08], [0.3, 0.9]], 36);
