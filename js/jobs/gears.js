// Timing gears and injection timing. Sheets M35300, M51100, M51101, A35000, A19100, A13000.
export default {
  id: 'gears', title: 'Timing gears and injection timing', mod: 'camshaft', group: 'Drive', scope: 'engine', ref: 'M35300, M51100', time: [2, 6], kg: 60,
  line: 'One tooth out and the valves meet the pistons on the first turn.',
  stop: ['Turn cylinder 1 to TDC: flywheel mark, crank gear mark, and the split of the crank gear level.', 'Take photographs of every mark before you loosen a bolt.', 'Bleed the starting air. Nobody turns the engine without a call.'],
  tools: [['–', 'Torque wrench 70 to 340 Nm'], ['–', 'New genuine gear bolts'], ['–', 'Torch and small mirror for the light method']],
  strip: [
    { t: 'Covers and oil nozzles', off: ['nozzle', 'nozring', 'camring'], do: ['Open the gearcase covers. Take out the oil spray nozzles with their O-rings.', 'Blow through each nozzle. A blocked one is why teeth pit.'], ref: 'A35000' },
    { t: 'Camshaft gear', off: ['cambolts', 'thrustshaft', 'thrustring', 'camgear'], do: ['Undo the ten bolts. Keep the washers. Take the thrust shaft and its O-rings off.', 'Lift the gear up and out past the oil nozzle.'], ref: 'M35300' },
    { t: 'Idle gear', off: ['idlebolts', 'idleshaft', 'idlering', 'idle'], do: ['Take the shaft out with its O-ring and lift the double gear up. It has a big and a small wheel.'], ref: 'M35300' },
    { t: 'Crank gear halves', off: ['crankbolts', 'crankgear'], do: ['Only if the teeth are damaged. It is in two halves: undo the four joint bolts and take them out through the side cover.'], ref: 'M35300' },
  ],
  checks: [
    { part: 'camgear', t: 'Backlash', how: 'Dial gauge on a tooth, other gear held. Four places.', new: 0.25, limit: 0.5, unit: 'mm', up: 1, act: 'Look at bush clearance first. If that is good, change the pair of gears.', ref: 'G09200' },
    { part: 'idle', t: 'Idle gear bush on its shaft', how: 'Dial gauge, lift the gear.', new: 0.2, limit: 0.4, unit: 'mm', up: 1, act: 'Change the bush (213).', ref: 'G09200' },
    { part: 'idle', t: 'Tooth faces', how: 'Torch, all the way round.', ok: 'Even polish over most of the tooth', bad: 'Grey pits on the pitch line grow. Polish at one end only means the shaft is out of line.', ref: 'Damage guide' },
  ],
  build: [
    { t: 'Crank gear and idle gear', on: ['crankgear', 'crankbolts', 'idle', 'idlering', 'idleshaft', 'idlebolts'], do: ['Crank gear bolts: 170 Nm, then 340 Nm where the sheet says so. New O-ring on the idle shaft.', 'The idle gear can go in at any tooth.'], tq: 'Crank gear 170 and 340 Nm, idle gear 170 Nm', ref: 'M35300, G09400' },
    { t: 'Camshaft gear on its mark', on: ['camgear', 'thrustring', 'thrustshaft'], do: ['Lower it past the nozzle, lay it on the idle gear and let it roll down into mesh.', 'The TDC mark must stand level with the side face of the block. If it does not, lift it and move one tooth.', 'Fit the positioning pin.'], why: 'The gear turns as it drops into mesh. You have to start a little early for it to finish on the mark.', trap: ['accept the mark because it is nearly level', 'Half a tooth does not exist. You are one tooth out: valves and pistons touch.'], ref: 'M35300' },
    { t: 'Bolts', on: ['cambolts'], do: ['Two bolts opposite each other first. Check the mark again.', 'Then all, crosswise, with Molykote: 110 Nm, then 230 Nm. New original bolts only.'], tq: '110 Nm, then 230 Nm', trap: ['reuse the gear bolts', 'They have been stretched once. One breaks, falls between the teeth, and the gear train is gone.'], ref: 'M35300, G09400' },
    { t: 'Turn by hand and feel', on: ['camring', 'nozring', 'nozzle'], do: ['Turn two full turns. At the first resistance stop, go back, and look.', 'New O-rings on the nozzles. See oil hit the teeth while prelubricating.'], ref: 'M35300' },
    { t: 'Check the injection timing with light', on: [], do: ['Drain fuel, take both deflectors out of a pump. Torch on one side, mirror on the other: you see light through the barrel.', 'Turn slowly in running direction. The moment the light goes out, read the flywheel from TDC of that cylinder, for example 10.0° before.', 'Do all cylinders and take the average.'], why: 'The plunger closing the port is the start of delivery. 1° earlier gives about 6 bar more maximum pressure.', trap: ['correct a single cylinder at the camshaft gear', 'The gear moves all six. A single cylinder is set with its thrust plate: 0.1 mm is about 2 bar.'], ref: 'M51100, M51101' },
  ],
  after: ['Listen at the gearcase at first start. A howl or a rattle: stop.', 'Take maximum pressures at 75% load and compare with the test sheet.'],
  slips: [
    ['Engine turned after the cam gear came off', 'Pistons rose into open valves. Six bent push rods and a cracked guide.', 'Back all the rockers off before the gear comes off, and tag the turning gear.'],
    ['Timing changed to cure a high exhaust temperature', 'The real cause was a fouled air cooler. Now the pressure is too high as well.', 'Timing is the last thing you touch, with the maker, after air, injectors and pumps are proved good.'],
  ],
  rig(R, k, S) {
    const { add, ghost, oring, nut } = R, { at, onZ, onX, cyl, pin, ring, gear, cap, bolt, join, around } = k, PI = Math.PI, H = PI / 2;
    const C = [0, 0], I = [2.35, 2.5], M = [0.2, 6.0];
    ghost('crank', 'Crankshaft end', at(cyl(1.02, 1.6, 40), [0, 0, 0], [H, 0, 0]), 'polished', { clip: false });
    ghost('camshaft', 'Camshaft end', at(cyl(0.5, 1.6, 32), [M[0], M[1], -0.6], [H, 0, 0]), 'forged', { clip: false });
    add('crankgear', 'A35000-111', gear(1.72, 0.6, 34, 1.02), 'steel', { name: 'Crank gear, two halves (111)', at: [0, 0, 0], out: [-3.2, 0, 0], clip: false });
    add('crankbolts', 'A35000-115', [-1, 1].flatMap(s => [-0.15, 0.15].map(z => at(cap(0.14, 0.6), [s * 1.32, 0.3, z]))), 'steel', { name: 'Joint bolts, crank gear (115)', out: [-3.2, 2.0, 0] });
    add('idle', 'A35000-211', [gear(1.74, 0.5, 34, 0.42), at(gear(1.3, 0.5, 26, 0.42), [0, 0, 0.55])], 'steel', { name: 'Idle gear, big and small wheel (211, 212)', at: [I[0], I[1], 0], out: [2.6, 1.6, 0], clip: false });
    add('idleshaft', 'A35000-221', at(join(cyl(0.4, 1.3, 32), at(cyl(0.7, 0.16, 32), [0, 0.72, 0])), [I[0], I[1], 0.3], [H, 0, 0]), 'polished', { name: 'Idle shaft (221)', out: [2.6, 0, 3.0] });
    add('idlering', 'A35000-293', at(oring(0.84, 0.08), [I[0], I[1], 0.9], [H, 0, 0]), null, { name: 'O-ring, idle shaft (293)', out: [2.6, 0, 2.0] });
    add('idlebolts', 'A35000-291', [0, 1, 2, 3].map(i => at(cap(0.12, 0.5), [I[0] + 0.55 * Math.cos(i * H + 0.8), I[1] + 0.55 * Math.sin(i * H + 0.8), 1.15], [H, 0, 0])), 'steel', { name: 'Idle shaft bolts, 170 Nm (291)', out: [2.6, 0, 4.0] });
    add('camgear', 'A35000-311', gear(2.66, 0.5, 52, 0.52), 'steel', { name: 'Camshaft gear (311)', at: [M[0], M[1], 0.55], out: [0, 3.2, 0], clip: false });
    add('thrustshaft', 'A35000-333', at(join(cyl(0.42, 1.0, 32), at(cyl(0.95, 0.16, 40), [0, -0.2, 0])), [M[0], M[1], 1.25], [H, 0, 0]), 'polished', { name: 'Thrust shaft (333)', out: [-3.2, 1.8, 2.0] });
    add('thrustring', 'A35000-396', [at(oring(1.4, 0.07), [M[0], M[1], 1.0], [H, 0, 0])], null, { name: 'O-ring, thrust bearing (396)', out: [-3.2, 1.8, 1.0] });
    add('camring', 'A35000-398', [at(oring(1.7, 0.07), [M[0], M[1], 1.15], [H, 0, 0])], null, { name: 'O-ring, thrust cover (398)', out: [-3.2, 1.8, 3.2] });
    add('cambolts', 'A35000-393', Array.from({ length: 10 }, (_, i) => at(bolt(0.14, 0.5), [M[0] + 1.25 * Math.cos(i * PI / 5), M[1] + 1.25 * Math.sin(i * PI / 5), 0.85], [H, 0, 0])), 'steel', { name: 'Camshaft gear bolts, 110 then 230 Nm (393)', out: [0, 3.2, 2.4] });
    add('nozzle', 'A35000-222', [at(join(cyl(0.12, 0.5, 20), at(cyl(0.05, 0.3, 14), [0, -0.36, 0])), [3.9, 4.1, 0.2], [0, 0, -0.9]), at(join(cyl(0.12, 0.5, 20), at(cyl(0.05, 0.3, 14), [0, -0.36, 0])), [-1.6, 2.1, 0.2], [0, 0, 1.0])], 'brass', { name: 'Oil nozzles for the gears (222, 232, 917)', n: 2, out: [0, 0, 2.6] });
    add('nozring', 'A35000-399', [at(oring(0.3, 0.06), [3.85, 4.14, 0.2], [0, 0, -0.9]), at(oring(0.3, 0.06), [-1.55, 2.13, 0.2], [0, 0, 1.0])], null, { name: 'O-rings, nozzles (399; A13000-923, 924)', n: 3, out: [0, 0, 1.6] });
    R.P.at(-1).also = ['A13000-923', 'A13000-924'];
    return { view: [0.5, 0.2, 1.6] };
  },
};
