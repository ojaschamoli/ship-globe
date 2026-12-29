// Camshaft, its bearings, push-rod drive and swing arms. Sheets M25000, M25300, M23000, A23000, A25000.
export default {
  id: 'cam', title: 'Camshaft and swing arms', mod: 'camshaft', group: 'Drive', scope: 'one section', ref: 'M25000, M25300, M23000', time: [2, 3], kg: 60,
  line: 'One section per cylinder, held to the next by seven studs. A loose joint shifts the timing of every cylinder behind it.',
  stop: ['Fuel shut and drained, pumps of this cylinder and all cylinders to its right off the engine.', 'Rocker screws backed off, push rods out. Timing gear marks found and photographed first.'],
  tools: [['91.930, 91.932', 'Torque spanner and head for the joint nuts'], ['91.860', 'Bearing extractor'], ['–', 'Pin Ø9.5 mm to line up the oil hole'], ['–', 'Dry ice, gloves, goggles']],
  strip: [
    { t: 'Swing arms out', off: ['armbolts', 'arms', 'armring'], do: ['Turn the engine until both rollers are low on their cams.', 'Undo the four bolts under the jacket and take the support with both arms out through the camshaft cover. Take its O-ring.'], ref: 'M23000' },
    { t: 'Strip the arms', off: ['armpin', 'rollers'], do: ['Slide the pin out. Rollers and bushes: spin them dry, feel for flat spots.'], ref: 'A23000' },
    { t: 'Joint nuts off', off: ['jointnuts', 'jointstuds'], do: ['Mark the joint. Undo the nuts, two per stud, and take the studs out.'], ref: 'M25000' },
    { t: 'Section out', off: ['section'], do: ['Take the timing gear off first, so the shaft can move endways.', 'Slide the section out through the flywheel end or the cam-side door. Keep the bearing faces off the metal.'], ref: 'M25000' },
    { t: 'Bearing out, if worn', off: ['bearing'], do: ['Pull it with 91.860. A bearing that warmed up half way is scrap: take it out and use a new one.'], ref: 'M25300' },
  ],
  checks: [
    { part: 'rollers', t: 'Roller bush on its pin', how: 'Feeler or dial gauge.', new: 0.05, limit: 0.2, unit: 'mm', up: 1, act: 'Change bush or roller.', ref: 'G09200' },
    { part: 'bearing', t: 'Camshaft bearing clearance', how: 'Bore minus journal (Ø179).', new: 0.2, limit: 0.3, unit: 'mm', up: 1, act: 'Change the bearing.', ref: 'G09200' },
    { part: 'section', t: 'Cam surfaces', how: 'Torch at a low angle while someone turns the engine.', ok: 'Even satin track', bad: 'Pits or flakes on the nose: roller and cam both go. The metal is already in the oil, so open the filter.', ref: 'M25000' },
    { part: 'jointnuts', t: 'Joint nuts', how: 'Try every nut at 270 Nm.', ok: 'None moves', bad: 'One loose: take that stud out, look at it, clean, Loctite 243 on both nuts, 270 Nm.', ref: 'M25000' },
  ],
  build: [
    { t: 'New bearing, cold', on: ['bearing'], do: ['Cool the bearing to 90 °C below the block temperature.', 'Push it in fast, oil hole in line, with the 9.5 mm pin through both.'], why: 'You have seconds before it grips.', trap: ['miss the oil hole by a few millimetres', 'The bearing runs dry. The camshaft welds to it and shears a joint.'], ref: 'M25300' },
    { t: 'Section in, marks together', on: ['section', 'jointstuds', 'jointnuts'], do: ['Read the cylinder number on the section. TDC marks on both flanges in line.', 'Loctite 243 on all nuts. Tighten to 270 Nm crosswise.'], tq: '270 Nm, Loctite 243', trap: ['fit the section of another cylinder', 'The firing order is cut into the flange holes. Two cylinders now open their valves at the wrong time.'], ref: 'M25000' },
    { t: 'Swing arms', on: ['rollers', 'armpin', 'armring', 'arms', 'armbolts'], do: ['Oil pin and rollers. New O-ring on the support.', 'Four bolts evenly to 70 Nm.'], tq: '70 Nm', ref: 'M23000, G09400' },
    { t: 'Time it', on: [], do: ['Fit the timing gear on its marks (see Timing gears), pumps, push rods, valve clearance.', 'Turn two full turns by hand. Any hard spot: stop and turn back.'], ref: 'M35300' },
  ],
  after: ['Prelubricate and see oil at every cam roller.', 'After 200 hours try the joint nuts again.'],
  slips: [
    ['Roller did not turn, nobody looked', 'It slid on the cam for weeks, wore a flat and then cut the cam.', 'At every door opening, spin each roller by hand.'],
    ['Old Loctite left in the threads', 'The nut feels tight at 270 Nm but the stud is not stretched.', 'Clean both threads to bright metal, degrease, then Loctite.'],
  ],
  rig(R, k, S) {
    const { add, ghost, oring, nut } = R, { at, onX, cyl, pin, ring, bolt, rbox, slab, shape, lathe } = k, H = Math.PI / 2, PI = Math.PI;
    const n = 7, spots = Array.from({ length: n }, (_, i) => [Math.cos(i * 2 * PI / n) * 0.72, Math.sin(i * 2 * PI / n) * 0.72]);
    ghost('next', 'Next section', [onX(cyl(0.55, 1.2, 40), 2.75), onX(cyl(0.92, 0.22, 48), 2.05)], 'forged', { clip: false });
    ghost('frame', 'Bearing bore in the block', at(join2(k, [ring(1.0, 1.45, 0.7)]), [-1.7, 0, 0], [0, 0, H]), 'blue');
    add('bearing', 'A25300-101', onX(ring(0.9, 0.99, 0.66, 48), -1.7), 'bearing', { name: 'Camshaft bearing (101)', n: 1, out: [-3.8, 0, 0] });
    add('section', 'A25000-115', [onX(cyl(0.88, 0.72, 48), -1.7), onX(cyl(0.5, 3.0, 40), 0), onX(cyl(0.92, 0.22, 48), 1.82), at(S.camGeo(0.72, 0.42, 70, 0.4, 0.4), [-0.9, 0, 0]), at(S.camGeo(0.72, 0.5, 60, 0.44, 0.4), [0.1, 0, 0], [2.2, 0, 0]), at(S.camGeo(0.72, 0.42, 66, 0.4, 0.4), [1.1, 0, 0], [4.0, 0, 0])], 'forged', { name: 'Camshaft section: exhaust, fuel, inlet cam', n: 1, out: [-2.2, -2.4, 0], via: [-1.2, 0, 0], clip: false });
    add('jointstuds', 'A25000-115', spots.map(([y, z]) => onX(pin(0.08, 0.8, 14), 1.94).translate(0, y, z)), 'steel', { name: 'Joint studs (115)', n: 7, out: [2.4, -2.2, 0] });
    add('jointnuts', 'A25000-116', spots.flatMap(([y, z]) => [-1, 1].map(s => at(nut(0.16, 0.14), [1.94 + s * 0.24, y, z], [0, 0, -s * H]))), 'steel', { name: 'Joint nuts, 270 Nm (116)', n: 14, out: [3.8, -2.2, 0] });
    const arm = at(slab(shape([[-0.9, 0.2], [0.7, 0.28], [0.95, 0.05], [0.7, -0.2], [-0.9, -0.22]]), 0.34, 0.04), [0, 0, 0], [0, H, 0]);
    add('arms', 'A23000-301', [at(rbox(3.0, 0.4, 0.5, 0.08), [0.1, 2.1, -1.1]), ...[-0.9, 1.1].map(x => at(arm, [x, 1.55, 0]))], 'ductile', { name: 'Support with swing arms (301, 201)', out: [0, 2.2, 0] });
    add('armpin', 'A23000-310', onX(pin(0.16, 2.8, 24), 0.1).translate(0, 1.55, -0.75), 'polished', { name: 'Swing arm pin (310)', out: [3.2, 2.2, 0] });
    add('rollers', 'A23000-202', [-0.9, 1.1].map(x => onX(ring(0.12, 0.34, 0.36, 40), x).translate(0, 1.2, 0)), 'polished', { name: 'Rollers with bush and pin (202, 203, 204)', n: 2, out: [0, 1.0, 2.4] });
    add('armring', 'A23000-394', at(oring(0.4, 0.07), [0.1, 2.34, -1.1]), null, { name: 'O-ring, support to jacket (394)', out: [0, 3.0, 0] });
    add('armbolts', 'A23000-391', [-1.2, -0.5, 0.7, 1.4].map(x => at(k.cap(0.12, 0.6), [x, 1.86, -1.1], [PI, 0, 0])), 'steel', { name: 'Support bolts, 70 Nm (391)', out: [0, 0.6, -2.6] });
    return { view: [0.8, 0.5, 1.4] };
    function join2(kk, l) { return kk.join(...l); }
  },
};
