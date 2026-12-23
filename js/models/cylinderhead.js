import * as S from './shared.js';
const { rad } = S;
export default k => {
  const { part, mesh, at, join, onX, onZ, lathe, cyl, ring, pin, ball, flow, stud, spring, hex, rbox, slab, shape, pipe, box, THREE } = k, { PI } = Math, P = [], add = (...a) => P.push(part(...a)), { VX, VZ, TIP, ROCK } = S;
  add('head', 'Cylinder head casting', [mesh(S.headCasting(), 'blue')], { explode: [0, 0, 0], label: [1.5, 1.9, 2.4] });
  add('seatin', 'Inlet valve seat rings', [mesh(S.pairs(S.seat(), [-1]), 'steel')], { explode: [0, -2.2, 0] });
  add('seatex', 'Exhaust valve seat rings (water-cooled)', [mesh(join(S.pairs(S.seat(), [1])), 'brass')], { explode: [0, -2.2, 0] });
  add('inlet', 'Inlet valves', [mesh(S.pairs(at(S.valve(0.36, TIP - 0.09), [0, 0.09, 0]), [-1]), 'steel')], { clip: false, explode: [0, -4.0, 0], label: [-VX, 0.1, VZ] });
  add('exhaust', 'Exhaust valves', [mesh(S.pairs(at(S.valve(0.36, TIP - 0.09), [0, 0.09, 0]), [1]), 'hot')], { clip: false, explode: [0, -4.0, 0], label: [VX, 0.1, VZ] });
  add('guides', 'Valve guides with O-ring', [mesh(S.pairs(S.guide()), 'bronze')], { explode: [0, 1.0, 0] });
  add('springs', 'Valve springs', [mesh(S.pairs(at(spring(0.3, 0.045, 5.5, 1.1), [0, 2.9, 0])), 'steel')], { clip: false, explode: [0, 2.0, 0], label: [-VX, 2.9, VZ + 0.3] });
  add('rotocap', 'Rotocaps (valve rotators)', [mesh(S.pairs(S.rotocap()), 'dark')], { explode: [0, 2.9, 0] });
  add('cotters', 'Conical clamping pieces', [mesh(S.pairs(S.cotter()), 'brass')], { explode: [0, 3.7, 0] });
  add('guidepin', 'Yoke guide pins', [mesh(join([-1, 1].map(x => at(pin(0.1, 1.75, 20), [x * VX, 3.05, 0]))), 'polished')], { clip: false, explode: [0, 4.3, 0] });
  add('yokes', 'Yokes (valve bridges)', [mesh(join([-1, 1].map(x => at(S.yoke(), [x * VX, 0, 0]))), 'forged')], { clip: false, explode: [0, 4.9, 0], label: [-VX, TIP + 0.3, -0.2] });
  add('rockin', 'Inlet rocker arm', [mesh(S.rocker(), 'steel')], { at: [-VX, ROCK.y, ROCK.z], clip: false, explode: [-0.4, 5.6, 0.3], label: [0, 0.4, 0] });
  add('rockex', 'Exhaust rocker arm', [mesh(S.rocker(), 'steel')], { at: [VX, ROCK.y, ROCK.z], clip: false, explode: [0.4, 5.6, 0.3], label: [0, 0.4, 0] });
  add('support', 'Rocker shaft and support', [mesh(join(at(slab(shape([[-0.55, 0], [0.55, 0], [0.3, ROCK.y - 2.3 + 0.3], [-0.3, ROCK.y - 2.3 + 0.3]]), 0.42, 0.03), [0, 2.3, ROCK.z], [0, PI / 2, 0]), onX(at(pin(0.26, 1.7, 28), [0, 0, 0]), 0).translate(0, ROCK.y, ROCK.z), ...[-1, 1].map(z => at(stud(0.16, 0.5), [0, ROCK.y + 0.32, ROCK.z + z * 0.0 + z * 0.13]))), 'dark')], { clip: false, explode: [0, 5.6, 0.3], label: [0, ROCK.y - 0.8, ROCK.z] });
  add('pushrods', 'Push rods', [mesh(join([-1, 1].map(x => join(at(pin(0.1, 6.6, 18), [x * 0.5, 0, 2.42]), at(ball(0.13), [x * 0.5, 3.3, 2.42]), at(ball(0.13), [x * 0.5, -3.3, 2.42])))), 'steel')], { at: [0, ROCK.y - 3.83, 0], clip: false, explode: [0, -1.0, 2.2], label: [0.5, -2.2, 2.42] });
  add('bush', 'Fuel valve bush and locking ring', [mesh(lathe([[0.1, 0.02], [0.3, 0.02], [0.34, 0.3], [0.34, 0.55], [0.29, 0.6], [0.29, 0.34], [0.22, 0.24], [0.1, 0.18]], 32), 'copper')], { explode: [0, -1.2, 0] });
  add('injector', 'Fuel injection valve', [mesh(at(S.injectorLite(), [0, 0.02, 0]), 'orange')], { explode: [0, 3.2, 0] });
  add('indicator', 'Indicator valve', [mesh(join(pipe([[1.35, 0.9, -0.4], [2.1, 0.9, -0.4], [2.3, 1.7, -0.4], [2.3, 2.7, -0.4]], 0.09), at(hex(0.34, 0.4), [2.3, 2.75, -0.4]), at(ring(0.06, 0.16, 0.5), [2.3, 3.15, -0.4]), at(pin(0.05, 0.7, 12), [2.3, 2.8, -0.05], [PI / 2, 0, 0])), 'brass')], { clip: false, explode: [1.6, 0, 0], label: [2.3, 3.0, -0.4] });
  add('studs', 'Head studs and nuts (M39)', [mesh(join(S.STUDS.map(([x, z]) => at(stud(0.39, 5.2, 0.5), [x, 2.3, z]))), 'steel')], { clip: false, explode: [0, 1.4, 0], label: [-1.3, 2.7, 1.32] });
  add('cover', 'Cylinder head cover', [mesh(join(at(slab(k.rrect(3.1, 4.5, 0.4), 0.09, 0), [0, 6.35, 0.6], [PI / 2, 0, 0]), S.plateAt(2.32, 6.35, [{ w: 2.92, h: 4.3, y: -0.6, r: 0.32 }], 3.1, -1.65, 2.85, 0.4), at(pipe([[-0.5, 6.4, 0.6], [-0.5, 6.75, 0.6], [0.5, 6.75, 0.6], [0.5, 6.4, 0.6]], 0.07))), 'glass', { color: 0xf0f3f6, opacity: 0.22 })], { cap: false, explode: [0, 9.4, 0] });
  const id = {}; P.forEach(p => { id[p.id] = p; });
  const flows = [flow('air', 'air', [[-0.62, -0.6, -2.12], [-0.62, 1.12, -2.12], [-0.48, 1.12, -0.4], [-0.48, 0.3, -0.45], [-0.48, -0.6, -0.45]], { n: 9, size: 0.09 }), flow('gas', 'gas', [[0.48, -0.6, -0.45], [0.48, 0.4, -0.45], [0.48, 1.12, -0.5], [0.48, 1.12, -3.7]], { n: 10, size: 0.09 }), flow('water', 'ht', [[1.2, -0.4, 1.6], [1.2, 0.8, 1.6], [0.2, 0.75, 0.9], [-1.1, 1.3, 1.2], [-1.2, 1.7, -1.0], [-1.7, 1.75, -1.2]], { n: 11, size: 0.08 }), flow('oil', 'lube', [[1.45, 0, 2.3], [1.45, 2.2, 2.3], [0.2, 2.6, 1.3], [0, ROCK.y, ROCK.z], [-0.48, ROCK.y, 0.4], [-0.48, TIP, 0]], { n: 10, size: 0.07 })];
  return {
    parts: P, flows, view: [-0.9, 0.55, 1.4], section: { n: [0, 0, -1], through: [0, 0, 0] }, state: { angle: 0 }, scrub: { key: 'angle', label: 'Crank angle', min: 0, max: 719, unit: '°' },
    caption: s => { const a = S.wrap(s.angle), i = S.valveLift(a, 'in'), e = S.valveLift(a, 'ex'); return `Inlet ${i > .02 ? 'open ' + Math.round(i * 100) + '%' : 'shut'}, exhaust ${e > .02 ? 'open ' + Math.round(e * 100) + '%' : 'shut'}`; },
    update(t, dt, s, st) {
      if (st.running) s.angle = (s.angle + dt * 130) % 720; const li = S.valveLift(s.angle, 'in') * 0.3, le = S.valveLift(s.angle, 'ex') * 0.3, f = st.explodeT > 0.02 ? 0 : 1;
      id.inlet.anim.position.y = -li * f; id.exhaust.anim.position.y = -le * f; id.rockin.anim.rotation.x = -li / 1.25 * f; id.rockex.anim.rotation.x = -le / 1.25 * f;
      // springs, caps, cotters, yokes and push rods move in inlet/exhaust groups; shown with the mean of each side for the shared parts
      const G = [['springs', 'y'], ['rotocap'], ['cotters'], ['yokes'], ['pushrods']]; for (const [n] of G) splitSides(id[n], li * f, le * f, n);
    },
  };
  // Shift vertices of left (inlet) and right (exhaust) halves separately, so one named part can still move as two.
  function splitSides(p, li, le, n) {
    for (const m of p.anim.children) { if (!m.isMesh || m.userData.stencil) continue; const a = m.geometry.attributes.position; m.userData.rest ??= a.array.slice(); if (m.userData.l0 === li && m.userData.l1 === le) continue; m.userData.l0 = li; m.userData.l1 = le; const r = m.userData.rest, o = a.array; for (let i = 0; i < r.length; i += 3) { const l = r[i] < 0 ? li : le, y = r[i + 1]; o[i + 1] = n === 'pushrods' ? y + l : n === 'springs' ? y - l * (y - 2.35) / 1.1 : y - l; } a.needsUpdate = true; }
  }
};
