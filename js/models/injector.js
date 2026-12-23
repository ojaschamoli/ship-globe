export default k => {
  const { part, mesh, at, join, onX, lathe, cyl, ring, pin, ball, bolt, cap, stud, spring, hex, rbox, slab, pipe, flow, around, rrect, circleShape, THREE } = k, { PI, sin, cos } = Math, P = [], add = (...a) => P.push(part(...a));
  // tip at y = 0, body up to 6; widths enlarged for clarity
  add('nozzle', 'Nozzle body, 10 holes at 148°', [mesh(join(lathe([[0, -0.02], [0.13, 0.03], [0.2, 0.16], [0.22, 0.75], [0.42, 0.85], [0.42, 2.0], [0.17, 2.0], [0.17, 1.35], [0.24, 1.3], [0.24, 1.05], [0.13, 0.9], [0.13, 0.32], [0.05, 0.2], [0, 0.17]], 40)), 'steel')], { explode: [0, -1.6, 0] });
  add('needle', 'Needle valve', [mesh(lathe([[0, 0.18], [0.05, 0.21], [0.1, 0.32], [0.1, 0.95], [0.165, 1.35], [0.165, 1.96], [0.08, 1.98], [0.08, 2.1], [0, 2.1]], 32), 'polished')], { clip: false, explode: [0, -0.4, 0], label: [0, 1.5, 0.16] });
  add('seal', 'Seal ring', [mesh(at(ring(0.23, 0.4, 0.06), [0, 0.8, 0]), 'copper')], { explode: [0, -2.6, 0] });
  add('nut', 'Nozzle nut (300 Nm)', [mesh(join(lathe([[0.43, 0.84], [0.6, 0.84], [0.62, 0.95], [0.62, 2.6], [0.5, 2.62], [0.5, 1.98], [0.43, 1.98]], 48)), 'dark')], { explode: [0, -3.4, 0] });
  add('body', 'Injection valve body', [mesh(join(lathe([[0.12, 2.02], [0.42, 2.02], [0.49, 2.1], [0.49, 2.64], [0.68, 2.7], [0.68, 5.2], [0.6, 5.3], [0.6, 5.9], [0.36, 5.9], [0.36, 3.2], [0.12, 3.1]], 48), at(pin(0.05, 0.3, 12), [0.68, 4.2, 0], [0, 0, PI / 2])), 'forged')], { explode: [0, 1.2, 0] });
  add('dowels', 'Dowel pins', [mesh(join([-1, 1].map(s => at(pin(0.04, 0.34, 12), [s * 0.31, 2.02, 0]))), 'brass')], { explode: [0, 0.1, 0] });
  add('spindle', 'Push spindle', [mesh(lathe([[0, 2.11], [0.1, 2.11], [0.1, 3.18], [0.3, 3.24], [0.3, 3.38], [0.12, 3.42], [0.12, 3.6], [0, 3.6]], 32), 'polished')], { clip: false, explode: [0, 4.2, 0] });
  add('spring', 'Closing spring', [mesh(at(spring(0.24, 0.055, 8, 1.6, 12), [0, 4.2, 0]), 'steel')], { clip: false, explode: [0, 5.6, 0], label: [0, 4.2, 0.24] });
  add('adjust', 'Adjusting bolt (sets 420 bar)', [mesh(join(lathe([[0, 5.0], [0.34, 5.0], [0.34, 5.98], [0.22, 6.0], [0.22, 6.5], [0, 6.5]], 32)), 'orange')], { explode: [0, 7.2, 0] });
  add('locknut', 'Lock nut (100 Nm)', [mesh(at(join(hex(0.86, 0.32)), [0, 6.08, 0]), 'steel')], { explode: [0, 8.6, 0], clip: false });
  add('orings', 'O-rings', [mesh(join([2.95, 3.4, 4.7, 5.05].map(y => at(ring(0.67, 0.72, 0.09, 40, 0.03), [0, y, 0]))), 'rubber')], { explode: [-1.8, 1.2, 0] });
  add('support', 'Support clamp', [mesh(join(at(slab(rrect(3.0, 1.2, 0.35, [{ x: -0.55, y: 0, r: 0.64 }, { x: 0.98, y: 0, r: 0.2 }]), 0.46, 0.04), [0.55, 5.5, 0], [PI / 2, 0, 0])), 'blue')], { explode: [0, 5.2, 1.6] });
  add('stud', 'Clamp stud, nut and spherical washers (200 Nm)', [mesh(join(at(stud(0.32, 2.6), [1.53, 5.8, 0]), at(ring(0.17, 0.34, 0.08), [1.53, 5.77, 0])), 'steel')], { clip: false, explode: [1.4, 4.2, 1.6] });
  add('pipe', 'Injection pipe (high pressure)', [mesh(join(pipe([[-0.66, 3.9, 0], [-3.4, 3.9, 0]], 0.2, { ri: 0.07 }), onX(lathe([[0.07, 0], [0.12, 0], [0.24, 0.24], [0.24, 0.36], [0.07, 0.36]], 28), -0.98).translate(0, 3.9, 0)), 'steel')], { explode: [-1.8, 0, 0], label: [-2.2, 4.1, 0] });
  add('block', 'Fuel high-pressure block', [mesh(join(at(rbox(1.3, 1.5, 1.7, 0.12), [-4.05, 3.9, 0]), ...[-1, 1].map(z => at(cap(0.2, 1.2), [-4.7, 3.9, z * 0.6], [0, 0, PI / 2]))), 'orange')], { explode: [-3.2, 0, 0] });
  add('spray', 'Fuel spray', [mesh(join(around(10, at(cyl(0.012, 1.5, 10, 0.13), [0.72, -0.2, 0], [0, 0, -PI / 2 - 0.28]))), 'orange', { emissive: 0xff7a1a, emissiveIntensity: 0.8 })], { clip: false, cap: false });
  const id = {}; P.forEach(p => { id[p.id] = p; });
  return {
    parts: P, view: [-0.5, 0.25, 1.5], section: { n: [0, 0, -1], through: [0, 0, 0] }, state: { ph: 0 },
    flows: [flow('fuel', 'spray', [[-4.6, 3.9, 0], [-0.6, 3.9, 0], [-0.52, 3.2, 0.1], [-0.3, 2.0, 0.05], [-0.2, 1.2, 0], [-0.05, 0.2, 0]], { n: 14, size: 0.08 }), flow('leak', 'fuel', [[0.15, 1.6, 0.12], [0.15, 2.6, 0.12], [0.3, 4.4, 0.2], [0.5, 5.7, 0.2]], { n: 6, size: 0.05 })],
    caption: s => s.open ? 'Above 420 bar: needle lifted, ten sprays atomise the fuel.' : 'Below 420 bar: the spring holds the needle on its seat.',
    update(t, dt, s, st) { if (st.running) s.ph = (s.ph + dt * 0.42) % 1; const p = s.ph, o = p > 0.55 && p < 0.85 ? Math.min(1, (p - 0.55) / 0.04, (0.85 - p) / 0.03) : 0; s.open = o > 0.1; const f = st.explodeT > 0.02 ? 0 : 1; id.needle.anim.position.y = id.spindle.anim.position.y = o * 0.09 * f; id.spray.group.visible = s.open && !!f; id.spray.anim.scale.setScalar(0.4 + 0.6 * o); id.spring.anim.position.y = o * 0.045 * f; },
  };
};
