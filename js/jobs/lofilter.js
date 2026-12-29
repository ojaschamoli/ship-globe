// Duplex lubricating oil filter. Sheets M63000, A63000.
export default {
  id: 'lofilter', title: 'Lube oil filter change', mod: 'lubefilter', group: 'Oil', scope: 'one chamber', ref: 'M63000', time: [1, 1], kg: 10,
  line: 'A ten-minute job that has burned people and starved engines.',
  stop: ['The sheet says: change it with the engine stopped. The alarm is at 1.5 bar pressure drop.', 'Gloves, goggles, sleeves down. The oil is at 60 to 70 °C.', 'New cartridge in your hand, checked against the old number, before you start.'],
  tools: [['–', 'Socket for the cover bolts, drain hose and tray'], ['–', 'Lint-free cloth, detergent for the secondary filter'], ['–', 'Knife and magnet, to read the old cartridge']],
  strip: [
    { t: 'Fill and vent the standby side', off: [], do: ['Open the pressure valve and the air vent of the standby chamber. Close the vent when clear oil runs out.'], why: 'If you change over to an empty chamber, the engine gets a slug of air instead of oil.', trap: ['change over without venting', 'Oil pressure drops for seconds. The trip comes, or the bearings wipe.'], ref: 'M63000' },
    { t: 'Change over', off: [], do: ['Turn the selection valve all the way to the stop. Close the pressure valve of the dirty chamber.'], ref: 'M63000' },
    { t: 'Drain', off: ['drain', 'drainring', 'drainring2'], do: ['Loosen the drain plug a little. Wait until it stops. Then pull it out a bit more to prove it is empty.'], trap: ['open the cover before it is empty', 'Hot oil sprays out under pressure, over you and over the exhaust.'], ref: 'M63000' },
    { t: 'Cover off', off: ['covbolts', 'cover', 'covring', 'covring2', 'spring'], do: ['Loosen all bolts one turn, tap the cover. Then take it off with its O-rings and spring.'], ref: 'M63000' },
    { t: 'Cartridge and secondary filter out', off: ['cartridge', 'inter', 'second', 'interring', 'secring'], do: ['Lift the cartridge into a bucket. Take out the intermediate ring and the secondary filter.', 'Cut the old cartridge open and read it.'], why: 'The paper keeps a record. Grey glitter is bearing metal. Black sludge is blow-by. Bronze is a bush.', ref: 'M63000' },
    { t: 'By-pass valves', off: ['bypass', 'bypseal'], do: ['Take out the three by-pass valves of this side. Seat, spring, cap, and a new seal each.'], why: 'If they leak, dirty oil goes round the cartridge all the time.', ref: 'A63000' },
    { t: 'Housing to feed block, only at overhaul', off: ['housbolts', 'faceA', 'faceB', 'faceC', 'faceD'], do: ['Undo the bolts and take the O-rings between housing, intermediate piece and feed block.'], ref: 'A63000' },
  ],
  checks: [
    { part: 'cartridge', t: 'What the paper says', how: 'Cut it, wash a strip in diesel, use a magnet.', ok: 'Thin black film, no metal', bad: 'Metal you can see: stop. Open the crankcase and feel the bearings before the next start.', ref: 'practice' },
    { part: 'second', t: 'Secondary filter', how: 'Wash with detergent, hold it to the light.', ok: 'No hole, frame straight', bad: 'If it was full, the cartridge had burst or was by-passed. Find out for how long.', ref: 'M63000' },
  ],
  build: [
    { t: 'Clean and close underneath', on: ['faceA', 'faceB', 'faceC', 'faceD', 'housbolts', 'bypseal', 'bypass'], do: ['Wipe the chamber with a lint-free cloth. New seals in the by-pass valves.'], ref: 'M63000' },
    { t: 'Filters in', on: ['secring', 'second', 'interring', 'inter', 'cartridge'], do: ['New O-rings. Clean secondary filter first, then the ring, then a new cartridge. Never wash and reuse a cartridge.'], trap: ['fit the cartridge without the intermediate ring', 'It sits low, the spring does not hold it, and oil passes round the end.'], ref: 'M63000' },
    { t: 'Cover', on: ['spring', 'covring', 'covring2', 'cover', 'covbolts'], do: ['New O-rings with oil. Bolts crosswise.'], ref: 'A63000' },
    { t: 'Fill it', on: ['drainring', 'drainring2', 'drain'], do: ['Drain plug in with new O-rings. Fill and vent this chamber now, so that it is ready as standby.'], ref: 'M63000' },
  ],
  after: ['Look at every joint with prelubricating pressure on.', 'Write down the hours and the pressure drop with the new cartridge at full load. The next change is judged against that.'],
  slips: [
    ['Cartridges changed later and later to save money', 'In one wreck that investigators wrote up, the oil and filter intervals had been passed. Dirt in the oil broke the engine up: USD 2.4 million and one person badly hurt.', 'The interval is a limit, not an average.'],
    ['Selection valve left half-way', 'Both chambers in use, both clogging, and no standby when the alarm comes.', 'Handle hard against its stop. Paint the two positions.'],
  ],
  rig(R, k) {
    const { add, ghost, oring, flat, nut } = R, { at, cyl, ring, lathe, spring, slab, rrect, bolt, cap, rbox, around, pin, onX } = k, H = Math.PI / 2;
    ghost('housing', 'Filter housing, one side cut open', [k.revolve(() => [[1.15, -2.6], [1.4, -2.6], [1.4, 2.4], [1.15, 2.4]], { from: H, to: H + Math.PI * 1.1, seg: 40 }), at(ring(0.2, 1.4, 0.3), [0, -2.75, 0]), at(rbox(1.0, 4.4, 2.6, 0.2), [-1.8, -0.2, 0])], 'blue');
    ghost('other', 'Standby chamber', at(cyl(1.4, 5.3, 40), [-3.8, -0.2, 0]), 'blueDark', { clip: false });
    add('second', 'A63000-203', at(ring(0.42, 0.5, 4.0, 40), [0, -0.4, 0]), 'brass', { name: 'Secondary filter, washable (203)', n: 1, out: [2.6, 4.4, 0], via: [0, 5.6, 0] });
    add('secring', 'A63000-104', oring(1.06, 0.09, -2.45), null, { name: 'O-ring, secondary filter (104)', n: 1, out: [0, 4.4, 2.6], via: [0, 5.6, 0] });
    add('inter', 'A63000-204', at(ring(0.6, 1.1, 0.16, 40), [0, 1.78, 0]), 'steel', { name: 'Intermediate ring (204)', n: 1, out: [0, 1.7, 0] });
    add('interring', 'A63000-105', oring(2.2, 0.08, 1.9), null, { name: 'O-ring, intermediate ring (105)', n: 1, out: [0, 2.0, 0] });
    add('cartridge', 'A63000-202', [at(ring(0.56, 1.0, 3.9, 40), [0, -0.4, 0]), ...around(20, at(k.box(0.06, 3.8, 0.1), [1.02, -0.4, 0]))], 'paper', { name: 'Filter cartridge, always new (202)', n: 2, out: [0, 7.4, 0], via: [0, 5.6, 0] });
    add('spring', 'A63000-305', at(spring(0.4, 0.05, 4, 0.5), [0, 2.25, 0]), 'steel', { name: 'Cover spring (305)', n: 1, out: [2.6, 5.2, 0], clip: false });
    add('covring', 'A63000-302', oring(2.5, 0.1, 2.5), null, { name: 'O-rings, cover (302)', n: 2, out: [0, 3.0, 0] });
    add('covring2', 'A63000-242', at(oring(0.5, 0.08), [0, 2.95, 0]), null, { name: 'O-ring, vent and cover plug (242)', n: 1, out: [0, 5.0, 0] });
    add('cover', 'A63000-301', [at(cyl(1.55, 0.3, 48), [0, 2.7, 0])], 'blueDark', { name: 'Filter cover (301)', n: 1, out: [0, 3.6, 0] });
    add('covbolts', 'A63000-108', around(8, at(bolt(0.14, 0.5), [1.42, 2.86, 0])), 'steel', { name: 'Cover bolts (108)', n: 8, out: [0, 5.6, 0] });
    add('drain', 'A63000-241', at(cyl(0.17, 0.4, 20), [0, -3.1, 0]), 'steel', { name: 'Drain plug (241)', n: 1, out: [0, -1.8, 0] });
    add('drainring', 'A63000-243', at(oring(0.42, 0.08), [0, -2.95, 0]), null, { name: 'O-ring, drain plug (243)', n: 1, out: [0, -0.9, 0] });
    add('drainring2', 'A63000-106', at(oring(0.6, 0.08), [0, -2.86, 0]), null, { name: 'O-ring, drain flange (106)', n: 1, out: [0, -0.4, 0] });
    add('bypass', 'A63000-311', [-0.7, 0, 0.7].map(z => k.join(onX(cyl(0.14, 0.4, 18), -1.15).translate(0, -1.6, z), at(spring(0.1, 0.02, 5, 0.3, 8), [-0.8, -1.6, z], [0, 0, H]))), 'brass', { name: 'By-pass valves: plug, cap, seat, spring (310 to 313)', n: 3, out: [3.4, -1.4, 0], clip: false });
    add('bypseal', 'A63000-314', [-0.7, 0, 0.7].map(z => at(oring(0.3, 0.06), [-1.0, -1.6, z], [0, 0, H])), null, { name: 'Seals, by-pass valves (314)', n: 3, out: [4.4, -1.4, 0] });
    add('housbolts', 'A63000-107', [-1, 1].flatMap(y => [-1, 1].map(z => at(cap(0.16, 0.6), [-1.2, y * 1.8, z * 1.6], [0, 0, -H]))), 'steel', { name: 'Housing bolts (107)', out: [0, 0, 3.0] });
    const f = (id, it, y, z, d, n) => add(id, 'A63000-' + it, at(oring(d, 0.08), [-2.34, y, z], [0, 0, H]), null, { name: `O-ring, housing to feed block (${it})`, n, out: [0, 0, 4.0] });
    f('faceA', '103', 1.2, 0, 0.9, 1); f('faceB', '104', -1.4, 0.6, 0.6, 1); f('faceC', '105', -1.4, -0.6, 0.6, 1); f('faceD', '106', 0, 0.8, 0.4, 1);
    return { view: [0.8, 0.35, 1.4] };
  },
};
