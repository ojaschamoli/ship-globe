// Electric prelubricating pump. Sheet A65000 and the pump maker's manual in Vol. 2.
export default {
  id: 'prelub', title: 'Prelubricating pump', mod: 'lubepump', group: 'Oil', scope: 'engine', ref: 'A65000, Vol. 2', time: [1, 1.5], kg: 25,
  line: 'A small gear pump that gives the bearings their first oil. Without it there is no automatic start.',
  stop: ['Switch off, lock the breaker, tag it. The pump starts by itself when the engine stops.', 'Shut or drain the oil side.'],
  tools: [['–', 'Hexagon keys, circlip pliers, seal sleeve'], ['–', 'Repair set: two O-rings, shaft seal, two sealing rings']],
  strip: [
    { t: 'Relief valve', off: ['capnut', 'capring', 'spindle', 'rspring', 'piston'], do: ['Take the cap nut off. Count the turns of the spindle, then take it out with spring and piston.'], ref: 'A65000' },
    { t: 'End cover', off: ['screws', 'endcover', 'oringA'], do: ['Mark every joint with a line. Undo the screws, take the end cover and its O-ring.'], ref: 'Vol. 2' },
    { t: 'Gears', off: ['casing', 'oringB', 'gears', 'pins'], do: ['Lift the gear casing off its pins. Take the O-ring. Slide both gear shafts out. No hammer.'], ref: 'Vol. 2' },
    { t: 'Shaft seal', off: ['circlip', 'seal'], do: ['Take the circlip out, press the seal out of the driving cover.'], ref: 'A65000' },
  ],
  checks: [
    { part: 'gears', t: 'Gears, shafts and covers', how: 'Fingernail on the end faces.', ok: 'Polished, no steps', bad: 'Scores on the covers let the oil slip back: pressure too low when warm. Change the pump.', ref: 'practice' },
    { part: 'piston', t: 'Relief piston', how: 'Slide it in its bore.', ok: 'Moves freely', bad: 'Stuck open gives no pressure, stuck shut trips the motor.', ref: 'practice' },
  ],
  build: [
    { t: 'Seal and gears', on: ['seal', 'circlip', 'pins', 'gears', 'oringB', 'casing'], do: ['New shaft seal, lip towards the oil, over a sleeve so the keyway does not cut it. Circlip in.', 'Oil the gears. New O-ring, casing on its pins, marks in line.'], trap: ['push the seal over the bare keyway', 'The lip is cut before the first start.'], ref: 'Vol. 2' },
    { t: 'Cover and relief valve', on: ['oringA', 'endcover', 'screws', 'piston', 'rspring', 'spindle', 'capring', 'capnut'], do: ['New O-ring. Screws crosswise. It must turn by hand with two fingers.', 'Relief spindle back to the turns you counted, new sealing rings.'], ref: 'A65000' },
  ],
  after: ['Fill it with oil before the first start and check the direction of rotation with a touch of the button.', 'Oil below 15 °C: warm it first. Normal working range is 40 to 60 °C.', 'See the pressure on the panel and oil at the rockers. At least 5 minutes before a planned start; the pump maker asks for 30.'],
  slips: [
    ['Two phases swapped after motor work', 'It ran backwards, no pressure, and the engine stood on dry bearings at the next blackout start.', 'Touch the start button once and look at the fan.'],
    ['Non-return valve stuck open', 'With the engine running, oil went back through this pump and turned it. The main pressure was low and nobody knew why.', 'Put a hand on the pump when the engine runs: it must be still and cool.'],
  ],
  rig(R, k) {
    const { add, ghost, oring, flat, nut } = R, { at, onX, cyl, ring, gear, pin, cap, slab, rrect, spring, lathe, rbox, join } = k, H = Math.PI / 2, y1 = 0.55, y2 = -0.55, prof = (hs = []) => rrect(2.2, 3.0, 0.8, hs), pl = (x, t, hs) => at(slab(prof(hs), t, 0.02), [x, 0, 0], [0, H, 0]);
    ghost('motor', 'Electric motor', [onX(cyl(1.2, 2.6, 40), -3.9), onX(cyl(0.9, 0.7, 32), -2.3)], 'grey', { clip: false });
    ghost('drv', 'Driving cover (201)', pl(-1.3, 0.8, [{ y: y1, r: 0.36 }]), 'blue');
    add('seal', 'A65000-216', onX(ring(0.2, 0.36, 0.2, 36), -1.6).translate(0, y1, 0), null, { name: 'Rotary shaft seal (216)', out: [0, 2.0, 0] });
    add('circlip', 'A65000-211', onX(ring(0.3, 0.37, 0.05, 36), -1.8).translate(0, y1, 0), 'steel', { name: 'Circlip (211)', out: [0, 2.8, 0] });
    add('oringB', 'A65000-215', at(slab(rrect(1.9, 2.7, 0.7, [{ w: 1.76, h: 2.56, r: 0.64 }]), 0.08, 0), [-0.86, 0, 0], [0, H, 0]), null, { name: 'O-ring, driving cover side (215)', n: 1, out: [1.4, 0, 2.4] });
    add('gears', 'A65000-204', [y1, y2].map((y, i) => join(onX(pin(0.2, i ? 1.9 : 3.2, 24), i ? 0 : -0.6).translate(0, y, 0), at(gear(0.62, 0.9, 11, 0.15), [0, y, 0], [0, H, 0]))), 'steel', { name: 'Gear shafts and key (204, 205, 212)', n: 2, out: [3.0, -2.6, 0], via: [3.0, 0, 0], clip: false });
    add('casing', 'A65000-202', pl(0, 1.0, [{ y: y1, r: 0.64 }, { y: y2, r: 0.64 }]), 'blueDark', { name: 'Gear casing (202)', out: [3.4, 0, 0] });
    add('pins', 'A65000-210', [-1, 1].map(s => onX(pin(0.08, 1.6, 12), 0).translate(0, s * 1.3, s * 0.5)), 'brass', { name: 'Parallel pins (210)', out: [2.0, 3.0, 0] });
    add('oringA', 'A65000-215', at(slab(rrect(1.9, 2.7, 0.7, [{ w: 1.76, h: 2.56, r: 0.64 }]), 0.08, 0), [0.56, 0, 0], [0, H, 0]), null, { name: 'O-ring, end cover side (215)', n: 1, out: [4.2, 0, 0] });
    add('endcover', 'A65000-301', [pl(0.95, 0.7, []), onX(ring(0.34, 0.5, 0.9, 32), 1.6)], 'blue', { name: 'End cover (301)', out: [5.0, 0, 0] });
    add('screws', 'A65000-209', [-1, 1].flatMap(y => [-1, 1].map(z => at(cap(0.12, 0.7), [1.3, y * 1.2, z * 0.75], [0, 0, -H]))), 'steel', { name: 'Screws (209)', out: [7.4, 0, 0] });
    add('piston', 'A65000-302', onX(cyl(0.32, 0.4, 28), 1.4), 'polished', { name: 'Relief piston (302)', out: [5.4, 2.6, 0] });
    add('rspring', 'A65000-305', at(spring(0.22, 0.045, 6, 0.6, 10), [1.9, 0, 0], [0, 0, H]), 'steel', { name: 'Relief spring (305)', out: [6.0, 2.6, 0], clip: false });
    add('spindle', 'A65000-303', onX(join(cyl(0.3, 0.2, 24), at(pin(0.12, 0.7, 16), [0, 0.4, 0])), 2.3), 'steel', { name: 'Spindle and pipe nut (303, 306)', n: 2, out: [6.6, 2.6, 0] });
    add('capring', 'A65000-309', [onX(ring(0.3, 0.46, 0.06, 28), 2.1), onX(ring(0.3, 0.46, 0.06, 28), 2.5)], null, { name: 'Sealing rings (309) and small rings (308)', n: 4, out: [7.2, 2.6, 0] });
    add('capnut', 'A65000-304', onX(lathe([[0.3, 0], [0.42, 0], [0.42, 0.8], [0, 0.9], [0, 0.8], [0.3, 0.7]], 6), 2.6, true), 'brass', { name: 'Cap nut (304)', out: [8.0, 2.6, 0] });
    return { view: [0.8, 0.4, 1.3] };
  },
};
