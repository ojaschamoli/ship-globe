// Lubricating oil plate cooler. Sheets M62000, A62000.
export default {
  id: 'locooler', title: 'Lube oil plate cooler', mod: 'platecooler', group: 'Oil', scope: 'engine', ref: 'M62000', time: [2, 4], kg: 120,
  line: 'Thin plates, one gasket each, in one order only. Mark them before you open.',
  stop: ['Drain the oil side with plug B and the LT water side with plug A. Tray under the front.', 'Measure the packed length between the pressure plates and write it down.'],
  tools: [['–', 'Long spanners for the tie bars'], ['–', 'Soft brush, plate cleaner approved by the maker'], ['–', 'Steel rule']],
  strip: [
    { t: 'Drain', off: ['plugs', 'pluggask', 'vents', 'ventgask'], do: ['Open the drain plugs, then the vents.', 'Expect a little oil and water to stay in the plates.'], ref: 'M62000' },
    { t: 'Mark and open', off: ['guard', 'tiebars', 'press'], do: ['Paint a diagonal line across the edges of the whole pack.', 'Loosen the tie bars crosswise, a little at a time. Slide the pressure plate back.'], why: 'The line shows at one glance if a plate is missing, turned or in the wrong place.', ref: 'M62000' },
    { t: 'Plates out one by one', off: ['plates', 'plategask'], do: ['Hang or stack them in order. Note which way the pattern points.'], trap: ['pull a stuck plate off with a screwdriver', 'The plate is 0.5 to 0.6 mm thick. A bent edge leaks for ever.'], ref: 'M62000' },
    { t: 'Housing off, only if needed', off: ['housbolts', 'pieces', 'piecerings'], do: ['Sling the housing. Undo bolts D and E, draw it off.', 'Take the intermediate pieces and their ten O-rings.'], ref: 'M62000' },
  ],
  checks: [
    { part: 'plates', t: 'Plates', how: 'Clean, dry, hold each against a strong lamp in the dark. Crack test if oil and water have mixed.', ok: 'No light through, pattern whole', bad: 'A pinhole mixes oil and water. Change the plate with an identical one, or take out a pair.', ref: 'practice' },
    { part: 'plategask', t: 'Gaskets', how: 'Press with a nail.', ok: 'Soft, comes back', bad: 'Hard, flat or cracked: change the whole set, not only the bad one.', ref: 'practice' },
  ],
  build: [
    { t: 'Clean', on: [], do: ['Soft brush along the pattern, cleaner as the maker says. Never a steel brush, never hydrochloric acid on stainless steel.'], ref: 'M62000' },
    { t: 'Housing', on: ['piecerings', 'pieces', 'housbolts'], do: ['Ten new O-rings, greased, on the intermediate pieces. The HT blank piece goes back in the same hole.'], ref: 'A62000' },
    { t: 'Stack', on: ['plategask', 'plates', 'press', 'tiebars', 'guard'], do: ['New gaskets seated all round. Plates in order: the paint line must be straight again.', 'Tighten crosswise until the pack has its old length. Not shorter.'], why: 'Shorter than before crushes the pattern. The plates touch, wear and leak inside.', trap: ['tighten more to stop a drip', 'A drip is dirt or a gasket out of place. Open it again.'], ref: 'practice' },
    { t: 'Plugs and vents', on: ['pluggask', 'plugs', 'ventgask', 'vents'], do: ['New gaskets. Fill slowly and vent both sides.'], ref: 'A62000' },
  ],
  after: ['Prelubricate with the water side open and dry: any oil at the drain means a leaking plate.', 'After 24 hours look for oil in the expansion tank and water in the oil.'],
  slips: [
    ['One plate put in upside down', 'Two oil channels side by side. The cooler is cold on one side and oil temperature creeps up.', 'Straight paint line, or do it again.'],
    ['Oil in the cooling water blamed on the engine', 'The cooler sits at a higher oil pressure than water pressure, so it leaks oil into water while running and water into oil while stopped.', 'Test the cooler first. It is the easiest to open.'],
  ],
  rig(R, k) {
    const { add, ghost, oring, flat, nut } = R, { at, onX, cyl, pin, ring, slab, rrect, bolt, rbox } = k, H = Math.PI / 2, holes = [[-0.9, 1.9], [0.9, 1.9], [-0.9, -1.9], [0.9, -1.9]].map(([x, y]) => ({ x, y, r: 0.3 }));
    const pl = (x, th = 0.04, hs = holes) => at(slab(rrect(2.8, 5.0, 0.4, hs), th, 0), [x, 0, 0], [0, H, 0]);
    ghost('housing', 'Cooler housing (201)', [pl(-1.9, 0.5), at(rbox(0.3, 0.3, 0.3, 0.05), [-1.9, 2.9, 0])], 'blue');
    ghost('bars', 'Carrying bars (205)', [-1, 1].map(s => onX(pin(0.12, 5.2, 18), 0.6).translate(0, s * 2.75, 0)), 'steel', { clip: false });
    const N = 9, X = i => -1.4 + i * 0.26;
    add('plates', 'A62000-204', Array.from({ length: N }, (_, i) => pl(X(i))), 'polished', { name: 'Cooler plates, in order (204)', n: 'full pack', out: [1.4, 0, 3.6] });
    add('plategask', 'A62000-341', Array.from({ length: N }, (_, i) => at(slab(rrect(2.7, 4.9, 0.4, [{ w: 2.5, h: 4.7, r: 0.32 }]), 0.06, 0), [X(i) + 0.12, 0, 0], [0, H, 0])), null, { name: 'Plate gaskets, full set (341)', n: 'full set', out: [1.4, 0, 7.0] });
    add('press', 'A62000-202', pl(1.4, 0.4, []), 'blueDark', { name: 'Pressure plate (202)', out: [3.0, 0, 0] });
    add('tiebars', 'A62000-203', [-1, 1].flatMap(z => [-1.8, -0.6, 0.6, 1.8].map(y => k.join(onX(pin(0.1, 4.2, 16), -0.1).translate(0, y, z * 1.62), at(nut(0.2, 0.2), [1.75, y, z * 1.62], [0, 0, -H])))), 'steel', { name: 'Tie bars with nuts (203)', out: [4.6, 0, 0], clip: false });
    add('guard', 'A62000-207', at(rbox(3.0, 0.05, 3.2, 0.02), [0, 3.05, 0]), 'white', { name: 'Guard (207)', out: [0, 1.8, 0] });
    add('pieces', 'A62000-120', holes.map(h => onX(ring(0.24, 0.36, 0.5), -2.4).translate(0, h.y, h.x)), 'brass', { name: 'Intermediate pieces (120, 121)', n: 5, out: [-2.2, 0, 0] });
    add('piecerings', 'A62000-191', holes.flatMap(h => [-0.14, 0.14].map(d => at(oring(0.74, 0.08), [-2.4 + d, h.y, h.x], [0, 0, H]))), null, { name: 'O-rings, intermediate pieces (191)', out: [-3.4, 0, 0] });
    add('housbolts', 'A62000-194', [-1, 1].flatMap(z => [-2.2, -0.8, 0.8, 2.2].map(y => at(bolt(0.14, 0.7), [-1.55, y, z * 1.25], [0, 0, -H]))), 'steel', { name: 'Housing bolts D and E (192, 194)', n: 12, out: [-1.0, 0, 3.4] });
    add('plugs', 'A62000-311', [-1, 1].map(z => at(cyl(0.16, 0.3, 20), [-1.9, -2.7, z * 0.6])), 'steel', { name: 'Drain plugs A and B (311)', out: [0, -1.8, 0] });
    add('pluggask', 'A62000-312', [-1, 1].map(z => at(flat(0.2, 0.46, 0.05), [-1.9, -2.54, z * 0.6])), null, { name: 'Gaskets, drain plugs (312)', out: [0, -1.1, 0] });
    add('vents', 'A62000-314', [-0.8, 0, 0.8].map(z => at(cyl(0.13, 0.26, 20), [-1.9, 2.72, z])), 'steel', { name: 'Vent plugs (314)', out: [-1.6, 1.6, 0] });
    add('ventgask', 'A62000-315', [-0.8, 0, 0.8].map(z => at(flat(0.16, 0.4, 0.05), [-1.9, 2.56, z])), null, { name: 'Gaskets, vent plugs (315)', out: [-1.6, 0.9, 0] });
    return { view: [1.0, 0.3, 1.2] };
  },
};
