// Starting air: reducing valve, air motor and turning gear interlock. Sheets A42000, A42100, A42300, G40000.
export default {
  id: 'startair', title: 'Starting air valve and motor', mod: 'airstarter', group: 'Control', scope: 'engine', ref: 'A42000, A42100', time: [1, 2], kg: 22,
  line: 'Rubber discs and a screen between 30 bar and a starter that has to turn the engine every time.',
  stop: ['Shut the air to this engine and bleed the line until the gauge reads zero and the bleed is silent.', 'Hang a tag on the bottle valve. Air at 30 bar throws parts.'],
  tools: [['–', 'Spanners, circlip pliers, lint-free cloth'], ['–', 'Repair set: diaphragm, two rubber discs, six O-rings']],
  strip: [
    { t: 'Screen and drain', off: ['snap', 'screenring', 'screen', 'drain'], do: ['Open the drain. Take the snap ring, inner cover and screen out.', 'Rust flakes here are why starters die.'], ref: 'A42000' },
    { t: 'Spring side off', off: ['adjring', 'bonbolts', 'bonnet', 'spring', 'diaseat'], do: ['Count the turns while you unload the setting screw. Then undo the eight bolts and lift the bonnet and spring.'], trap: ['undo the bonnet bolts with the spring loaded', 'The bonnet jumps.'], ref: 'A42000' },
    { t: 'Diaphragm and stem', off: ['diaphragm', 'stemrings', 'stem'], do: ['Lift out the diaphragm with its washer. Draw the stem with its O-rings.'], ref: 'A42000' },
    { t: 'Bottom: valve disc and seat', off: ['botbolts', 'botcover', 'botring', 'disc', 'discrub', 'seat', 'seatring'], do: ['Undo the bottom cover. Take out disc holder, rubber disc, seat and O-rings.'], ref: 'A42000' },
    { t: 'Air motor off', off: ['motbolts', 'motor'], do: ['Undo three bolts with their washers, take the weight, 22 kg. Spin the pinion: it should go one way by hand and pull back.'], ref: 'A42100' },
  ],
  checks: [
    { part: 'discrub', t: 'Rubber discs', how: 'Look and press.', ok: 'Flat, soft, no ring cut into it', bad: 'A deep ring leaks: pressure creeps up behind the valve and the starter engages by itself.', ref: 'practice' },
    { part: 'motor', t: 'Pinion and flywheel teeth', how: 'Torch, turn the flywheel one full turn.', ok: 'Even wear at the entry edge', bad: 'Broken or mushroomed teeth: the pinion meets a turning wheel. Check the 5-second start block and the 140 rpm release.', ref: 'G40000' },
  ],
  build: [
    { t: 'Bottom half', on: ['seatring', 'seat', 'discrub', 'disc', 'botring', 'botcover', 'botbolts'], do: ['Seat edge clean and sharp. New rubber disc and O-rings, a trace of silicone grease.'], ref: 'A42000' },
    { t: 'Top half', on: ['stem', 'stemrings', 'diaphragm', 'diaseat', 'spring', 'bonnet', 'bonbolts', 'adjring'], do: ['New diaphragm and O-rings, holes in line, bolts crosswise.', 'Screw the setting back the same turns.'], ref: 'A42000' },
    { t: 'Screen and motor', on: ['screenring', 'screen', 'snap', 'drain', 'motor', 'motbolts'], do: ['Clean screen. Blow the pipe through to open air before you connect it.', 'Pinion teeth clean with a little grease, bolts tight.'], ref: 'A42100' },
  ],
  after: ['Open the air slowly. Listen at the outlet: silence means the discs hold.', 'Turning gear in: the start must be refused. Turning gear out: the start is released.', 'Blow the bottles down until no water comes, every watch.'],
  slips: [
    ['Starting air drains not used', 'Water and rust in the line, a frozen valve, a starter full of sludge, on the night of a blackout.', 'Drain the bottles and the line every day. Look at what comes out.'],
    ['Start tried five times with the bottle at 12 bar', 'The engine did not start, and then there was no air for the next one.', 'Two tries. Then find out why, before the bottle is empty.'],
  ],
  rig(R, k) {
    const { add, ghost, oring, flat, nut } = R, { at, onX, cyl, ring, lathe, spring, cap, bolt, gear, pin, around, join, rbox } = k, H = Math.PI / 2;
    ghost('body', 'Valve body (001), cut open', [k.revolve(() => [[0.7, -1.4], [1.1, -1.4], [1.1, 0.7], [1.6, 0.8], [1.6, 1.05], [0.7, 1.05]], { from: H, to: H + Math.PI * 1.1, seg: 40 }), onX(ring(0.4, 0.6, 1.4, 32), -1.8)], 'blue');
    add('diaphragm', 'A42000-007', at(cyl(1.55, 0.06, 48), [0, 1.1, 0]), null, { name: 'Diaphragm (007)', out: [0, 2.0, 0] });
    add('diaseat', 'A42000-009', at(cyl(0.8, 0.1, 40), [0, 1.2, 0]), 'steel', { name: 'Diaphragm seat and washer (009, 010)', out: [0, 2.7, 0] });
    add('spring', 'A42000-014', at(spring(0.55, 0.09, 6, 1.3, 12), [0, 1.95, 0]), 'steel', { name: 'Setting spring (014)', out: [0, 3.4, 0], clip: false });
    add('bonnet', 'A42000-002', lathe([[1.6, 1.15], [1.6, 1.4], [0.95, 1.5], [0.85, 2.7], [0.2, 2.85], [0.2, 2.75], [0.75, 2.6], [0.85, 1.35], [1.4, 1.15]], 48), 'blueDark', { name: 'Bonnet (002)', out: [0, 5.6, 0] });
    add('bonbolts', 'A42000-025', around(8, at(bolt(0.12, 0.6), [1.45, 1.42, 0])), 'steel', { name: 'Bonnet bolts (025)', out: [0, 7.6, 0] });
    add('adjring', 'A42000-023', at(oring(0.44, 0.08), [0, 2.9, 0]), null, { name: 'O-ring, setting screw (023)', out: [0, 8.4, 0] });
    add('stem', 'A42000-004', at(pin(0.12, 2.0, 18), [0, 0.1, 0]), 'polished', { name: 'Stem (004)', out: [2.4, 1.4, 0], via: [0, 3.2, 0], clip: false });
    add('stemrings', 'A42000-022', [at(oring(0.34, 0.07), [0, 0.5, 0]), at(oring(0.34, 0.07), [0, 0.75, 0])], null, { name: 'O-rings, stem (022)', out: [3.2, 1.4, 0], via: [0, 3.2, 0] });
    add('seat', 'A42000-017', at(ring(0.35, 0.68, 0.16, 36), [0, -0.3, 0]), 'brass', { name: 'Seat (017)', out: [0, -2.4, 0] });
    add('seatring', 'A42000-020', oring(1.38, 0.08, -0.16), null, { name: 'O-ring, seat (020)', out: [0, -1.9, 0] });
    add('disc', 'A42000-006', at(cyl(0.45, 0.14, 32), [0, -0.62, 0]), 'steel', { name: 'Disc holder (006)', out: [0, -3.4, 0] });
    add('discrub', 'A42000-008', [at(cyl(0.44, 0.07, 32), [0, -0.5, 0]), at(cyl(0.4, 0.06, 32), [0, -0.72, 0])], null, { name: 'Rubber discs (005, 008)', n: 2, out: [0, -2.9, 0] }); R.P.at(-1).also = ['A42000-005'];
    add('botring', 'A42000-021', oring(1.7, 0.09, -1.42), null, { name: 'O-ring, bottom cover (021)', out: [0, -3.2, 0] });
    add('botcover', 'A42000-003', at(cyl(1.1, 0.2, 40), [0, -1.55, 0]), 'blueDark', { name: 'Bottom cover (003)', out: [0, -3.6, 0] });
    add('botbolts', 'A42000-026', around(8, at(bolt(0.1, 0.4), [0.95, -1.66, 0], [Math.PI, 0, 0])), 'steel', { name: 'Bottom bolts (026)', out: [0, -4.4, 0] });
    add('screen', 'A42000-015', onX(ring(0.28, 0.34, 1.0, 32), -1.7), 'brass', { name: 'Screen and filter (015, 029)', out: [-1.8, 0, 0] });
    add('screenring', 'A42000-019', at(oring(0.8, 0.08), [-2.4, 0, 0], [0, 0, H]), null, { name: 'O-ring, screen cover (019)', out: [-2.4, 0, 0] });
    add('snap', 'A42000-030', onX(join(ring(0.1, 0.5, 0.08, 32)), -2.55), 'steel', { name: 'Covers and snap ring (027, 028, 030)', n: 3, out: [-3.2, 0, 0] });
    add('drain', 'A42000-024', at(cyl(0.12, 0.6, 16), [-1.8, -0.8, 0]), 'brass', { name: 'Drain valve (024)', out: [0, -1.4, 0] });
    const x = 4.6;
    ghost('wheel', 'Flywheel rim', at(gear(4.2, 0.4, 120, 3.8), [x + 1.55, -4.6, 0], [0, H, 0]), 'ductile', { clip: false });
    add('motor', 'A42100-101', [onX(cyl(0.8, 2.0, 40), x - 0.4), onX(cyl(0.6, 0.7, 32), x + 0.9), at(gear(0.5, 0.4, 13, 0.14), [x + 1.55, 0, 0], [0, H, 0])], 'grey', { name: 'Air starting motor (101)', out: [0, 2.8, 0], clip: false });
    add('motbolts', 'A42100-109', [0, 2.1, 4.2].map(a => at(bolt(0.14, 0.6), [x - 0.1, Math.cos(a) * 0.95, Math.sin(a) * 0.95], [0, 0, H])), 'steel', { name: 'Motor bolts and washers (109, 110)', out: [0, 4.6, 0] });
    return { view: [0.4, 0.3, 1.5] };
  },
};
