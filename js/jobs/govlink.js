// Governor drive, stop cylinder and the fuel linkage. Sheets A41000, G41000, G40000.
export default {
  id: 'govlink', title: 'Governor drive and fuel linkage', mod: 'governor', group: 'Control', scope: 'engine', ref: 'A41000, G41000', time: [1, 3], kg: 45,
  line: 'Two independent ways to stop the fuel. Both must work, and the lash in between decides whether the load swings.',
  stop: ['Engine stopped and blocked. Shut and bleed the stop air (about 30 bar).', 'Write down the load limit, droop and speed settings and paint a line on the terminal shaft and lever.'],
  tools: [['–', 'Feeler gauge, spring balance'], ['–', 'New split pins, grease']],
  strip: [
    { t: 'Rod and lever off', off: ['rod', 'joints', 'lever'], do: ['Take the elastic rod off its ball joints. Do not change its length.', 'Mark lever and shaft, then take the lever off.'], why: 'The rod length sets 80% governor travel equal to the rack at full load.', trap: ['turn the rod to “get a bit more fuel”', 'The governor runs out of travel or can no longer reach zero. That is an overspeed waiting.'], ref: 'G41000' },
    { t: 'Governor off', off: ['govbolts', 'governor'], do: ['Drain its oil if it leaves the engine. Undo four bolts, lift straight up: about 40 kg. Do not knock the drive shaft.'], ref: 'A41000' },
    { t: 'Drive out', off: ['drvbolts', 'cover', 'drvring', 'drive', 'plug', 'plugasket'], do: ['Take cover, bevel gears and bearing out with the housing. O-ring and plug gasket out.'], ref: 'A41000' },
    { t: 'Linkage at one pump', off: ['spring', 'pins', 'guide'], do: ['Unhook the tension spring, take split pins and pins, lift off the spring-loaded lever.'], why: 'That spring lets five pumps go to stop even if the sixth is stuck.', ref: 'A41000' },
    { t: 'Stop cylinder', off: ['stopcyl'], do: ['Take the pneumatic stop cylinder off, clean the piston, look at its seal.'], ref: 'G40000' },
  ],
  checks: [
    { part: 'pins', t: 'Lost motion in the whole linkage', how: 'Hold the terminal shaft, move a rack by hand, dial gauge on the rack.', new: 0.2, limit: 1, unit: 'mm', up: 1, act: 'Change pins and bushes, the most worn first. Lost motion makes the load swing.', ref: 'practice' },
    { part: 'spring', t: 'Tension springs', how: 'Compare all six side by side.', ok: 'Same length, no rust at the hooks', bad: 'Change all six.', ref: 'practice' },
    { part: 'drive', t: 'Bevel gears', how: 'Turn slowly, feel, look at the tooth pattern.', ok: 'Smooth', bad: 'A tight spot once per turn shows as hunting at a steady rhythm.', ref: 'practice' },
  ],
  build: [
    { t: 'Drive and governor', on: ['plugasket', 'plug', 'drvring', 'drive', 'cover', 'drvbolts', 'governor', 'govbolts'], do: ['New O-ring and gasket. Backlash by shim until it turns freely with no knock.', 'Lower the governor so that its shaft slides in by itself. Fill with clean oil to the line, start, vent, fill again.'], ref: 'A41000' },
    { t: 'Linkage', on: ['guide', 'pins', 'spring', 'lever', 'joints', 'rod', 'stopcyl'], do: ['Grease pins, new split pins opened out. Lever on its painted line.', 'Governor at zero: every rack pointer at 0. Governor at 80%: racks at the full-load mark of the test sheet.', 'Mechanical limiter just under 110%, lock nut tight.'], trap: ['accept one pump that shows 2 mm at stop', 'At no load that one pump can drive the engine past its trip.'], ref: 'G41000, Letter 18-001' },
    { t: 'Prove both stops', on: [], do: ['With the engine stopped, set the governor to half and press Emergency Stop: all six racks must snap to 0 while the governor stays.', 'Then test the normal stop by the governor.'], why: 'The air cylinder does not care what the governor thinks. That is why it is there.', ref: 'G40000' },
  ],
  after: ['Start by hand control, watch the speed come up, hand on the stop.', 'Test the overspeed trip at 113% with the maker’s method, one person at the stop.', 'Load it with another generator and watch that the load does not swing.'],
  slips: [
    ['Linkage painted together with the engine', 'Paint glued the guide blocks. The racks followed slowly, the load swung and the governor was changed twice.', 'Move every rack by hand once a week. Grease, never paint.'],
    ['Governor oil topped up with engine oil from an open can', 'Dirt in a hole of a millimetre. The governor went to full fuel.', 'Fresh oil from a closed can through a fine filter. Change it when it is dark.'],
  ],
  rig(R, k) {
    const { add, ghost, oring, flat, nut } = R, { at, onX, cyl, ring, pin, gear, cap, bolt, spring, rbox, ball, lathe, join, box } = k, H = Math.PI / 2;
    ghost('block', 'Drive housing (201)', [at(ring(0.75, 1.2, 1.4, 40), [0, -1.6, 0]), at(rbox(2.6, 0.3, 2.6, 0.2), [0, -2.4, 0])], 'blue');
    add('drvring', 'A41000-204', oring(2.0, 0.09, -0.86), null, { name: 'O-ring, governor drive (204)', out: [0, 1.0, 0] });
    add('drive', 'A41000-202', [at(gear(0.7, 0.3, 24, 0.2), [0, -1.5, 0], [H, 0, 0]), at(pin(0.2, 1.6, 20), [0, -1.4, 0]), at(gear(0.55, 0.3, 20, 0.16), [0.62, -2.0, 0], [0, H, 0]), at(ring(0.22, 0.6, 0.24), [0, -1.05, 0])], 'steel', { name: 'Bevel gears and bearing (202, 203, 208)', n: 3, out: [3.0, 0.4, 0], via: [0, 3.0, 0], clip: false });
    add('cover', 'A41000-205', at(cyl(1.1, 0.16, 40), [0, -0.78, 0]), 'blueDark', { name: 'Cover (205)', out: [0, 1.8, 0] });
    add('drvbolts', 'A41000-222', k.around(4, at(cap(0.1, 0.4), [0.95, -0.7, 0])), 'steel', { name: 'Drive bolts (222)', out: [0, 2.6, 0] });
    add('plug', 'A41000-227', at(cyl(0.13, 0.3, 16), [-1.35, -1.6, 0], [0, 0, H]), 'steel', { name: 'Plug (227)', out: [-1.8, 0, 0] });
    add('plugasket', 'A41000-228', at(flat(0.16, 0.38, 0.05), [-1.22, -1.6, 0], [0, 0, H]), null, { name: 'Gasket, plug (228)', out: [-1.0, 0, 0] });
    add('governor', 'A41000-110', [at(rbox(1.9, 1.3, 1.8, 0.2), [0, 0.1, 0]), at(rbox(1.7, 1.2, 1.6, 0.25), [0, 1.35, 0]), at(cyl(0.5, 0.4, 28), [0, 2.1, 0]), onX(pin(0.14, 2.6, 18), 0.2).translate(0, 1.1, 0.4)], 'grey', { name: 'Governor (110)', out: [0, 4.4, 0], clip: false });
    add('govbolts', 'A41000-224', [-1, 1].flatMap(x => [-1, 1].map(z => at(cap(0.14, 0.6), [x * 0.85, -0.5, z * 1.0]))), 'steel', { name: 'Governor bolts (224)', out: [0, 6.8, 0] });
    add('lever', 'A41000-111', at(k.slab(k.shape([[-0.2, -0.2], [0.2, -0.2], [0.14, 1.3], [-0.14, 1.3]], [{ r: 0.12 }]), 0.16, 0.02), [1.55, 1.1, 0.4], [0, H, 0]), 'orange', { name: 'Terminal lever (111)', out: [1.4, 0.6, 0] });
    const sx = 4.6;
    add('joints', 'A41000-601', [at(ball(0.16), [1.75, 2.3, 0.4]), at(ball(0.16), [sx - 0.4, 1.0, 0.4])], 'polished', { name: 'Ball joints (601, 602)', n: 9, out: [1.0, 2.6, 0], clip: false });
    add('rod', 'A41000-600', k.join(k.pipe([[1.75, 2.3, 0.4], [sx - 0.4, 1.0, 0.4]], 0.08), at(spring(0.18, 0.03, 8, 0.9, 8), [(1.75 + sx - 0.4) / 2, 1.65, 0.4], [0, 0, 1.16])), 'steel', { name: 'Elastic rod with spring (600 to 611)', out: [0.6, 2.0, 0], clip: false });
    ghost('shaft', 'Fuel control shaft (301) on its supports (320)', [onX(pin(0.16, 5.4, 20), sx + 1.6).translate(0, 0, 0.4), ...[0.2, 3.4].map(d => at(rbox(0.3, 0.7, 0.7, 0.08), [sx + d, 0, 0.4])), at(rbox(0.16, 1.1, 0.24, 0.05), [sx - 0.4, 0.5, 0.4])], 'dark', { clip: false });
    add('guide', 'A41000-341', at(k.slab(k.shape([[-0.24, -0.24], [0.24, -0.24], [0.16, 1.5], [-0.16, 1.5]], [{ r: 0.17 }]), 0.2, 0.02), [sx + 1.8, 0, 0.4], [0, H, 0]), 'orange', { name: 'Spring-loaded lever and guides (341 to 343)', n: 6, out: [0, 2.0, 1.4] });
    add('pins', 'A41000-347', [0.8, 1.4].map(y => onX(pin(0.06, 0.6, 12), sx + 1.8).translate(0, y, 0.4)), 'polished', { name: 'Pins and split pins (345 to 350)', n: 30, out: [0, 2.0, 2.6], clip: false });
    add('spring', 'A41000-344', at(spring(0.12, 0.025, 10, 1.0, 8), [sx + 2.1, 0.9, 0.4]), 'steel', { name: 'Tension springs (344)', out: [1.0, 2.4, 0], clip: false });
    add('stopcyl', 'A41000-150', [onX(cyl(0.34, 1.1, 28), sx + 2.9).translate(0, -1.0, 0.4), onX(pin(0.1, 0.9, 14), sx + 2.1).translate(0, -1.0, 0.4)], 'red', { name: 'Pneumatic stop cylinder (150)', out: [1.0, -1.8, 0], clip: false });
    return { view: [0.3, 0.35, 1.5] };
  },
};
