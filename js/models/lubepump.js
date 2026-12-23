export default k => {
  const { part, mesh, at, join, onX, onZ, lathe, cyl, ring, pin, bolt, spring, hex, rbox, slab, pipe, flow, gear, around, shape, circleShape, rrect, THREE } = k, { PI, cos, sin, acos } = Math, P = [], add = (...a) => P.push(part(...a));
  const c = 0.72, ra = 0.86, z0 = 0, W = 1.4; // two meshing gears side by side in Y
  const eight = (r, holes) => { const s = new THREE.Shape(), a = acos(c / r); s.absarc(0, c, r, -PI / 2 + (PI / 2 - (PI / 2 - a)) * 0 - a * 0 + (Math.asin(c / r) * -1), PI + Math.asin(c / r), false); s.absarc(0, -c, r, PI - Math.asin(c / r), 2 * PI + Math.asin(c / r), false); s.closePath(); return s; };
  const block = (extra = []) => rrect(3.0, 3.6, 0.35, extra);
  const body = () => { const s = block(); s.holes.push(new THREE.Path(eight(0.885).getPoints(30).reverse())); return at(slab(s, W + 0.04, 0, 30), [0, 0, z0]); };
  add('housing', 'Pump housing', [mesh(join(body(), at(slab(block([{ y: c, r: 0.36 }, { y: -c, r: 0.36 }]), 0.55, 0.03), [0, 0, -W / 2 - 0.3]), ...[-1, 1].map(s => onX(ring(0.45, 0.62, 0.9), s * 1.85)), ...[-1, 1].map(s => onX(ring(0.45, 0.85, 0.16), s * 2.3))), 'blue')], { explode: [0, 0, 0], label: [-0.9, 1.7, 0.2] });
  add('cover', 'Pump cover', [mesh(at(slab(block([{ y: c, r: 0.36 }, { y: -c, r: 0.36 }]), 0.4, 0.04), [0, 0, W / 2 + 0.23]), 'blueDark')], { explode: [0, 0, 2.4] });
  const sh = (y, l) => onZ(pin(0.3, l, 28), 0).translate(0, y, 0);
  add('gearl', 'Driving gear wheel and shaft', [mesh(join(at(gear(0.74, W, 13, 0.2), [0, c, 0]), sh(c, 2.9).translate(0, 0, -0.4)), 'polished')], { clip: false, explode: [0, 0.4, 4.4], label: [0, c + 0.6, 0.7] });
  add('gears', 'Driven gear wheel and shaft', [mesh(join(at(gear(0.74, W, 13, 0.2), [0, 0, 0], [0, 0, PI / 13]).translate(0, -c, 0), sh(-c, 2.1)), 'polished')], { clip: false, explode: [0, -0.4, 4.4], label: [0, -c - 0.6, 0.7] });
  add('bushes', 'Bearing bushes', [mesh(join([c, -c].flatMap(y => [-W / 2 - 0.3, W / 2 + 0.23].map(z => onZ(ring(0.305, 0.36, 0.42), z).translate(0, y, 0)))), 'bronze')], { explode: [0, 0, 3.2] });
  add('spur', 'Drive gear (from crankshaft)', [mesh(join(at(gear(1.45, 0.45, 34, 0.32, { web: 0.2, holes: 5 }), [0, c, -1.75]), at(hex(0.4, 0.2), [0, c, -2.1], [PI / 2, 0, 0])), 'steel')], { clip: false, explode: [0, 0, -2.2], label: [0, c + 1.4, -1.6] });
  // pressure regulating valve on top, delivery side
  const vy = 2.55;
  add('vbody', 'Regulating valve body', [mesh(join(onX(lathe([[0, -1.4], [0.62, -1.4], [0.62, 1.5], [0.36, 1.5], [0.36, -1.25], [0, -1.25]]), 0.4).translate(0, vy, 0), at(ring(0.26, 0.42, 0.5), [1.05, vy - 0.72, 0]), at(ring(0.26, 0.42, 0.5), [0.1, vy - 0.72, 0])), 'grey')], { explode: [0, 1.6, 0], label: [0.6, vy + 0.55, 0.2] });
  add('spool', 'Main spool', [mesh(join(onX(lathe([[0, -0.5], [0.35, -0.5], [0.35, -0.1], [0.18, -0.05], [0.18, 0.25], [0.35, 0.3], [0.35, 0.6], [0, 0.6]]), 0.5).translate(0, vy, 0)), 'brass')], { clip: false, explode: [0, 2.9, 0], label: [0.4, vy + 0.3, 0.1] });
  add('mspring', 'Main spring', [mesh(at(spring(0.24, 0.04, 6, 0.75), [1.48, vy, 0], [0, 0, PI / 2]), 'steel')], { clip: false, explode: [1.2, 2.9, 0], label: [1.5, vy + 0.24, 0] });
  add('pilot', 'Pilot spool, spring and adjuster', [mesh(join(onX(pin(0.1, 0.5, 18), 2.1).translate(0, vy, 0), at(spring(0.09, 0.018, 5, 0.36, 8), [2.5, vy, 0], [0, 0, PI / 2]), onX(lathe([[0.12, 0], [0.42, 0], [0.42, 1.0], [0.14, 1.0], [0.14, 0.9], [0.12, 0.9]]), 1.92).translate(0, vy, 0), onX(hex(0.32, 0.2), 3.0).translate(0, vy, 0), onX(pin(0.08, 0.5, 14), 3.2).translate(0, vy, 0)), 'orange')], { clip: false, explode: [2.8, 2.6, 0], label: [2.6, vy + 0.4, 0] });
  add('relief', 'Safety poppet', [mesh(onX(lathe([[0, 0], [0.2, 0], [0.3, 0.2], [0.3, 0.34], [0, 0.34]]), -0.75).translate(0, vy, 0), 'red')], { clip: false, explode: [-1.6, 2.6, 0] });
  add('orings', 'O-rings', [mesh(join(at(slab(circleShape(1.0, [{ r: 0.93 }]), 0.05), [0, 0, W / 2 + 0.02]), onZ(ring(0.62, 0.68, 0.06, 40, .02), -1.0).translate(0, 0, 0)), 'rubber')], { explode: [0, 0, 1.5] });
  add('bolts', 'Cover bolts', [mesh(join([[-1.2, 1.5], [1.2, 1.5], [-1.2, -1.5], [1.2, -1.5], [-1.2, 0], [1.2, 0]].map(([x, y]) => at(bolt(0.2, 0.6), [x, y, W / 2 + 0.43], [PI / 2, 0, 0]))), 'steel')], { clip: false, explode: [0, 0, 6.0] });
  const id = {}; P.forEach(p => { id[p.id] = p; });
  return { parts: P, view: [0.7, 0.4, 1.4], sectionView: [0.25, 0.2, 1.5], section: { n: [0, 0, -1], through: [0, 0, 0.1] }, flows: [flow('in', 'lube', [[3.2, 0, 0], [1.6, 0, 0], [0.8, 0.3, 0], [0.55, c + 0.6, 0], [-0.55, c + 0.6, 0], [-0.8, 0.3, 0], [-3.2, 0, 0]], { n: 15, size: 0.1 }), flow('in2', 'lube', [[3.2, -0.1, 0], [1.6, -0.1, 0], [0.8, -0.3, 0], [0.55, -c - 0.6, 0], [-0.55, -c - 0.6, 0], [-0.8, -0.3, 0], [-3.2, -0.1, 0]], { n: 15, size: 0.1 }), flow('relief', 'fuel', [[-1.0, 0.4, 0.5], [-0.9, 1.6, 0.6], [0.1, 1.7, 0.2], [0.1, vy, 0], [1.05, vy, 0], [1.05, 1.6, 0.5], [1.2, 0.3, 0.6]], { n: 10, size: 0.07 })], update(t, dt, s, st) {
    if (!st.running) return; for (const [n, d, y] of [['gearl', 1, c], ['spur', 1, c], ['gears', -1, -c]]) { const a = id[n].anim; a.rotation.z += d * dt * 3; a.position.set(sin(a.rotation.z) * y, y - cos(a.rotation.z) * y, 0); } id.spool.anim.position.x = 0.05 * sin(t * 5);
  } };
};
