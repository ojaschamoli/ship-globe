// Big-end and small-end bearings. Sheets M32120, M31000, M32130, A32000, G09200.
export default {
  id: 'bigend', title: 'Big-end bearing', mod: 'piston', group: 'Bearings', scope: 'one cylinder', ref: 'M32120, M31000', time: [1, 1.5], kg: 27,
  line: 'The piston can stay in. Two nuts, two shells, and a bore that must still be round.',
  stop: ['Engine blocked, starting air shut and bled, turning gear engaged only when you turn.', 'Do not open the doors on a hot engine. If oil mist or a hot bearing stopped it, wait until it is cool.', 'Agree one voice for turning: the person with their hands inside.'],
  tools: [['91.180', 'Holding supports, pipes and pins for the lower half'], ['91.190', 'Bracket that holds the upper half to the block'], ['91.410, 91.470', 'Hydraulic jacks for M30x2'], ['91.200, 91.210', 'Guide support and turning bracket (big end right out)'], ['–', 'Ball-anvil micrometer, inside micrometer']],
  strip: [
    { t: 'Support the lower half', off: [], do: ['Turn to TDC. Fit holding supports 91.180 to the big end.'], ref: 'M32120' },
    { t: 'Nuts and studs off', off: ['nuts', 'studs'], do: ['Both jacks together. Loosen at 970 bar, never above 998 bar.', 'Take off nuts, then studs.'], tq: 'Loosen at 970 bar, limit 998 bar', ref: 'M32120' },
    { t: 'Lower half down', off: ['cap', 'lowshell'], do: ['Fit the handling pipes with their pins and slide the lower half down and out: it is heavy, two people.', 'Lift the lower shell out with your fingers.'], trap: ['let the shell drop into the sump', 'A dent in the back of a shell becomes a hot spot in front.'], ref: 'M32120' },
    { t: 'Swing the crank away, upper shell out', off: ['upshell', 'pins'], do: ['Fit bracket 91.190 to the block. Turn 5° to the cam side and bolt the upper half to the bracket.', 'Turn the crank on to 45°. The pin leaves the upper half hanging. Take the shell out.'], why: 'This way the piston never has to come out for a shell inspection.', ref: 'M32120' },
  ],
  checks: [
    { part: 'upshell', t: 'Shell thickness, upper (loaded) half', how: 'Ball-anvil micrometer at the middle and near both ends.', new: 4.96, limit: 4.925, unit: 'mm', up: 0, act: 'Change both shells of the pair.', ref: 'G09200' },
    { part: 'lowshell', t: 'Oil clearance', how: 'Bore with shells fitted and tightened, minus pin diameter (Ø190).', new: 0.18, limit: 0.3, unit: 'mm', up: 1, act: 'New shells. If it is still over, the pin is worn.', ref: 'G09200' },
    { part: 'cap', t: 'Big-end bore out of round', how: 'Tighten without shells to 950 bar. Measure five positions, subtract smallest from largest.', new: 0.04, limit: 0.15, unit: 'mm', up: 1, act: 'Change the complete rod: shaft, big end, studs, nuts and bush.', ref: 'M32120' },
    { part: 'studs', t: 'Studs and nuts', how: 'Clean, run the nut by hand, look at threads and contact faces, crack test.', ok: 'Nut runs down with two fingers', bad: 'Any mark on the seat, pulled thread or tight spot: new stud and nut, pumped three times.', ref: 'G09400' },
  ],
  build: [
    { t: 'Clean and look at the pin', on: ['pins'], do: ['Wipe the pin, run a fingernail along it. Take the tape off the oil hole.', 'Joint faces of the big end must be clean and unmarked.'], ref: 'M31000' },
    { t: 'Shells in, dry back, oiled face', on: ['upshell', 'lowshell'], do: ['Wipe the back of the shell and the housing dry. Click the shell in, tongue in its slot.', 'Oil the running face. Old shells go back only in their old place.'], why: 'Heat leaves the shell through its back. Oil or a hair behind it makes a hot spot.', trap: ['oil the back of the shell as well', 'The shell creeps in its housing, polishes the back, closes the oil hole and seizes.'], ref: 'M32120' },
    { t: 'Close the big end', on: ['cap', 'studs', 'nuts'], do: ['Swing the crank back to TDC, unbolt the bracket, lift the lower half.', 'Studs 50 Nm with Molykote. Nuts by hand.', 'Both together to 950 bar, three times. Paint a line across nut and housing.'], tq: 'Studs 50 Nm, then 950 bar, 3 times', trap: ['mix lower halves between cylinders', 'The bore was machined as a pair. It is oval from the start.'], ref: 'M32120' },
    { t: 'Prove it', on: [], do: ['Push the big end along the pin with a bar: it must slide freely.', 'Turn the engine one full turn by hand, then prelubricate and see oil at both sides.'], ref: 'practice' },
  ],
  after: ['Run 5 minutes without load, stop, wait, open, feel. Then 30 minutes, and again.', 'Confirm at 200 hours: pump to 950 bar, tighten if the nut turns, never loosen.', 'MAN tells its owners to check right after the first no-load run as well. That costs an hour and catches the worst mistake.'],
  slips: [
    ['Hydraulic jack not screwed fully down', 'Pressure is right, travel is not. The nut is tight on the gauge and loose on the stud.', 'Jack down to the face, then back half a turn, and see that the nut stops turning at the third pull.'],
    ['New shell on a scored pin', 'The pin cuts the new shell in hours. Low oil pressure, then mist, then a seized rod.', 'Polish light marks. Anything a nail can feel is a specialist job.'],
    ['Nuts left hand-tight at a shift change', 'An investigator’s favourite: it ran for minutes.', 'Hang a tag on the turning gear until the last nut is pumped. Only the person who pumped it takes it off.'],
  ],
  rig(R, k, S) {
    const { add, ghost, nut } = R, { at, pin, onX, cyl } = k, L = S.D.L;
    ghost('pinj', 'Crank pin', onX(cyl(0.945, 2.0, 48), 0), 'polished', { clip: false });
    ghost('shaft', 'Rod shaft', at(S.rodShaft(), [0, L, 0]), 'forged', { clip: false });
    ghost('upper', 'Big end, upper half', at(S.bigEnd(true), [0, L, 0]), 'forged');
    add('upshell', 'A32000-120', at(S.bigEndShell(true), [0, L, 0]), 'bearing', { name: 'Upper shell (120)', n: 1, out: [2.6, 0.8, 0] });
    add('lowshell', 'A32000-120', at(S.bigEndShell(false), [0, L, 0]), 'bearing', { name: 'Lower shell (120)', n: 1, out: [0, -1.6, 0] });
    add('cap', 'A32000-112', at(S.bigEnd(false), [0, L, 0]), 'forged', { name: 'Big end, lower half (112)', out: [0, -2.8, 0] });
    add('pins', 'A32000-193', [-1, 1].flatMap(x => [-1, 1].map(z => at(pin(0.07, 0.3, 14), [x * 0.4, 0, z * 1.4]))), 'brass', { name: 'Locating pins (193)', out: [0, 0, 2.4] });
    add('studs', 'A32000-191', [-1, 1].map(z => at(pin(0.15, 2.0, 20), [0, -0.5, z * 1.22])), 'steel', { name: 'Big-end studs M30x2 (191)', out: [0, -4.6, 0] });
    add('nuts', 'A32000-192', [-1, 1].map(z => at(nut(0.3, 0.3), [0, -1.5, z * 1.22], [Math.PI, 0, 0])), 'steel', { name: 'Big-end nuts (192)', out: [0, -5.4, 0] });
    return { view: [0.9, 0.1, 1.2] };
  },
};
