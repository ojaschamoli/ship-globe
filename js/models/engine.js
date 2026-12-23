// The complete 6H21/32 generating set, 720 rpm. Free end -X, generator end +X, camshaft and control side +Z.
import * as S from './shared.js';
import turbo from './turbocharger.js';
const { rad, D, FIRE, TIMING: T } = S;
export default k => {
  const { part, mesh, mat, at, join, onX, onZ, ax, lathe, revolve, cyl, ring, pin, ball, bolt, hex, box, rbox, slab, shape, pipe, spring, gear, stud, around, flow, rrect, THREE } = k, { PI, sin, cos } = Math, P = []; k.detail(0.5);
  const N = 6, xs = Array.from({ length: N }, (_, i) => i * D.pitch), offs = xs.map((_, i) => -FIRE[i + 1]), XE = S.X(6) + 0.43, XF = S.X(0) - 0.43, TOP = S.TOP;
  const add = (id, name, mod, m, o = {}) => { const p = part(id, name, m, o); p.module = mod; P.push(p); };
  const each = g => join(xs.map(x => at(g, [x, 0, 0])));
  // structure
  add('frame', 'Common base frame and sump', 'block', [mesh(S.baseFrame(-6.6, 34.4, -1.62, -6.0, 4.5, 4.56), 'blueDark')], { explode: [0, -5, 0], label: [12, -4, 4.5] });
  add('mounts', 'Resilient mounts', 'block', [mesh(join([-5, 3, 11, 19, 27, 33].flatMap(x => [-1, 1].map(z => at(join(S.mount(), S.mountRubber()), [x, -7.3, z * 4.1])))), 'black')], { explode: [0, -7.5, 0], label: [3, -6.6, 5.0] });
  add('block', 'Engine block', 'block', [mesh(S.blockGeo(N), 'blue')], { explode: [0, 0, 0], label: [12, 3.2, 3.2] });
  add('caps', 'Main bearings and caps', 'crankshaft', [mesh(join(Array.from({ length: N + 1 }, (_, i) => at(S.mainCap(), [S.X(i), 0, 0]))), 'ductile')], { explode: [0, -2.4, 0] });
  add('doors', 'Crankcase covers', 'block', [mesh(join(xs.map(x => at(S.door(2.75, 3.3), [x, 0.75, 3.17]))), 'grey')], { explode: [0, 0, 5], label: [9.9, 1.4, 3.3] });
  add('relief', 'Crankcase relief valves', 'block', [mesh(join([1, 4].map(i => at(S.reliefValve(), [xs[i], 0.75, -3.2], [0, PI, 0]))), 'red')], { explode: [0, 0, -4], label: [3.3, 1.6, -3.5] });
  add('camcovers', 'Camshaft room covers', 'camshaft', [mesh(join(xs.map(x => at(S.door(2.75, 1.95), [x, 5.55, 4.52]))), 'grey')], { explode: [0, 0, 5], label: [13.2, 5.9, 4.6] });
  add('pumpcovers', 'Fuel pump covers', 'fuelpump', [mesh(join(xs.map(x => at(rbox(3.2, 4.3, 0.12, 0.12), [x, 9.0, 5.15], [-0.1, 0, 0]))), 'white')], { explode: [0, 0, 6], label: [16.5, 9.4, 5.2] });
  // running gear
  add('crank', 'Crankshaft', 'crankshaft', [mesh(S.crankshaft(offs, { front: 2.4, back: 3.0 }), 'forged')], { clip: false, explode: [0, -3.4, 0], label: [8.2, 1.0, 0] });
  add('weights', 'Counterweights', 'crankshaft', [mesh(S.counterweights(offs), 'dark')], { clip: false, explode: [0, -3.4, 0], label: false });
  const rg = S.rodLite(), pg = S.pistonLite();
  add('rods', 'Connecting rods', 'piston', xs.map(x => { const m = mesh(rg, 'forged'); m.position.x = x; return m; }), { clip: false, explode: [0, 5.5, 0], label: [3.3, 4.5, 0.4] });
  add('pistons', 'Pistons', 'piston', xs.map(x => { const m = mesh(pg, 'steel'); m.position.x = x; return m; }), { explode: [0, 5.5, 0], label: [6.6, 9, 0.9] });
  add('liners', 'Cylinder liners', 'combustion', [mesh(each(at(S.liner(), [0, TOP, 0])), 'iron')], { explode: [0, 10.5, 0], label: [0, 6, 1.0] });
  add('jackets', 'Water jackets', 'combustion', [mesh(each(at(S.jacket(), [0, TOP, 0])), 'blue')], { explode: [0, 13, 0], label: [3.3, 8.6, 1.6] });
  add('gas', 'Combustion', 'combustion', xs.map(x => { const m = mesh(at(cyl(1.02, 1, 28), [0, -0.5, 0]), mat('glass', { color: 0xffa040, opacity: 0.6, emissive: 0xff6a13, emissiveIntensity: 0.4 })); m.position.set(x, TOP + 0.02, 0); return m; }), { cap: false });
  add('heads', 'Cylinder heads', 'cylinderhead', [mesh(each(at(S.headCasting(), [0, TOP + 0.03, 0])), 'blue')], { explode: [0, 17.5, 0], label: [9.9, 11, 2.6] });
  const vg = x => join([-1, 1].map(z => at(join(S.valve(0.36, 3.86), at(spring(0.3, 0.05, 5, 1.1, 6), [0, 2.85, 0]), at(S.rotocap(), [0, -0.1, 0])), [x * S.VX, 0.12, z * S.VZ])));
  add('valves', 'Inlet and exhaust valves', 'cylinderhead', xs.flatMap(x => [-1, 1].map(s => { const m = mesh(vg(s), s < 0 ? 'steel' : 'hot'); m.position.set(x, TOP, 0); return m; })), { clip: false, explode: [0, 19.5, 0], label: [13.2, 12.6, 0.5] });
  add('rockers', 'Rocker gear', 'cylinderhead', [mesh(each(join([-1, 1].map(s => join(at(S.rocker(), [s * S.VX, TOP + S.ROCK.y, S.ROCK.z]), at(S.yoke(), [s * S.VX, TOP, 0]))), at(k.box(0.4, 2.9, 0.8), [0, TOP + 3.6, S.ROCK.z]))), 'dark')], { clip: false, explode: [0, 22, 0], label: [0, TOP + 5.2, 1] });
  add('injectors', 'Fuel injection valves', 'injector', [mesh(each(join(at(S.injectorLite(), [0, TOP, 0]), pipe([[0, TOP + 2.95, 0], [0, TOP + 3.3, 0], [0, TOP + 3.3, 3.3], [0, TOP + 1.9, 3.3]], 0.13, { bend: 0.4 }))), 'orange')], { clip: false, explode: [0, 24.5, 0], label: [16.5, TOP + 3.3, 1.8] });
  add('headcovers', 'Cylinder head covers', 'cylinderhead', [mesh(each(join(at(slab((() => { const s = shape([[-2.7, 0], [-2.7, 2.2], [-2.0, 3.4], [0.9, 3.4], [1.9, 2.5], [1.9, 0], [1.8, 0], [1.8, 2.45], [0.86, 3.3], [-1.95, 3.3], [-2.6, 2.17], [-2.6, 0]]); return s; })(), 3.14, 0), [0, TOP + 2.35, 0.25], [0, PI / 2, 0]), ...[-1, 1].map(s => at(slab(shape([[-2.68, 0], [-2.68, 2.2], [-1.98, 3.38], [0.88, 3.38], [1.88, 2.48], [1.88, 0]]), 0.08, 0), [s * 1.53, TOP + 2.35, 0.25], [0, PI / 2, 0])), pipe([[-0.6, TOP + 5.7, 0.9], [-0.6, TOP + 6.15, 0.9], [0.6, TOP + 6.15, 0.9], [0.6, TOP + 5.7, 0.9]], 0.09))), 'white')], { explode: [0, 28, 0], label: [3.3, TOP + 5.3, 2] });
  // camshaft and drive
  const cb = 0.78, lobes = join(xs.flatMap((x, i) => [[-0.92, (T.inOpen + T.inClose) / 2, (T.inClose - T.inOpen) / 4], [0, 10, 42], [0.92, (T.exOpen + T.exClose) / 2, (T.exClose - T.exOpen) / 4]].map(([dx, q, h]) => at(S.camGeo(cb, 0.36, h, 0.46, 0.4, 0.2), [x + dx, 0, 0], [rad(FIRE[i + 1] / 2 + q / 2), 0, 0]))));
  add('camshaft', 'Camshaft', 'camshaft', [mesh(join(lobes, onX(cyl(0.52, XE - XF + 1.6, 28), (XE + XF) / 2 + 0.6), Array.from({ length: N + 1 }, (_, i) => onX(cyl(0.9, 0.5, 32), S.X(i)))), 'forged')], { at: [0, ...S.CAM], explode: [0, 0, 7.5], label: [6.6, 0.9, 0] });
  const R = { crank: 1.95, big: 1.95 * 60 / 42, small: 1.925, cam: 2.695 }, d1 = R.crank + R.big, d2 = R.small + R.cam, dc = Math.hypot(...S.CAM), a1 = Math.acos((d1 * d1 + dc * dc - d2 * d2) / (2 * d1 * dc)), aC = Math.atan2(S.CAM[1], S.CAM[0]), I = [d1 * cos(aC - a1), d1 * sin(aC - a1)], GX = XE + 0.75, rx = [0, PI / 2, 0];
  add('gearcrank', 'Crankshaft gear', 'camshaft', [mesh(at(gear(R.crank, 0.5, 42, 1.02), [GX, 0, 0], rx), 'steel')], { clip: false, explode: [3, -3.4, 0], label: false });
  add('gears', 'Timing gears', 'camshaft', [mesh(join(at(gear(R.big, 0.5, 60, 0.6, { web: 0.24, holes: 6 }), [GX, 0, 0], rx), at(gear(R.small, 0.5, 35, 0.6), [GX + 0.6, 0, 0], rx)), 'polished')], { at: [0, ...I], clip: false, explode: [3, 2, 0], label: [GX, 2.2, 1.0] });
  add('gearcam', 'Camshaft gear', 'camshaft', [mesh(at(gear(R.cam, 0.5, 49, 0.5, { web: 0.24, holes: 6 }), [GX + 0.6, 0, 0], rx), 'polished')], { at: [0, ...S.CAM], clip: false, explode: [3, 4, 3], label: false });
  add('gearcase', 'Gear case and flywheel cover', 'camshaft', [mesh(join(at((() => { const s = rrect(8.0, 10.6, 0.6); s.holes.push(new THREE.Path(rrect(7.4, 10.0, 0.5).getPoints(8).reverse())); return slab(s, 1.9, 0, 8); })(), [XE + 1.0, 3.4, 0.3], rx), at(slab(rrect(8.0, 10.6, 0.6, [{ x: 0.3, y: -3.4, r: 1.7 }]), 0.22, 0), [XE + 2.0, 3.4, 0.3], rx)), 'blue')], { explode: [6, 0, 0], label: [XE + 1.2, 8.4, 3.4] });
  // fuel
  add('fuelpumps', 'Fuel injection pumps', 'fuelpump', [mesh(each(at(join(lathe([[0, 0], [0.85, 0], [0.85, 0.5], [0.95, 0.5], [0.95, 2.4], [0.7, 2.6], [0.7, 3.4], [0.35, 3.55], [0.35, 3.95], [0, 3.95]], 32), at(rbox(1.9, 0.26, 1.7, 0.2), [0, 0.35, 0])), [0, 7.55, 3.62])), 'steel')], { explode: [0, 5, 6.5], label: [9.9, 10, 4.3] });
  add('fuelrail', 'Fuel feed pipes', 'fuelfilter', [mesh(join(pipe([[-4.4, 2.6, 4.6], [-2.6, 2.6, 4.75], [-2.6, 9.2, 4.75], [17.6, 9.2, 4.75]], 0.14), pipe([[-4.4, 3.2, 4.4], [-2.9, 3.2, 4.7], [-2.9, 9.7, 4.75], [17.6, 9.7, 4.75]], 0.14)), 'orange', { color: k.FLOW.fuel })], { clip: false, explode: [0, 5, 8], label: [-2.6, 7, 4.8] });
  add('linkage', 'Fuel control shaft', 'governor', [mesh(join(onX(cyl(0.12, XE + 2.4 - XF, 14), (XE + XF) / 2 + 1.2).translate(0, 7.35, 4.85), each(at(rbox(0.16, 1.1, 0.16, 0.05), [0.6, 7.8, 4.85])), pipe([[XE + 2.4, 7.35, 4.85], [XE + 2.4, 9.6, 4.6]], 0.08)), 'steel')], { clip: false, explode: [0, 3, 8.6], label: [15, 7.4, 4.9] });
  add('governor', 'Governor UG-25+', 'governor', [mesh(at(join(at(rbox(2.3, 3.6, 2.1, 0.2), [0, 1.8, 0]), at(rbox(2.0, 1.7, 1.8, 0.15), [0, 4.3, 0]), at(lathe([[0, -0.8], [0.9, -0.8], [0.9, 0], [0, 0]], 28))), [XE + 1.1, 9.6, 3.0]), 'grey'), mesh(at(rbox(1.9, 2.0, 0.12, 0.1), [XE + 1.1, 13.4, 4.12]), 'white')], { clip: false, explode: [4, 6, 3], label: [XE + 1.1, 14.6, 3.6] });
  // air and gas
  const tc = turbo(k), pick = ['silencer', 'filter', 'compcasing', 'bearingcasing', 'turbcasing', 'outlet', 'compwheel', 'turbwheel', 'shaft', 'insert'], TP = [-4.6, 12.9, -0.4];
  const tm = pick.map(n => { const p = tc.parts.find(q => q.id === n), g = join(p.anim.children.map(m => m.geometry)), m = mesh(at(g, [0, 0, 0], [0, PI / 2, 0]), p.anim.children[0].material); return m; });
  add('turbo', 'Turbocharger TPS48', 'turbocharger', tm, { at: TP, explode: [-6, 6, 0], label: [0.2, 1.6, 0.6] });
  add('exhaust', 'Exhaust pipes (two groups of three)', 'turbocharger', [mesh(join(...[[[0, 1, 2], 11.0, -3.8], [[3, 4, 5], 12.0, -4.5]].map(([c, y, z], j) => join(pipe([[xs[c[2]] + 0.6, y, z], [-2.2, y, z], [-4.6 + (j ? 0.35 : -0.35), y - 0.6, z + (j ? 2.0 : 1.3)], [-4.6 + (j ? 0.35 : -0.35), 10.8, -2.2]], 0.42, { ri: 0.34, bend: 1.2 }), c.map(i => pipe([[xs[i] + S.VX, TOP + 1.15, -2.95], [xs[i] + S.VX, TOP + 1.15, z + 0.75], [xs[i] + S.VX, y, z]], 0.36, { bend: 0.3 })), c.map(i => join([0, 1, 2, 3].map(q => onX(ring(0.4, 0.54, 0.1, 28), xs[i] - 1.1 + q * 0.18).translate(0, y, z))))))), 'hot')], { explode: [0, 6, -8], label: [8, 12.3, -4.4] });
  add('stack', 'Exhaust outlet with expansion bellows', 'turbocharger', [mesh(join(pipe([[-4.6, 12.9, -3.6], [-4.6, 12.9, -5.2], [-4.6, 16.4, -5.2]], 1.0, { ri: 0.88, bend: 1.3, seg: 28 }), at(ring(0.88, 1.6, 0.18), [-4.6, 18.4, -5.2]), Array.from({ length: 9 }, (_, i) => at(ring(0.95, 1.16, 0.13), [-4.6, 16.5 + i * 0.2, -5.2]))), 'steel')], { explode: [-6, 10, -3], label: [-4.6, 17.6, -4.2] });
  add('aircooler', 'Charge air cooler', 'aircooler', [mesh(join(at(rbox(3.2, 3.9, 4.6, 0.2), [-4.4, 7.4, -0.8]), pipe([[-4.6 + 1.7, 11.4, 1.0], [-2.9, 10.0, 1.0], [-3.6, 9.2, 0.4]], 0.5)), 'grey')], { explode: [-7, 2, -3], label: [-4.4, 9.2, 1.4] });
  add('airpipe', 'Charge air duct to block', 'aircooler', [mesh(at(rbox(1.2, 2.0, 1.7, 0.1), [-2.4, 5.4, -2.7]), 'blue')], { explode: [-3, 0, -6], label: false });
  // free-end feed module
  add('feedblock', 'Feed block (free end)', 'lubepump', [mesh(join(at(rbox(1.0, 9.6, 8.0, 0.3), [-2.75, 2.8, 0]), at(rbox(2.6, 2.2, 8.0, 0.2), [-4.2, 4.3, 0])), 'blueDark')], { explode: [-5, 0, 0], label: [-3.4, 4.4, 4.0] });
  const PX = -4.9;
  add('damper', 'Vibration damper and pump drive gear', 'crankshaft', [mesh(join(onX(pin(2.2, 0.7, 56), -3.7), at(gear(1.9, 0.4, 44, 0.6), [-3.1, 0, 0], rx)), 'dark')], { explode: [-8, 0, 0], label: [-3.9, 1.6, 1.2] });
  add('lopump', 'Lubricating oil pump', 'lubepump', [mesh(join(onX(pin(0.95, 1.7, 36), PX + 0.2).translate(0, -0.2, 2.9), at(rbox(1.4, 1.2, 1.3, 0.2), [PX - 0.2, 0.9, 2.9])), 'blue')], { explode: [-10, 0, 1], label: [PX - 0.4, 0.4, 3.6] });
  add('waterpumps', 'HT and LT water pumps', 'waterpump', [mesh(join([[2.2, -2.4], [-0.2, -2.7]].map(([y, z]) => join(onX(lathe([[0, 0], [1.0, 0], [1.15, 0.3], [1.0, 0.75], [0.5, 0.8], [0.45, 1.5], [0.62, 1.5], [0.62, 1.65], [0, 1.65]], 36), PX + 0.7, true).translate(0, y, z), pipe([[PX + 0.3, y, z - 0.9], [PX + 0.3, y - 1.4, z - 1.3]], 0.34)))), 'blue')], { explode: [-10, 0, -2], label: [PX - 0.6, 2.4, -1.6] });
  add('locooler', 'Lubricating oil cooler (plate type)', 'platecooler', [mesh(join(at(rbox(1.7, 2.0, 3.4, 0.12), [PX, -3.0, 0]), [-1, 1].flatMap(s => [-0.7, 0.7].map(y => at(cyl(0.1, 3.9, 10), [PX + s * 0.95, -3.0 + y, 0], [PI / 2, 0, 0])))), 'steel')], { explode: [-9, -3, 0], label: [PX, -2.1, 1.4] });
  add('lofilter', 'Lubricating oil filters', 'lubefilter', [mesh(join([-1, 1].map(s => at(lathe([[0, 0], [0.75, 0], [0.8, 0.1], [0.8, 2.6], [0.9, 2.65], [0.9, 2.9], [0.2, 3.05], [0, 3.05]], 36), [PX + 0.2 + s * 0.85, 2.0, 4.6]))), 'blue')], { clip: false, explode: [-8, 0, 5], label: [PX - 0.6, 4.4, 5.2] });
  add('thermostats', 'Thermostatic valves', 'thermostat', [mesh(join([1.0, -1.2].map(z => join(at(cyl(0.62, 1.6, 28), [PX - 0.3, 5.0, z]), onX(cyl(0.4, 1.4, 20), PX - 0.9).translate(0, 5.0, z)))), 'grey')], { explode: [-10, 3, 0], label: [PX - 1.2, 5.4, 1.0] });
  add('fuelfilter', 'Fuel oil filter', 'fuelfilter', [mesh(join([-1, 1].map(s => at(lathe([[0, 0], [0.5, 0.2], [0.55, 1.9], [0.62, 1.95], [0.62, 2.1], [0, 2.15]], 28), [0.4 + s * 0.7, -4.0, 5.2])), at(rbox(2.8, 0.5, 0.6, 0.1), [0.4, -2.0, 4.9])), 'orange', { color: k.FLOW.fuel })], { clip: false, explode: [0, -2, 6], label: [0.4, -1.8, 5.4] });
  add('prelub', 'Pre-lubricating pump', 'lubepump', [mesh(join(onX(pin(0.7, 2.4, 32), 7.0).translate(0, -3.6, 5.6), onX(pin(0.45, 1.2, 24), 5.0).translate(0, -3.6, 5.6), at(rbox(4.6, 0.2, 1.4, 0.08), [6.3, -4.5, 5.5])), 'grey')], { clip: false, explode: [0, -2, 6], label: [7, -3, 5.9] });
  // generator end
  const FX = XE + 3.1;
  add('flywheel', 'Flywheel with gear rim', 'crankshaft', [mesh(at(S.flywheel(), [0, 0, 0]), 'ductile')], { at: [FX, 0, 0], explode: [9, 0, 0], label: [0, 3.6, 1.6] });
  add('airstarter', 'Air starting motor', 'airstarter', [mesh(join(onX(pin(0.8, 2.6, 32), FX - 2.3), onX(cyl(0.55, 0.8, 24), FX - 0.7), pipe([[FX - 2.4, 0.7, 0], [FX - 2.4, 1.6, 0], [FX - 2.4, 1.6, 1.4]], 0.24)).translate(0, 2.9, 3.9), 'red')], { clip: false, explode: [5, 2, 6], label: [FX - 2.3, 3.8, 4.4] });
  add('turning', 'Turning gear', 'airstarter', [mesh(join(at(rbox(1.2, 1.1, 1.0, 0.12), [FX - 1.0, -0.8, 4.4]), onX(pin(0.2, 1.8, 18), FX - 1.7).translate(0, -0.8, 4.4)), 'yellow')], { clip: false, explode: [5, -1, 6], label: [FX - 1, -0.2, 4.9] });
  add('panel', 'Monitoring box', 'control', [mesh(join(at(rbox(4.2, 3.4, 0.9, 0.15), [XE + 0.2, 16.6, 2.0]), at(cyl(0.14, 2.4), [XE - 0.8, 14.0, 1.8])), 'white'), mesh(at(box(3.6, 0.9, 0.08), [XE + 0.2, 17.4, 2.47]), 'screen')], { clip: false, explode: [2, 9, 3], label: [XE + 0.2, 18, 2.4] });
  add('alternator', 'Alternator, 900 kW, 450 V, 60 Hz', 'alternator', [mesh(join(at((() => { const s = rrect(8.6, 10.6, 1.3); s.holes.push(new THREE.Path(rrect(8.1, 10.1, 1.1).getPoints(8).reverse())); return slab(s, 9.6, 0, 8); })(), [FX + 6.2, 3.4, 0], rx), ...[-1, 1].map(s => at(slab(rrect(8.6, 10.6, 1.3, [{ y: -3.4, r: s < 0 ? 2.6 : 0.6 }]), 0.25, 0), [FX + 6.2 + s * 4.85, 3.4, 0], rx)), at(rbox(4.6, 1.0, 5.6, 0.15), [FX + 6.6, 9.1, 0]), ...[-1, 1].map(z => pipe([[FX + 5.2, 9.5, z * 1.6], [FX + 5.2, 10.0, z * 1.6], [FX + 6.4, 10.0, z * 1.6], [FX + 6.4, 9.5, z * 1.6]], 0.09))), 'blue')], { explode: [16, 0, 0], label: [FX + 6.4, 7, 4.3] });
  add('rotor', 'Alternator rotor and stator', 'alternator', [mesh(join(onX(cyl(1.0, 11.4, 32), FX + 6.0), onX(ring(1.0, 2.4, 0.3, 40), FX + 0.6), around(10, at(join(box(4.6, 1.6, 0.9), at(box(4.6, 0.3, 1.5), [0, 0.8, 0])), [FX + 6.2, 1.9, 0]), 'x')), 'copper')], { clip: false, explode: [24, 0, 0], label: [FX + 8, 2.6, 0.5] });
  add('stator', 'Alternator stator', 'alternator', [mesh(onX(ring(2.95, 4.0, 4.6, 60), FX + 6.2), 'laminate')], { explode: [16, 0, 0], label: false });
  k.detail(1); const id = {}; P.forEach(p => { id[p.id] = p; });
  // coloured fluid routes
  const F = [
    flow('fuel1', 'fuel', [[-6.5, -2.0, 5.0], [0.4, -2.0, 5.0], [-1.6, -1.6, 5.0], [-2.6, 2.6, 4.75], [-2.6, 9.2, 4.75], [17.6, 9.2, 4.75]], { n: 26, size: 0.22, bend: 0.6 }), ...xs.map((x, i) => flow('fuelhp' + i, 'spray', [[x, 8.4, 3.62], [x, 11.5, 3.4], [x, TOP + 3.3, 3.0], [x, TOP + 3.3, 0.2], [x, TOP + 0.3, 0]], { n: 5, size: 0.17 })),
    flow('lo1', 'lube', [[4, -4.8, 2.0], [-3.6, -4.8, 2.4], [PX, -1.6, 2.9], [PX, 0.9, 2.9], [PX, -0.6, 1.0], [PX, -3.0, 0], [PX, -1.2, -0.6], [PX - 0.3, 4.4, 1.0], [PX, 4.0, 4.6], [PX + 0.2, 2.4, 4.6], [-2.8, 2.8, 0.4], [18.1, 2.8, 0]], { n: 44, size: 0.2, bend: 0.5 }), ...xs.map((x, i) => flow('lomain' + i, 'lube', [[x - 1.65, 2.8, 0], [x - 1.65, 1.2, 0], [x - 0.9, 0.2, 0.2], [x - 0.2, -2.0, 1.8], [x, -4.6, 2.0]], { n: 5, size: 0.15 })), flow('lotc', 'lube', [[PX, 4.0, 4.2], [-4.6, 9.0, 3.2], [-4.6, 14.4, -0.4], [-4.6, 11.2, -0.4], [-4.0, 6.0, 3.0], [-3.4, -3.4, 3.0]], { n: 12, size: 0.15 }),
    flow('ht1', 'ht', [[PX, 2.2, -2.4], [-2.6, 7.6, 1.7], [17.8, 7.8, 1.7], [17.8, 11.2, 1.7], [-3.0, 11.2, 1.7], [PX - 0.2, 5.0, -1.2], [PX, 2.8, -2.4]], { n: 40, size: 0.2, bend: 0.7 }), ...xs.map((x, i) => flow('htup' + i, 'ht', [[x + 1.0, 7.5, 1.4], [x + 1.45, 9.4, 0.9], [x + 1.0, 11.2, 1.2]], { n: 4, size: 0.15 })),
    flow('lt1', 'lt', [[-8.6, 1.0, -3.0], [PX, -0.2, -2.7], [PX + 0.4, 5.0, -2.4], [-4.4, 7.4, -1.6], [-4.4, 7.4, 0.8], [PX - 0.5, 3.0, 0.6], [PX, -2.8, -0.6], [PX - 0.8, -3.0, 0.8], [-8.6, -1.6, 0.6]], { n: 28, size: 0.2, bend: 0.6 }),
    flow('air1', 'air', [[-4.6, 15.6, 5.4], [-4.6, 13.0, 4.0], [-4.6, 12.9, 1.4], [-3.0, 11.6, 1.0], [-3.2, 9.4, 0.4], [-4.4, 7.4, -0.8], [-2.4, 5.4, -2.6], [17.6, 5.4, -2.65]], { n: 34, size: 0.24, bend: 0.8 }), ...xs.map((x, i) => flow('airup' + i, 'air', [[x - 0.62, 5.6, -2.6], [x - 0.62, 7.0, -2.12], [x - 0.62, TOP + 1.1, -2.12], [x - 0.48, TOP + 1.1, -0.4], [x - 0.48, TOP - 0.6, 0]], { n: 5, size: 0.17 })),
    flow('gas1', 'gas', [[7.2, 11, -3.8], [-2.2, 11, -3.8], [-4.95, 10.4, -2.5], [-4.8, 12.6, -2.2], [-4.6, 12.9, -5.2], [-4.6, 19.5, -5.2]], { n: 26, size: 0.24, bend: 1 }), flow('gas2', 'gas', [[17.1, 12, -4.5], [-2.2, 12, -4.5], [-4.3, 11.4, -2.5], [-4.6, 12.7, -2.2], [-4.6, 12.9, -5.2], [-4.6, 19.5, -5.2]], { n: 34, size: 0.24, bend: 1 }), ...xs.map((x, i) => flow('gasup' + i, 'gas', [[x + 0.48, TOP - 0.5, 0], [x + 0.48, TOP + 1.12, -0.5], [x + 0.48, TOP + 1.12, -3.4], [x + 0.48, i < 3 ? 11 : 12, i < 3 ? -3.8 : -4.5]], { n: 5, size: 0.17 })),
    flow('start1', 'start', [[FX - 2.4, 9, 6.5], [FX - 2.4, 4.5, 6.0], [FX - 2.4, 4.4, 4.0], [FX - 2.3, 2.9, 3.9], [FX - 0.4, 2.9, 3.9]], { n: 12, size: 0.2 }),
  ];
  const ids = q => F.filter(f => f.id.startsWith(q)).map(f => f.id);
  const systems = [
    { id: 'fuel', name: 'Fuel oil', color: k.FLOW.fuel, parts: ['fuelrail', 'fuelfilter', 'fuelpumps', 'injectors', 'governor', 'linkage'], flows: ids('fuel') },
    { id: 'lube', name: 'Lubricating oil', color: k.FLOW.lube, parts: ['frame', 'lopump', 'locooler', 'lofilter', 'thermostats', 'prelub', 'crank', 'weights', 'rods', 'caps'], flows: ids('lo') },
    { id: 'ht', name: 'HT cooling water', color: k.FLOW.ht, parts: ['waterpumps', 'thermostats', 'jackets', 'heads', 'liners'], flows: ids('ht') },
    { id: 'lt', name: 'LT cooling water', color: k.FLOW.lt, parts: ['waterpumps', 'aircooler', 'locooler'], flows: ids('lt') },
    { id: 'air', name: 'Charge air', color: k.FLOW.air, parts: ['turbo', 'aircooler', 'airpipe', 'valves', 'pistons'], flows: ids('air') },
    { id: 'gas', name: 'Exhaust gas', color: k.FLOW.gas, parts: ['turbo', 'exhaust', 'stack', 'valves', 'pistons'], flows: ids('gas') },
    { id: 'start', name: 'Starting air', color: k.FLOW.start, parts: ['airstarter', 'flywheel', 'crank', 'weights', 'turning'], flows: ids('start') },
  ];
  const turning = ['crank', 'weights', 'flywheel', 'rotor', 'gearcrank', 'damper'];
  return {
    parts: P, flows: F, systems, view: [-0.5, 0.36, 1.35], section: { n: [0, 0, -1], through: [0, 0, 0] }, sectionView: [-0.28, 0.24, 1.5], state: { angle: 0, rate: 150 },
    caption: s => { const c = +Object.keys(FIRE).find(c => { const a = S.wrap(s.angle - FIRE[c]); return a < 120; }); return `Firing order 1-4-2-6-3-5. Cylinder ${c} is on its power stroke.`; },
    update(t, dt, s, st) {
      if (st.running) s.angle = (s.angle + dt * s.rate) % 720; const q = rad(s.angle), apart = st.explodeT > 0.02;
      for (const n of turning) id[n].anim.rotation.x = -q; id.camshaft.anim.rotation.x = id.gearcam.anim.rotation.x = -q / 2; id.gears.anim.rotation.x = q * 42 / 60;
      xs.forEach((x, i) => {
        const a = S.wrap(s.angle - FIRE[i + 1]), r = rad(a), y = S.pinY(r), pm = id.pistons.anim.children[i], rm = id.rods.anim.children[i]; pm.position.y = rm.position.y = y; rm.rotation.x = S.rodTilt(r);
        const gap = TOP - (y + 1.5), li = Math.min(S.valveLift(a, 'in') * 0.32, gap * 0.9), le = Math.min(S.valveLift(a, 'ex') * 0.32, gap * 0.9), v = id.valves.anim.children; v[i * 2].position.y = TOP - (apart ? 0 : li); v[i * 2 + 1].position.y = TOP - (apart ? 0 : le);
        const g = id.gas.anim.children[i]; g.visible = a < T.exOpen && !apart && st.section; g.scale.y = Math.max(0.05, gap + 0.15); g.material.color.setHex(a < 30 ? 0xffd27a : a < 80 ? 0xff9a3c : 0xb98a72); g.material.emissiveIntensity = Math.max(0, 0.9 - a / 90);
      });
      const tw = id.turbo.anim.children; if (st.running) for (const n of [6, 7, 8]) tw[n].rotation.z += dt * 14;
    },
  };
};
