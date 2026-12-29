// Charge air cooler with water mist catcher and air ducts. Sheets M84000, A84000, A81000.
export default {
  id: 'aircooler', title: 'Charge air cooler', mod: 'aircooler', group: 'Air and gas', scope: 'engine', ref: 'M84000', time: [2, 3], kg: 252,
  line: 'Every degree too much here is about a degree more at every exhaust valve. Every drop of water here goes into the cylinders.',
  stop: ['Drain LT and HT water. Crane and lifting tool ready: 252 kg, and 80 kg for the cover.', 'Measure the air pressure drop at full load before you stop. It is your proof afterwards.'],
  tools: [['–', 'Lifting tool for the cooler'], ['–', 'Cleaning bath large enough for the block, detergent for copper alloys'], ['–', 'Fin comb, soft brushes, grease']],
  strip: [
    { t: 'Drain and vents', off: ['plugs', 'pluggask', 'drainplug', 'draingask'], do: ['Take out the drain plugs with their gaskets. Prove that the condensate drain is open: push a wire through.'], why: 'A blocked drain fills the air box with water. The maker traced broken inlet valves to it.', ref: 'M84000, Letter 12-009' },
    { t: 'Cover off', off: ['covbolts', 'cover', 'covgask'], do: ['Undo bolts and nuts, lift the 80 kg cover, take the gasket.'], ref: 'M84000' },
    { t: 'Cooler block out', off: ['pieces', 'piecerings', 'block', 'blockgask', 'catcher'], do: ['Take out the intermediate pieces with their eight O-rings.', 'Slide the block out on the lifting tool. Then its gasket and the water mist catcher.'], trap: ['sling the block round its fins', 'The fins fold, the air drop goes up and it never comes down again.'], ref: 'M84000' },
    { t: 'Air box and compressor outlet, at overhaul', off: ['ductgask', 'boxgask'], do: ['Open the inlet box cover and the diffuser. Take the gaskets and look inside with a torch.'], ref: 'A81000' },
  ],
  checks: [
    { part: 'block', t: 'Water side', how: 'Look through every tube.', ok: 'Clean metal', bad: 'Scale: chemical clean. Pits or a leak in a tube: plug both ends, 10% of tubes at most, then change the block.', ref: 'practice' },
    { part: 'block', t: 'Pressure test', how: 'Blank it, water pressure, dry air side, wait.', ok: 'No drop for 30 minutes', bad: 'Water in the cylinders bends a rod at the next start.', ref: 'practice' },
    { part: 'catcher', t: 'Mist catcher', how: 'Wash and look for loose blades.', ok: 'All blades tight', bad: 'A loose blade goes through the inlet valve.', ref: 'practice' },
  ],
  build: [
    { t: 'Bath', on: [], do: ['Both sides in the bath, air side down. Rinse with fresh water until it runs clear, dry with air along the fins, never across.'], ref: 'M84000' },
    { t: 'Block back', on: ['catcher', 'blockgask', 'block', 'piecerings', 'pieces'], do: ['Mist catcher the right way: arrow with the air. New gasket.', 'Clean and grease the intermediate pieces, new O-rings, slide them in.'], trap: ['skip the grease on the pieces', 'They corrode in place. Next time you break the block to get it out.'], ref: 'M84000' },
    { t: 'Cover and ducts', on: ['covgask', 'cover', 'covbolts', 'boxgask', 'ductgask'], do: ['New gaskets everywhere. Bolts crosswise. No rag, no tool left in the box: look, then look again.'], trap: ['leave a rag in the air box', 'It ends up in an inlet valve at full load.'], ref: 'M84000' },
    { t: 'Plugs', on: ['draingask', 'drainplug', 'pluggask', 'plugs'], do: ['New gaskets. Fill and vent both circuits. Open the condensate drain and leave it cracked.'], ref: 'A84000' },
  ],
  after: ['Water on, engine stopped: open the air drain. Any water now is a leak.', 'At full load compare air pressure drop, air temperature after the cooler and exhaust temperatures with the log.'],
  slips: [
    ['Water drain shut because it hissed', 'In the tropics litres an hour condense. The water went through the inlet valves and rusted the seats.', 'A little hiss of air is the price. Leave it open.'],
    ['Air side cleaned with a steam lance at close range', 'Fins flattened over a third of the face.', 'Bath and soft brush, low pressure along the fins.'],
  ],
  rig(R, k) {
    const { add, ghost, oring, flat, nut } = R, { at, onX, cyl, ring, box, rbox, slab, rrect, bolt, join } = k, H = Math.PI / 2;
    ghost('case', 'Cooler casing in the feed block', at(slab(rrect(5.2, 3.8, 0.3, [{ w: 4.4, h: 3.0, r: 0.2 }]), 4.0, 0.04), [0, 0, 0]), 'blue');
    add('catcher', 'A84000-110', [at(slab(rrect(4.2, 2.8, 0.1, [{ w: 3.9, h: 2.5, r: 0.05 }]), 0.4, 0), [0, 0, -1.6]), ...Array.from({ length: 14 }, (_, i) => at(box(0.03, 2.5, 0.36), [-1.85 + i * 0.285, 0, -1.6], [0, 0.4, 0]))], 'steel', { name: 'Water mist catcher (110)', out: [0, 0, 5.0], clip: false });
    add('blockgask', 'A84000-111', at(slab(rrect(4.9, 3.5, 0.2, [{ w: 4.3, h: 2.9, r: 0.15 }]), 0.06, 0), [0, 0, 1.9]), null, { name: 'Gasket, cooler block (111)', out: [0, 0, 6.6] });
    add('block', 'A84000-100', [at(slab(rrect(4.2, 2.8, 0.1, [{ w: 3.8, h: 2.4, r: 0.05 }]), 2.7, 0), [0, 0, 0.2]), ...Array.from({ length: 34 }, (_, i) => at(box(3.8, 0.015, 2.6), [0, -1.15 + i * 0.07, 0.2])), ...Array.from({ length: 5 }, (_, r) => Array.from({ length: 8 }, (_, c) => onX(cyl(0.05, 4.1, 10), 0).translate(0, -1.0 + r * 0.5, -0.9 + c * 0.32))).flat()], 'copper', { name: 'Air cooler block, 252 kg (100)', out: [0, 0, 8.6], clip: false });
    add('pieces', 'A84000-810', [-1, 1].flatMap(x => [-0.7, 0.7].map(z => at(ring(0.24, 0.36, 0.6), [x * 1.4, 2.1, z]))), 'brass', { name: 'Intermediate pieces, HT and LT (810, 811)', n: 5, out: [0, 2.0, 0] });
    add('piecerings', 'A84000-199', [-1, 1].flatMap(x => [-0.7, 0.7].flatMap(z => [-0.17, 0.17].map(d => at(oring(0.75, 0.08), [x * 1.4, 2.1 + d, z])))), null, { name: 'O-rings, intermediate pieces (199)', out: [0, 3.2, 0] });
    add('covgask', 'A84000-122', at(slab(rrect(5.0, 3.6, 0.2, [{ w: 4.5, h: 3.1, r: 0.15 }]), 0.06, 0), [0, 0, 2.06]), null, { name: 'Gasket, cooler cover (122)', out: [0, 0, 11.4] });
    add('cover', 'A84000-120', at(slab(rrect(5.2, 3.8, 0.3), 0.26, 0.04), [0, 0, 2.24]), 'blueDark', { name: 'Cooler cover, 80 kg (120)', out: [0, 0, 12.6] });
    add('covbolts', 'A84000-191', [-2.3, -1.15, 0, 1.15, 2.3].flatMap(x => [-1, 1].map(s => at(bolt(0.16, 0.6), [x, s * 1.72, 2.4], [H, 0, 0]))), 'steel', { name: 'Cover bolts and nuts (191, 192)', n: 24, out: [0, 0, 14.2] });
    add('plugs', 'A84000-193', [-1, 1].map(x => at(cyl(0.16, 0.26, 20), [x * 1.4, -2.1, 0.8])), 'steel', { name: 'Drain plugs, water (193)', out: [0, -1.8, 0] });
    add('pluggask', 'A84000-194', [-1, 1].map(x => at(flat(0.2, 0.46, 0.05), [x * 1.4, -1.96, 0.8])), null, { name: 'Gaskets, drain plugs (194)', out: [0, -1.0, 0] });
    add('drainplug', 'A84000-210', at(cyl(0.16, 0.26, 20), [0, -2.1, -1.5]), 'steel', { name: 'Condensate drain plug (210)', out: [0, -1.8, 0] });
    add('draingask', 'A84000-211', at(flat(0.2, 0.46, 0.05), [0, -1.96, -1.5]), null, { name: 'Gasket, condensate plug (211)', out: [0, -1.0, 0] });
    add('ductgask', 'A81000-111', at(flat(1.5, 2.1, 0.07), [3.0, 0.6, 0], [0, 0, H]), null, { name: 'Gasket, compressor outlet (111)', out: [2.4, 0, 0] });
    add('boxgask', 'A81000-141', [at(slab(rrect(2.2, 1.6, 0.2, [{ w: 1.8, h: 1.2, r: 0.15 }]), 0.06, 0), [-3.0, 0, 0], [0, H, 0]), at(slab(rrect(1.8, 1.4, 0.2, [{ w: 1.4, h: 1.0, r: 0.15 }]), 0.06, 0), [-3.3, 0, 0], [0, H, 0])], null, { name: 'Gaskets, air inlet box (141, 142)', n: 2, out: [-2.4, 0, 0] });
    R.P.at(-1).also = ['A81000-142'];
    return { view: [0.9, 0.45, 1.0] };
  },
};
