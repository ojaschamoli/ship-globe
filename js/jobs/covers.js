// Every cover, door, plug and relief valve, and the seals nobody orders. Sheets A19300, A13000, A17000, A11000, A21100, relief valve manual.
export default {
  id: 'covers', title: 'Covers, doors, plugs, relief valves', mod: 'block', group: 'Engine', scope: 'engine', ref: 'A19300, A17000', time: [1, 4], kg: 5,
  line: 'Most oil leaks are here. So are the two doors that must open in one hundredth of a second and close again.',
  stop: ['After any oil mist alarm or hot bearing: stop, stay away from the doors, and wait until the engine is cool.', 'Clean round every cover before you open it.'],
  tools: [['–', 'Sockets M12 and M16, plastic scraper'], ['–', 'Tool for the relief valve disc'], ['–', 'Gasket set A17000, sealing rings A19300, copper washers']],
  strip: [
    { t: 'Crankcase doors', off: ['doornuts', 'door', 'doorring'], do: ['Loosen all nuts, leave two on, knock the door loose, then lift it off. The seal ring is in the door.'], why: 'If pressure is still inside, the two nuts hold the door.', ref: 'A19300' },
    { t: 'Relief valve', off: ['relcover', 'arrest', 'reldisc', 'relring'], do: ['Screw the tool into the disc nut and turn the cover nut to open the disc. Change the O-ring.', 'For the flame arrester, leave the tool in and take off the cover.'], ref: 'Vol. 2, relief valve' },
    { t: 'Camshaft doors and gearcase covers', off: ['camdoor', 'camring', 'gearcover', 'gearring', 'gearring2', 'sidering'], do: ['Open them and take the seals: 6 rings on the camshaft doors, 1 on the upper cover, 2 on the lower ones, and 2 O-rings.'], ref: 'A19300' },
    { t: 'Feed block covers', off: ['fbcover', 'fbpack', 'fbpack2'], do: ['Drain first. Each cover on the feed block has its own packing, eight shapes in all.'], ref: 'A17000' },
    { t: 'Plugs', off: ['plugs', 'pluggask', 'pluggask2', 'blkcover', 'blkgask', 'headgask', 'framering'], do: ['Core-hole and passage plugs in block and feed block. New washers for each one that you open.'], ref: 'A13000, A17000' },
  ],
  checks: [
    { part: 'relring', t: 'Relief valve opening', how: 'Push the disc by hand or with the tool.', ok: 'Opens smoothly at about 0.05 bar and snaps shut', bad: 'Stuck with paint or rust: it is a bomb, not a valve. Clean or change.', ref: 'Vol. 2, relief valve' },
    { part: 'arrest', t: 'Flame arrester', how: 'Look through the gauze.', ok: 'Whole, dry, no paint', bad: 'Change it. After a crankcase explosion change the complete arrester in any case.', ref: 'Vol. 2, relief valve' },
  ],
  build: [
    { t: 'Look inside, then close', on: ['framering', 'headgask', 'blkgask', 'blkcover', 'pluggask2', 'pluggask', 'plugs'], do: ['Before each door: torch, mirror, count tools and rags.', 'New washers on the plugs. M60 plugs of the feed block have their own 60 × 68 washer.'], trap: ['close the last door on a rag', 'It goes to the oil strainer. Pressure drops an hour after the start.'], ref: 'A17000' },
    { t: 'Feed block', on: ['fbpack2', 'fbpack', 'fbcover'], do: ['Old packing off with plastic, faces dry. New packing, no silicone.'], trap: ['help the packing with silicone', 'The bead inside breaks off and blocks an oil nozzle. Gears and pistons lose their oil.'], ref: 'A17000' },
    { t: 'Doors and valves', on: ['sidering', 'gearring2', 'gearring', 'gearcover', 'camring', 'camdoor', 'relring', 'reldisc', 'arrest', 'relcover', 'doorring', 'door', 'doornuts'], do: ['Seals into clean grooves. Nuts hand-tight all round, then crosswise.', 'Relief valve: drain hole down, cover hook up. It points away from where people stand.'], ref: 'A19300, relief valve manual' },
  ],
  after: ['With the engine running, look at each relief valve: no oil and no mist may come out.', 'Wipe every joint dry and look again after an hour.'],
  slips: [
    ['Doors opened two minutes after a mist alarm', 'Air rushed in on hot oil vapour and a glowing bearing. That is how crankcase explosions kill people.', 'Stop, evacuate the engine side, keep the oil pump running, and wait at least as long as your company’s procedure says.'],
    ['Relief valves painted over', 'They did not open. The doors came off instead.', 'Mask them before painting and open each one by hand once a year.'],
  ],
  rig(R, k) {
    const { add, ghost, oring, flat, nut } = R, { at, cyl, ring, pin, slab, rrect, box, rbox, bolt, around, spring } = k, H = Math.PI / 2;
    const Z = 1.0, door = (x, y, w, h, t = 0.14) => at(slab(rrect(w, h, 0.3), t, 0.02), [x, y, Z + 0.2]), seal = (x, y, w, h) => at(slab(rrect(w, h, 0.28, [{ w: w - 0.18, h: h - 0.18, r: 0.22 }]), 0.08, 0), [x, y, Z + 0.06]);
    ghost('wall', 'Engine side', at(slab(rrect(14, 7.2, 0.3, [{ x: -5, y: -1.4, w: 2.0, h: 2.2, r: 0.3 }, { x: -2, y: -1.4, r: 1.0 }, { x: -5, y: 1.8, w: 2.2, h: 1.5, r: 0.25 }, { x: 1.4, y: 0.4, w: 2.4, h: 3.6, r: 0.4 }, { x: 5, y: 1.4, w: 2.2, h: 2.0, r: 0.3 }]), 0.7, 0.03), [0, 0, Z - 0.35]), 'blue');
    add('door', 'A19300-310', [door(-5, -1.4, 2.6, 2.8), at(rbox(0.8, 0.12, 0.3, 0.05), [-5, -1.4, Z + 0.4])], 'blueDark', { name: 'Crankcase door (310)', out: [0, 0, 3.4] });
    add('doorring', 'A19300-384', seal(-5, -1.4, 2.4, 2.6), null, { name: 'Sealing rings, crankcase doors (384)', out: [0, 0, 1.8] });
    add('doornuts', 'A19300-382', [-1, 1].flatMap(x => [-1, 1].map(y => at(nut(0.16, 0.14), [-5 + x * 1.15, -1.4 + y * 1.22, Z + 0.28], [H, 0, 0]))), 'steel', { name: 'Door nuts M16 (382)', out: [0, 0, 5.0] });
    add('relring', 'A19300-394', [at(oring(1.7, 0.1), [-2, -1.4, Z + 0.1], [H, 0, 0])], null, { name: 'O-rings, relief valve seats (394)', out: [0, 0, 1.6] });
    add('reldisc', 'A19300-360', [at(cyl(0.95, 0.08, 40), [-2, -1.4, Z + 0.24], [H, 0, 0]), at(spring(0.5, 0.06, 4, 0.5, 10), [-2, -1.4, Z + 0.6], [H, 0, 0])], 'steel', { name: 'Relief valve: disc and spring (360)', out: [0, 0, 2.6], clip: false });
    add('arrest', 'A19300-360', at(ring(0.9, 1.05, 0.5, 48), [-2, -1.4, Z + 0.5], [H, 0, 0]), 'brass', { name: 'Flame arrester (in 360)', out: [0, 0, 4.0] });
    add('relcover', 'A19300-320', at(cyl(1.15, 0.14, 48), [-2, -1.4, Z + 0.86], [H, 0, 0]), 'red', { name: 'Relief valve cover (320)', out: [0, 0, 5.4] });
    add('camdoor', 'A19300-340', door(-5, 1.8, 2.7, 2.0), 'white', { name: 'Camshaft doors (340, 345)', n: 6, out: [0, 0, 3.0] });
    add('camring', 'A19300-388', seal(-5, 1.8, 2.5, 1.8), null, { name: 'Sealing rings, camshaft doors (388)', out: [0, 0, 1.6] });
    add('gearcover', 'A19300-350', door(1.4, 0.4, 2.9, 4.1), 'blueDark', { name: 'Gearcase covers (330, 331, 350)', n: 3, out: [0, 0, 3.8] });
    add('gearring', 'A19300-389', seal(1.4, 0.4, 2.7, 3.9), null, { name: 'Sealing ring, upper gearcase cover (389)', out: [0, 0, 2.4] });
    add('gearring2', 'A19300-391', seal(1.4, 0.4, 2.1, 3.3), null, { name: 'Sealing rings, lower gearcase covers (391)', out: [0, 0, 1.4] });
    add('sidering', 'A13000-924', [at(oring(0.5, 0.08), [-0.3, 2.6, Z + 0.1], [H, 0, 0]), at(oring(0.42, 0.08), [-0.3, 2.0, Z + 0.1], [H, 0, 0])], null, { name: 'O-rings P14 and P16, gear oil orifice (A13000-923, 924)', n: 2, out: [0, 0, 1.6] }); R.P.at(-1).also = ['A13000-923'];
    add('fbcover', 'A17000-850', [door(5, 1.4, 2.7, 2.5), door(5, -1.6, 2.0, 1.6)], 'blueDark', { name: 'Feed block covers (850 to 870)', n: 10, out: [0, 0, 4.2] });
    add('fbpack', 'A17000-855', [seal(5, 1.4, 2.5, 2.3), at(slab(rrect(2.4, 2.2, 0.3, [{ w: 2.0, h: 1.8, r: 0.2 }]), 0.06, 0), [5, 1.4, Z + 0.7])], null, { name: 'Packings, feed block (855, 857, 858, 861)', n: 5, out: [0, 0, 2.0] }); R.P.at(-1).also = ['A17000-857', 'A17000-858', 'A17000-861'];
    add('fbpack2', 'A17000-871', [seal(5, -1.6, 1.8, 1.4)], null, { name: 'Packings, feed block (871, 891, 892)', n: 3, out: [0, 0, 2.6] }); R.P.at(-1).also = ['A17000-891', 'A17000-892'];
    const pg = [[2.9, -2.8, 0.34], [3.7, -2.8, 0.2], [4.3, -2.8, 0.17], [4.8, -2.8, 0.13], [-0.4, -2.8, 0.3]];
    add('plugs', 'A17000-901', pg.map(([x, y, r]) => at(cyl(r, 0.4, 24), [x, y, Z + 0.12], [H, 0, 0])), 'steel', { name: 'Plugs M60, PF 3/4, 1/2, 1/4 and M80 in the block', n: 24, out: [0, 0, 3.2] });
    add('pluggask', 'A17000-902', pg.slice(0, 4).map(([x, y, r]) => at(ring(r, r + 0.12, 0.06), [x, y, Z + 0.06], [H, 0, 0])), null, { name: 'Washers 60×68, 27×35, 22×28, 14×21 (902, 906, 908, 910)', n: 19, out: [0, 0, 1.8] }); R.P.at(-1).also = ['A17000-906', 'A17000-908', 'A17000-910'];
    add('pluggask2', 'A13000-913', [pg[4]].map(([x, y, r]) => at(ring(r, r + 0.12, 0.06), [x, y, Z + 0.06], [H, 0, 0])), null, { name: 'Gaskets, block plugs M80 and M26 (913, 914)', n: 9, out: [0, 0, 1.8] }); R.P.at(-1).also = ['A13000-914'];
    add('blkcover', 'A13000-901', door(-0.4, -0.6, 1.0, 1.0), 'blueDark', { name: 'Block covers (901, 903)', n: 2, out: [0, 0, 3.2] });
    add('blkgask', 'A13000-902', seal(-0.4, -0.6, 0.9, 0.9), null, { name: 'Gaskets, block covers (902, 904)', n: 2, out: [0, 0, 1.8] }); R.P.at(-1).also = ['A13000-904'];
    add('headgask', 'A21100-134', at(ring(0.12, 0.24, 0.05), [-6.4, 2.9, Z + 0.06], [H, 0, 0]), null, { name: 'Gasket, head plug (A21100-134)', n: 1, out: [0, 0, 1.8] });
    add('framering', 'A11000-019', at(oring(0.8, 0.09), [-6.3, -3.0, Z + 0.08], [H, 0, 0]), null, { name: 'O-ring, base frame (A11000-019)', out: [0, 0, 1.8] });
    return { view: [0.5, 0.35, 1.5] };
  },
};
