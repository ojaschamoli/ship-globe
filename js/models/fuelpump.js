import * as S from './shared.js';
const { rad } = S;
export default k => {
  const { part, mesh, at, join, onX, onZ, lathe, revolve, cyl, ring, pin, ball, bolt, cap, spring, hex, rbox, slab, pipe, flow, gear, around, shape, circleShape, box, THREE } = k, { PI, sin, cos, min, max } = Math, P = [], add = (...a) => P.push(part(...a));
  const R = 0.36; // plunger radius (enlarged)
  add('housing', 'Pump housing', [mesh(join(lathe([[0.72, 0.9], [1.05, 0.9], [1.05, 2.35], [0.72, 2.35]]), lathe([[0.86, -2.6], [1.16, -2.6], [1.16, -0.75], [1.3, -0.7], [1.3, -0.35], [1.1, -0.3], [1.05, 0.9], [0.8, 0.9], [0.8, -0.2], [0.86, -0.3]]), at(slab(k.rrect(3.0, 3.0, 0.4, [{ r: 1.12 }, ...[-1, 1].flatMap(x => [-1, 1].map(y => ({ x: x * 1.15, y: y * 1.15, r: 0.13 })))]), 0.3, 0.03), [0, -0.52, 0], [PI / 2, 0, 0]),
    ...[-1, 1].map(s => at(ring(0.2, 0.36, 0.42), [s * 1.18, 1.55, 0], [0, 0, PI / 2])), at(rbox(1.0, 0.62, 0.62, 0.1), [0, 0.35, 1.12])), 'blue')], { explode: [0, 0, 0], label: [0.2, 2.3, 1.0] });
  add('barrel', 'Barrel', [mesh(join(revolve(t => [[0.365, -0.15], [0.66, -0.15], [0.66, 0.85], [0.7, 0.9], [0.7, 1.4], [0.7, 1.41], [0.365, 1.41]], {}), lathe([[0.365, 1.69], [0.7, 1.69], [0.7, 2.5], [0.365, 2.5]]), ...[0, PI].map(a => revolve(t => [[0.365, 1.41], [0.7, 1.41], [0.7, 1.69], [0.365, 1.69]], { from: a + 0.24, to: a + PI - 0.24, seg: 24 }))), 'steel')], { explode: [0, 2.6, 0] });
  const helix = t => { const e = t > 0.94 ? 1.499 : 1.18 - 0.62 * t; return [[0, 1.5], [R * (t > .94 ? .72 : 1), 1.5], [R * (t > .94 ? .72 : 1), e], [R * 0.72, e], [R * 0.72, 0.5], [R, 0.5], [R, -1.35], [0.2, -1.38], [0.2, -1.6], [0.34, -1.62], [0.34, -1.78], [0, -1.78]]; };
  add('plunger', 'Plunger with control edge', [mesh(join(revolve(helix, { seg: 90 }), ...[-1, 1].map(s => at(rbox(0.32, 0.28, 0.14, 0.03), [s * 0.42, -1.05, 0]))), 'polished')], { clip: false, explode: [0, -2.0, 0], label: [0, 0.6, 0.33] });
  add('sleeve', 'Control sleeve', [mesh(join(lathe([[0.68, 0.05], [0.74, 0.05], [0.74, 0.6], [0.68, 0.6]]), lathe([[0.56, -1.0], [0.74, -1.0], [0.74, 0.05], [0.68, 0.05], [0.68, -0.16], [0.56, -0.2]]), at(gear(0.82, 0.3, 36, 0.735), [0, 0.35, 0], [PI / 2, 0, 0])), 'brass')], { explode: [0, -3.4, 0] });
  add('rack', 'Control rack', [mesh(join(at(pin(0.16, 4.2, 20), [0.5, 0.35, 1.02], [0, 0, PI / 2]), ...Array.from({ length: 16 }, (_, i) => at(box(0.07, 0.24, 0.1), [-0.62 + i * 0.143, 0.35, 0.86])), at(rbox(0.34, 0.34, 0.12, 0.08), [2.62, 0.35, 1.02])), 'steel')], { clip: false, explode: [2.2, 0, 1.4] });
  add('stopcyl', 'Pneumatic stop cylinder', [mesh(join(onX(lathe([[0.18, 0], [0.38, 0], [0.38, 0.8], [0, 0.8], [0, 0.68], [0.28, 0.68], [0.28, 0.1], [0.18, 0.1]]), -1.75, true).translate(0, 0.35, 1.02), pipe([[-2.3, 0.6, 1.02], [-2.3, 1.2, 1.02]], 0.06)), 'red')], { explode: [-1.4, 0, 1.4] });
  add('upperseat', 'Upper spring seat', [mesh(ring(0.76, 0.98, 0.1), 'dark')], { at: [0, -0.16, 0], explode: [0, -4.0, 0] });
  add('spring', 'Plunger spring', [mesh(spring(0.86, 0.085, 5, 1.4, 12), 'steel')], { at: [0, -0.92, 0], clip: false, explode: [0, -4.4, 0], label: [0, 0.2, 0.9] });
  add('lowerseat', 'Lower spring seat', [mesh(join(ring(0.24, 0.98, 0.1)), 'dark')], { at: [0, -1.66, 0], explode: [0, -4.8, 0] });
  add('thrustplate', 'Thrust plate (sets timing)', [mesh(cyl(0.6, 0.1, 40), 'orange')], { at: [0, -1.84, 0], explode: [0, -5.3, 0] });
  add('tappet', 'Roller tappet', [mesh(join(lathe([[0, -1.9], [0.84, -1.9], [0.84, -2.35], [0, -2.35]]), ...[-1, 1].map(s => at(slab(shape([[-0.6, 0.6], [0.6, 0.6], [0.5, -0.4], [-0.5, -0.4]], [{ r: 0.19 }]), 0.22, 0), [s * 0.42, -2.75, 0], [0, PI / 2, 0]))), 'ductile')], { explode: [0, -5.9, 0] });
  add('roller', 'Roller and pin', [mesh(join(at(ring(0.2, 0.46, 0.5, 40), [0, -2.75, 0], [0, 0, PI / 2]), onX(pin(0.185, 1.1, 24), 0).translate(0, -2.75, 0)), 'polished')], { clip: false, explode: [0, -6.8, 0] });
  add('cam', 'Fuel cam', [mesh(join(S.camGeo(0.95, 0.72, 62, 0.6, 0.42, 0.12), onX(cyl(0.42, 2.0, 32), 0)), 'forged')], { at: [0, -4.16, 0], clip: false, explode: [0, -7.6, 0] });
  add('dvcase', 'Delivery valve case', [mesh(join(lathe([[0.34, 2.52], [1.05, 2.52], [1.05, 2.9], [0.72, 2.95], [0.72, 3.75], [0.14, 3.75], [0.14, 3.5], [0.34, 3.35]])), 'ductile')], { explode: [0, 5.6, 0] });
  add('dvalve', 'Delivery valve', [mesh(lathe([[0.1, 2.5], [0.24, 2.5], [0.3, 2.62], [0.3, 2.74], [0.16, 2.8], [0.16, 2.92], [0.1, 2.92]], 32), 'brass')], { explode: [0, 3.4, 0] });
  add('dspring', 'Delivery valve spring', [mesh(spring(0.24, 0.035, 5, 0.5), 'steel')], { at: [0, 3.08, 0], clip: false, explode: [0, 4.8, 0], label: [0, 0, 0.24] });
  add('retvalve', 'Return (constant pressure) valve', [mesh(join(at(ball(0.085), [0, 2.55, 0]), at(spring(0.06, 0.012, 5, 0.26, 8), [0, 2.74, 0])), 'copper')], { clip: false, explode: [0, 4.1, 0] });
  add('dvbolts', 'Case bolts (M14 × 6)', [mesh(join(around(6, at(cap(0.14, 0.5), [0.89, 2.9, 0]))), 'steel')], { clip: false, explode: [0, 6.6, 0] });
  add('deflector', 'Deflectors', [mesh(join([-1, 1].map(s => at(join(at(hex(0.62, 0.24), [0, 0.24, 0]), at(cyl(0.2, 0.62, 24), [0, -0.18, 0])), [s * 1.42, 1.55, 0], [0, 0, -s * PI / 2]))), 'steel')], { explode: [1.4, 1.2, 0], label: [1.7, 1.55, 0.2] });
  add('fuel', 'Fuel in pump gallery', [mesh(join(lathe([[0.715, 0.98], [0.795, 0.98], [0.795, 2.0], [0.715, 2.0]], 40)), 'glass', { color: k.FLOW.fuel, opacity: 0.5 })], { cap: false });
  const id = {}; P.forEach(p => { id[p.id] = p; }); const Cb = S.camLift, lift = a => Cb(a, 62, 0.12) * 0.72, up = ['plunger', 'lowerseat', 'thrustplate', 'tappet', 'roller'];
  return {
    parts: P, view: [0.7, 0.35, 1.5], section: { n: [0, 0, -1], through: [0, 0, 0] }, fit: undefined, state: { cam: 300, rack: 22.5 }, slider: { key: 'rack', label: 'Fuel rack index', min: 0, max: 26, step: 0.5, unit: ' mm' },
    flows: [flow('feed', 'fuel', [[-2.4, 1.55, 0], [-1.2, 1.55, 0], [-0.76, 1.55, 0], [-0.2, 1.6, 0]], { n: 6, size: 0.08 }), flow('hp', 'spray', [[0, 1.7, 0], [0, 2.6, 0], [0, 3.3, 0], [0, 4.6, 0]], { n: 7, size: 0.08 }), flow('spill', 'fuel', [[0.1, 1.3, 0], [0.5, 1.55, 0], [1.1, 1.55, 0], [2.4, 1.55, 0]], { n: 6, size: 0.08 }), flow('stopair', 'start', [[-2.3, 1.8, 1.02], [-2.3, 0.6, 1.02], [-2.0, 0.35, 1.02], [-1.5, 0.35, 1.02]], { n: 5, size: 0.07 })],
    caption: s => s.rack <= 1 ? 'Rack 0 mm: the vertical slot faces the port, so no pressure builds. The engine stops.' : `Rack ${s.rack} mm: ${s.phase || 'plunger down, barrel filling'}. ${s.rack >= 24 ? 'Near the overload stop.' : s.rack >= 22 ? 'About full load at shop test.' : s.rack >= 17 ? 'About 75% load at shop test.' : s.rack >= 13.5 ? 'About 50% load at shop test.' : s.rack >= 9 ? 'About 25% load at shop test.' : 'Idle or no load.'}`,
    update(t, dt, s, st) {
      if (st.running) s.cam = (s.cam + dt * 95) % 360; const ang = S.wrap(s.cam, 360), l = lift(ang > 180 ? ang - 360 : ang); const apart = st.explodeT > 0.02 ? 0 : 1;
      id.cam.anim.rotation.x = -rad(s.cam); for (const n of up) id[n].anim.position.y = l * apart; id.spring.anim.scale.y = 1 - l / 1.4 * apart; id.spring.anim.position.y = l / 2 * apart; id.roller.anim.rotation.x = 0;
      const rot = -(s.rack / 26) * 1.7; id.plunger.anim.rotation.y = rot; id.sleeve.anim.rotation.y = rot; id.rack.anim.position.x = -(s.rack - 13) / 26 * 1.0;
      const top = 1.5 + l, rising = ang > 180, shut = top > 1.69, eff = 0.08 + s.rack / 26 * 0.5, spill = l > 0.19 + eff; const inj = rising && shut && !spill && s.rack > 1; s.inj = inj;
      s.phase = !shut ? 'ports open, barrel filling' : inj ? 'ports shut, fuel is being injected' : rising ? 'control edge has opened the port, pressure spilled' : 'plunger returning';
      id.dvalve.anim.position.y = inj ? 0.1 : 0;
    },
  };
};
