// Main bearings and thrust washers. Sheets M13250, A13000, A13250, G09200, G09400.
export default {
  id: 'mains', title: 'Main and thrust bearings', mod: 'block', group: 'Bearings', scope: 'one bearing', ref: 'M13250', time: [2, 2], kg: 44,
  line: 'Side studs first when you open. Side studs last when you close, except for one light pull.',
  stop: ['Crankcase cool and ventilated, engine blocked, starting air bled.', 'Read the deflections before you open anything. They tell you which bearing to open.'],
  tools: [['91.500', 'Lifting device for the cap'], ['91.300', 'Fitting plug for the oil hole, rolls the upper shell out'], ['91.400 and M30 set', 'Hydraulic jacks for M39x2 and M30x2'], ['91.310', 'Deflection gauge'], ['–', 'Ball-anvil micrometer, long feeler gauges']],
  strip: [
    { t: 'Side studs out', off: ['sidenuts', 'sidestuds', 'siderings'], do: ['Two jacks, one each side, on one pump. Loosen at 870 bar, never above 893 bar.', 'Take out nuts, studs and their O-rings.'], tq: 'Loosen at 870 bar, limit 893 bar', why: 'The side studs pull block and cap into one frame. With them in place the cap cannot come down.', trap: ['open the cap nuts first', 'The cap hangs on the side studs and bends them.'], ref: 'M13250' },
    { t: 'Cap nuts', off: ['capnuts'], do: ['Fit the lifting device under the cap: 44 kg.', 'Loosen both nuts together at 1,220 bar, never above 1,260 bar.'], tq: 'Loosen at 1,220 bar, limit 1,260 bar', ref: 'M13250' },
    { t: 'Lower the cap', off: ['cap', 'lowshell', 'thrust'], do: ['Let the cap down slowly on its nuts and the lifting device.', 'Lift out the lower shell. On the flywheel end, look at the thrust washers.'], ref: 'M13250' },
    { t: 'Roll the upper shell out', off: ['plug', 'upshell'], do: ['Fit plug 91.300 in the oil hole of the journal.', 'Turn the crank slowly clockwise. The plug pushes the shell round and out. Catch it.'], why: 'The shell has its tongue on one side only. Turned the other way it jams.', trap: ['turn the wrong way', 'The tongue jams against the block, the plug bends and scores the journal.'], ref: 'M13250' },
  ],
  checks: [
    { part: 'lowshell', t: 'Shell thickness, lower (loaded) half', how: 'Ball-anvil micrometer in the middle and at both ends.', new: 4.93, limit: 4.88, unit: 'mm', up: 0, act: 'Change the pair, then look at the bearings on both sides of it.', ref: 'G09200' },
    { part: 'upshell', t: 'Oil clearance', how: 'Feeler under the cap, or bore minus journal (Ø220).', new: 0.23, limit: 0.3, unit: 'mm', up: 1, act: 'New shells.', ref: 'G09200' },
    { part: 'thrust', t: 'Axial clearance', how: 'Lever the crank fully one way, feeler at three points. Then the other way.', new: 0.4, limit: 0.6, unit: 'mm', up: 1, act: 'New thrust washers. Below 0.3 mm the running face must be polished down evenly.', ref: 'M13250' },
    { part: 'lowshell', t: 'Wear pattern', how: 'Look before you wipe.', ok: 'Even grey over the middle two thirds', bad: 'Shiny on one edge: the shaft or cap is out of line. Shiny patch with a dark one behind it: dirt under the shell.', ref: 'Damage guide' },
  ],
  build: [
    { t: 'Clean, tape off', on: ['plug'], do: ['Wash journal, cap and block seat. Take the tape off the oil hole and blow it through.', 'Studs of the cap: 50 Nm with Loctite 243 if any turned.'], ref: 'M13250' },
    { t: 'Roll the upper shell in', on: ['upshell', 'thrust'], do: ['Oil the running face, back dry. Fitting plug in, turn the crank counter-clockwise.', 'Take the plug out. Thrust washers: Loctite 243 on their bolts.'], trap: ['leave the fitting plug in the oil hole', 'No oil reaches that rod. It seizes in the first minutes.'], ref: 'M13250' },
    { t: 'Cap up', on: ['lowshell', 'cap', 'capnuts'], do: ['Lower shell in the cap. Check the number: each cap has one place and one direction.', 'Lift with the device, run the nuts up by hand.'], trap: ['mix shells from two bearings', 'Clearance and crush are matched in pairs. One runs loose, the other hot.'], ref: 'M13250' },
    { t: 'Tighten in this order', on: ['siderings', 'sidestuds', 'sidenuts'], do: ['Side studs in by hand with new O-rings, Molykote on the threads.', '1. Exhaust-side stud only: 200 bar. It pulls the cap against its guide face.', '2. Both cap nuts together: 1,200 bar, three times.', '3. Both side studs together: 850 bar, three times.'], tq: '200 bar, then 1,200 bar 3 times, then 850 bar 3 times', why: 'The light first pull seats the cap sideways before the big studs lock it there.', trap: ['skip the 200 bar pull on the exhaust side', 'The cap locks a hair off centre. The bearing wears on one edge and the deflection changes.'], ref: 'M13250' },
    { t: 'Prove it', on: [], do: ['Measure the axial clearance again. Take deflections cold and compare with the old sheet.', 'Prelubricate and see oil at the bearing.'], ref: 'M13250, M33100' },
  ],
  after: ['Run in as for new bearings, watching the bearing temperature on the panel.', 'Confirm the cap nuts at 200 hours.'],
  slips: [
    ['Only the noisy bearing was opened', 'Its neighbour had carried the load and failed a week later.', 'Open the bearing on each side when you find damage.'],
    ['Deflection taken on a warm engine', 'The numbers look bad, the engine gets realigned, and now it is wrong.', 'Cold engine, same trim, gauge at the same temperature.'],
  ],
  rig(R, k, S) {
    const { add, ghost, oring, nut } = R, { at, onX, cyl, pin, slab, shape, ring, lathe } = k, PI = Math.PI, H = PI / 2;
    ghost('journal', 'Crankshaft journal', onX(cyl(1.095, 2.6, 56), 0), 'polished', { clip: false });
    const seat = [[-2.7, 2.6], [-2.7, -2.1], [-2.15, -2.1], [-2.15, 0.02], [-1.17, 0.02]]; for (let i = 0; i <= 24; i++) { const a = PI - i * PI / 24; seat.push([1.17 * Math.cos(a), 0.02 + 1.17 * Math.sin(a)]); } seat.push([2.15, 0.02], [2.15, -2.1], [2.7, -2.1], [2.7, 2.6]);
    ghost('block', 'Engine block web', at(slab(shape(seat), 0.9, 0.03), [0, 0, 0], [0, H, 0]), 'blue', { clip: false });
    ghost('capstuds', 'Cap studs M39x2 (231)', [-1, 1].map(z => at(pin(0.195, 3.0, 20), [0, -1.4, z * 1.62])), 'steel', { clip: false });
    const cp = [[-2.12, 0]]; for (let i = 0; i <= 24; i++) { const a = PI + i * PI / 24; cp.push([1.17 * Math.cos(a), 1.17 * Math.sin(a)]); } cp.push([2.12, 0], [2.12, -1.9], [-2.12, -1.9]);
    add('cap', 'A13000-211', at(slab(shape(cp), 0.88, 0.03), [0, 0, 0], [0, H, 0]), 'forged', { name: 'Main bearing cap, 44 kg (211)', out: [0, -2.4, 0], clip: false });
    const sh = up => at(slab(S.halfRing(1.1, 1.165, up), 0.82, 0, 40), [0, 0, 0], [0, H, 0]);
    add('lowshell', 'A13250-251', sh(false), 'bearing', { name: 'Lower shell (251)', n: 1, out: [0, -1.3, 0] });
    add('upshell', 'A13250-251', sh(true), 'bearing', { name: 'Upper shell (251)', n: 1, out: [2.6, 0, 0] });
    add('thrust', 'A13250-252', [-1, 1].map(s => at(slab(S.halfRing(1.2, 1.55, false), 0.08, 0, 40), [s * 0.5, 0, 0], [0, H, 0])), 'bearing', { name: 'Thrust washers, flywheel end only (252)', out: [3.4, -2.2, 0] });
    add('capnuts', 'A13000-232', [-1, 1].map(z => at(nut(0.39, 0.4), [0, -1.95, z * 1.62], [PI, 0, 0])), 'steel', { name: 'Cap nuts M39x2 (232)', n: 2, out: [0, -3.4, 0] });
    add('sidestuds', 'A13000-241', [-1, 1].map(s => at(pin(0.15, 1.9, 18), [0, -1.3, s * 2.55], [H, 0, 0])), 'steel', { name: 'Side studs M30x2 (241)', n: 2, out: [0, 0, 0.001], via: [0, 0, 0] });
    P_side(R);
    add('sidenuts', 'A13000-242', [-1, 1].map(s => at(nut(0.3, 0.3), [0, -1.3, s * 3.12], [s * H, 0, 0])), 'steel', { name: 'Side nuts M30x2 (242)', n: 2, out: [-2.6, 0, 0] });
    add('siderings', 'A13000-249', [-1, 1].map(s => at(oring(0.42, 0.08), [0, -1.3, s * 2.8], [H, 0, 0])), null, { name: 'O-rings, side studs (249)', n: 2, out: [-1.4, 0, 0] });
    add('plug', null, at(pin(0.09, 0.3, 16), [0, 1.12, 0]), 'red', { name: 'Fitting plug 91.300 in the oil hole', n: 1, out: [2.6, 1.4, 0] });
    return { view: [1.3, 0.1, 1.1] };
    function P_side(r) { const p = r.P.at(-1); p.explode.set(-3.6, 0, 0); p.via = null; }
  },
};
