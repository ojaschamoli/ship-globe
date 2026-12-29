// Centrifugal by-pass filter (option). Sheets M67000, A67000.
export default {
  id: 'centri', title: 'Centrifugal oil filter', mod: 'lubefilter', group: 'Oil', scope: 'engine', ref: 'M67000', time: [1, 0.5], kg: 8,
  line: 'It spins on its own oil. Balance is everything.',
  stop: ['Close the oil inlet valve. Wait until you hear it stop.', 'Fitted as an option: check whether your engine has one.'],
  tools: [['–', 'Spatula of wood or plastic'], ['–', 'New paper insert, O-rings, diesel oil']],
  strip: [
    { t: 'Clamp and cover', off: ['clamp', 'nut', 'nutring', 'cover', 'covring'], do: ['Take off the clamp ring, unscrew the cover nut by hand, lift the cover.'], ref: 'M67000' },
    { t: 'Rotor off the spindle', off: ['rotornut', 'rotorcover'], do: ['Let the oil run out through the nozzles first. Lift the rotor straight up, so the bushes do not touch the spindle thread.', 'Undo the rotor nut and take the rotor cover off.'], trap: ['lift the rotor while it is full', 'It is heavy, it tips, and the bush is scored.'], ref: 'M67000' },
    { t: 'Sludge out', off: ['insert', 'tube', 'cone', 'rotring', 'base', 'bearing', 'nozzles'], do: ['Measure the cake: more than 25 mm means your interval is too long. Smear some on paper: glitter is metal.', 'Take out paper, stand tube and cone. Clear the two nozzles with wood, not wire.'], ref: 'M67000' },
  ],
  checks: [
    { part: 'insert', t: 'Sludge thickness', how: 'Rule.', new: 5, limit: 25, unit: 'mm', up: 1, act: 'Clean more often. If it grows fast, look at blow-by and the separator.', ref: 'M67000' },
    { part: 'bearing', t: 'Bushes and spindle', how: 'Rock the rotor on the spindle, look at both bearing places.', ok: 'No shake, no score', bad: 'Change spindle and body together. Do not dress it with emery.', ref: 'M67000' },
  ],
  build: [
    { t: 'Clean and close the rotor', on: ['nozzles', 'bearing', 'base', 'rotring', 'cone', 'tube', 'insert', 'rotorcover', 'rotornut'], do: ['Everything spotless: a few grams on one side shake it to pieces.', 'New O-rings and paper. Locating pins in their holes, marks in line.'], trap: ['wash only half the rotor', 'It runs out of balance and wears the spindle. It then stops and nobody notices.'], ref: 'M67000' },
    { t: 'Back in the body', on: ['covring', 'cover', 'nutring', 'nut', 'clamp'], do: ['Rotor on the spindle: it must spin freely with a finger.', 'New cover O-rings. Nut by hand only. Clamp ring on, always.'], trap: ['run it without the clamp ring', 'The cover can come off with the rotor spinning.'], ref: 'M67000' },
  ],
  after: ['Open the oil slowly. Listen: a hum for a minute after the engine stops means it was spinning.'],
  slips: [
    ['Nobody heard that it had stopped', 'Full of sludge, it had not turned for months. The cartridges clogged twice as fast.', 'Listen for the run-down at every stop.'],
  ],
  rig(R, k) {
    const { add, ghost, oring, nut } = R, { at, cyl, ring, lathe, pin, around } = k;
    ghost('body', 'Body with spindle (228)', [lathe([[0.12, -2.6], [1.5, -2.6], [1.5, -2.0], [1.3, -1.9], [1.2, -2.3], [0.12, -2.3]], 48), at(pin(0.1, 6.0, 20), [0, 0.4, 0])], 'blue', { clip: false });
    add('base', 'A67000-218', lathe([[0.2, -1.8], [1.05, -1.8], [1.05, -1.5], [0.4, -1.4], [0.2, -1.4]], 48), 'alu', { name: 'Rotor base (218)', out: [2.8, 0.8, 0], via: [0, 5, 0] });
    add('nozzles', 'A67000-219', [-1, 1].map(s => at(cyl(0.07, 0.24, 12), [s * 0.7, -1.9, 0], [0, 0, s * 0.9])), 'brass', { name: 'Nozzles (219)', out: [2.8, 0.2, 0], via: [0, 5, 0] });
    add('bearing', 'A67000-220', at(ring(0.11, 0.18, 2.8), [0, 0.1, 0]), 'seal', { name: 'Bearing tube with O-ring (220)', out: [-2.8, 0, 0], via: [0, 5, 0] });
    add('rotring', 'A67000-217', oring(2.0, 0.08, -1.42), null, { name: 'O-ring, rotor (217)', out: [2.8, 1.6, 0], via: [0, 5, 0] });
    add('cone', 'A67000-216', lathe([[0.25, -0.6], [0.9, -1.2], [0.92, -1.16], [0.27, -0.56]], 40), 'steel', { name: 'Separation cone (216)', out: [2.8, 2.5, 0], via: [0, 5, 0] });
    add('tube', 'A67000-215', at(ring(0.24, 0.28, 2.0), [0, 0.3, 0]), 'steel', { name: 'Stand tube (215)', out: [-2.8, 2.7, 0], via: [0, 5, 0] });
    add('insert', 'A67000-214', at(ring(0.92, 0.95, 2.4, 40), [0, 0, 0]), 'paper', { name: 'Paper insert, new (214)', out: [0, 4.1, 0] });
    add('rotorcover', 'A67000-212', lathe([[0.98, -1.4], [1.03, -1.4], [1.03, 1.2], [0.8, 1.5], [0.2, 1.6], [0.2, 1.55], [0.78, 1.45], [0.98, 1.18]], 48), 'alu', { name: 'Rotor cover (212)', out: [0, 5.9, 0] });
    add('rotornut', 'A67000-211', at(nut(0.4, 0.26), [0, 1.62, 0]), 'brass', { name: 'Rotor nut (211)', out: [0, 6.7, 0] });
    add('covring', 'A67000-227', oring(2.7, 0.1, -1.95), null, { name: 'O-ring, cover to body (227)', out: [-2.8, -0.6, 0] });
    add('cover', 'A67000-223', lathe([[1.3, -1.9], [1.38, -1.9], [1.38, 1.8], [1.0, 2.3], [0.16, 2.45], [0.16, 2.38], [0.98, 2.22], [1.3, 1.76]], 48), 'blueDark', { name: 'Cover (223)', out: [0, 8.1, 0] });
    add('nutring', 'A67000-224', oring(0.42, 0.08, 2.5), null, { name: 'O-ring, cover nut (224)', out: [0, 8.6, 0] });
    add('nut', 'A67000-225', at(cyl(0.34, 0.5, 24), [0, 2.8, 0]), 'dark', { name: 'Cover nut, hand-tight (225)', out: [0, 9.2, 0] });
    add('clamp', 'A67000-226', at(ring(1.38, 1.56, 0.2, 48), [0, -1.92, 0]), 'red', { name: 'Clamp ring, never leave off (226)', out: [2.8, -0.9, 0] });
    return { view: [0.8, 0.4, 1.4] };
  },
};
