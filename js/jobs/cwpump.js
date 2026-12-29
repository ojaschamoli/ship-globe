// Engine-driven cooling water pump. Sheets M71000, A71000, G09400.
export default {
  id: 'cwpump', title: 'Cooling water pump', mod: 'waterpump', group: 'Water', scope: 'HT pump', ref: 'M71000', time: [1, 1], kg: 30,
  line: 'Water on one side, oil on the other, and a small hole between them that tells you which seal has failed.',
  stop: ['Shut and drain HT and LT water. Drain the oil side.', 'Read the tell-tale hole first: water from it is the mechanical seal, oil from it is the oil seal.'],
  tools: [['–', 'Press and sleeves for the bearings and seals'], ['–', 'Rubber hammer, circlip pliers, puller'], ['–', 'Loctite 242 and 620, degreaser, grease']],
  strip: [
    { t: 'Pump out', off: ['rings', 'pumpbolts', 'casering'], do: ['Undo the bolts and draw the pump from the front end block with its O-rings and intermediate pieces.'], ref: 'M71000' },
    { t: 'Cover off', off: ['covbolts', 'cover', 'covring'], do: ['Undo the five bolts, lift the pump cover, take its O-ring.'], ref: 'M71000' },
    { t: 'Impeller off: left-hand thread', off: ['impbolt', 'impwasher', 'impeller'], do: ['The impeller bolt has a left-hand thread. Turn it clockwise to undo it.', 'Pull the impeller, never lever it.'], trap: ['turn the bolt the normal way', 'You tighten it until it shears, with the stub in the shaft.'], ref: 'M71000' },
    { t: 'Mechanical seal, rotating part', off: ['mechrot'], do: ['Slide it off with two fingers. Do not touch the lapped face.'], ref: 'M71000' },
    { t: 'Gear and shaft out', off: ['gearbolt', 'gear', 'snap', 'shaft', 'bearings'], do: ['Gear bolt is right-hand. Pull the gear, take the snap ring out, press the shaft out with both bearings.'], ref: 'M71000' },
    { t: 'Seals out of the housing', off: ['mechseat', 'oilseal', 'plug'], do: ['Press out the seat ring and the oil seal. Clear the tell-tale hole and the plug.'], ref: 'M71000' },
  ],
  checks: [
    { part: 'mechrot', t: 'Seal faces', how: 'Magnifier, both faces.', ok: 'Mirror, no line', bad: 'Any score: new set, both halves. Cracks like dried mud mean it ran dry: vent the system.', ref: 'practice' },
    { part: 'impeller', t: 'Impeller', how: 'Look at the blade inlets.', ok: 'Smooth edges', bad: 'Sponge-like holes at the inlet are cavitation: air, hot suction or low expansion tank.', ref: 'practice' },
    { part: 'shaft', t: 'Shaft under the oil seal', how: 'Fingernail.', ok: 'No groove', bad: 'A groove cuts the new lip. Change the shaft or set the seal 2 mm to one side.', ref: 'practice' },
  ],
  build: [
    { t: 'Bearings on the shaft', on: ['bearings'], do: ['Grease the inner bearing. Press square, on the inner ring only.', 'The bearing with one shield (1Z): shield towards the impeller.'], trap: ['fit the shield towards the gear', 'The first water that passes the seal washes the bearing out.'], ref: 'M71000' },
    { t: 'Oil seal, plug, seat ring', on: ['oilseal', 'plug', 'mechseat'], do: ['Oil seal with its groove side up, greased outside, rubber hammer and sleeve.', 'Plug with Loctite 620. Seat ring greased outside, pushed in by thumb and a clean cloth.'], ref: 'M71000' },
    { t: 'Shaft in, snap ring', on: ['shaft', 'snap'], do: ['Tap the shaft with bearings into the housing with the rubber hammer. Snap ring in its groove all round.'], ref: 'M71000' },
    { t: 'Rotating seal and impeller', on: ['mechrot', 'impeller', 'impwasher', 'impbolt'], do: ['Slide the rotating part on with a little clean water, not oil.', 'Degrease the thread and the bolt, let them dry. Impeller on, Loctite 242, 120 Nm, left-hand.'], tq: '120 Nm, left-hand thread, Loctite 242', trap: ['skip the degreaser', 'Loctite does not set on oil. The impeller comes loose at sea and the water stops.'], ref: 'M71000' },
    { t: 'Gear', on: ['gear', 'gearbolt'], do: ['Degrease. Loctite 242, 280 Nm, right-hand.', 'Turn by hand: light, even drag from the seal only.'], tq: '280 Nm, Loctite 242', ref: 'M71000' },
    { t: 'Cover and back on', on: ['covring', 'cover', 'covbolts', 'casering', 'rings', 'pumpbolts'], do: ['New O-rings, greased, laid in without a twist. Pump to the end block, cover last.'], ref: 'M71000' },
  ],
  after: ['Fill, vent the pump casing, turn the engine. A few drops from the tell-tale hole in the first hour are normal. A trickle is not.', 'Watch the pressure at PT 75 against the last log.'],
  slips: [
    ['Tell-tale hole plugged because it dripped', 'Water had nowhere to go but the bearing, then the gearcase, then the oil sump.', 'That hole is an alarm. Keep it open and look at it on every round.'],
    ['Pump started dry after the job', 'Seal faces cracked in seconds.', 'Vent at the highest point and turn by hand before starting.'],
  ],
  rig(R, k) {
    const { add, ghost, oring, flat, nut } = R, { at, onX, cyl, ring, pin, bolt, cap, gear, lathe, impeller, rbox, revolve } = k, H = Math.PI / 2, PI = Math.PI, X = (g, x) => onX(g, x);
    ghost('housing', 'Pump casing (201), cut open', k.revolve(() => [[0.95, -1.4], [1.3, -1.4], [1.3, 0.9], [1.7, 1.0], [1.7, 1.3], [0.55, 1.3], [0.55, 0.9], [0.95, 0.8]], { from: H, to: H + PI * 1.1, seg: 40 }), 'blue', { rot: [0, 0, -H] });
    add('shaft', 'A71000-203', X(lathe([[0, -2.6], [0.2, -2.6], [0.2, -1.7], [0.4, -1.6], [0.4, 0.8], [0.26, 0.9], [0.26, 2.2], [0, 2.2]], 32), 0), 'polished', { name: 'Shaft (203)', out: [-3.4, 2.8, 0], via: [-3.4, 0, 0], clip: false });
    add('bearings', 'A71000-209', [X(ring(0.41, 0.94, 0.4, 40), -1.0), X(ring(0.41, 0.94, 0.4, 40), 0.3)], 'steel', { name: 'Bearings, shield to the impeller (209, 210)', n: 2, out: [-3.4, 4.2, 0], via: [-3.4, 0, 0] });
    add('snap', 'A71000-206', X(ring(0.86, 0.97, 0.05), -1.3), 'steel', { name: 'Snap ring (206)', out: [-3.0, 1.8, 0] });
    add('oilseal', 'A71000-215', X(ring(0.4, 0.62, 0.2, 40), 0.75), null, { name: 'Oil seal, groove side up (215)', out: [1.6, 3.0, 0] });
    add('mechseat', 'A71000-214', X(ring(0.3, 0.54, 0.16, 40), 1.18), null, { name: 'Mechanical seal, fixed seat (214)', n: 1, out: [2.6, 3.0, 0] });
    add('mechrot', 'A71000-214', [X(ring(0.27, 0.5, 0.16, 40), 1.4), X(k.spring(0.36, 0.04, 3, 0.3), 1.66)], 'polished', { name: 'Mechanical seal, rotating part (214)', n: 1, out: [3.6, 3.0, 0] });
    add('plug', 'A71000-222', at(cyl(0.14, 0.4, 16), [0.6, -1.4, 0.4]), 'steel', { name: 'Plug, Loctite 620 (222)', out: [0, -1.6, 0] });
    add('impeller', 'A71000-205', at(impeller({ R: 1.35, r: 0.62, h: 0.62, bore: 0.27, n: 7 }), [1.95, 0, 0], [0, 0, H]), 'bronze', { name: 'Impeller (205)', out: [3.4, 0, 0], clip: false });
    add('impwasher', 'A71000-223', X(ring(0.12, 0.4, 0.08), 2.4), 'steel', { name: 'Washer (223)', out: [4.4, 0, 0] });
    add('impbolt', 'A71000-225', at(bolt(0.2, 0.8), [2.48, 0, 0], [0, 0, -H]), 'red', { name: 'Impeller bolt, LEFT-HAND, 120 Nm (225)', out: [5.4, 0, 0] });
    add('gear', 'A71000-204', at(gear(1.5, 0.5, 34, 0.21, { web: 0.2 }), [-2.0, 0, 0], [0, H, 0]), 'steel', { name: 'Spur gear (204)', out: [-3.6, -2.6, 0], clip: false });
    add('gearbolt', 'A71000-226', at(bolt(0.22, 0.8), [-2.5, 0, 0], [0, 0, H]), 'steel', { name: 'Gear bolt, right-hand, 280 Nm (226)', out: [-4.8, -2.6, 0] });
    add('covring', 'A71000-212', at(oring(3.2, 0.1), [1.42, 0, 0], [0, 0, H]), null, { name: 'O-ring, pump cover (212)', n: 1, out: [1.6, -2.6, 0] });
    add('cover', 'A71000-202', X(lathe([[0.75, 1.3], [1.0, 1.0], [1.75, 1.0], [1.75, 0.1], [1.62, 0.1], [1.62, 0.86], [0.9, 0.86], [0.66, 1.2], [0.66, 1.9], [0.75, 1.9]], 48), 1.5, true), 'blue', { name: 'Pump cover (202)', out: [6.0, -2.6, 0] });
    add('covbolts', 'A71000-218', Array.from({ length: 5 }, (_, i) => at(bolt(0.14, 0.5), [1.75, 1.62 * Math.cos(i * 2 * PI / 5), 1.62 * Math.sin(i * 2 * PI / 5)], [0, 0, -H])), 'steel', { name: 'Cover bolts (218)', out: [7.4, -2.6, 0] });
    add('casering', 'A71000-213', [[0, 2.62], [0.24, 2.62], [-0.9, 2.0]].map(([x, d]) => at(oring(d + 0.06, 0.1), [x - 0.4, 0, 0], [0, 0, H])), null, { name: 'O-rings, casing to block (213)', out: [-1.0, -2.6, 0] });
    add('pumpbolts', 'A71000-211', Array.from({ length: 8 }, (_, i) => at(cap(0.14, 0.7), [1.0, 1.52 * Math.cos(i * PI / 4 + 0.4), 1.52 * Math.sin(i * PI / 4 + 0.4)], [0, 0, -H])), 'steel', { name: 'Casing bolts (211)', out: [0.6, 0, 3.4] });
    add('rings', 'A71000-591', [-1, 1].flatMap(s => [0, 0.24].map(d => at(oring(0.8, 0.09), [0.5 + d, -1.6, s * 1.6], [0, 0, H]))), null, { name: 'O-rings, intermediate pieces (591); LT blank side: 212, 213', n: 4, out: [0, -1.4, 0] });
    R.P.at(-1).also = ['A71000-412', 'A71000-413'];
    return { view: [0.6, 0.4, 1.5] };
  },
};
