export default k => {
  const { part, mesh, at, join, lathe, cyl, ring, pin, bolt, spring, pipe, flow, around, boltCircle, onX, THREE } = k, { PI } = Math, P = [], add = (...a) => P.push(part(...a));
  // one element of three; hot (from engine) enters at the bottom, cooled enters from the side, mixed leaves on the other side
  add('casing', 'Valve casing', [mesh(join(lathe([[1.15, -2.6], [1.45, -2.6], [1.45, -1.6], [1.35, -1.5], [1.35, 1.9], [1.7, 1.9], [1.7, 2.15], [1.15, 2.15], [1.15, 0.5], [0.72, 0.5], [0.72, 0.3], [1.15, 0.3], [1.15, -0.95], [0.72, -0.95], [0.72, -1.15], [1.15, -1.15]]), onX(ring(0.55, 0.72, 1.3), -1.85).translate(0, 1.15, 0), onX(ring(0.55, 1.0, 0.16), -2.5).translate(0, 1.15, 0), onX(ring(0.55, 0.72, 1.3), 1.85).translate(0, -0.35, 0), onX(ring(0.55, 1.0, 0.16), 2.5).translate(0, -0.35, 0)), 'blue')], { explode: [0, 0, 0], label: [1.0, 1.6, 0.9] });
  add('cover', 'Cover', [mesh(join(lathe([[0, 2.2], [1.7, 2.2], [1.7, 2.42], [0.5, 2.5], [0.5, 2.62], [0, 2.62]])), 'blueDark')], { explode: [0, 4.8, 0] });
  add('bolts', 'Cover bolts', [mesh(boltCircle(8, 1.5, bolt(0.18, 0.5), 2.42), 'steel')], { clip: false, explode: [0, 6.0, 0], label: [0.4, 2.6, 1.45] });
  add('guide', 'Element guide', [mesh(join(lathe([[0.2, 1.5], [0.32, 1.5], [0.32, 2.18], [0.2, 2.18]]), around(3, at(k.box(0.75, 0.1, 0.12), [0.68, 1.75, 0]))), 'steel')], { explode: [0, 3.6, 0] });
  add('piston', 'Element piston (fixed end)', [mesh(join(at(pin(0.1, 1.25, 20), [0, 1.42, 0])), 'polished')], { clip: false, explode: [0, 2.6, 0], label: [0, 1.3, 0.1] });
  add('capsule', 'Wax capsule', [mesh(join(lathe([[0.105, 1.15], [0.24, 1.15], [0.24, 0.95], [0.38, 0.9], [0.38, -0.25], [0, -0.25], [0, -0.17], [0.3, -0.17], [0.3, 0.82], [0.105, 0.88]])), 'copper')], { explode: [0, 1.2, 0], label: [0, 0.9, 0.3] });
  add('wax', 'Wax filling', [mesh(lathe([[0, -0.16], [0.29, -0.16], [0.29, 0.6], [0, 0.6]]), 'wax')], { explode: [0, 1.2, 0] });
  add('sleeve', 'Sliding sleeve', [mesh(join(lathe([[0.62, -0.95], [0.7, -0.95], [0.7, 0.42], [0.62, 0.42]]), around(4, at(k.box(0.3, 0.12, 0.1), [0.5, 0.3, 0]))), 'brass')], { explode: [0, -2.4, 0], label: [0.4, 0.3, 0.55] });
  add('spring', 'Return spring', [mesh(at(spring(0.46, 0.04, 5, 1.0), [0, -0.5, 0]), 'steel')], { clip: false, explode: [0, -3.6, 0], label: [0, -0.4, 0.46] });
  add('oring', 'O-ring', [mesh(at(ring(1.34, 1.46, 0.1), [0, 2.17, 0]), 'rubber')], { explode: [0, 4.0, 0] });
  const id = {}; P.forEach(p => { id[p.id] = p; });
  return {
    parts: P, view: [-0.6, 0.4, 1.4], section: { n: [0, 0, -1], through: [0, 0, 0] }, state: { temp: 63 }, slider: { key: 'temp', label: 'Oil temperature', min: 50, max: 80, step: 1, unit: ' °C' },
    flows: [flow('hot', 'gas', [[0.25, -3.4, 0.2], [0.5, -1.6, 0.2], [0.55, -0.98, 0.2], [0.95, -0.7, 0.2], [1.2, -0.35, 0.1], [3.4, -0.35, 0]], { n: 11, size: 0.1 }), flow('cold', 'lt', [[-3.4, 1.15, 0], [-1.2, 1.15, 0.1], [-0.8, 0.9, 0.2], [-0.72, 0.42, 0.3], [0.3, 0.1, 0.9], [1.2, -0.3, 0.2], [3.4, -0.35, 0]], { n: 12, size: 0.1 })],
    caption: s => { const o = Math.min(1, Math.max(0, (s.temp - 60) / 9)); return `${s.temp} °C: ${o <= 0 ? 'cooler port shut, all oil by-passes the cooler' : o >= 1 ? 'by-pass shut, all oil goes through the cooler' : Math.round(o * 100) + '% through the cooler, the rest by-passes'}.`; },
    update(t, dt, s, st) { const o = Math.min(1, Math.max(0, (s.temp - 60) / 9)); s.pos = s.pos ?? 0; const d = o - s.pos; s.pos += d * Math.min(1, dt * 3); s.live = Math.abs(d) > 0.004; const f = st.explodeT > 0.02 ? 0 : 1, y = -s.pos * 0.24 * f + 0.12 * f; for (const n of ['capsule', 'sleeve', 'wax']) id[n].anim.position.y = y; id.wax.anim.scale.y = 1 + s.pos * 0.14; id.spring.anim.scale.y = 1 + y * 0.8; if (st.flows && !st.stepFlows && st.flowOn) { for (const q of st.flows) q.mesh.visible = q.id === 'hot' ? s.pos < 0.97 : s.pos > 0.03; } },
  };
};
