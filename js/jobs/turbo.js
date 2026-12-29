// Turbocharger: cartridge out and nozzle ring, as the maker's manual allows on board. Vol. 2 chapters 7 to 9; A82000, A83000.
export default {
  id: 'turbo', title: 'Turbocharger cartridge and nozzle ring', mod: 'turbocharger', group: 'Air and gas', scope: 'TPS 48 values', ref: 'Vol. 2, ch. 7 to 9', time: [2, 6], kg: 129, sheet: 'TC',
  line: 'You may pull the cartridge, clean the nozzle ring and measure four clearances. Opening the cartridge is for the maker’s workshop.',
  stop: ['Engine stopped, casings cold, prelubricating oil shut off so that it does not flood the turbine.', 'Tie the rotor if it can spin in a draught: it has no oil.', 'Read your type plate. The torques here are for TPS 48. TPS 52 and 57 differ.'],
  tools: [['90042', 'Press-off screws for the cartridge'], ['90070', 'Extractors for the nozzle ring'], ['–', 'Torque wrench 5 to 230 Nm, long feelers, dial gauge'], ['–', 'Penetrating oil, high-temperature paste, spare part set 97070']],
  strip: [
    { t: 'Air side open', off: ['vband', 'silencer', 'silring', 'sensorplug'], do: ['Unplug the speed sensor. Take off the V-band and lift the filter silencer away with its O-ring.'], ref: 'ch. 7' },
    { t: 'Compressor casing and wall insert', off: ['compbolts', 'compcase', 'insert', 'insring'], do: ['Undo the eight screws with their strips. Draw the casing straight off: 1 mm sideways touches the wheel.', 'Take out the wall insert and its O-ring.'], ref: 'ch. 7' },
    { t: 'Diffuser', off: ['diffbolt', 'diffuser', 'diffring'], do: ['Undo the screw, take the diffuser and its O-ring. From now on the compressor wheel is bare. Cover it.'], ref: 'ch. 7' },
    { t: 'Turbine casing nuts and foot', off: ['nuts', 'verbus'], do: ['Soak the studs with penetrating oil the day before. Undo the eight nuts evenly, take the spring washers and strips.', 'Undo the foot screws C and the oil pipe O-rings.'], ref: 'ch. 7' },
    { t: 'Cartridge out', off: ['cartridge', 'oilrings', 'footrings'], do: ['Take the weight on the crane. Fit the press-off screws and turn them a little, left and right in turn.', 'Pull it out exactly in line.'], why: 'The rotor hangs in that casing with half a millimetre round its blades.', trap: ['pry one side to free it', 'The turbine wheel rubs in the casing. One bent blade and the rotor is out of balance.'], ref: 'ch. 7' },
    { t: 'Nozzle ring out', off: ['nozzle', 'lamella'], do: ['Hook it out with the extractors 90070. Take the lamellar sealing ring out of its groove.'], ref: 'ch. 7' },
    { t: 'Gas pipes, if you open them', off: ['outgask', 'exgask', 'exblind', 'explug'], do: ['New gaskets at the gas outlet, the exhaust pipes and the blind flanges. Never reuse them hot-set.'], ref: 'A82000, A83000' },
  ],
  checks: [
    { part: 'cartridge', t: 'Axial clearance A', how: 'Dial gauge on the shaft end, push and pull.', new: 0.12, limit: 0.16, unit: 'mm', up: 1, act: 'Thrust bearing worn: cartridge to the maker’s station.', ref: 'ch. 8' },
    { part: 'cartridge', t: 'Radial clearance N, nozzle ring to turbine wheel', how: 'Two feelers opposite each other at the same time, take the mean.', new: 0.4, limit: 0.22, unit: 'mm', up: 0, act: 'Under 0.22 or over 0.58 mm: nozzle ring or bearing. Do not run it.', ref: 'ch. 8' },
    { part: 'nozzle', t: 'Nozzle ring', how: 'Clean and look at the trailing edges against the light.', ok: 'Even openings, straight edges', bad: 'Eaten or bent edges, cracks: change it. Hit marks: find the missing piece of valve or ring.', ref: 'ch. 7' },
    { part: 'compcase', t: 'Press fit of the turbine casing, PD', how: 'Measure depths A, B, C and S. PD = (A + B + C) − S.', new: 0.2, limit: 0.1, unit: 'mm', up: 0, act: 'Less than 0.1 mm: the nozzle ring is loose. Ask the maker.', ref: 'ch. 8' },
  ],
  build: [
    { t: 'Nozzle ring and sealing ring', on: ['lamella', 'nozzle'], do: ['Scrape the seats clean. Coil the lamellar ring the way the manual shows, gap away from the bottom.', 'High-temperature paste on the centring faces, never on the vanes.'], ref: 'ch. 7' },
    { t: 'Cartridge in', on: ['footrings', 'oilrings', 'cartridge'], do: ['New O-rings on the oil connections of the bracket. Paste on the centring.', 'Slide in exactly in line. Turn the wheel by hand all the time: it must never touch.'], ref: 'ch. 7' },
    { t: 'Nuts', on: ['verbus', 'nuts'], do: ['Spring washers the right way round, strips, nuts crosswise in steps to 25 Nm. Foot screws C to 230 Nm.'], tq: '25 Nm (TPS 48), foot 230 Nm', trap: ['use your own idea of tight', 'The studs run red hot. Over-tight ones snap off in the casing next time.'], ref: 'ch. 7' },
    { t: 'Air side', on: ['diffring', 'diffuser', 'diffbolt', 'insring', 'insert', 'compcase', 'compbolts'], do: ['New O-rings everywhere: the set has the numbers 42012, 77005, 81010, 52406.', 'Casing screws crosswise to 35 Nm. Turn the rotor by hand and listen.'], tq: '35 Nm (TPS 48)', ref: 'ch. 7' },
    { t: 'Silencer and pipes', on: ['silring', 'silencer', 'vband', 'sensorplug', 'explug', 'exblind', 'exgask', 'outgask'], do: ['V-band to 60 Nm, tap it all round and tighten again. Plug the sensor in.', 'New exhaust gaskets, bolts 80 Nm, insulation back.'], tq: 'V-band 60 Nm, exhaust pipes 80 Nm', ref: 'ch. 7, G09400' },
  ],
  after: ['Prelubricate and see oil in the return before you start.', 'Start without load and listen. Look for gas leaks at the turbine flange, then load up.', 'Note speed, air pressure and temperature before and after the turbine at 75% load and compare.'],
  slips: [
    ['Turbine washed above 530 °C before the turbine', 'Cold water on hot blades cracks nozzle ring and wheel.', 'Reduce the load until it is below 530 °C, wait, then wash.'],
    ['Compressor washed with sea water or cleaner', 'Salt on the blades and in the cooler. The rotor corrodes.', 'Clean fresh water only, about 10 seconds, at 50 to 85% load, then run loaded for 10 to 15 minutes.'],
    ['Engine would not reach speed, starter blamed', 'The maker traced it to a turbine choked with deposits.', 'Turn the rotor by hand. If it is stiff or black, clean it before you change the starter.'],
  ],
  rig(R, k) {
    const { add, ghost, oring, flat, nut } = R, { at, onX, cyl, ring, lathe, bolt, cap, pin, impeller, vanes, rbox, revolve } = k, H = Math.PI / 2, PI = Math.PI, X = (g, x) => onX(g, x), hoop = (n, r, f) => Array.from({ length: n }, (_, i) => f(r * Math.cos(i * 2 * PI / n), r * Math.sin(i * 2 * PI / n)));
    ghost('turbcase', 'Turbine casing (51000), cut open', revolve(() => [[1.2, 0], [1.9, 0.1], [2.3, 0.8], [2.2, 1.6], [1.9, 2.0], [1.9, 2.3], [1.75, 2.3], [1.75, 1.95], [2.0, 1.5], [2.1, 0.85], [1.8, 0.25], [1.2, 0.15]], { from: H, to: H + PI * 1.15, seg: 48 }), 'dark', { rot: [0, 0, H], at: [3.4, 0, 0] });
    ghost('bracket', 'Bracket on the engine', at(rbox(1.8, 1.4, 2.6, 0.2), [0, -2.6, 0]), 'blueDark');
    add('lamella', 'TC-56005', X(ring(1.62, 1.72, 0.08, 48), 2.35), null, { name: 'Lamellar sealing ring (56005)', out: [0, 3.6, 0] });
    add('nozzle', 'TC-56001', [X(ring(1.05, 1.68, 0.1, 48), 2.1), ...hoop(18, 1.36, (y, z) => at(rbox(0.36, 0.05, 0.3, 0.02), [1.88, y, z], [Math.atan2(z, y) + 0.7, 0, 0]))], 'steel', { name: 'Nozzle ring (56001)', out: [0, 2.6, 2.6], clip: false });
    add('cartridge', 'TC-42001', [X(lathe([[0.3, -1.0], [1.5, -1.0], [1.5, -0.7], [1.1, -0.5], [1.05, 0.7], [1.7, 1.2], [1.7, 1.5], [0.3, 1.5]], 48), 0), at(rbox(1.0, 0.9, 1.4, 0.1), [0, -1.35, 0]), X(pin(0.2, 4.0, 20), 0.2), at(impeller({ R: 1.1, r: 0.55, h: 0.7, bore: 0.2, n: 9 }), [-1.5, 0, 0], [0, 0, -H]), at(impeller({ R: 1.0, r: 0.5, h: 0.6, bore: 0.2, n: 10 }), [1.9, 0, 0], [0, 0, H])], 'alu', { name: 'Cartridge: bearings, shaft, both wheels (42001)', out: [-6.0, 0, 0], clip: false });
    add('oilrings', 'A83000-128', [at(oring(0.6, 0.08), [-0.25, -1.86, 0.3]), at(oring(0.36, 0.07), [0.3, -1.86, -0.4])], null, { name: 'O-rings, oil in and oil return (128, 129)', n: 2, out: [-2.6, -1.0, 2.6] }); R.P.at(-1).also = ['A83000-129'];
    add('footrings', 'A83000-201', [at(oring(1.3, 0.08), [0.0, -1.88, 0]), X(oring(2.3, 0.08), -3.3), X(oring(4.0, 0.08), -3.5)], null, { name: 'O-rings, bracket and diffuser piece (201, 205, 130)', n: 3, out: [-3.0, -2.4, 2.6] }); R.P.at(-1).also = ['A83000-205', 'A83000-130'];
    add('verbus', 'TC-51003', hoop(8, 1.6, (y, z) => at(ring(0.09, 0.17, 0.05), [1.3, y, z], [0, 0, H])), 'brass', { name: 'Spring washers and strips (51003, 51002)', out: [0, -3.4, 2.6] });
    add('nuts', 'TC-51007', hoop(8, 1.6, (y, z) => at(nut(0.18, 0.16), [1.24, y, z], [0, 0, H])), 'steel', { name: 'Nuts, turbine casing, 25 Nm (51007)', out: [0, -4.4, 2.6] });
    add('diffring', 'TC-42012', at(oring(2.7, 0.08), [-1.08, 0, 0], [0, 0, H]), null, { name: 'O-ring, diffuser (42012)', out: [-7.4, 0, 0] });
    add('diffuser', 'TC-79000', [X(ring(1.15, 1.9, 0.08, 48), -1.2), ...hoop(17, 1.52, (y, z) => at(rbox(0.22, 0.5, 0.04, 0.01), [-1.35, y, z], [Math.atan2(z, y) + 1.0, 0, 0]))], 'alu', { name: 'Diffuser (79000)', out: [-8.0, 0, 0], clip: false });
    add('diffbolt', 'TC-42008', at(cap(0.08, 0.3), [-1.42, 1.2, 0], [0, 0, H]), 'steel', { name: 'Screw, diffuser (42008)', out: [-8.0, 2.6, 0] });
    add('insring', 'TC-77005', at(oring(2.9, 0.08), [-2.2, 0, 0], [0, 0, H]), null, { name: 'O-ring, wall insert (77005)', out: [-9.4, 0, 0] });
    add('insert', 'TC-77000', X(lathe([[0.75, 0.9], [0.8, 0.3], [1.15, 0], [1.4, 0], [1.4, 0.14], [1.2, 0.16], [0.9, 0.4], [0.86, 0.9]], 48), -1.75, true), 'steel', { name: 'Wall insert (77000)', out: [-9.6, 0, 0] });
    add('compcase', 'TC-72000', [X(lathe([[1.42, 0.7], [1.42, 1.5], [1.7, 1.6], [2.4, 1.3], [2.7, 0.6], [2.4, -0.1], [2.0, -0.2], [2.0, -0.05], [2.3, 0.1], [2.5, 0.6], [2.3, 1.15], [1.75, 1.4], [1.55, 1.3], [1.55, 0.7]], 56), -1.7, true)], 'blue', { name: 'Compressor casing (72000)', out: [-12.0, 0, 0] });
    add('compbolts', 'TC-72011', hoop(8, 2.1, (y, z) => at(bolt(0.14, 0.4), [-1.35, y, z], [0, 0, -H])), 'steel', { name: 'Screws and strips, compressor casing, 35 Nm (72011)', out: [-4.6, 0, 3.8] });
    add('silring', 'TC-81010', at(oring(2.9, 0.09), [-3.2, 0, 0], [0, 0, H]), null, { name: 'O-ring, filter silencer (81010)', out: [-13.0, 0, 0] });
    add('silencer', 'TC-81000', [X(cyl(1.9, 1.3, 48), -4.0)], 'dark', { name: 'Filter silencer (81000)', out: [-13.8, 0, 0] });
    add('vband', 'TC-72020', X(ring(1.5, 1.68, 0.2, 48), -3.24), 'red', { name: 'V-band, 60 Nm (72020)', out: [-11.6, 3.6, 0] });
    add('sensorplug', 'TC-86515', at(cyl(0.12, 0.5, 16), [0.3, 1.3, 0]), 'black', { name: 'Speed sensor plug (86515)', out: [0, 3.0, 0] });
    add('outgask', 'TC-52406', X(ring(1.0, 1.4, 0.06, 48), 3.5), null, { name: 'Gasket, gas outlet (52406; A83000-204, 125)', n: 1, out: [1.8, 0, 0] }); R.P.at(-1).also = ['A83000-204', 'A83000-125'];
    const e = 6.4; ghost('expipe', 'Exhaust pipe', [X(ring(0.6, 0.7, 2.2, 40), e), X(ring(0.68, 0.95, 0.14, 40), e - 1.1), X(ring(0.68, 0.95, 0.14, 40), e + 1.1), at(ring(0.3, 0.42, 0.6), [e, 0.95, 0])], 'hot', { clip: false });
    add('exgask', 'A82000-284', X(ring(0.66, 0.94, 0.07, 40), e + 1.24), null, { name: 'Gaskets, exhaust pipes (284)', out: [1.4, 0, 0] });
    add('exblind', 'A82000-422', at(flat(0.6, 1.1, 0.06), [e, 1.3, 0]), null, { name: 'Packings, blind flanges (422)', out: [0, 1.4, 0] });
    add('explug', 'A82000-910', at(flat(0.27, 0.5, 0.05), [e, -0.76, 0]), null, { name: 'Gaskets, exhaust plugs (910)', out: [0, -1.4, 0] });
    return { view: [0.5, 0.4, 1.5] };
  },
};
