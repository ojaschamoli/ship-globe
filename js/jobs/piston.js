// Piston out, stripped, measured, back. Sheets M31000, M31100, A31100, A32000, A15000.
export default {
  id: 'piston', title: 'Piston and rings', mod: 'piston', group: 'Cylinder', scope: 'one cylinder', ref: 'M31000, M31100', time: [2, 2], kg: 50,
  line: 'Two bolts under the crown and two small washers that may never be used twice.',
  stop: ['Head is off, engine blocked and tagged, prelubricating pump stopped.', 'Wait before you open the crankcase: hot oil mist and fresh air make an explosive mix. Ten minutes is not enough after a hot stop.', 'Lay a sheet over the sump under this crank so that nothing falls in the oil.'],
  tools: [['91.270', 'Flame ring puller'], ['91.160', 'Guide ring for the piston rings'], ['91.220', 'Clamp between rod shaft and big end'], ['91.210', 'Turning bracket, holds the big end up'], ['91.240, 91.250', 'Circlip pliers, ring pliers'], ['91.410 with M20 set', 'Hydraulic jacks for the rod studs']],
  strip: [
    { t: 'Flame ring out', off: ['flame'], do: ['Scrape the carbon off above the ring. Pull it with 91.270.', 'Clean the threaded hole in the crown and screw in the lifting eye.'], why: 'The flame ring stands proud of the bore to scrape carbon off the crown. The piston cannot pass it.', trap: ['lift the piston with the flame ring still in', 'The top ring catches it and the ring lands break.'], ref: 'M31000' },
    { t: 'Rod nuts off at 25°', off: ['rodnuts', 'rodstuds'], do: ['Turn the crank to 25°. Fit clamp 91.220 over the joint.', 'Loosen two diagonal nuts at 1,170 bar, then the other two. Never above 1,208 bar. Screw out the studs.'], tq: 'Loosen at 1,170 bar, limit 1,208 bar', why: 'At 25° the jacks fit in the crankcase opening. The clamp keeps the joint shut while the nuts come off.', ref: 'M31000' },
    { t: 'To top dead centre and lift', off: ['pistonunit', 'shimplate'], do: ['Turn to TDC. Fit bracket 91.210 so that the big end cannot fall over. Then take the clamp off.', 'Lift the piston and rod shaft straight up. Keep the rod foot off the liner wall.', 'Take the shim plate and tape the oil hole in the big end.'], trap: ['forget the turning bracket', 'The big end tips over on the pin and damages the shell and the guide face.'], ref: 'M31000' },
    { t: 'Circlips and pin', off: ['circlips', 'pin', 'rod'], do: ['Stand the rod foot on wood. Take out both circlips with 91.240.', 'Take the weight of the piston on the crane and push the pin out by hand.'], ref: 'M31100' },
    { t: 'Rings off', off: ['ring1', 'ring2', 'ring3'], do: ['Use 91.250. Keep the rings in order.', 'Before you clean, read them: dull streaks are blow-by, bright ends are lost tension, colour on the back is a sticking ring.'], trap: ['spread the rings with your thumbs or a screwdriver', 'The chrome cracks opposite the gap. The ring breaks in service.'], ref: 'M31100' },
    { t: 'Test the crown bolts, then open', off: ['pbolts', 'nords', 'skirt', 'cring', 'springpin'], do: ['First pull each bolt with 100 Nm in the tightening direction. If it turns at all, both bolts and all Nord-lock washers must be new.', 'Undo them, lift the skirt off the crown, take out the O-ring.'], why: 'The bolts are stretched like springs. One that moves at 100 Nm has already lost its stretch or cracked.', ref: 'M31100' },
  ],
  checks: [
    { part: 'ring1', t: 'Top ring side clearance', how: 'Feeler between ring and groove, clean, all round.', new: 0.15, limit: 0.5, unit: 'mm', up: 1, act: 'Try a new ring. If it is still over 0.5 mm, the groove is worn: change or recondition the crown.', ref: 'G09200' },
    { part: 'ring3', t: 'Oil scraper ring side clearance', how: 'Same with the third ring.', new: 0.07, limit: 0.3, unit: 'mm', up: 1, act: 'New ring, then check the groove.', ref: 'G09200' },
    { part: 'pin', t: 'Pin in the small-end bush', how: 'Measure pin (Ø100) and bush in two directions, subtract.', new: 0.11, limit: 0.25, unit: 'mm', up: 1, act: 'Change the bush with 91.910. This is a workshop job.', ref: 'G09200' },
    { part: 'pin', t: 'Pin in the piston', how: 'Same at both bosses.', new: 0.07, limit: 0.12, unit: 'mm', up: 1, act: 'Change the pin or the skirt, whichever is worn.', ref: 'G09200' },
    { part: 'shimplate', t: 'Shim plate', how: 'Clean and look with a glass.', ok: 'Flat, no crack, no bright rubbed spots', bad: 'Change it if there is any crack. It sets the compression, so use the same thickness.', ref: 'M31000' },
    { part: 'flame', t: 'Flame ring', how: 'Measure the wall.', new: 4.95, limit: 4.75, unit: 'mm', up: 0, act: 'Always fit a new flame ring with new piston rings anyway.', ref: 'G09200, M15100' },
  ],
  build: [
    { t: 'Crown to skirt', on: ['cring', 'springpin', 'skirt', 'nords', 'pbolts'], do: ['Oil holes clear, new O-ring, spring pin in place. New Nord-lock washers.', 'Molykote G-n on the threads and under the heads. Tighten 30 Nm, then 60 Nm. Loosen both.', 'Tighten to 25 Nm, mark the head, then turn 90° (plus or minus 2°).', 'Test: at 100 Nm neither bolt may move.'], tq: '30, 60, loosen, 25 Nm + 90°, test 100 Nm', why: 'The first two pulls bed the faces. The last one stretches the bolt by angle, which does not depend on friction.', trap: ['reuse the Nord-lock washers', 'Their teeth are already flattened. The bolt backs out, the crown lifts, and the piston hits the valves.'], ref: 'M31100' },
    { t: 'Pin and rod', on: ['rod', 'pin', 'circlips'], do: ['Oil pin and bush. The E on the crown must face the exhaust side.', 'New circlips if they have lost tension. Turn each in its groove to prove it sits.'], trap: ['fit the piston with E to the cam side', 'The valve pockets are on the wrong side. The first turn bends the valves.'], ref: 'M31100' },
    { t: 'Rings on', on: ['ring3', 'ring2', 'ring1'], do: ['TOP upwards. Ring marks: GROOVE 1, GROOVE 2, GROOVE 3.', 'Gaps 120° apart. Oil them well.'], why: 'Upside down, a scraper ring pumps oil up into the fire.', trap: ['fit the rings upside down or in line', 'Oil consumption doubles and the crankcase breathes smoke.'], ref: 'M31100' },
    { t: 'Down the liner', on: ['shimplate', 'pistonunit'], do: ['Guide ring 91.160 on the liner. Oil the bore with your hand.', 'Crank at TDC, tape off, shim plate in, faces clean and dry.', 'Lower by weight alone. If it stops, stop: a ring is out.'], trap: ['push the piston down with the crane hook or a bar', 'You break a ring you cannot see. The pieces score the new liner.'], ref: 'M31000' },
    { t: 'Rod studs at 25°', on: ['rodstuds', 'rodnuts'], do: ['Clamp on, bracket off, turn to 25°.', 'Studs 50 Nm with Molykote. Nuts by hand.', 'Two diagonal nuts together at 1,150 bar, then the other two. Three rounds.'], tq: 'Studs 50 Nm, then 1,150 bar, 3 times', why: 'Rod bolts are the most expensive fasteners in the engine. The insurers count 58 wrecks from them in 192 claims.', trap: ['tighten all four, once, and close the door', 'The joint settles, the nuts lose load, a stud breaks and the rod comes through the crankcase door.'], ref: 'M31000, Swedish Club' },
    { t: 'New flame ring', on: ['flame'], do: ['Clamp and guide ring off. Count the tools.', 'New flame ring in, flush. Turn the engine one turn by hand and listen.'], ref: 'M31000, M15100' },
  ],
  after: ['Prelubricate and see oil run out of the piston.', 'Run in: 25% load for 30 minutes, 50% for 50 minutes, 75% for 50 minutes, 100% for 40 minutes, with slow steps between.', 'Stop after the first short run, wait, open the doors and feel every bearing. Then confirm the rod nuts at 200 hours.'],
  slips: [
    ['Torque sheet signed before the job was done', 'The tightening was “done together” by two people, and each thought the other had done round three.', 'One person pumps, a second reads the gauge aloud and paints a line on each nut.'],
    ['Lifting eye screwed into a dirty hole', 'Three threads hold 50 kg. It lets go over the liner.', 'Tap the hole clean and count the turns.'],
    ['Old hone marks missing, new rings fitted anyway', 'New rings cannot bed in on a mirror. Oil goes past them from day one.', 'Hone the liner whenever new rings go in.'],
  ],
  rig(R, k, S) {
    const { add, ghost, oring, nut } = R, { at, join, lathe, onX, pin, ring, cap, stud, box, slab } = k, L = S.D.L;
    ghost('big', 'Big end on the crank pin', [S.bigEnd(true), S.bigEnd(false)], 'forged');
    ghost('linercut', 'Cylinder liner (cut away)', k.revolve(() => [[1.06, 1.5], [1.4, 1.5], [1.4, -3.4], [1.06, -3.4]], { from: Math.PI * 0.55, to: Math.PI * 1.45, seg: 48 }), 'iron', { rot: [0, 0, 0] });
    add('flame', 'A15000-122', at(ring(1.0, 1.1, 0.5), [0, 1.9, 0]), 'dark', { name: 'Flame ring (122)', out: [0, 5.2, 0] });
    const up = 3.4;
    add('pistonunit', 'A31100-111', S.crown(), 'forged', { name: 'Piston crown (111)', out: [0, up + 0.6, 0] });
    add('cring', 'A31100-116', oring(1.5, 0.07, 0.76), null, { name: 'O-ring, crown to skirt (116)', out: [0, up, 0] });
    add('springpin', 'A31100-117', at(pin(0.05, 0.3, 12), [0.8, 0.76, 0.2]), 'brass', { name: 'Spring pin (117)', out: [1.2, up, 0] });
    add('skirt', 'A31100-112', S.skirt(), 'iron', { name: 'Piston skirt (112)', out: [0, up - 0.8, 0] });
    add('nords', 'A31100-114', [-1, 1].map(z => at(ring(0.08, 0.16, 0.05), [0, 0.42, z * 0.66])), 'yellow', { name: 'Nord-lock washers, always new (114)', out: [-2.4, up - 1.4, 0] });
    add('pbolts', 'A31100-113', [-1, 1].map(z => at(cap(0.15, 0.7), [0, 0.38, z * 0.66], [Math.PI, 0, 0])), 'steel', { name: 'Crown bolts (113)', out: [-2.4, up - 2.4, 0] });
    add('ring1', 'A31100-151', S.pistonRing(1.268, 0.063), 'polished', { name: 'Top ring, GROOVE 1 (151)', out: [2.6, up + 1.2, 0] });
    add('ring2', 'A31100-152', S.pistonRing(1.093, 0.053), 'steel', { name: 'Second ring, GROOVE 2 (152)', out: [2.6, up + 0.7, 0] });
    add('ring3', 'A31100-153', S.pistonRing(0.919, 0.062), 'brass', { name: 'Oil scraper ring, GROOVE 3 (153)', out: [2.6, up + 0.2, 0] });
    add('pin', 'A31100-120', S.pistonPin(), 'polished', { name: 'Piston pin Ø100 (120)', out: [2.8, up - 1.6, 0] });
    add('circlips', 'A31100-130', [-1, 1].map(s => at(k.lathe([[0.46, 0], [0.5, 0], [0.5, 0.04], [0.46, 0.04]], 40), [s * 0.92, 0, 0], [0, 0, Math.PI / 2])), 'steel', { name: 'Circlips (130)', out: [4.4, up - 1.6, 0] });
    add('rod', 'A32000-111', S.rodShaft(), 'forged', { name: 'Rod shaft (111)', out: [0, up - 2.8, 0], clip: false });
    add('shimplate', 'A32000-196', at(slab(k.rrect(2.3, 0.62, 0.1), 0.04, 0), [0, -4.9, 0], [-Math.PI / 2, 0, Math.PI / 2]), 'yellow', { name: 'Shim plate (196)', out: [1.8, -0.2, 0] });
    add('rodstuds', 'A32000-194', [-1, 1].flatMap(x => [-1, 1].map(z => at(pin(0.1, 0.9, 16), [x * 0.36, -4.85, z * 1.06]))), 'steel', { name: 'Rod studs M20x1.5 (194)', out: [-1.8, 0.4, 0] });
    add('rodnuts', 'A32000-195', [-1, 1].flatMap(x => [-1, 1].map(z => at(nut(0.2, 0.2), [x * 0.36, -4.6, z * 1.06]))), 'steel', { name: 'Rod nuts (195)', out: [-1.8, 1.4, 0] });
    return { view: [0.9, 0.3, 1.4] };
  },
};
