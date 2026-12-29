// Oil and water thermostats, and the water pipes round them. Sheets A64000, A74000, A77000, G62000, G73000.
export default {
  id: 'thermo', title: 'Thermostats: oil and water', mod: 'thermostat', group: 'Water', scope: 'engine', ref: 'A64000, A74000', time: [1, 2], kg: 30,
  line: 'Three wax elements side by side, no adjustment. They look alike and they are not.',
  stop: ['Engine cold. Drain HT water for the water valve, oil for the oil valve. Hot water under pressure flashes to steam.', 'Have the new elements in hand and read the temperature stamped on each.'],
  tools: [['–', 'Pot, thermometer, hot plate to test the elements'], ['–', 'New O-rings: 3 for the elements, 2 for the casing, gaskets']],
  strip: [
    { t: 'Water pipes and flow valve', off: ['pipe', 'pipepack', 'pipeface', 'piperings', 'flowvalve', 'flowgask', 'flowring'], do: ['Take off the jacket water pipe with its packings and O-rings.', 'If nozzle cooling is fitted, take the hand control valve off with its gasket and O-ring. Count its turns first.'], ref: 'A77000, A74000' },
    { t: 'Casing off', off: ['casbolts', 'casing', 'casrings'], do: ['Undo the bolts. The casing is heavy: sling it. Take out the two O-rings.'], ref: 'A74000' },
    { t: 'Guide and elements', off: ['guidebolts', 'guide', 'elrings', 'elements'], do: ['Undo the guide bolts, lift off the guide. Take out the O-rings and the three elements.'], ref: 'A74000' },
    { t: 'Oil valve: the same again', off: ['oilflange', 'oilring', 'oilelrings', 'oilelements'], do: ['Oil side: blind flange with packing, casing O-ring, three elements with an O-ring each.'], ref: 'A64000' },
  ],
  checks: [
    { part: 'elements', t: 'Element test', how: 'Hang it in water with a thermometer. Warm slowly, stir, watch the rod.', ok: 'Starts to move near its stamped temperature and is fully open about 9 °C later (oil: 60 to 69 °C)', bad: 'Late, early or short travel: change all three.', ref: 'G62000' },
    { part: 'casing', t: 'Casing seats', how: 'Torch and fingernail.', ok: 'Smooth edge', bad: 'A washed-out edge lets hot water past a closed valve. The engine never warms up.', ref: 'practice' },
  ],
  build: [
    { t: 'Elements and guide', on: ['elements', 'elrings', 'guide', 'guidebolts', 'oilelements', 'oilelrings', 'oilring', 'oilflange'], do: ['Read the stamp once more: water elements in the water casing, oil elements in the oil casing.', 'New greased O-rings.'], why: 'The bores have the same size, so the wrong one fits.', trap: ['mix up oil and water elements', 'Oil runs too hot or water too cold, and no adjustment helps.'], ref: 'G62000' },
    { t: 'Casing the right way', on: ['casrings', 'casing', 'casbolts'], do: ['The oil casing has two inlets pointing down the same way. The HT and LT casings do not.', 'Compare with your photo before you tighten.'], trap: ['fit the casing of another circuit', 'The bolts match. The flow goes backwards: the cooler gets everything or nothing.'], ref: 'G62000' },
    { t: 'Pipes', on: ['flowring', 'flowgask', 'flowvalve', 'piperings', 'pipeface', 'pipepack', 'pipe'], do: ['New packings and O-rings. Flow valve back to the turns you counted.', 'Fill slowly and vent at the highest point.'], ref: 'A77000' },
  ],
  after: ['Warm up and note the temperature at which the return to the cooler gets warm. That is the opening point.', 'HT outlet should settle and stay. If it swings, there is air in the system.'],
  slips: [
    ['Thermostat taken out “to be safe”', 'Now the water always goes through the cooler. The engine runs cold: acid eats the liners and the injector tips.', 'Never run without elements. Too cold kills slower than too hot, but it kills.'],
    ['Whole valve blamed for a high temperature', 'Air in the pump, a shut valve or a dirty central cooler was the cause.', 'Feel the pipes: if the pipe to the cooler is hot, the thermostat is open and innocent.'],
  ],
  rig(R, k) {
    const { add, ghost, oring, flat, nut } = R, { at, onX, cyl, ring, pin, rbox, slab, rrect, bolt, cap, lathe, pipe } = k, H = Math.PI / 2, xs = [-1.2, 0, 1.2];
    ghost('feed', 'Feed block face', at(rbox(8.6, 2.6, 0.5, 0.15), [2.4, 0, -1.2]), 'blueDark');
    const el = x => [at(lathe([[0, -0.7], [0.2, -0.7], [0.2, 0.1], [0.45, 0.15], [0.45, 0.3], [0.3, 0.3], [0.3, 0.7], [0, 0.7]], 32), [x, 0, 0], [H, 0, 0])];
    add('elements', 'A74000-222', xs.flatMap(el), 'copper', { name: 'Water thermostat elements (222)', out: [0, 0, 2.4] });
    add('elrings', 'A74000-207', xs.map(x => at(oring(0.92, 0.09), [x, 0, 0.42], [H, 0, 0])), null, { name: 'O-rings, water elements (207)', out: [0, 0, 3.2] });
    add('guide', 'A74000-204', at(slab(rrect(3.6, 1.2, 0.3, xs.map(x => ({ x, y: 0, r: 0.32 }))), 0.1, 0), [0, 0, 0.6]), 'steel', { name: 'Element guides and washers (203, 204)', out: [0, 0, 4.0] });
    add('guidebolts', 'A74000-205', xs.map(x => at(cap(0.1, 0.4), [x + 0.5, 0.4, 0.68], [H, 0, 0])), 'steel', { name: 'Guide bolts (205)', out: [0, 0, 4.8] });
    add('casrings', 'A74000-104', [-1, 1].map(s => at(oring(1.5, 0.1), [s * 0.9, 0, -0.9], [H, 0, 0])), null, { name: 'O-rings, water casing (104)', out: [0, 2.6, 0] });
    add('casing', 'A74000-221', at(k.join(slab(rrect(4.2, 2.2, 0.4, [{ w: 3.7, h: 1.4, r: 0.4 }]), 1.8, 0.05)), [0, 0, 0]), 'blue', { name: 'HT thermostat casing (221)', out: [0, 3.6, 0], clip: true });
    add('casbolts', 'A74000-105', [-1.9, -0.9, 0.9, 1.9].flatMap(x => [-1, 1].map(s => at(bolt(0.14, 0.6), [x, s * 0.95, 1.0], [H, 0, 0]))), 'steel', { name: 'Casing bolts (105)', out: [0, 5.0, 0] });
    add('flowvalve', 'A74000-131', [at(cyl(0.45, 0.9, 32), [-3.0, 0, 0], [H, 0, 0]), at(pin(0.1, 1.0, 16), [-3.0, 0, 0.9], [H, 0, 0])], 'dark', { name: 'Flow control valve (131), only with nozzle cooling', out: [-0.8, 0, 3.0] });
    add('flowgask', 'A74000-106', at(flat(0.5, 0.95, 0.06), [-3.0, 0, -0.5], [H, 0, 0]), null, { name: 'Gasket, flow valve (106)', out: [-0.8, 0, 1.2] });
    add('flowring', 'A74000-237', at(oring(0.28, 0.07), [-3.0, 0, 0.7], [H, 0, 0]), null, { name: 'O-ring, valve spindle (237)', out: [-0.8, 0, 4.4] });
    add('pipe', 'A77000-101', [pipe([[-1.6, 1.4, 0], [-1.6, 3.0, 0], [-3.6, 3.0, 0]], 0.36, { ri: 0.28, bend: 0.5 }), at(ring(0.3, 0.6, 0.14), [-1.6, 1.3, 0])], 'blue', { name: 'Jacket water pipes and flange (101 to 105)', n: 4, out: [-1.0, 2.2, 0] });
    add('pipepack', 'A77000-104', at(flat(0.6, 1.1, 0.06), [-1.6, 1.2, 0]), null, { name: 'Packing, water pipe (104)', out: [-1.0, 1.2, 0] });
    add('pipeface', 'A77000-113', [at(flat(0.6, 1.1, 0.06), [-3.62, 3.0, 0], [0, 0, H]), at(flat(0.4, 0.9, 0.06), [-3.72, 3.0, 0], [0, 0, H])], null, { name: 'Packings, outlet pipes (113, 121)', n: 2, out: [-2.6, 2.2, 0] });
    R.P.at(-1).also = ['A77000-121'];
    add('piperings', 'A77000-109', [0, 1, 2].map(i => at(oring(0.8, 0.08), [-2.6 - i * 0.26, 3.0, 0], [0, 0, H])), null, { name: 'O-rings, water pipes (109)', out: [-1.0, 3.6, 0] });
    const o = 4.6, ox = [-0.9, 0, 0.9];
    ghost('oilcase', 'Oil thermostat casing (201), two inlets down', [at(slab(rrect(3.4, 2.2, 0.4, ox.map(x => ({ x, y: 0, r: 0.42 }))), 1.6, 0.05), [o, 0, 0]), ...[-0.8, 0.8].map(x => at(ring(0.34, 0.5, 0.5), [o + x, -1.3, 0]))], 'blue');
    add('oilelements', 'A64000-202', ox.flatMap(x => el(o + x)), 'bronze', { name: 'Oil thermostat elements, 60 to 69 °C (202)', out: [0, 0, 2.6] });
    add('oilelrings', 'A64000-212', ox.map(x => at(oring(0.9, 0.09), [o + x, 0, 0.42], [H, 0, 0])), null, { name: 'O-rings, oil elements (212)', out: [0, 0, 3.4] });
    add('oilring', 'A64000-105', at(oring(2.0, 0.1), [o, 0, -0.9], [H, 0, 0]), null, { name: 'O-ring, oil casing (105)', out: [0, 2.6, 0] });
    add('oilflange', 'A64000-210', [at(slab(rrect(2.9, 1.7, 0.4, [{ w: 2.3, h: 1.1, r: 0.3 }]), 0.06, 0), [o, 0, 0.88])], null, { name: 'Packing under the blind flange (210)', out: [0, 0, 4.2] });
    return { view: [0.3, 0.45, 1.5] };
  },
};
