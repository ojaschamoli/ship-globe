// Duplex fuel oil filter and the leak tank. Sheets M56000, A56000.
export default {
  id: 'fofilter', title: 'Fuel oil filter', mod: 'fuelfilter', group: 'Fuel', scope: 'one chamber', ref: 'M56000', time: [1, 1], kg: 6,
  line: 'Eight small nuts at exactly 40 Nm. The maker wrote a letter because people broke the studs.',
  stop: ['Heavy fuel is at 110 to 140 °C and under pressure. Face shield, gloves, no hot surface below.', 'Both chambers run in normal service. Turn the three-way cock so that only the other one works.', 'Try the drain first. If it runs, turning the handle may be all it needs.'],
  tools: [['–', 'Torque wrench 40 Nm, Loctite 243'], ['–', 'Kerosene or gas oil, compressed air']],
  strip: [
    { t: 'Try cleaning it in service', off: [], do: ['Turn the handle on top a couple of turns clockwise. At the same time open the drain at the bottom.', 'If dirt runs out and the pressure drop falls, stop here.'], ref: 'M56000' },
    { t: 'Isolate and drain', off: ['drain', 'plug', 'plugasket'], do: ['Three-way cock to the other chamber. Open the drain slowly, wait until it is empty and the pressure is gone.'], trap: ['trust the cock without looking at the drain', 'A worn cock leaks. You open eight nuts on hot fuel at 7 bar.'], ref: 'M56000' },
    { t: 'Cover off', off: ['nuts', 'springw', 'cover', 'covring'], do: ['Undo the eight nuts crosswise. Lift the cover with the element.'], ref: 'M56000' },
    { t: 'Element out', off: ['element', 'elring', 'stopscrew'], do: ['Draw the element off its two O-rings. Never take the element itself apart.'], ref: 'M56000' },
    { t: 'Flanges, only if they weep', off: ['flanges', 'packA', 'packB'], do: ['Take off the pipe flanges with their packings.'], ref: 'A56000' },
  ],
  checks: [
    { part: 'element', t: 'Element', how: 'Wash in kerosene, blow from inside out, hold to the light.', ok: 'Even light through the gaps', bad: 'Any gap wider than the others: new element. What passes there scratches the pumps.', ref: 'M56000' },
    { part: 'cover', t: 'Studs', how: 'Look at the length and the threads, all eight.', ok: 'All the same height', bad: 'One longer than the rest has stretched: change it before it breaks.', ref: 'Letter 12-008' },
  ],
  build: [
    { t: 'Element in', on: ['packA', 'packB', 'flanges', 'stopscrew', 'elring', 'element'], do: ['New O-rings with a little oil. Clean housing. Element home by hand.'], ref: 'A56000' },
    { t: 'Cover and eight nuts', on: ['covring', 'cover', 'springw', 'nuts'], do: ['New O-ring. Loctite 243 on the threads.', 'Crosswise to 40 Nm. Not 35, not 50.'], tq: '40 Nm with Loctite 243', trap: ['pull it tighter because it weeps', 'The O-ring is the seal, not the bolt. The stud breaks and hot fuel sprays over the engine.'], ref: 'M56000, Letter 12-008' },
    { t: 'Fill and vent', on: ['plugasket', 'plug', 'drain'], do: ['Drain shut, new gasket on the plug. Open the cock a little, vent, then back to both chambers.'], ref: 'M56000' },
  ],
  after: ['Look at the cover with a torch at full pressure. Then again hot.', 'Test the leak tank alarm: fill the tank or lift the float, LAH 54 must come.'],
  slips: [
    ['Both chambers clogged at the same time in bad weather', 'Sludge in the service tank came up. Fuel pressure fell and the generators dropped out one after another.', 'Drain the settling and service tanks daily, and clean the standby chamber the same day, not the next time.'],
  ],
  rig(R, k) {
    const { add, ghost, oring, flat, nut } = R, { at, cyl, ring, pin, around, lathe, rbox, slab, rrect } = k, H = Math.PI / 2;
    ghost('housing', 'Filter housing (501), cut open', [k.revolve(() => [[1.0, -2.2], [1.25, -2.2], [1.25, 1.3], [1.6, 1.3], [1.6, 1.6], [1.0, 1.6]], { from: H, to: H + Math.PI * 1.1, seg: 40 }), at(ring(0.2, 1.25, 0.25), [0, -2.3, 0])], 'blue');
    ghost('studs', 'Cover studs (529)', around(8, at(pin(0.07, 1.0, 12), [1.43, 1.8, 0])), 'steel', { clip: false });
    add('element', 'A56000-500', [at(ring(0.5, 0.8, 3.2, 40), [0, -0.3, 0]), ...Array.from({ length: 16 }, (_, i) => at(ring(0.8, 0.83, 0.05, 40), [0, -1.8 + i * 0.2, 0]))], 'steel', { name: 'Filter element (500)', n: 1, out: [0, 5.2, 0] });
    add('elring', 'A56000-505', [at(oring(1.2, 0.09), [0, -1.98, 0]), at(oring(1.2, 0.09), [0, 1.38, 0])], null, { name: 'O-rings, element (505)', out: [2.6, 4.4, 0], via: [0, 5.2, 0] });
    add('stopscrew', 'A56000-512', at(k.join(k.cap(0.1, 0.3), at(ring(0.06, 0.13, 0.03), [0, -0.02, 0])), [0.9, 1.72, 0.4]), 'steel', { name: 'Stop screw and washer (512, 513)', out: [2.6, 1.2, 0] });
    add('covring', 'A56000-503', oring(2.3, 0.1, 1.62), null, { name: 'O-ring, cover (503)', out: [0, 5.8, 0] });
    add('cover', 'A56000-104', [at(cyl(1.6, 0.3, 48), [0, 1.82, 0]), at(cyl(0.2, 0.7, 20), [0, 2.3, 0]), at(rbox(1.2, 0.14, 0.2, 0.05), [0, 2.65, 0])], 'blueDark', { name: 'Cover with cleaning handle (104)', out: [0, 6.6, 0] });
    add('springw', 'A56000-533', around(8, at(ring(0.075, 0.14, 0.04), [1.43, 2.0, 0])), 'brass', { name: 'Spring washers (533)', out: [0, 8.2, 0] });
    add('nuts', 'A56000-530', around(8, at(nut(0.14, 0.13), [1.43, 2.03, 0])), 'steel', { name: 'Cover nuts, 40 Nm (530)', out: [0, 8.9, 0] });
    add('drain', 'A56000-532', at(k.join(cyl(0.2, 0.7, 20), at(pin(0.05, 0.8, 10), [0.3, 0, 0], [0, 0, H])), [0, -2.8, 0]), 'brass', { name: 'Self-closing drain valve (532)', n: 1, out: [0, -1.6, 0] });
    add('plug', 'A56000-604', at(cyl(0.14, 0.26, 16), [2.4, -2.4, 0]), 'steel', { name: 'Plug, leak tank (604)', out: [0.8, -1.8, 0] });
    add('plugasket', 'A56000-605', at(flat(0.18, 0.4, 0.05), [2.4, -2.24, 0]), null, { name: 'Gasket, leak tank plug (605)', out: [0.8, -1.0, 0] });
    ghost('tank', 'Leak tank with float switch LAH 54 (606)', at(rbox(1.2, 1.2, 1.6, 0.1), [2.4, -1.55, 0]), 'grey', { clip: false });
    add('flanges', 'A56000-106', [-1, 1].map(s => at(slab(rrect(1.3, 1.0, 0.2, [{ r: 0.28 }]), 0.2, 0.02), [-1.5, s * 0.8 - 0.4, 0], [0, H, 0])), 'blueDark', { name: 'Pipe flanges (106, 108)', n: 2, out: [-2.4, 0, 0] });
    add('packA', 'A56000-105', at(slab(rrect(1.25, 0.95, 0.2, [{ r: 0.3 }]), 0.06, 0), [-1.34, 0.4, 0], [0, H, 0]), null, { name: 'Packing, inlet flange (105)', out: [-1.4, 0, 0] });
    add('packB', 'A56000-107', at(slab(rrect(1.25, 0.95, 0.2, [{ r: 0.3 }]), 0.06, 0), [-1.34, -1.2, 0], [0, H, 0]), null, { name: 'Packing, outlet flange (107)', out: [-1.4, 0, 0] });
    return { view: [0.8, 0.35, 1.4] };
  },
};
