// Whole cylinder unit out and in, with the feed pipe blocks between cylinders. Sheets M15000, A53000, A78000, A51000.
export default {
  id: 'unit', title: 'Complete cylinder unit', mod: 'combustion', group: 'Cylinder', scope: 'one cylinder', ref: 'M15000', time: [2, 4], kg: 404,
  line: 'Head, liner, jacket, piston, rod shaft and pump in one lift. Fast, if you have a spare unit ready.',
  stop: ['All of it: fuel, both waters, starting air and lube oil shut and drained.', 'Check the crane and the sling for 404 kg, and the path to the stand before you lift.', 'Spare unit on its stand, cleaned, with new O-rings already greased.'],
  tools: [['91.110', 'Lifting tool'], ['91.210', 'Turning bracket'], ['91.220', 'Two supports that hang the rod shaft in the liner'], ['91.400, 91.410', 'Hydraulic jacks for M39 and M20'], ['–', 'Four M12 and two M8 bolts for the lift']],
  strip: [
    { t: 'Pipes and wires', off: ['waterconn', 'waterrings'], do: ['Slide the water pieces axially clear. Take insulation and V-clamp off the exhaust.', 'Unplug sensors, stop-air pipe and fuel drain. Tag every one.'], ref: 'M15000' },
    { t: 'Fuel feed block and rack', off: ['feedbolts', 'feed', 'feedrings', 'feedface'], do: ['Rags round the pump. Undo the three bolts of the feed block and draw it off with its short pipes.', 'Pull the rack pin.'], ref: 'M15000, A53000' },
    { t: 'Rod shaft hung in the liner', off: ['rodnuts'], do: ['Doors open on both sides. Loosen the four rod nuts at 1,170 bar and take nuts and studs out.', 'Fit the turning bracket. Hang the rod shaft from the bottom of the liner with the two supports.'], tq: 'Loosen at 1,170 bar, limit 1,208 bar', trap: ['fit only one support', 'The rod swings as the unit lifts and hammers the crank pin.'], ref: 'M15000' },
    { t: 'Head nuts, pump nuts, jacket bolts', off: ['nuts', 'jbolts', 'pumpnuts'], do: ['Head nuts at 1,120 bar, all four together.', 'Two M8 bolts tie the pump to the jacket. Roller at the bottom of the cam. Then undo four jacket bolts and four pump nuts.'], tq: 'Loosen at 1,120 bar, limit 1,155 bar', why: 'The M8 bolts hold the pump down against its spring when its nuts are off.', ref: 'M15000' },
    { t: 'Tie head to jacket and lift', off: ['m12', 'cylunit', 'unitrings'], do: ['Four M12 bolts tie head and jacket together.', 'Lifting tool on the injector studs. Lift slowly, one person watching below, one on each side.', 'Take the old O-rings off the block and cover the hole.'], ref: 'M15000' },
  ],
  checks: [
    { part: 'cylunit', t: 'Block face and unit foot', how: 'Wipe, look along it with a torch.', ok: 'Clean metal, no old O-ring stuck', bad: 'Scrape with plastic, grind with 91.140 if marked.', ref: 'M15100' },
    { part: 'feed', t: 'Feed pipe ends', how: 'Fingernail over the sealing lands.', ok: 'No ridge', bad: 'A ridge cuts the new O-ring on the way in. Change the short pipe.', ref: 'practice' },
  ],
  build: [
    { t: 'Land the unit', on: ['unitrings', 'cylunit', 'm12'], do: ['New O-rings on block and pump, greased. Foot and block wiped with clean oil.', 'Rocker screws backed right off. Fuel cam at its lowest for this pump.', 'Lower through the bore. When it stands, take the four M12 bolts out and count them.'], trap: ['leave the M12 bolts in after landing', 'Jacket and head pull against each other when they warm up. The jacket cracks.'], ref: 'M15000' },
    { t: 'Rod', on: ['rodnuts'], do: ['Supports and bracket off. Studs 50 Nm with Molykote.', 'Two diagonal nuts at 1,150 bar, then the other two, three rounds.'], tq: '1,150 bar, 3 times', ref: 'M15000' },
    { t: 'Head, pump, jacket', on: ['nuts', 'pumpnuts', 'jbolts'], do: ['Head studs 50 Nm with Loctite 243. All four nuts at 1,100 bar, three times.', 'Pump nuts crosswise to 170 Nm. Then the jacket bolts, sides in turn, to 170 Nm.'], tq: '1,100 bar 3 times; 170 Nm; 170 Nm', why: 'First only put the pump nuts and jacket bolts in loose, so the unit can settle when the head is pulled down.', trap: ['tighten the jacket bolts before the head nuts', 'The jacket is held crooked and its O-rings weep.'], ref: 'M15000' },
    { t: 'Feed block and rack', on: ['feedface', 'feedrings', 'feed', 'feedbolts'], do: ['New O-rings on every short pipe and face. Three bolts to 40 Nm.', 'Rack pin in. Move the linkage from stop to full.'], tq: '40 Nm', ref: 'M15000' },
    { t: 'Water and exhaust', on: ['waterrings', 'waterconn'], do: ['New O-rings, slide the pieces home, stop pieces on. V-clamp and insulation.', 'Valve clearance. Then water and fuel on, look for leaks, prelubricate, see oil at piston, cam rollers and rockers.'], ref: 'M15000' },
  ],
  after: ['Clean the crankcase and turn two full turns with indicator valves open.', 'Confirm head and rod nuts at 200 hours.'],
  slips: [
    ['The spare unit had been standing for two years', 'O-rings flat, rings rusted to the liner. It leaked from the first hour.', 'Turn the spare piston every few months, and fit new O-rings on the day.'],
    ['Pump rack not connected on one cylinder', 'That pump stays where it was left. If it was open, the engine runs away at no load.', 'Before every start, pull the linkage to stop and look at every pointer.'],
  ],
  rig(R, k, S) {
    const { add, ghost, oring, nut } = R, { at, join, onX, ring, cyl, pin, rbox, bolt, cap } = k, H = Math.PI / 2, { STUDS } = S;
    ghost('block', 'Engine block', S.plateAt(-4.4, -3.0, [{ r: 1.34 }, { y: 3.55, r: 0.74 }], 3.2, -2.5, 4.6, 0.2), 'blueDark');
    ghost('studs', 'Head studs', STUDS.map(([x, z]) => at(pin(0.195, 6.4, 18), [x, -0.1, z])), 'steel', { clip: false });
    add('cylunit', null, [S.jacket(), S.headCasting(), at(S.liner(), [0, 0, 0]), at(S.rodShaft(), [0, -2.2, 0]), at(cyl(0.72, 2.6, 28), [0, -1.8, 3.55]), at(cyl(0.95, 0.3, 28), [0, -2.6, 3.55]), at(rbox(2.6, 2.6, 3.6, 0.3), [0, 3.6, 0.5])], 'blue', { name: 'Cylinder unit, 404 kg', out: [0, 5.2, 0], clip: false });
    add('unitrings', 'A15000-902', [at(oring(0.86, 0.08), [-0.7, -2.98, -1.9]), at(oring(1.5, 0.08), [0, -2.98, 3.55]), at(oring(0.4, 0.08), [0.9, -2.98, -2.15])], null, { name: 'O-rings, unit and pump to block (902, 907, 106)', n: 5, out: [0, 1.0, 0] });
    add('nuts', 'A13000-312', STUDS.map(([x, z]) => at(nut(0.39, 0.4), [x, 2.32, z])), 'steel', { name: 'Head nuts M39x2 (312)', n: 4, out: [0, 9.4, 0] });
    add('m12', null, [-1, 1].flatMap(x => [-1, 1].map(z => at(bolt(0.12, 0.8), [x * 1.42, 0.5, z * 2.2]))), 'yellow', { name: 'Lifting bolts M12, must come out again', n: 4, out: [3.6, 0, 0] });
    add('jbolts', 'A15000-906', [-1, 1].flatMap(x => [-1, 1].map(z => at(bolt(0.16, 0.6), [x * 1.72, -2.5, z * 1.9]))), 'steel', { name: 'Jacket bolts M16, 170 Nm (906)', out: [3.6, 0, 0] });
    add('pumpnuts', 'A51000-912', [-1, 1].flatMap(x => [-1, 1].map(z => at(nut(0.16, 0.16), [x * 0.75, -2.4, 3.55 + z * 0.75]))), 'steel', { name: 'Pump nuts M16, 170 Nm (912)', out: [0, 0, 3.2] });
    add('rodnuts', 'A32000-195', [-1, 1].flatMap(x => [-1, 1].map(z => at(join(nut(0.2, 0.2), at(pin(0.1, 0.8, 14), [0, -0.1, 0])), [x * 0.36, -6.8, z * 1.06]))), 'steel', { name: 'Rod nuts and studs M20x1.5 (194, 195)', out: [-2.6, 0, 0] });
    add('waterconn', 'A78000-721', [-1, 1].map(s => at(onX(ring(0.24, 0.34, 0.8), 0), [s * 2.0, -1.2, -1.0])), 'brass', { name: 'Water connection pieces (721)', n: 2, out: [0, 0, -3.0] });
    add('waterrings', 'A78000-712', [-1, 1].flatMap(s => [-0.25, 0.25].map(d => at(oring(0.69, 0.08), [s * 2.0 + d, -1.2, -1.0], [0, 0, H]))), null, { name: 'O-rings, connection pieces (712)', n: 4, out: [0, 1.0, -3.6] });
    add('feed', 'A53000-108', [at(rbox(1.0, 1.1, 0.7, 0.1), [0, -1.4, 4.75]), ...[-1, 1].flatMap(s => [-0.25, 0.25].map(y => at(onX(ring(0.08, 0.15, 1.1), 0), [s * 1.0, -1.4 + y, 4.75])))], 'orange', { name: 'Feed block with connecting pipes (101, 108)', out: [0, 0, 2.6] });
    add('feedrings', 'A53000-117', [-1, 1].flatMap(s => [-0.25, 0.25].flatMap(y => [0.66, 1.4].map(d => at(oring(0.32, 0.06), [s * d, -1.4 + y, 4.75], [0, 0, H])))), null, { name: 'O-rings on the connecting pipes (117)', n: 8, out: [0, 1.2, 2.6] });
    add('feedface', 'A53000-118', [-0.25, 0.25].map(y => at(oring(0.4, 0.07), [0, -1.4 + y, 4.36], [H, 0, 0])), null, { name: 'O-rings, block to pump (118)', n: 2, out: [0, 0, 1.2] });
    add('feedbolts', 'A53000-112', [-0.35, 0, 0.35].map(x => at(cap(0.12, 0.9), [x, -1.4, 5.12], [H, 0, 0])), 'steel', { name: 'Feed block bolts, 40 Nm (112)', n: 3, out: [0, 0, 3.6] });
    return { view: [0.9, 0.35, 1.4] };
  },
};
