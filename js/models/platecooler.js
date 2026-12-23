export default k => {
  const { part, mesh, at, join, onX, onZ, cyl, ring, pin, bolt, hex, rbox, slab, pipe, flow, rrect, box, THREE } = k, { PI } = Math, P = [], add = (...a) => P.push(part(...a));
  const W = 2.6, H = 5.2, ports = [[-0.85, 2.0], [0.85, 2.0], [-0.85, -2.0], [0.85, -2.0]];
  const plate = flip => { const s = [], n = 13; for (let i = 0; i < n; i++) for (const m of [-1, 1]) s.push(at(box(1.2, 0.045, 0.035), [m * 0.56, -1.32 + i * 0.22 + 0.0, 0.03], [0, 0, m * (flip ? -0.5 : 0.5)])); return join(at(slab(rrect(W, H, 0.3, ports.map(([x, y]) => ({ x, y, r: 0.34 }))), 0.03, 0, 10), [0, 0, 0]), s); };
  const gasket = flip => { const s = rrect(W - 0.12, H - 0.12, 0.28), inner = new THREE.Path(rrect(W - 0.26, H - 0.26, 0.22).getPoints(8).reverse()); s.holes.push(inner); const closed = flip ? [ports[0], ports[2]] : [ports[1], ports[3]]; return join(slab(s, 0.05, 0, 8), closed.map(([x, y]) => at(onZ(ring(0.36, 0.46, 0.05, 32, 0.01), 0), [x, y, 0]))); };
  const N = 9, gap = 0.13, z = i => (i - (N - 1) / 2) * gap;
  add('fixed', 'Fixed cover', [mesh(at(slab(rrect(W + 0.9, H + 0.9, 0.2, ports.map(([x, y]) => ({ x, y, r: 0.32 }))), 0.35, 0.03), [0, 0, z(0) - 0.3]), 'blue')], { explode: [0, 0, -2.6] });
  add('ports', 'Oil and water connections', [mesh(join(ports.map(([x, y]) => join(onZ(ring(0.32, 0.42, 0.9), z(0) - 0.85).translate(x, y, 0), onZ(ring(0.32, 0.62, 0.12), z(0) - 1.3).translate(x, y, 0)))), 'blueDark')], { explode: [0, 0, -4.2], label: [-0.85, 2.5, -1.8] });
  for (let i = 0; i < N; i++) {
    const m = (i - (N - 1) / 2) * 0.62, first = i === 3, g1 = i === 4;
    P.push(part(first ? 'plates' : 'plate' + i, 'Heat plates (stainless, herringbone)', [mesh(plate(i % 2), 'polished')], { at: [0, 0, z(i)], explode: [0, 0, m], label: first ? [-1.0, 1.0, 0] : false }));
    P.push(part(g1 ? 'gaskets' : 'gasket' + i, 'Gaskets with double seal at ports', [mesh(at(gasket(i % 2), [0, 0, 0]), 'rubber')], { at: [0, 0, z(i) + 0.055], explode: [0, 0, m + 0.26], label: g1 ? [1.2, -1.2, 0] : false }));
  }
  add('movable', 'Movable (pressure) cover', [mesh(at(slab(rrect(W + 0.9, H + 0.9, 0.2), 0.35, 0.03), [0, 0, z(N - 1) + 0.36]), 'blue')], { explode: [0, 0, 3.4] });
  add('bars', 'Guide bars', [mesh(join([H / 2 + 0.17, -H / 2 - 0.17].map(y => at(box(0.34, 0.16, 2.8), [0, y, 0.2]))), 'steel')], { clip: false, explode: [0, 0, 0], label: [0, 2.8, 1.4] });
  add('bolts', 'Tie bolts', [mesh(join([-1, 1].flatMap(x => [2.2, 0.75, -0.75, -2.2].map(y => join(onZ(cyl(0.1, 2.7, 14), 0.15).translate(x * 1.56, y, 0), onZ(hex(0.34, 0.22), z(N - 1) + 0.65).translate(x * 1.56, y, 0), onZ(hex(0.34, 0.2), z(0) - 0.58).translate(x * 1.56, y, 0))))), 'steel')], { clip: false, explode: [0, 0, 6.2], label: [1.56, 2.2, 0.9] });
  const F = [];
  for (const [i, kind, x, up] of [[2, 'lube', 0.6, -1], [4, 'lube', 0.6, -1], [3, 'lt', -0.6, 1], [5, 'lt', -0.6, 1]]) F.push(flow(kind + i, kind, [[x * 1.4, -up * 2.0, -2.6], [x * 1.4, -up * 2.0, z(i) + 0.07], [x * 0.5, 0, z(i) + 0.07], [x * 1.4, up * 2.0, z(i) + 0.07], [x * 1.4, up * 2.0, -2.6]], { n: 12, size: 0.07 }));
  return { parts: P, flows: F, view: [1.1, 0.35, -1.2], sectionView: [1.5, 0.3, 0.2], section: { n: [-1, 0, 0], through: [-0.85, 0, 0] }, update() { } };
};
