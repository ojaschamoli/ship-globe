import * as S from './shared.js';
const { rad, D, TIMING: T } = S;
export default k => {
  const { part, mesh, at, join, onX, ring, cyl, pin, ball, gear, bolt, stud, around, slab, shape, rbox, pipe, flow, circleShape, THREE } = k, { PI, cos, sin, hypot, acos, atan2 } = Math, P = [], add = (...a) => P.push(part(...a));
  // gear train: crank 42 -> idler 60 / 35 -> cam 49 gives exactly 2:1, same direction
  const R = { crank: 1.95, big: 1.95 * 60 / 42, small: 1.925, cam: 1.925 * 49 / 35 }, C = S.CAM, d1 = R.crank + R.big, d2 = R.small + R.cam, dc = hypot(...C), a1 = acos((d1 * d1 + dc * dc - d2 * d2) / (2 * d1 * dc)), aC = atan2(C[1], C[0]), I = [d1 * cos(aC - a1), d1 * sin(aC - a1)]; // [y, z]
  const GX = 3.6, rx = [0, PI / 2, 0], cyls = [1, 4], xc = [-3.3, 0], base = 0.78, rr = 0.42;
  const lobes = (kind) => join(cyls.flatMap((n, i) => { const o = S.FIRE[n], q = kind === 'fuel' ? 10 : kind === 'in' ? (T.inOpen + T.inClose) / 2 : (T.exOpen + T.exClose) / 2, half = kind === 'fuel' ? 42 : kind === 'in' ? (T.inClose - T.inOpen) / 4 : (T.exClose - T.exOpen) / 4, dx = kind === 'fuel' ? 0 : kind === 'in' ? -0.92 : 0.92; return at(S.camGeo(base, 0.36, half, 0.46, 0.4, 0.2), [xc[i] + dx, 0, 0], [rad(o / 2 + q / 2), 0, 0]); }));
  const L = [0, ...C]; // camshaft centre
  add('shaft', 'Camshaft pieces (one per cylinder)', [mesh(join(xc.map(x => join(onX(cyl(0.52, 2.86, 36), x), onX(cyl(0.88, 0.5, 44), x - 1.65 + 0.0), ...[-1, 1].map(s => onX(cyl(0.86, 0.13, 40), x + s * 1.36))))), 'forged')], { at: L, clip: false, explode: [0, 1.4, 1.6], label: [-1.6, 0.6, 0.5] });
  add('joint', 'Joint studs and nuts (M16)', [mesh(join(xc.flatMap(x => around(8, onX(at(pin(0.08, 0.8, 12), [0.66, 0, 0]), x + 1.36), 'x'))), 'steel')], { at: L, clip: false, explode: [0, 1.4, 2.8], label: [1.36, 0.66, 0] });
  add('incam', 'Inlet cams', [mesh(lobes('in'), 'polished', { color: 0x7fb2dc })], { at: L, clip: false, explode: [0, 1.4, 1.6], label: [-0.92, 0.7, 0.3] });
  add('fuelcam', 'Fuel cams', [mesh(lobes('fuel'), 'polished', { color: 0xc98646 })], { at: L, clip: false, explode: [0, 1.4, 1.6], label: [0, 0.7, 0.3] });
  add('excam', 'Exhaust cams', [mesh(lobes('ex'), 'polished', { color: 0xd97b5c })], { at: L, clip: false, explode: [0, 1.4, 1.6], label: [0.92, 0.7, 0.3] });
  add('bearing', 'Camshaft bearing bushes', [mesh(join(xc.map(x => onX(ring(0.885, 0.97, 0.52), x - 1.65))), 'bronze')], { at: L, explode: [-1.6, 1.4, 3.4], label: [-4.95, 0.9, 0.3] });
  add('thrust', 'Camshaft thrust bearing', [mesh(join(onX(ring(0.5, 1.3, 0.34), 5.0), onX(ring(1.0, 1.45, 0.12), 5.22), around(8, onX(at(bolt(0.13, 0.3), [1.22, 0, 0]), 5.28), 'x')), 'brass')], { at: L, explode: [3.0, 0, 0] });
  add('camgear', 'Camshaft gear', [mesh(at(gear(R.cam, 0.6, 49, 0.62, { web: 0.26, holes: 6 }), [GX + 0.85, 0, 0], rx), 'steel')], { at: L, clip: false, explode: [1.6, 0.6, 0.4], label: [GX + 0.85, 2.4, 0] });
  add('disc', 'Gear disc with + and − timing marks', [mesh(join(onX(ring(0.4, 1.25, 0.2), GX + 0.42), around(10, onX(at(bolt(0.15, 0.3), [1.05, 0, 0]), GX + 0.34, true), 'x')), 'dark')], { at: L, clip: false, explode: [0.6, 1.0, 1.0] });
  add('idlebig', 'Idle gear, large wheel', [mesh(at(gear(R.big, 0.55, 60, 0.72, { web: 0.24, holes: 6 }), [GX + 0.1, 0, 0], rx), 'steel')], { at: [0, ...I], clip: false, explode: [2.4, 0, 0], label: [GX, 2.2, 0.6] });
  add('idlesmall', 'Idle gear, small wheel (shrunk on)', [mesh(at(gear(R.small, 0.6, 35, 0.72), [GX + 0.85, 0, 0], rx), 'polished')], { at: [0, ...I], clip: false, explode: [3.4, 0, 0], label: [GX + 0.85, 1.7, 0.3] });
  add('idleshaft', 'Idle gear shaft and bush', [mesh(join(onX(cyl(0.5, 2.4, 32), GX + 0.6), onX(ring(0.51, 0.7, 1.6), GX + 0.5), onX(cyl(1.05, 0.2, 36), GX + 1.85)), 'bronze')], { at: [0, ...I], clip: false, explode: [5.0, 0, 0] });
  add('crankgear', 'Crankshaft gear', [mesh(join(at(gear(R.crank, 0.55, 42, 1.05), [GX + 0.1, 0, 0], rx), onX(cyl(1.05, 1.9, 40), GX + 0.1)), 'forged')], { clip: false, explode: [1.6, -0.6, 0], label: [GX + 0.1, 1.5, 0.8] });
  // swing arms: pivot outboard, roller on top of cam, push rod above roller
  const ry = base + rr, pz = 1.75, arm = side => at(slab(shape([[-0.42, -0.36], [-0.2, 0.5], [0.55, 0.62], [pz + 0.2, 0.42], [pz + 0.42, 0], [pz + 0.2, -0.36], [pz - 0.3, -0.36], [0.62, 0.05], [0.42, 0.05], [0.42, -0.1], [-0.05, -0.1]].map(([z, y]) => [-(z - pz), y])), 0.4, 0.03), [0, 0, 0], [0, PI / 2, 0]);
  const swing = (id, name, dx) => { cyls.forEach((n, i) => { const main = i === 1; const p = part(id + (main ? '' : i), name, [mesh(join(arm(), at(ball(0.17), [0, 0.68, -pz])), 'dark'), mesh(join(at(ring(0.2, rr, 0.4, 36), [0, 0, -pz], [0, 0, PI / 2])), 'polished')], { at: [xc[i] + dx, C[0] + ry, C[1] + pz], clip: false, explode: [0, 2.6, 2.6], label: main ? [0, 0.3, -0.5] : false }); P.push(p); }); };
  swing('swingin', 'Inlet swing arm and roller', -0.92); swing('swingex', 'Exhaust swing arm and roller', 0.92);
  add('swingpin', 'Swing arm pin', [mesh(join(xc.map(x => onX(at(pin(0.2, 2.6, 24), [0, 0, 0]), x))), 'steel')], { at: [0, C[0] + ry, C[1] + pz], clip: false, explode: [-0.6, 2.6, 4.2] });
  cyls.forEach((n, i) => [['in', -0.92], ['ex', 0.92]].forEach(([w, dx]) => P.push(part('rod' + w + (i ? '' : i), w === 'in' ? 'Inlet push rod' : 'Exhaust push rod', [mesh(join(at(pin(0.1, 3.2, 16), [0, 1.65, 0]), at(ball(0.14), [0, 0, 0])), 'steel')], { at: [xc[i] + dx, C[0] + ry + 0.8, C[1]], clip: false, explode: [0, 4.4, 1.6], label: i ? [0, 2.8, 0] : false }))));
  add('nozzle', 'Oil spray nozzle for gears', [mesh(join(pipe([[GX + 0.5, 4.8, -2.6], [GX + 0.5, 4.2, -1.5], [GX + 0.5, 4.0, -0.9]], 0.09), at(cyl(0.05, 0.25, 12, 0.12), [GX + 0.5, 3.93, -0.75], [1.2, 0, 0])), 'copper')], { clip: false, explode: [0, 0, -1.8] });
  const id = {}; P.forEach(p => { id[p.id] = p; }); const cam = ['shaft', 'joint', 'incam', 'fuelcam', 'excam', 'camgear', 'disc'];
  // meshing phase: show gears half a tooth apart where they touch
  const mesh0 = { crankgear: 0, idlebig: 0 };
  return {
    parts: P, view: [0.95, 0.5, 1.15], section: { n: [-1, 0, 0], through: [GX + 0.1, 0, 0] }, state: { angle: 0 }, scrub: { key: 'angle', label: 'Crank angle', min: 0, max: 719, unit: '°' },
    flows: [flow('oil', 'lube', [[-5.6, C[0], C[1]], [-4.95, C[0], C[1]], [-1.65, C[0], C[1]], [1.6, C[0], C[1]], [5.2, C[0], C[1]]], { n: 9, size: 0.1 }), flow('spray', 'lube', [[GX + 0.5, 4.8, -2.6], [GX + 0.5, 4.0, -0.9], [GX + 0.5, 3.4, 0.2]], { n: 6, size: 0.08 })],
    caption: s => `Crankshaft ${Math.round(s.angle)}°, camshaft ${Math.round(s.angle / 2)}°. One turn of the cam for two of the crank.`,
    update(t, dt, s, st) {
      if (st.running) s.angle = (s.angle + dt * 90) % 720; const q = rad(s.angle);
      for (const n of cam) id[n].anim.rotation.x = -q / 2; id.crankgear.anim.rotation.x = -q; const qi = q * 42 / 60; id.idlebig.anim.rotation.x = qi; id.idlesmall.anim.rotation.x = qi;
      cyls.forEach((n, i) => [['in', 'swingin', 'rodin'], ['ex', 'swingex', 'rodex']].forEach(([w, a, r]) => { const l = S.valveLift(s.angle - S.FIRE[n], w) * 0.36, tag = i ? '' : i; id[a + tag].anim.rotation.x = -Math.asin(l / pz) * -1; id[r + tag].anim.position.y = l; }));
    },
  };
};
