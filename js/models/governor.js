// Woodward UG-25+: layout follows the functional diagram in manual 26579 (gerotor pump, L-series, pilot valve, power piston, terminal shaft).
export default k => {
  const { part, mesh, at, join, onX, onZ, lathe, cyl, ring, pin, ball, bolt, cap, spring, hex, rbox, slab, pipe, flow, gear, around, shape, circleShape, rrect, box, THREE } = k, { PI, sin, cos } = Math, P = [], add = (...a) => P.push(part(...a));
  const shell = (w, d, y0, y1, t = 0.16, holes = []) => { const s = rrect(w, d, 0.25); const q = new THREE.Path(rrect(w - 2 * t, d - 2 * t, 0.14).getPoints(8).reverse()); s.holes.push(q); return at(slab(s, y1 - y0, 0, 8), [0, (y0 + y1) / 2, 0], [-PI / 2, 0, 0]); };
  add('base', 'Base and pump housing', [mesh(join(lathe([[0.27, -1.0], [0.8, -1.0], [0.8, -0.35], [1.0, -0.3], [1.0, 0.0], [0.27, 0.0]]), at(slab(rrect(2.7, 2.5, 0.2, [{ r: 0.6 }]), 0.3, 0.02), [0, 0.15, 0], [-PI / 2, 0, 0]), at(ring(0.27, 0.62, 0.3), [0, 0.15, 0])), 'grey')], { explode: [0, -1.6, 0] });
  add('case', 'Case (oil sump)', [mesh(join(shell(2.5, 2.2, 0.3, 3.3)), 'blue')], { explode: [0, 0, 0], label: [1.1, 2.9, 1.0] });
  add('oil', 'Governor oil', [mesh(at(box(2.16, 1.35, 1.86), [0, 0.98, 0]), 'glass', { color: k.FLOW.lube, opacity: 0.28 })], { cap: false });
  add('drive', 'Drive shaft', [mesh(join(at(pin(0.25, 3.0, 28), [0, -0.5, 0]), at(gear(0.27, 0.5, 26, 0.1), [0, -1.75, 0], [PI / 2, 0, 0]), at(cyl(0.12, 0.5), [0, -1.75, 0])), 'polished')], { clip: false, explode: [0, -3.0, 0], label: [0, -1.4, 0.25] });
  add('gerotor', 'Gerotor oil pump', [mesh(join(at(slab(circleShape(0.56, []), 0.0), [0, 0, 0]).scale(0.001, 0.001, 0.001), at(gear(0.36, 0.2, 7, 0.255), [0, 0.42, 0], [PI / 2, 0, 0]), at(ring(0.5, 0.66, 0.2), [0.03, 0.42, 0]), around(8, at(cyl(0.09, 0.2, 14), [0.5, 0.42, 0]))), 'brass')], { clip: false, explode: [0, -0.9, 1.6], label: [0.5, 0.5, 0.3] });
  add('relief', 'Relief valve (10.3 bar)', [mesh(join(at(ring(0.1, 0.2, 0.62), [0.82, 0.72, 0.5]), at(ball(0.1), [0.82, 0.52, 0.5]), at(spring(0.075, 0.018, 5, 0.4, 8), [0.82, 0.8, 0.5])), 'red')], { clip: false, explode: [1.8, 0, 0.8] });
  add('disk', 'Speed disk, 20 teeth', [mesh(at(gear(0.62, 0.1, 20, 0.12), [0, 1.08, 0], [PI / 2, 0, 0]), 'steel')], { clip: false, explode: [0, 0.6, 2.0], label: [0.5, 1.1, 0.35] });
  add('probe', 'Speed probe', [mesh(join(onX(pin(0.1, 0.62, 18), -0.99).translate(0, 1.08, 0), onX(hex(0.26, 0.1), -1.3).translate(0, 1.08, 0)), 'orange')], { clip: false, explode: [-1.5, 0, 0] });
  add('power', 'Power piston and rod', [mesh(join(at(pin(0.3, 0.3, 32), [0.62, 2.0, -0.35]), at(pin(0.12, 1.2, 20), [0.62, 2.6, -0.35]), at(rbox(0.3, 0.16, 0.2, 0.05), [0.62, 3.18, -0.35])), 'polished')], { clip: false, explode: [1.9, 1.0, 0], label: [0.62, 2.0, -0.05] });
  add('cylinder', 'Power cylinder', [mesh(lathe([[0.31, 1.5], [0.42, 1.5], [0.42, 2.5], [0.14, 2.5], [0.14, 2.4], [0.31, 2.4]]).translate(0.62, 0, -0.35), 'dark')], { explode: [1.9, -0.6, 0] });
  add('pilot', 'Pilot valve plunger', [mesh(join(at(pin(0.055, 1.4, 16), [-0.45, 2.25, -0.35]), at(pin(0.12, 0.16, 20), [-0.45, 1.75, -0.35]), at(pin(0.12, 0.16, 20), [-0.45, 2.15, -0.35])), 'brass')], { clip: false, explode: [-1.6, 1.0, 0], label: [-0.45, 2.15, -0.23] });
  add('sleeve', 'Pilot valve bushing', [mesh(lathe([[0.125, 1.55], [0.22, 1.55], [0.22, 2.4], [0.125, 2.4]]).translate(-0.45, 0, -0.35), 'steel')], { explode: [-1.6, -0.5, 0] });
  add('floating', 'Floating lever (feedback)', [mesh(at(rbox(1.3, 0.1, 0.14, 0.04), [0.08, 3.0, -0.35]), 'orange')], { clip: false, explode: [0, 1.4, -1.2] });
  add('return', 'Return spring (to minimum fuel)', [mesh(at(spring(0.14, 0.024, 7, 0.62, 8), [-0.45, 3.32, -0.35]), 'steel')], { clip: false, explode: [-1.0, 2.0, -0.6], label: [-0.45, 3.4, -0.2] });
  add('terminal', 'Terminal shaft and lever', [mesh(join(onZ(pin(0.15, 3.5, 24), 0).translate(0.98, 2.72, -0.1), at(rbox(0.62, 0.14, 0.2, 0.06), [0.76, 2.76, -0.35], [0, 0, 0.1]), at(rbox(0.26, 1.5, 0.16, 0.12), [0.98, 3.25, -1.75])), 'steel')], { clip: false, explode: [2.4, 0.6, -1.0], label: [0.98, 3.6, -1.7] });
  add('lseries', 'L-series electronic actuator', [mesh(join(at(rbox(1.9, 0.7, 1.7, 0.12), [-0.1, 4.0, 0]), at(rbox(1.2, 0.18, 1.1, 0.08), [-0.1, 4.44, 0]), at(pin(0.12, 0.4, 18), [-0.4, 3.5, -0.35])), 'black')], { clip: false, explode: [0, 2.6, 0], label: [-0.1, 4.5, 0.4] });
  add('cover', 'Upper housing', [mesh(join(shell(2.4, 2.1, 3.3, 4.75, 0.12), at(slab(rrect(2.4, 2.1, 0.25), 0.12), [0, 4.8, 0], [-PI / 2, 0, 0]), at(cyl(0.14, 0.2), [0.7, 4.92, -0.6])), 'grey')], { explode: [0, 4.6, 0], label: [0.9, 4.8, 0] });
  add('panel', 'User interface panel', [mesh(at(rbox(2.3, 2.5, 0.28, 0.12), [0, 3.5, 1.24]), 'grey'), mesh(at(rbox(2.1, 2.3, 0.04, 0.08), [0, 3.5, 1.4]), 'white')], { explode: [0, 0, 2.6], label: [-0.9, 4.6, 1.4] });
  const knob = (x, y) => at(join(onZ(pin(0.19, 0.2, 28), 0.1), at(box(0.05, 0.3, 0.06), [0, 0, 0.2])), [x, y, 1.42]);
  add('stop', 'STOP button', [mesh(onZ(pin(0.28, 0.22, 32), 1.52).translate(0, 4.22, 0), 'red')], { explode: [0, 0, 3.6] });
  add('droop', 'DROOP knob (0–10)', [mesh(knob(-0.62, 3.55), 'black')], { explode: [0, 0, 3.8] });
  add('loadlimit', 'LOAD LIMIT knob', [mesh(knob(0.62, 3.55), 'black')], { explode: [0, 0, 3.8] });
  add('stability', 'STABILITY knob', [mesh(knob(0.62, 2.72), 'black')], { explode: [0, 0, 3.8] });
  add('speed', 'SPEED + / − selector', [mesh(knob(-0.62, 2.72), 'orange')], { explode: [0, 0, 3.8] });
  add('leds', 'Status lights', [mesh(join([-0.35, 0, 0.35].map(x => at(ball(0.055, 14), [x, 3.14, 1.43]))), 'green', { emissive: 0x2fd06a, emissiveIntensity: 0.9 })], { explode: [0, 0, 3.4] });
  add('sight', 'Oil sight glass', [mesh(join(onZ(ring(0.13, 0.24, 0.14), 1.16).translate(0.6, 1.4, 0)), 'brass'), mesh(onZ(cyl(0.13, 0.1), 1.15).translate(0.6, 1.4, 0), 'glass', { color: k.FLOW.lube, opacity: 0.8 })], { explode: [0, 0, 1.6] });
  const id = {}; P.forEach(p => { id[p.id] = p; });
  return {
    parts: P, view: [-0.75, 0.35, 1.5], sectionView: [-0.35, 0.28, 1.5], section: { n: [0, 0, -1], through: [0, 0, -0.35] }, state: { fuel: 0.55 }, slider: { key: 'want', label: 'Fuel demand', min: 0, max: 100, step: 1, unit: '%', init: 55 },
    flows: [flow('supply', 'lube', [[0.55, 0.42, 0], [0.9, 0.5, -0.35], [0.98, 1.4, -0.35], [0.98, 2.35, -0.35], [0.75, 2.35, -0.35]], { n: 8, size: 0.05 }), flow('control', 'lube', [[-0.3, 1.95, -0.35], [0.1, 1.9, -0.35], [0.4, 1.6, -0.35], [0.62, 1.7, -0.35]], { n: 6, size: 0.05 }), flow('drain', 'fuel', [[-0.45, 1.6, -0.35], [-0.45, 1.0, -0.35], [-0.3, 0.6, 0]], { n: 4, size: 0.05 })],
    caption: s => { const d = (s.want ?? 55) / 100 - s.fuel; return Math.abs(d) < 0.01 ? `Pilot valve centred. Terminal shaft held at ${Math.round(s.fuel * 42)}° of 42°.` : d > 0 ? 'Pilot valve lifted: oil under the power piston, fuel increasing.' : 'Pilot valve lowered: oil drains from under the piston, fuel decreasing.'; },
    update(t, dt, s, st) {
      const w = (s.want ?? 55) / 100, d = w - s.fuel; s.fuel += d * Math.min(1, dt * 1.6); s.live = Math.abs(d) > 0.004; const f = st.explodeT > 0.02 ? 0 : 1, y = (s.fuel - 0.5) * 0.36 * f, pv = Math.max(-0.12, Math.min(0.12, d * 0.8)) * f;
      id.power.anim.position.y = y; id.pilot.anim.position.y = pv; id.return.anim.position.y = pv; id.floating.anim.position.y = (y + pv) / 2; id.floating.anim.rotation.z = 0; const tl = id.terminal.anim; tl.rotation.z = -(s.fuel - 0.5) * 0.73; const c = new THREE.Vector3(0.98, 2.72, 0); tl.position.copy(c).sub(c.clone().applyAxisAngle(new THREE.Vector3(0, 0, 1), tl.rotation.z)); id.lseries.anim.rotation.y = 0;
      if (st.running) { for (const n of ['drive', 'gerotor', 'disk']) id[n].anim.rotation.y += dt * 5; }
    },
  };
};
