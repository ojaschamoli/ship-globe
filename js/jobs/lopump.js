// Engine-driven lubricating oil pump with its pressure regulating valve. Sheets M61000, A61000, G09400.
export default {
  id: 'lopump', title: 'Lubricating oil pump', mod: 'lubepump', group: 'Oil', scope: 'engine', ref: 'M61000', time: [1, 2], kg: 85,
  line: 'Two gears, four bushes and the valve that decides the oil pressure of the whole engine.',
  stop: ['Prelubricating pump off and tagged. Drain the pump, tray under the feed block.', 'Sling ready: the pump weighs 85 kg.'],
  tools: [['–', 'Torque wrench up to 250 Nm, Loctite 242'], ['–', 'Bore gauge and micrometer'], ['–', 'Puller for the spur gear']],
  strip: [
    { t: 'Pump off the feed block', off: ['fixing', 'dowels'], do: ['Undo the eight fixing bolts and draw the pump off its dowels.'], ref: 'A61000' },
    { t: 'Drive gear off', off: ['gearbolt', 'gearwasher', 'spur'], do: ['Undo bolt A, take off bolt, washer and spur gear.'], ref: 'M61000' },
    { t: 'Cover off', off: ['coverbolts', 'cover', 'coverring'], do: ['Undo bolts B evenly and lift the cover off its pins. Take the O-ring out.'], ref: 'M61000' },
    { t: 'Gear shafts and bushes out', off: ['longgear', 'shortgear', 'bushes'], do: ['Slide both gear shafts out together. Mark the meshing teeth.', 'Look at bushes 205, 206 and 207 before you press any out.'], ref: 'M61000' },
    { t: 'Pressure valve apart', off: ['capbolt', 'vcover', 'vgask', 'vspring', 'vspool', 'vring', 'pilot', 'pilotgask', 'plugs', 'pluggask', 'pilotring'], do: ['Count the turns while you back the adjusting screw off, so you can set it again.', 'Take out cover, spring and main spool. Then the pilot spool, spring, pusher and poppet.'], why: 'The pilot feels the pressure after the filters and moves the big spool. A grain of dirt in it moves the oil pressure of the engine.', trap: ['lose the adjusting screw setting', 'You start with 2 bar or 7 bar and find out from the alarm panel.'], ref: 'A61000' },
  ],
  checks: [
    { part: 'bushes', t: 'Bush clearance', how: 'Bore minus shaft, both ends.', new: 0.11, limit: 0.25, unit: 'mm', up: 1, act: 'Change the bushes. Normal is 0.06 to 0.16 mm.', ref: 'M61000' },
    { part: 'longgear', t: 'Tooth tips and housing bore', how: 'Fingernail and torch.', ok: 'Light polish on the suction side', bad: 'Scores mean dirt went through: check strainer and oil. Deep scores: the pump cannot hold pressure when hot.', ref: 'practice' },
    { part: 'vspool', t: 'Main spool', how: 'Oil it and let it slide in its bore.', ok: 'It drops by its own weight', bad: 'If it hangs anywhere, polish the high spot. Never use emery on the edges.', ref: 'practice' },
  ],
  build: [
    { t: 'Valve first', on: ['vring', 'vspool', 'vspring', 'vgask', 'vcover', 'capbolt', 'pilotring', 'pilot', 'pilotgask', 'pluggask', 'plugs'], do: ['All new O-rings and gaskets. Spools oiled.', 'Screw the adjuster back the turns you counted.'], ref: 'A61000' },
    { t: 'Bushes and gears', on: ['bushes', 'longgear', 'shortgear'], do: ['Fit the bushes so that their drain hole lines up with the hole in the housing.', 'Oil gears and shafts and fill the pump with clean oil by hand.'], why: 'The drain hole lets oil out from behind the bush. If it is covered, pressure builds up and pushes the bush out against the gear.', trap: ['fit a bush with the drain hole covered', 'It walks sideways, grinds on the gear and fills the engine with bronze.'], ref: 'M61000' },
    { t: 'Cover and drive gear', on: ['coverring', 'cover', 'coverbolts', 'spur', 'gearwasher', 'gearbolt'], do: ['New cover O-ring, bolts evenly to 170 Nm.', 'Spur gear bolt: thread clean and dry, Loctite 242, 250 Nm.', 'Turn by hand: smooth, no tight spot.'], tq: 'Cover 170 Nm; gear 250 Nm with Loctite 242', ref: 'G09400' },
    { t: 'Back on', on: ['dowels', 'fixing'], do: ['Clean faces, new O-ring to the feed block, dowels in. Check backlash with a feeler.'], ref: 'A61000' },
  ],
  after: ['Prelubricate, look for leaks. Start, and read the pressure within the first seconds: stop if it does not rise.', 'Set the pressure warm at full speed: 4 to 5 bar before the engine. Lock the screw.'],
  slips: [
    ['Pump blamed for low pressure', 'It was diesel oil in the lube oil, a worn bearing, or a stuck by-pass in the filter.', 'Before you pull 85 kg, check viscosity, temperature, filter pressure drop and the valve.'],
    ['Pump started dry', 'Gears cannot suck air. The bushes run dry for a minute and are finished.', 'Fill it with oil by hand and prelubricate.'],
  ],
  rig(R, k) {
    const { add, ghost, oring, flat, nut } = R, { at, onX, cyl, pin, ring, gear, cap, bolt, spring, rbox, lathe, around, slab, shape, join, revolve } = k, H = Math.PI / 2, PI = Math.PI, y1 = 0.8, y2 = -0.8;
    ghost('housing', 'Pump housing (201)', [at(slab(k.rrect(3.4, 4.2, 0.9, [{ x: 0, y: y1, r: 1.02 }, { x: 0, y: y2, r: 1.02 }]), 2.0, 0.04), [0, 0, 0], [0, H, 0]), at(rbox(0.7, 0.9, 3.2, 0.15), [0, -2.4, 0])], 'blue');
    add('longgear', 'A61000-203', [onX(pin(0.42, 4.6, 32), 0.3).translate(0, y1, 0), at(gear(0.98, 1.8, 12, 0.3), [0, y1, 0], [0, H, 0])], 'steel', { name: 'Driving gear shaft (203)', out: [4.6, 0.4, 0], clip: false });
    add('shortgear', 'A61000-204', [onX(pin(0.42, 3.4, 32), 0).translate(0, y2, 0), at(gear(0.98, 1.8, 12, 0.3), [0, y2, 0], [0, H, 0])], 'steel', { name: 'Driven gear shaft (204)', out: [4.6, -0.8, 0], clip: false });
    add('bushes', 'A61000-205', [-1, 1].flatMap(s => [y1, y2].map(y => onX(ring(0.43, 0.62, 0.55, 32), s * 1.35).translate(0, y, 0))), 'bronze', { name: 'Bushes with drain hole (205, 206, 207)', n: 5, out: [3.4, 0, 2.6] });
    add('coverring', 'A61000-213', at(oring(2.9, 0.08), [1.06, 0, 0], [0, 0, H]), null, { name: 'O-ring, cover (213)', out: [1.4, 2.6, 0] });
    add('cover', 'A61000-202', at(slab(k.rrect(3.4, 4.2, 0.9, [{ y: y1, r: 0.5 }]), 0.5, 0.04), [1.4, 0, 0], [0, H, 0]), 'blueDark', { name: 'Pump cover (202)', out: [2.4, 2.6, 0] });
    add('coverbolts', 'A61000-234', [-1, 1].flatMap(z => [-1.6, -0.55, 0.55, 1.6].map(y => at(cap(0.16, 0.8), [1.68, y, z * 1.42], [0, 0, -H]))), 'steel', { name: 'Cover bolts, 170 Nm (234)', out: [4.0, 2.6, 0] });
    add('spur', 'A61000-208', at(gear(1.7, 0.6, 40, 0.42, { web: 0.25 }), [2.3, y1, 0], [0, H, 0]), 'steel', { name: 'Drive gear (208)', out: [4.4, 2.6, 0], clip: false });
    add('gearwasher', 'A61000-209', onX(ring(0.14, 0.4, 0.1), 2.72).translate(0, y1, 0), 'steel', { name: 'Washer (209)', out: [5.2, 2.6, 0] });
    add('gearbolt', 'A61000-210', at(bolt(0.24, 0.9), [2.8, y1, 0], [0, 0, -H]), 'steel', { name: 'Gear bolt A, 250 Nm (210)', out: [6.0, 2.6, 0] });
    add('fixing', 'A61000-191', [-1, 1].flatMap(z => [-1.8, -0.7, 0.7, 1.8].map(y => at(bolt(0.16, 0.8), [-0.9, y, z * 1.9], [0, 0, H]))), 'steel', { name: 'Fixing bolts to the feed block (191)', out: [-2.8, 0, 0] });
    add('dowels', 'A61000-193', [-1, 1].map(z => onX(pin(0.1, 0.4, 14), -1.1).translate(0, z * 1.6, z * 1.2)), 'brass', { name: 'Dowel pins (193)', out: [-2.0, 0, 0] });
    const vy = -2.4;
    add('vspool', 'A61000-219', at(join(cyl(0.3, 1.2, 28), at(cyl(0.36, 0.2, 28), [0, 0.4, 0])), [0, vy, 0.3], [H, 0, 0]), 'polished', { name: 'Main spool (219)', out: [0, -0.4, 3.0], clip: false });
    add('vring', 'A61000-217', at(oring(0.78, 0.08), [0, vy, 1.5], [H, 0, 0]), null, { name: 'O-ring, valve (217)', out: [0, -0.4, 3.0] });
    add('vspring', 'A61000-220', at(spring(0.26, 0.05, 7, 0.9, 10), [0, vy, 1.3], [H, 0, 0]), 'steel', { name: 'Main spring (220)', out: [0, -0.4, 3.6], clip: false });
    add('vgask', 'A61000-218', at(flat(0.5, 1.0, 0.05), [0, vy, 1.68], [H, 0, 0]), null, { name: 'Gasket, valve cover (218)', out: [0, -0.4, 4.4] });
    add('vcover', 'A61000-224', at(cyl(0.52, 0.2, 32), [0, vy, 1.82], [H, 0, 0]), 'dark', { name: 'Valve cover (222, 224)', out: [0, -0.4, 5.0] });
    add('capbolt', 'A61000-223', at(bolt(0.14, 0.6), [0, vy, 1.94], [H, 0, 0]), 'steel', { name: 'Adjusting bolt and nut (223, 233)', out: [0, -0.4, 5.8] });
    add('pilot', 'A61000-228', [at(cyl(0.14, 0.9, 20), [0, vy, -1.2], [H, 0, 0]), at(spring(0.12, 0.025, 6, 0.4, 8), [0, vy, -1.8], [H, 0, 0])], 'polished', { name: 'Pilot spool, spring, pusher, poppet (228 to 238)', n: 6, out: [0, -0.4, -3.0], clip: false });
    add('pilotring', 'A61000-231', at(oring(0.36, 0.07), [0, vy, -1.65], [H, 0, 0]), null, { name: 'O-ring, pilot (231)', out: [0, -0.4, -3.6] });
    add('pilotgask', 'A61000-225', [0, 0.12].map(d => at(flat(0.3, 0.62, 0.05), [0, vy, -2.05 - d], [H, 0, 0])), null, { name: 'Gaskets, pilot cover (225)', out: [0, -0.4, -4.0] });
    add('plugs', 'A61000-226', [-1, 1].map(s => at(cyl(0.16, 0.3, 20), [s * 0.5, vy, -1.0], [0, 0, H])), 'steel', { name: 'Plugs (226)', out: [0, -2.0, -1.0] });
    add('pluggask', 'A61000-227', [-1, 1].map(s => at(flat(0.2, 0.42, 0.05), [s * 0.38, vy, -1.0], [0, 0, H])), null, { name: 'Gaskets, plugs (227)', out: [0, -1.3, -1.0] });
    return { view: [0.9, 0.35, 1.3] };
  },
};
