// ABB TPS48-F33: radial compressor, mixed-flow turbine, plain bearings between them. Axis = X, air end at -X.
export default k => {
  const { part, mesh, ax, onX, at, join, ring, pin, cyl, impeller, vanes, revolve, pipe, around, bolt, hex, boltCircle, flow, rbox, THREE } = k, { PI, sin, cos } = Math;
  const P = [], add = (...a) => P.push(part(...a));
  const wheelC = impeller({ r: 0.95, h: 0.86, rh: 0.2, eye: 0.64, blades: 9, sweep: 0.95 });
  const wheelT = impeller({ r: 0.86, h: 0.74, rh: 0.2, eye: 0.64, blades: 12, splitter: false, sweep: 0.12, t: 0.03, disc: 0.06 });
  // silencer
  add('silencer', 'Filter silencer', [mesh(join(ax([[-4.1, 0.72], [-4.1, 1.5], [-4.0, 1.56], [-3.92, 1.5], [-3.92, 0.72]]), ax([[-2.36, 0.66], [-2.36, 1.5], [-2.44, 1.56], [-2.52, 1.5], [-2.6, 0.95], [-2.9, 0.72], [-2.95, 0.66]]), at(cyl(0.72, 0.18, 40), [-4.01, 0, 0], [0, 0, PI / 2]), around(6, onX(at(cyl(0.035, 1.5, 10), [1.42, 0, 0]), -3.22), 'x')), 'blue')], { explode: [-2.6, 0, 0] });
  add('felt', 'Felt sound-damping segments', [mesh(join([-3.05, -3.35, -3.65].map(x => ax([[x, 0.8], [x, 1.32], [x + 0.13, 1.32], [x + 0.13, 0.8]]))), 'black')], { explode: [-3.4, 0, 0] });
  add('filter', 'Filter ring (mat)', [mesh(ax([[-3.9, 1.5], [-3.9, 1.6], [-2.54, 1.6], [-2.54, 1.5]]), 'paper')], { explode: [-1.9, 0, 0] });
  // compressor casing: a spiral that grows toward the outlet
  const vol = (Rl, us, r0, r1, w, side) => t => { const q = r0 + (r1 - r0) * t, Rc = Rl + 0.8 * q, uc = us - side * 0.6 * q, d = Math.asin(0.6), g = 0.085 / q, a0 = PI - d + g, a1 = PI - d - g + 2 * PI, n = 22, o = [], i = []; for (let j = 0; j <= n; j++) { const a = a0 + (a1 - a0) * j / n; o.push([Rc + (q + w) * cos(a), uc + side * (q + w) * sin(a)]); i.push([Rc + q * cos(a), uc + side * q * sin(a)]); } return [...o, ...i.reverse()]; };
  const Rx = g => at(g, [0, 0, 0], [0, 0, -PI / 2]);
  add('compcasing', 'Compressor casing', [mesh(join(Rx(revolve(vol(1.55, -1.06, 0.2, 0.46, 0.08, 1), { from: 0.15, to: 0.15 + 2 * PI * 0.985, seg: 72 })), ax([[-1.26, 1.06], [-1.26, 1.64], [-1.13, 1.64], [-1.13, 1.06]]), ax([[-0.99, 1.45], [-0.99, 1.66], [-0.82, 1.66], [-0.82, 1.45]]),
    pipe([[-1.42, 0.1, 1.92], [-1.42, 1.2, 1.92], [-1.42, 2.5, 1.92]], 0.54, { ri: 0.45, seg: 28 }), at(ring(0.45, 0.74, 0.12), [-1.42, 2.5, 1.92])), 'blue')], { explode: [-0.9, 0, 0] });
  add('insert', 'Wall insert', [mesh(ax([[-2.36, 0.68], [-2.36, 1.0], [-2.2, 1.0], [-2.2, 0.86], [-1.3, 0.95], [-1.27, 1.52], [-1.12, 1.52], [-1.12, 1.0], [-1.18, 0.92], [-1.32, 0.76], [-1.55, 0.68], [-1.9, 0.655], [-2.1, 0.66]]), 'ductile')], { explode: [-1.45, 0, 0] });
  add('diffuser', 'Diffuser (vaned)', [mesh(join(ax([[-1.0, 0.99], [-1.0, 1.55], [-0.93, 1.55], [-0.93, 0.99]]), onX(vanes({ n: 17, r0: 1.04, r1: 1.48, h: 0.12, t: 0.055, lean: 0.75 }), -1.06)), 'alu')], { explode: [-0.45, 0, 0] });
  // rotor
  const sh = ax([[-1.98, 0], [-1.98, 0.1], [-1.8, 0.1], [-1.8, 0.13], [-1.02, 0.13], [-0.78, 0.2], [-0.62, 0.2], [-0.62, 0.17], [0.02, 0.17], [0.02, 0.17], [0.98, 0.17], [0.98, 0.2], [1.2, 0.24], [1.36, 0.24], [1.36, 0]]);
  add('compwheel', 'Compressor wheel', [mesh(onX(wheelC, -1.0, true), 'alu')], { clip: false, explode: [-0.75, 0, 0], label: [-1.5, 0.5, 0] });
  add('shaft', 'Rotor shaft', [mesh(join(sh, ax([[-2.07, 0], [-2.07, 0.12], [-1.96, 0.17], [-1.93, 0.17], [-1.93, 0]], 6)), 'polished')], { clip: false, explode: [0.6, 0, 0], label: [-0.1, 0, 0] });
  add('turbwheel', 'Turbine wheel', [mesh(onX(wheelT, 1.42), 'hot')], { clip: false, explode: [1.55, 0, 0], label: [1.7, 0.45, 0] });
  // bearings
  const bush = x => ax([[x - 0.17, 0.178], [x - 0.17, 0.27], [x - 0.13, 0.29], [x + 0.13, 0.29], [x + 0.17, 0.27], [x + 0.17, 0.178]]);
  add('bushc', 'Radial plain bearing, air side', [mesh(bush(-0.36), 'bronze')], { explode: [-0.35, 0.9, 0] });
  add('busht', 'Radial plain bearing, gas side', [mesh(bush(0.78), 'bronze')], { explode: [0.35, 0.9, 0] });
  add('thrust', 'Axial thrust bearing', [mesh(join(ax([[0.1, 0.2], [0.1, 0.58], [0.2, 0.58], [0.2, 0.2]]), around(6, at(rbox(0.04, 0.16, 0.13, 0.02), [0.21, 0.39, 0]), 'x')), 'brass')], { explode: [0, 1.25, 0] });
  add('thrustring', 'Thrust rings on shaft', [mesh(join(ax([[0.0, 0.172], [0.0, 0.44], [0.075, 0.44], [0.075, 0.172]]), ax([[0.235, 0.172], [0.235, 0.44], [0.31, 0.44], [0.31, 0.172]])), 'steel')], { explode: [0, 1.75, 0] });
  add('flangec', 'Bearing flange, air side', [mesh(join(ax([[-0.56, 0.3], [-0.56, 0.62], [-0.2, 0.62], [-0.2, 0.3]]), ax([[-0.92, 0.22], [-0.92, 0.98], [-0.8, 0.98], [-0.8, 0.62], [-0.56, 0.5], [-0.56, 0.3], [-0.72, 0.22]])), 'ductile')], { explode: [-0.2, 0.45, 0] });
  add('flanget', 'Bearing flange, gas side', [mesh(join(ax([[0.58, 0.3], [0.58, 0.62], [0.98, 0.62], [0.98, 0.3]]), ax([[0.98, 0.24], [0.98, 0.56], [1.12, 0.56], [1.12, 0.24]])), 'ductile')], { explode: [0.2, 0.45, 0] });
  add('seals', 'Piston-ring seals and sealing disc', [mesh(join(ax([[-0.775, 0.165], [-0.775, 0.222], [-0.735, 0.222], [-0.735, 0.165]]), ax([[-0.7, 0.165], [-0.7, 0.222], [-0.66, 0.222], [-0.66, 0.165]]), ax([[1.02, 0.17], [1.02, 0.246], [1.06, 0.246], [1.06, 0.17]]), ax([[1.08, 0.17], [1.08, 0.246], [1.1, 0.246], [1.1, 0.17]])), 'red')], { explode: [0, 2.2, 0] });
  add('bearingcasing', 'Bearing casing', [mesh(join(ax([[-0.8, 0.98], [-0.8, 1.62], [-0.66, 1.62], [-0.58, 1.1], [-0.3, 0.92], [0.75, 0.92], [1.05, 1.2], [1.18, 1.28], [1.28, 1.28], [1.28, 1.06], [1.12, 0.9], [1.0, 0.64], [0.2, 0.64], [0.2, 0.6], [0.09, 0.6], [0.09, 0.64], [-0.56, 0.64], [-0.62, 0.98]]),
    pipe([[0.05, 0.6, 0], [0.05, 1.35, 0]], 0.2, { ri: 0.08 }), at(ring(0.08, 0.3, 0.1), [0.05, 1.35, 0]), pipe([[0.05, -0.62, 0], [0.05, -1.75, 0]], 0.36, { ri: 0.26 }), at(rbox(1.5, 0.22, 1.3, 0.06), [0.05, -1.75, 0], [0, 0, 0]), ...[-1, 1].map(z => at(rbox(0.9, 0.9, 0.12, 0.05), [0.05, -1.25, z * 0.4]))), 'blue')], { explode: [0, -0.1, 0], label: [0.4, 0.8, 0] });
  add('partition', 'Partition wall (heat shield)', [mesh(ax([[1.13, 0.27], [1.13, 0.92], [1.29, 1.08], [1.34, 1.08], [1.34, 0.84], [1.22, 0.7], [1.2, 0.27]]), 'steel')], { explode: [0.75, 0, 0] });
  // turbine
  add('nozzle', 'Nozzle ring', [mesh(join(ax([[1.36, 0.92], [1.36, 1.3], [1.42, 1.3], [1.42, 0.92]]), ax([[1.62, 0.92], [1.62, 1.3], [1.68, 1.3], [1.68, 0.92]]), onX(vanes({ n: 19, r0: 0.93, r1: 1.27, h: 0.2, t: 0.075, lean: 0.7 }), 1.52)), 'bronze')], { explode: [1.05, 0, 0] });
  add('turbcasing', 'Turbine casing (two gas inlets)', [mesh(join(Rx(revolve(vol(1.34, 1.52, 0.46, 0.2, 0.09, -1), { from: 0.6, to: 0.6 + 2 * PI * 0.985, seg: 72 })), ax([[1.29, 1.1], [1.29, 1.42], [1.43, 1.42], [1.43, 1.31], [1.35, 1.31], [1.35, 1.1]]), ax([[1.62, 1.31], [1.62, 1.44], [1.98, 1.3], [2.2, 1.16], [2.2, 0.88], [1.98, 0.9], [1.76, 1.0], [1.69, 1.08], [1.69, 1.31]]),
    ...[-0.3, 0.3].map(x => pipe([[1.8 + x, -0.35, -1.72], [1.8 + x, -1.2, -1.78], [1.8 + x, -2.3, -1.78]], 0.31, { ri: 0.23, seg: 24 })), at(rbox(1.36, 0.74, 0.12, 0.2), [1.8, -2.3, -1.78], [PI / 2, 0, 0])), 'iron')], { explode: [1.9, 0, 0] });
  add('rupture', 'Rupture ring', [mesh(ax([[1.72, 0.76], [1.72, 0.96], [2.14, 0.86], [2.14, 0.76]]), 'dark')], { explode: [2.7, 0, 0] });
  add('outlet', 'Gas outlet flange and duct', [mesh(join(ax([[1.62, 0.875], [1.62, 0.92], [1.72, 0.92], [1.78, 0.74], [2.22, 0.74], [2.22, 1.18], [2.36, 1.18], [2.36, 0.8], [3.1, 0.98], [3.1, 1.2], [3.22, 1.2], [3.22, 0.9], [2.4, 0.7], [2.18, 0.655], [1.95, 0.66], [1.78, 0.72], [1.68, 0.8]])), 'iron')], { explode: [3.4, 0, 0] });
  add('clamps', 'Fastening strips and bolts', [mesh(join(around(10, onX(at(bolt(0.13, 0.22), [1.58, 0, 0]), -0.62), 'x'), around(10, onX(at(bolt(0.13, 0.22), [1.24, 0, 0]), 1.2, true), 'x', 0.2)), 'steel')], { clip: false, explode: [0.1, 0, 0], label: [-0.6, 1.1, 1.1] });
  add('sensor', 'Speed sensor', [mesh(join(at(pin(0.09, 1.0, 20), [-0.62, 0.72, -0.35], [-0.45, 0, 0]), at(hex(0.26, 0.12), [-0.62, 1.0, -0.49], [-0.45, 0, 0])), 'orange')], { clip: false, explode: [0, 1.4, -0.8] });
  add('wash', 'Water-washing pipe', [mesh(pipe([[-2.75, 1.9, 0.3], [-2.75, 0.45, 0.1], [-2.3, 0.4, 0]], 0.045), 'copper')], { clip: false, explode: [-1.6, 1.2, 0] });
  const flows = [
    ...[0, 1, 2, 3].map(i => { const a = i * PI / 2 + 0.6, y = cos(a), z = sin(a); return flow('air' + i, 'air', [[-3.2, y * 1.7, z * 1.7], [-3.2, y * 0.5, z * 0.5], [-1.9, y * 0.45, z * 0.45], [-1.25, y * 0.8, z * 0.8], [-1.06, y * 1.45, z * 1.45]], { n: 7, size: 0.06, bend: 0.4 }); }),
    flow('airout', 'air', [[-1.42, -1.8, 0.6], [-1.42, -0.9, 1.75], [-1.42, 0.3, 1.92], [-1.42, 2.7, 1.92]], { n: 9, size: 0.1, smooth: true }),
    ...[-0.3, 0.3].map((x, i) => flow('gas' + i, 'gas', [[1.8 + x, -2.6, -1.78], [1.8 + x, -0.8, -1.75], [1.75, 0.9, -1.55], [1.65, 1.5, -0.4], [1.55, 0.95, 0.2], [1.75, 0.5, 0.15], [2.3, 0.45, 0], [3.3, 0.5, 0]], { n: 14, size: 0.09, smooth: true })),
    flow('oil', 'lube', [[0.05, 1.5, 0], [0.05, 0.7, 0], [0.05, 0.35, 0.1], [0.05, -0.5, 0], [0.05, -1.9, 0]], { n: 9, size: 0.06 }),
  ];
  const rot = ['compwheel', 'shaft', 'turbwheel', 'thrustring'];
  return { parts: P, flows, view: [-0.75, 0.45, 1.5], section: { n: [0, 0, -1], through: [0, 0, 0] }, update(t, dt, s, st) { if (st.running) for (const p of P) if (rot.includes(p.id)) p.anim.rotation.x += dt * 9; } };
};
