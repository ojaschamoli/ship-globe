// Fuel injection valve: out, strip, test, back. Sheets M52000, A52000, A52300.
export default {
  id: 'injector', title: 'Injector: strip, test, refit', mod: 'injector', group: 'Fuel', scope: 'one cylinder', ref: 'M52000', time: [1, 2], kg: 7,
  line: 'Ten holes, one needle, 420 bar. Most smoke and temperature problems start or end here.',
  stop: ['Run on diesel oil for about an hour before you stop. Heavy fuel sets hard in the nozzle.', 'Shut fuel in and out, drain the feed pipe, wait until the body is hand-warm.', 'Clean the test rig and fill it with clean test oil. Dirt in the rig ruins a new nozzle.'],
  tools: [['91.130', 'Injector puller'], ['91.340', 'Test rig with hand pump'], ['91.390', 'Dismantling tool, holds the body'], ['91.370', 'Cleaning set with 0.35 to 0.45 mm needles'], ['91.630', 'Deep socket SW32 for the nozzle nut'], ['91.350', 'Lapping tool for the bush seat']],
  strip: [
    { t: 'Injection pipe out', off: ['pipe', 'pipering', 'blockring'], do: ['Take the high-pressure block loose, then draw the injection pipe out of the injector.', 'Cap the block, the pump and the injector inlet.'], why: 'The pipe screws into the side of the injector. Lift the injector first and you bend it.', trap: ['pull the injector before the pipe', 'The pipe end shears or its cone is marked. It sprays fuel at full injection pressure on the first start.'], ref: 'M52000' },
    { t: 'Clamp off, injector out', off: ['nut', 'washers', 'support', 'stud'], do: ['Undo the nut, lift off the two spherical washers and the support.', 'Pull the injector with 91.130. Never lever it with a bar.'], ref: 'M52000' },
    { t: 'O-rings and seal ring off', off: ['orings', 'topring', 'seal'], do: ['Take off the four body O-rings and the top one.', 'The copper seal ring often stays in the bush. Look in with a torch and hook it out.'], trap: ['leave the old seal ring in the bush', 'Two rings under the nozzle: the tip sits too high, gas blows past and the bush burns.'], ref: 'M52000, A52000' },
    { t: 'Take the spring load off', off: ['locknut', 'adjust'], do: ['Clamp in 91.390, nozzle up. Loosen the lock nut and turn the adjusting bolt back until the spring is free.'], why: 'If you undo the nozzle nut first, the spring bends the dowel pins as the nozzle comes away.', trap: ['undo the nozzle nut with the spring still loaded', 'The dowel pins break and the nozzle holes end up turned in the cylinder.'], ref: 'M52000' },
    { t: 'Nozzle nut and nozzle off', off: ['nozzlenut', 'nozzle', 'dowels'], do: ['Soak and clean the carbon first. Undo the nut with 91.630.', 'Lift the nozzle straight off. The needle belongs to this nozzle only: keep the pair together.'], trap: ['force a nut that is baked on with carbon', 'It turns the nozzle with it and shears the dowel pins.'], ref: 'M52000' },
    { t: 'Spring and spindle out', off: ['spring', 'spindle'], do: ['Slide them out. Look for a worn spindle end and a shortened or marked spring.'], ref: 'M52000' },
  ],
  checks: [
    { part: 'nozzle', t: 'Needle sliding fit', how: 'Wash both in clean diesel. Hold upright, pull the needle a third out, let go.', ok: 'It sinks slowly by its own weight', bad: 'If it drops or sticks, change the nozzle and needle together.', ref: 'M52000' },
    { part: 'nozzle', t: 'Holes', how: 'Clean with the drill needles of 91.370. Compare with the gauge.', ok: 'All ten open and round', bad: 'Worn oval or enlarged holes give long flames. Change the nozzle.', ref: 'M52000' },
    { part: 'nozzle', t: 'Tip', how: 'Look with a glass.', ok: 'Clean metal, sharp hole edges', bad: 'A tip eaten away with a matt, pitted skin is cold corrosion: the nozzle was cooled too much at low load.', ref: 'Letter 12-006' },
  ],
  build: [
    { t: 'Spindle and spring in', on: ['spindle', 'spring'], do: ['Rinse in clean diesel and let it drip dry. No rags, no fluff.'], ref: 'M52000' },
    { t: 'Nozzle on', on: ['dowels', 'nozzle', 'nozzlenut'], do: ['Two new dowel pins. Wipe both flat faces with a clean finger, not a cloth.', 'Coat the nut thread with Molykote 1000 or Copaslip, never the flat faces.', 'Tighten to 300 Nm.'], tq: 'Nozzle nut 300 Nm', why: 'The two flat faces seal metal to metal. A thread of fluff makes them leak into the return line.', trap: ['tighten the nozzle nut by feel with an impact wrench', 'Too tight squeezes the nozzle onto the needle. It sticks when hot.'], ref: 'M52000' },
    { t: 'Set 420 bar on the rig', on: ['adjust', 'locknut'], do: ['Screw the adjusting bolt down in steps of about 10 bar until it opens at 420 bar.', 'Lock at 100 Nm and test the pressure again.'], tq: 'Opening pressure 420 bar, lock nut 100 Nm', why: 'A new spring settles in its first 200 hours and the pressure falls. The maker says set it back to 420 bar then.', trap: ['put your hand near the spray', 'The jet goes through skin like a needle. It is a hospital case even if it looks like a pinprick.'], ref: 'M52000, Letter 10-005' },
    { t: 'Prove it on the rig', on: [], do: ['30 bar: all ten holes must run.', 'Pump to 250 bar and hold: no pressure drop in 5 seconds.', 'Pump slowly up to the opening pressure: no drip from the tip.', 'Pump fast: the spray pattern is only a guide.'], why: 'If it drips but looks fine, lap the seat about 15 seconds with 1500 to 1800 powder. Once or twice in its life, no more.', ref: 'M52000' },
    { t: 'Clean and lap the bush', on: [], do: ['Scrape carbon out of the bush. Lap the seat with 91.350 until it is one bright ring.', 'Vacuum it clean. Nothing may fall into the cylinder.'], ref: 'M52000' },
    { t: 'New rings, injector in', on: ['seal', 'orings', 'topring', 'stud', 'support', 'washers', 'nut'], do: ['New seal ring, held with a dab of grease. No Copaslip between seal ring and bush.', 'Five new O-rings, greased. Pin lined up with the groove in the bush.', 'Support, spherical washers the right way round, nut to 200 Nm.'], tq: '200 Nm', why: 'Paste under the seal ring burns away and leaves a gap for gas.', ref: 'M52000' },
    { t: 'Pipe and block back', on: ['pipering', 'blockring', 'pipe'], do: ['New O-rings. Cones clean and dry.', '10 Nm in the order P1, P2, H2, H1. 30 Nm in the order P2, P1, H1, H2. 60 Nm in the order P1, P2, H2, H1.'], tq: '10, 30, 60 Nm', ref: 'M52300' },
  ],
  after: ['Start, feel the leak-off, look for fuel mist round the block with a torch. Never feel for a leak with your hand.', 'Compare exhaust temperature and maximum pressure with the other cylinders. These decide, not the spray on the rig.', 'Check the opening pressure again after 200 hours. Longest running time between overhauls: 2,000 hours.'],
  slips: [
    ['Injector fitted with the pin out of its groove', 'The leak-off hole is blocked and the sprays point wrong. High exhaust temperature on one cylinder from the first minute.', 'Look down the bore with a torch and mark the groove on the head before you lower it.'],
    ['Nozzle for another engine type fitted', 'It screws in and it runs. The spray hits the liner or the crown.', 'Read the number on the nozzle against the plate or the parts list before you assemble.'],
    ['Nozzle cooling left on at low load', 'Acid attacks the tip, the holes grow, smoke and soot follow. The maker found it at about 2,000 hours.', 'Follow letter 12-006: orifice in each cooling-oil outlet, and cooling off on light fuel.'],
  ],
  rig(R, k, S) {
    const { add, ghost, oring, flat, nut, two } = R, { at, join, lathe, cyl, ring, pin, cap, spring, pipe, rbox, slab, onX, stud, rrect, revolve } = k, H = Math.PI / 2;
    ghost('bush', 'Bush in the head', revolve(() => [[0.24, 0.62], [0.72, 0.62], [0.86, 0.9], [0.86, 3.6], [0.74, 3.6], [0.74, 0.96], [0.6, 0.78], [0.24, 0.74]], { from: H, to: H + Math.PI, seg: 40 }), 'blue');
    add('nozzle', 'A52000-012', [lathe([[0, -0.02], [0.13, 0.03], [0.2, 0.16], [0.22, 0.75], [0.42, 0.85], [0.42, 2.0], [0.17, 2.0], [0.13, 0.9], [0.05, 0.2], [0, 0.17]], 40), at(pin(0.08, 0.14, 16), [0, 2.05, 0])], 'steel', { name: 'Nozzle with needle, 10 holes (012)', out: [0, -2.6, 0], clip: true });
    add('dowels', 'A52000-005', two(0.31, at(pin(0.04, 0.34, 12), [0, 2.02, 0])), 'brass', { name: 'Dowel pins (005)', out: [1.4, -1.2, 0] });
    add('nozzlenut', 'A52000-006', lathe([[0.43, 0.84], [0.6, 0.84], [0.62, 0.95], [0.62, 2.6], [0.5, 2.62], [0.5, 1.98], [0.43, 1.98]], 6 * 8), 'dark', { name: 'Nozzle nut, 300 Nm (006)', out: [0, -4.8, 0] });
    add('seal', 'A52000-013', at(ring(0.23, 0.42, 0.07), [0, 0.8, 0]), null, { name: 'Seal ring under the nozzle (013)', out: [0, -5.6, 0] });
    add('spindle', 'A52000-009', lathe([[0, 2.13], [0.1, 2.13], [0.1, 3.18], [0.3, 3.24], [0.3, 3.38], [0.12, 3.42], [0.12, 3.6], [0, 3.6]], 32), 'polished', { name: 'Spindle (009)', out: [0, 4.4, 0] });
    add('spring', 'A52000-008', at(spring(0.24, 0.055, 8, 1.6, 12), [0, 4.2, 0]), 'steel', { name: 'Closing spring (008)', out: [0, 5.2, 0] });
    ghost('body', 'Injector body (001)', [lathe([[0.12, 2.02], [0.42, 2.02], [0.49, 2.1], [0.49, 2.64], [0.68, 2.7], [0.68, 5.2], [0.6, 5.3], [0.6, 5.9], [0.36, 5.9], [0.36, 3.2], [0.12, 3.1]], 48)], 'forged');
    add('adjust', 'A52000-007', lathe([[0, 5.0], [0.34, 5.0], [0.34, 5.98], [0.22, 6.0], [0.22, 6.5], [0, 6.5]], 32), 'dark', { name: 'Adjusting bolt (007)', out: [0, 6.2, 0] });
    add('locknut', 'A52000-011', at(nut(0.5, 0.3), [0, 6.0, 0]), 'steel', { name: 'Lock nut, 100 Nm (011)', out: [0, 7.4, 0] });
    add('orings', 'A52000-004', [2.95, 3.3, 4.4, 4.75].map(y => at(oring(1.38, 0.09), [0, y, 0])), null, { name: 'Body O-rings (004)', out: [-2.6, 0, 0] });
    add('topring', 'A52000-010', at(oring(1.24, 0.09), [0, 5.36, 0]), null, { name: 'Top O-ring (010)', out: [-2.6, 1.0, 0] });
    add('support', 'A52000-191', at(slab(rrect(3.0, 1.2, 0.35, [{ x: -0.55, y: 0, r: 0.64 }, { x: 0.98, y: 0, r: 0.2 }]), 0.4, 0.04), [0.55, 5.66, 0], [H, 0, 0]), 'blue', { name: 'Support clamp (191)', out: [0.6, 4.6, 1.8] });
    add('stud', 'A52000-193', at(pin(0.16, 3.0, 20), [1.53, 5.0, 0]), 'steel', { name: 'Stud M16 (193)', out: [1.7, 1.2, 1.8] });
    add('washers', 'A52000-195', [at(ring(0.17, 0.32, 0.08), [1.53, 5.92, 0]), at(ring(0.17, 0.34, 0.08), [1.53, 6.02, 0])], 'brass', { name: 'Spherical washers (195, 196)', n: 2, out: [1.7, 4.6, 1.8] });
    add('nut', 'A52000-194', at(nut(0.32, 0.26), [1.53, 6.08, 0]), 'steel', { name: 'Nut M16, 200 Nm (194)', out: [1.7, 5.6, 1.8] });
    add('pipe', 'A52300-105', [pipe([[-0.66, 3.9, 0], [-3.0, 3.9, 0]], 0.17, { ri: 0.07 })], 'steel', { name: 'Injection pipe (105)', out: [-2.6, 0, 0] });
    add('pipering', 'A52300-116', at(oring(0.42, 0.08), [-2.2, 3.9, 0], [0, 0, H]), null, { name: 'O-ring, injection pipe (116)', out: [-1.0, 0, 1.4] });
    add('blockring', 'A52300-117', [at(oring(0.62, 0.08), [-2.9, 3.9, 0], [0, 0, H]), at(oring(0.62, 0.08), [-3.2, 3.9, 0], [0, 0, H])], null, { name: 'O-rings, block (117)', out: [-1.6, 0, 1.4] });
    return { view: [-0.5, 0.25, 1.5] };
  },
};
