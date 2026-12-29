// Crankshaft outside the bearings: deflection, counterweights, flywheel, damper, end seal. Sheets M33100, M33200, A33300, A33400, A19100.
export default {
  id: 'crank', title: 'Crankshaft: deflection, weights, flywheel', mod: 'crankshaft', group: 'Bearings', scope: 'engine', ref: 'M33100, M33200', time: [2, 3], kg: 1140,
  line: 'Five readings per crank tell you whether the engine sits straight. A nut on a counterweight tells you nothing until it flies.',
  stop: ['Cold engine, doors open, indicator valves open. Same trim and load on board as last time.', 'Dial gauge kept in the crankcase long enough to reach its temperature.'],
  tools: [['91.310', 'Deflection gauge'], ['91.410, 91.480, 91.520', 'Hydraulic set for M30x2'], ['91.320, 91.330', 'Turning spanner and extension'], ['91.790', 'Lifting device for the flywheel']],
  strip: [
    { t: 'Read the deflection first', off: ['gauge'], do: ['Start nearest the flywheel. Gauge between the webs opposite the pin, position 1, set to zero.', 'Turn counter-clockwise, stop at 1, 2, 3, 4 and 5. Position 5 must come back to position 1.', 'dv = T − (X + Y) / 2, dh = P − S. Write plus and minus.'], trap: ['turn backwards to catch a position you passed', 'The oil film reverses and the reading is wrong. Go round again.'], ref: 'M33100' },
    { t: 'Counterweight off', off: ['cwnuts', 'cweight', 'cwstuds', 'cwpins'], do: ['Rope round web and weight. Turn to 30°.', 'Both nuts together, loosen at 870 bar, never above 893 bar. Lower the weight.'], tq: 'Loosen at 870 bar, limit 893 bar', ref: 'M33200' },
    { t: 'Flywheel cover and seal', off: ['covbolts', 'sealcover', 'coverring', 'thrower'], do: ['Open the flywheel cover. Take the sealing cover off with its big O-ring, then the oil thrower.'], ref: 'A19100' },
    { t: 'Flywheel, only with the generator moved', off: ['fwnuts', 'fwheel', 'fwstuds', 'fwrings', 'fwpin'], do: ['Fit 91.790. Loosen the nuts in opposite pairs at 1,070 bar, never above 1,103 bar.', 'Take the studs and their 16 O-rings.'], tq: 'Loosen at 1,070 bar, limit 1,103 bar', ref: 'G09400, A33300' },
    { t: 'Vibration damper', off: ['dampbolts', 'damper'], do: ['Undo the bolts at the free end. It is heavy and easily hurt: never drop it, never drill it.'], ref: 'A33400' },
  ],
  checks: [
    { part: 'gauge', t: 'Deflection, crank nearest the flywheel (cold)', how: 'dv in hundredths of a millimetre.', new: -10, limit: -28, unit: '/100 mm', up: 0, act: 'Stop using the engine and check the alignment at once. The plus limit is +17.', ref: 'M33100' },
    { part: 'gauge', t: 'Deflection, any other crank (cold)', how: 'The same.', new: 5, limit: 15, unit: '/100 mm', up: 1, act: 'Check bearings first, then the mounts, then realign with the maker.', ref: 'M33100' },
    { part: 'cwnuts', t: 'Counterweight nuts at 200 hours', how: 'Pump to 850 bar, try to turn the nut on.', ok: 'It does not turn', bad: 'It turns: tighten, then check all the others and find out who did the job.', ref: 'M33200' },
    { part: 'damper', t: 'Damper', how: 'Look for oil at the lid, dents, blue colour. Oil sample at the hours the maker gives.', ok: 'Dry, normal colour', bad: 'A stiff damper lets the shaft twist until it breaks. Change it.', ref: 'practice' },
  ],
  build: [
    { t: 'Damper and flywheel', on: ['damper', 'dampbolts', 'fwpin', 'fwheel', 'fwrings', 'fwstuds', 'fwnuts'], do: ['Damper bolts to 600 Nm.', 'Faces clean and dry, pin in. New O-rings on the studs. Nuts in opposite pairs to 1,050 bar, three times.'], tq: 'Damper 600 Nm; flywheel 1,050 bar, 3 times', ref: 'G09400' },
    { t: 'End seal', on: ['thrower', 'coverring', 'sealcover', 'covbolts'], do: ['Oil thrower tight on the shaft. New O-ring (2.62 × 422) without a twist. Even gap all round the shaft.'], trap: ['fit the cover touching the shaft', 'It heats, smokes and can set off the oil mist alarm, or worse.'], ref: 'A19100' },
    { t: 'Counterweight', on: ['cwpins', 'cwstuds', 'cweight', 'cwnuts'], do: ['Seat faces clean, lightly oiled, pin in the web. Studs 50 Nm with Molykote.', 'Both nuts together to 850 bar, three times. Paint a line.'], tq: 'Studs 50 Nm, then 850 bar, 3 times', trap: ['pull one nut fully and then the other', 'The weight sits crooked on one corner. It frets loose and leaves through the door.'], ref: 'M33200' },
    { t: 'Deflection again', on: ['gauge'], do: ['Read all cylinders again and file both sheets together.'], ref: 'M33100' },
  ],
  after: ['Confirm counterweight nuts at 200 hours. Do not loosen.', 'Resilient mounts: measure the buffer gap (6 mm) and look for oil on the rubber.'],
  slips: [
    ['Alignment changed because one reading was bad', 'The gauge had slipped. The engine was moved, and then it really was wrong.', 'Position 5 must equal position 1. If not, the whole set is waste paper.'],
    ['Loose counterweight found after the hole in the crankcase', 'On the day of the overhaul one side was pumped twice and the other not at all.', 'Two people, one list, one paint pen.'],
  ],
  rig(R, k, S) {
    const { add, ghost, oring, nut } = R, { at, onX, cyl, ring, pin, gear, bolt, cap, lathe, around, rbox, box, slab, join } = k, H = Math.PI / 2, PI = Math.PI, X = (g, x) => onX(g, x), hoop = (n, r, f) => Array.from({ length: n }, (_, i) => f(r * Math.cos(i * 2 * PI / n), r * Math.sin(i * 2 * PI / n)));
    ghost('shaft', 'Crankshaft', [S.throwGeo(), X(cyl(1.1, 1.0, 48), -1.65), X(cyl(1.1, 2.6, 48), 2.5), X(cyl(1.65, 0.3, 48), 3.9), X(cyl(0.95, 1.4, 40), -2.8)], 'forged', { clip: false });
    add('gauge', null, [X(pin(0.05, 1.3, 12), 0).translate(0, -1.0, 0), at(cyl(0.32, 0.14, 32), [0, -1.0, 0.1], [H, 0, 0])], 'yellow', { name: 'Deflection gauge 91.310', out: [0, 0, 4.0] });
    add('cwpins', 'A33100-293', [-0.92, 0.92].map(x => at(pin(0.1, 0.4, 14), [x, -1.0, 0])), 'brass', { name: 'Locating pins (293)', n: 2, out: [0, -1.2, 3.0] });
    add('cwstuds', 'A33100-291', [-0.92, 0.92].flatMap(x => [-0.55, 0.55].map(z => at(pin(0.15, 1.6, 18), [x, -1.5, z]))), 'steel', { name: 'Counterweight studs M30x2 (291)', n: 4, out: [0, -1.4, 0] });
    const w = (() => { const s = new k.THREE.Shape(); s.absarc(0, 0, 2.28, PI * 1.16, PI * 1.84, false); s.lineTo(1.3, -0.55); s.lineTo(1.0, -0.95); s.lineTo(-1.0, -0.95); s.lineTo(-1.3, -0.55); s.closePath(); return at(slab(s, 0.56, 0.05, 24), [0, 0, 0], [0, H, 0]); })();
    add('cweight', null, [-0.92, 0.92].map(x => at(w, [x, 0, 0])), 'dark', { name: 'Counterweights', n: 2, out: [0, -3.4, 0], clip: false });
    add('cwnuts', 'A33100-292', [-0.92, 0.92].flatMap(x => [-0.55, 0.55].map(z => at(nut(0.3, 0.26), [x, -2.2, z], [PI, 0, 0]))), 'steel', { name: 'Counterweight nuts (292)', n: 4, out: [0, -4.4, 0] });
    add('thrower', 'A19100-123', X(ring(1.12, 1.6, 0.16, 56), 2.9), 'steel', { name: 'Oil thrower (123)', out: [0, 3.2, 0] });
    add('coverring', 'A19100-124', at(oring(4.22, 0.06), [3.1, 0, 0], [0, 0, H]), null, { name: 'O-ring 2.62 × 422 (124)', out: [0, 5.6, 0] });
    add('sealcover', 'A19100-110', X(ring(1.18, 2.4, 0.2, 64), 3.24), 'blue', { name: 'Sealing cover (110)', out: [0, 8.2, 0] });
    add('covbolts', 'A19100-195', hoop(7, 2.25, (y, z) => at(cap(0.14, 0.4), [3.36, y, z], [0, 0, -H])), 'steel', { name: 'Cover bolts (192, 193, 195)', n: 39, out: [2.2, 8.2, 0] });
    add('fwheel', 'A33300-320', at(S.flywheel(), [4.6, 0, 0]), 'ductile', { name: 'Flywheel with gear rim (320)', out: [4.0, 0, 0], clip: false });
    add('fwpin', 'A33300-333', X(pin(0.12, 0.5, 14), 4.1).translate(0, 1.35, 0), 'brass', { name: 'Pin, flywheel (333)', out: [1.6, 0, 3.4] });
    add('fwstuds', 'A33300-331', hoop(16, 1.38, (y, z) => at(pin(0.15, 1.2, 14), [4.5, y, z], [0, 0, H])), 'steel', { name: 'Flywheel studs M30x2 (331)', out: [6.6, 0, 0] });
    add('fwrings', 'A33300-334', hoop(16, 1.38, (y, z) => at(oring(0.36, 0.06, 0, 20), [4.86, y, z], [0, 0, H])), null, { name: 'O-rings, flywheel studs (334)', out: [7.6, 0, 0] });
    add('fwnuts', 'A33300-332', hoop(16, 1.38, (y, z) => at(nut(0.3, 0.26), [4.95, y, z], [0, 0, -H])), 'steel', { name: 'Flywheel nuts (332)', out: [8.6, 0, 0] });
    add('damper', null, [X(cyl(2.1, 0.8, 64), -3.9), X(cyl(1.0, 0.3, 40), -3.4)], 'dark', { name: 'Vibration damper', out: [-2.6, 0, 0], clip: false });
    add('dampbolts', 'A33400-496', hoop(12, 0.75, (y, z) => at(cap(0.18, 0.7), [-4.3, y, z], [0, 0, H])), 'steel', { name: 'Damper bolts, 600 Nm (402, 496)', out: [-4.6, 0, 0] });
    return { view: [0.5, 0.35, 1.5] };
  },
};
