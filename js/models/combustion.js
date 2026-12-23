import * as S from './shared.js';
const { rad, D } = S;
/* Illustrative cylinder pressure (bar) against crank angle. Peak matches the shop test at full load, the shape is a simple polytropic model. */
const V = a => { const x = D.r + D.L - S.pinY(rad(a)); return 1 / 16 + x / 3.2; };
export function pressure(a) {
  a = S.wrap(a); const T = S.TIMING;
  if (a > T.exOpen && a < T.inOpen + 30) return 3.4 + 26 * Math.exp(-(a - T.exOpen) / 18);
  if (a >= T.inOpen + 30 && a <= T.inClose) return 4.2 - (a > 500 ? 0.0 : 0);
  if (a > T.inClose) { const p = 4.2 * (V(T.inClose) / V(a)) ** 1.33; const h = a > 712 ? (a - 712) / 8 * 14 : 0; return p + h; }
  const pc = 4.2 * (V(T.inClose) / V(0)) ** 1.33 + 14; if (a < 12) return pc + (182 - pc) * Math.sin(a / 12 * Math.PI / 2); return 182 * (V(12) / V(a)) ** 1.27;
}
export const phase = a => { a = S.wrap(a); return a < S.TIMING.exOpen ? 'Power' : a < 360 ? 'Exhaust' : a < S.TIMING.inClose ? 'Induction' : 'Compression'; };
export default k => {
  const { part, mesh, at, join, onX, onZ, lathe, cyl, ring, flow, stud, spring, THREE } = k, { PI } = Math, P = [], add = (...a) => P.push(part(...a)), CY = -0.1 - 1.5 - D.r - D.L;
  add('jacket', 'Water jacket', [mesh(S.jacket(), 'blue')], { explode: [0, 0, 0] });
  add('water', 'Jacket cooling water', [mesh(lathe([[1.37, -2.25], [1.575, -2.25], [1.575, -0.52], [1.37, -0.52]], 48), 'glass', { color: k.FLOW.ht, opacity: 0.55 })], { cap: false });
  add('liner', 'Cylinder liner', [mesh(S.liner(), 'iron')], { explode: [0, 1.0, 0] });
  add('flamering', 'Flame ring', [mesh(S.flameRing(), 'steel')], { explode: [0, 3.0, 0] });
  add('gasket', 'Sealing ring, head to liner', [mesh(at(ring(1.2, 1.46, 0.05), [0, 0.005, 0]), 'copper')], { explode: [0, 3.8, 0] });
  add('head', 'Cylinder head', [mesh(S.headCasting(), 'ductile')], { at: [0, 0.03, 0], explode: [0, 5.4, 0] });
  add('seats', 'Valve seat rings', [mesh(S.pairs(S.seat()), 'brass')], { at: [0, 0.03, 0], explode: [0, 4.7, 0] });
  add('guides', 'Valve guides', [mesh(S.pairs(S.guide()), 'bronze')], { at: [0, 0.03, 0], explode: [0, 7.4, 0] });
  add('inlet', 'Inlet valves', [mesh(S.pairs(at(S.valve(0.36, 3.7), [0, 0.09, 0]), [-1]), 'steel')], { at: [0, 0.03, 0], explode: [0, 4.2, 0], cap: 0x6fa8dc });
  add('exhaust', 'Exhaust valves', [mesh(S.pairs(at(S.valve(0.36, 3.7), [0, 0.09, 0]), [1]), 'hot')], { at: [0, 0.03, 0], explode: [0, 4.2, 0] });
  add('injector', 'Fuel injection valve', [mesh(S.injectorLite(), 'steel')], { at: [0, 0.03, 0], explode: [0, 9.2, 0] });
  add('spray', 'Fuel spray', [mesh(S.spray(), 'orange', { emissive: 0xff7a1a, emissiveIntensity: 0.9 })], { at: [0, 0.0, 0], clip: false, cap: false });
  add('gas', 'Cylinder gas', [mesh(at(cyl(1.03, 1, 40), [0, -0.5, 0]), 'glass', { color: 0x9fc6e8, opacity: 0.4 })], { cap: false });
  add('piston', 'Piston', [mesh(join(S.pistonLite()), 'forged')], { at: [0, CY, 0], explode: [0, -1.5, 0] });
  add('rings', 'Piston rings', [mesh(join(S.pistonRing(1.268, 0.0635), S.pistonRing(1.093, 0.0535), S.pistonRing(0.919, 0.062)), 'brass')], { at: [0, CY, 0], explode: [0, -0.7, 0] });
  add('pin', 'Piston pin', [mesh(S.pistonPin(), 'polished')], { at: [0, CY, 0], explode: [0, -1.5, 0] });
  add('rod', 'Connecting rod', [mesh(S.rodLite(), 'dark')], { at: [0, CY, 0], explode: [0, -2.6, 0] });
  add('crank', 'Crank throw', [mesh(S.throwGeo(), 'forged')], { at: [0, CY, 0], clip: false, explode: [0, -2.6, 0] });
  const id = {}; P.forEach(p => { id[p.id] = p; });
  const flows = [flow('air', 'air', [[-0.62, -3.0, -2.12], [-0.62, 1.15, -2.12], [-0.48, 1.15, -0.4], [-0.48, 0.4, -0.45], [-0.5, -0.9, 0]], { n: 11, size: 0.085 }), flow('gasout', 'gas', [[0.4, -1.2, 0], [0.48, 0.1, -0.45], [0.48, 1.15, -0.5], [0.48, 1.15, -3.6]], { n: 10, size: 0.085 }), ...[-1, 1].map((x, i) => flow('water' + i, 'ht', [[x * 1.47, -2.2, 0.25], [x * 1.47, -0.5, 0.25], [x * 1.2, 0.25, 0.4], [x * 1.0, 0.8, 0.9], [x * 0.9, 1.75, 1.2]], { n: 7, size: 0.07 }))];
  const C = { cold: new THREE.Color(0x9fc6e8), hot: new THREE.Color(0xffb14a), fire: new THREE.Color(0xff5a1e), burnt: new THREE.Color(0xb98a72) };
  return {
    parts: P, flows, fit: ['head', 'jacket', 'liner'], view: [0.55, 0.32, 1.5], sectionView: [0.32, 0.2, 1.5], section: { n: [0, 0, -1], through: [0, 0, 0] }, state: { angle: 30 },
    scrub: { key: 'angle', label: 'Crank angle', min: 0, max: 719, unit: '°' },
    caption: s => { const a = S.wrap(s.angle), i = S.valveLift(a, 'in') > 0.02, e = S.valveLift(a, 'ex') > 0.02; return `${phase(a)} · inlet ${i ? 'open' : 'shut'}, exhaust ${e ? 'open' : 'shut'} · about ${Math.round(pressure(a))} bar`.replace(/ · /g, '. '); },
    hud: { title: 'Cylinder pressure (illustrative)', draw(c, w, h, s, ink) { const X = a => 6 + (a / 720) * (w - 12), Y = p => h - 8 - p / 190 * (h - 18); c.lineWidth = 1; c.strokeStyle = ink.line; for (const a of [0, 180, 360, 540, 720]) { c.beginPath(); c.moveTo(X(a), 6); c.lineTo(X(a), h - 8); c.stroke(); } c.beginPath(); for (let a = 0; a <= 720; a += 2) { const q = (a + 540) % 720, y = Y(pressure(q)); a ? c.lineTo(X(a), y) : c.moveTo(X(a), y); } c.strokeStyle = ink.main; c.lineWidth = 2; c.stroke(); const a = S.wrap(s.angle), x = (a + 180) % 720; c.fillStyle = ink.accent; c.beginPath(); c.arc(X(x), Y(pressure(a)), 5, 0, 7); c.fill(); } },
    update(t, dt, s, st) {
      if (st.running) s.angle = (s.angle + dt * (s.rate || 130)) % 720; const a = S.wrap(s.angle), q = rad(a), y = S.pinY(q), top = CY + y + 1.5;
      for (const p of ['piston', 'rings', 'pin']) id[p].anim.position.y = y; id.rod.anim.position.y = y; id.rod.anim.rotation.x = S.rodTilt(q); id.crank.anim.rotation.x = -q;
      const gap = Math.max(0, -top - 0.02), cl = w => Math.min(S.valveLift(a, w) * 0.34, gap * 0.92); id.inlet.anim.position.y = -cl('in'); id.exhaust.anim.position.y = -cl('ex');
      const apart = st.explodeT > 0.02; const g = id.gas; g.group.visible = !apart; g.anim.position.y = 0.01; g.anim.scale.y = Math.max(0.02, 0.01 - top + 0.16);
      const m = g.anim.children[0].material, p = pressure(a), T = S.TIMING; m.color.copy(a < 25 ? C.fire : a < T.exOpen ? C.hot : a < 380 ? C.burnt : C.cold); if (a >= 25 && a < T.exOpen) m.color.lerpColors(C.fire, C.burnt, (a - 25) / (T.exOpen - 25)); m.userData.base && (m.userData.base.opacity = Math.min(0.75, 0.22 + p / 260)); if (!g.ghost) m.opacity = Math.min(0.75, 0.22 + p / 260);
      const b = a > 360 ? a - 720 : a, inj = b > T.inj && b < T.injEnd; id.spray.group.visible = inj && !apart; if (inj) id.spray.anim.scale.setScalar(Math.min(1, (b - T.inj) / 7 + 0.15));
      if (!st.stepFlows && st.flows) for (const f of st.flows) { if (!st.flowOn) continue; f.mesh.visible = f.id === 'air' ? cl('in') > 0.02 : f.id === 'gasout' ? cl('ex') > 0.02 : true; }
    },
  };
};
