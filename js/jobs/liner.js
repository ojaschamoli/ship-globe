// Cylinder liner and water jacket. Sheets M15100, M15000, A15000, G09200.
export default {
  id: 'liner', title: 'Liner and water jacket', mod: 'combustion', group: 'Cylinder', scope: 'one cylinder', ref: 'M15100', time: [1, 1], kg: 132,
  line: 'The jacket carries water, combustion air and oil at once. Its small O-rings keep them apart.',
  stop: ['Head and piston out. HT water drained below the jacket, LT and air side shut.', 'Tape the oil holes in the block before the jacket lifts.'],
  tools: [['91.150', 'Liner lifting tool'], ['91.260', 'Bore gauge'], ['91.140', 'Grinding tool for the sealing faces'], ['–', 'Honing machine and a used flame ring']],
  strip: [
    { t: 'Pipes off the jacket', off: ['conn', 'connring', 'oilring', 'bolts'], do: ['Slide the water pieces clear. Undo the four M16 bolts of the jacket.', 'Take out the connection piece to the block with its two O-rings.'], ref: 'M15000' },
    { t: 'Lift jacket and liner together', off: ['jacket', 'jring', 'jring2'], do: ['Hook on the jacket. The liner hangs in it. Jacket 62 kg, liner 70 kg.', 'Take the two O-rings off the block face.'], ref: 'M15100, M15000' },
    { t: 'Liner out of the jacket', off: ['s191', 'r192', 'liner', 'r193'], do: ['Lift with 91.150. If it is stuck, warm water in the jacket helps. Never hammer the flange.', 'Take off the lower O-ring, the top O-ring and the sealing ring.'], ref: 'M15100' },
  ],
  checks: [
    { part: 'liner', t: 'Bore at the top ring turning point', how: '91.260 at three heights, along and across, gauge and liner equally warm.', new: 210.02, limit: 210.4, unit: 'mm', up: 1, act: 'Change the liner. Honing brings back the surface, not the shape.', ref: 'G09200' },
    { part: 'liner', t: 'Running surface', how: 'Torch at a flat angle.', ok: 'Fine cross pattern still visible all round', bad: 'Mirror-bright is glazing: hone it. Vertical scores you can feel: hone and look for the cause. Cracks: scrap.', ref: 'M15100' },
    { part: 'liner', t: 'Outside, water side', how: 'Clean and look under the flange and opposite the ports.', ok: 'Smooth, grey', bad: 'Sponge-like pits are cavitation or poor water treatment. Measure depth and test the water.', ref: 'practice' },
    { part: 'jacket', t: 'Seat for the liner flange', how: 'Clean, blue, look for a broken ring.', ok: 'Even contact all round', bad: 'Fretting or steps: grind with 91.140. A crooked seat cracks the flange.', ref: 'M15100' },
  ],
  build: [
    { t: 'Hone', on: [], do: ['Fit a used, washed flame ring first and hone with it in place. Then throw it away.', 'Hone until no shine is left. Wash with gas oil and wipe until a white cloth stays white.'], why: 'The old flame ring lets the stones run to the top without leaving a step.', trap: ['wipe out the honing dust with rags only', 'The grit stays in the pores and laps rings and grooves away in weeks.'], ref: 'M15100' },
    { t: 'Liner into the jacket', on: ['r193', 'liner'], do: ['New lower O-ring, greased, not twisted.', 'Lower with the pin in line with the groove. Check that the flange stands at the right height above the jacket.'], trap: ['lower the liner with a dry or rolled O-ring', 'It cuts. Water weeps into the crankcase and the oil goes grey.'], ref: 'M15100' },
    { t: 'Water test', on: [], do: ['Blank the jacket, fill it, put on service pressure and look inside and below for an hour.'], ref: 'practice' },
    { t: 'Jacket onto the block', on: ['jring', 'jring2', 'jacket'], do: ['Block face clean and lightly oiled. New O-rings in place.', 'Lower level. Remove any lifting bolts between head and jacket after landing.'], trap: ['leave the four M12 lifting bolts in', 'The jacket hangs between head and block and cracks when it warms.'], ref: 'M15000' },
    { t: 'Bolt it down', on: ['bolts', 'oilring', 'connring', 'conn'], do: ['Four M16 bolts step by step, exhaust side and cam side in turn, to 170 Nm.', 'New O-rings on the connection pieces, slide them in.'], tq: '170 Nm', ref: 'M15000' },
    { t: 'Top seals', on: ['r192', 's191'], do: ['New top O-ring. Sealing ring clean with a thin coat of Copaslip, just before the head goes on.'], ref: 'M21100' },
  ],
  after: ['Water on: look at the leak-off holes and inside the crankcase before you turn the engine.', 'Run in as for new rings.'],
  slips: [
    ['Bore measured only once, in one direction', 'Wear is oval and only at the top. The book says fine, the rings say no.', 'Six readings: three heights, two directions. Write them down.'],
    ['Water leak in the crankcase put down to condensation', 'The lower O-ring was leaking for weeks. Water ruins the oil and the bearings follow.', 'If the sump gains water, put pressure on the jacket and look up with a torch before you change the oil.'],
  ],
  rig(R, k, S) {
    const { add, ghost, oring, flat } = R, { at, join, box, rbox, cyl, ring, bolt, onX, slab } = k, H = Math.PI / 2;
    ghost('block', 'Engine block, top', S.plateAt(-4.2, -3.0, [{ r: 1.34 }, { x: -0.9, y: 2.15, r: 0.16 }], 3.2, -2.5, 2.7, 0.2), 'blueDark');
    const jk = S.jacket();
    add('jacket', 'A15000-211', jk, 'blue', { name: 'Water jacket (211)', out: [0, 2.6, 0] });
    add('liner', 'A15000-111', S.liner(), 'iron', { name: 'Cylinder liner (111)', at: [0, 0.02, 0], out: [0, 9.2, 0] });
    add('r193', 'A15000-193', oring(2.62, 0.08, -2.45), null, { name: 'O-ring, liner in jacket (193)', out: [0, 4.9, 0] });
    add('r192', 'A15000-192', oring(3.02, 0.07, 0.04), null, { name: 'O-ring, liner top (192)', out: [0, 9.8, 0] });
    add('s191', 'A15000-191', flat(2.3, 2.62, 0.07, 0.08), null, { name: 'Sealing ring (191)', out: [0, 10.5, 0] });
    add('jring', 'A15000-902', at(oring(0.86, 0.08), [-0.7, -2.98, -1.9]), null, { name: 'O-ring, jacket to block, air (902)', out: [-1.6, 0.4, -0.6] });
    add('jring2', 'A15000-907', at(oring(0.4, 0.08), [0.9, -2.98, -2.15]), null, { name: 'O-ring, jacket to block, oil (907)', out: [1.8, 0.4, -0.6] });
    add('bolts', 'A15000-906', [-1, 1].flatMap(x => [-1, 1].map(z => at(bolt(0.16, 0.7), [x * 1.72, -2.55, z * 1.9]))), 'steel', { name: 'Bolts M16x55, 170 Nm (906)', out: [0, 1.0, 0] });
    add('conn', 'A15000-941', at(onX(ring(0.2, 0.3, 0.8), 0), [-1.95, -1.4, -1.0]), 'brass', { name: 'Connection piece (941)', out: [-2.2, 0, 0] });
    add('connring', 'A15000-942', at(oring(0.6, 0.08), [-1.75, -1.4, -1.0], [0, 0, H]), null, { name: 'O-ring, connection piece (942)', out: [-1.2, 0, 0] });
    add('oilring', 'A15000-943', at(oring(0.6, 0.08), [-2.15, -1.4, -1.0], [0, 0, H]), null, { name: 'O-ring, connection piece (943)', out: [-3.2, 0, 0] });
    return { view: [-0.7, 0.4, 1.5] };
  },
};
