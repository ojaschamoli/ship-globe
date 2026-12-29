// Valves, seats, guides and rotocaps. Sheets M21200, M21120, M21130, M21140, A21100, A21200.
export default {
  id: 'valves', title: 'Valves, seats and guides', mod: 'cylinderhead', group: 'Cylinder', scope: 'one cylinder head', ref: 'M21200', time: [1, 1], kg: 30,
  line: 'Four valves, four rotators, and one difference that ruins heads: never freeze the exhaust seat.',
  stop: ['Head on a stand, rockers, yokes and injector already off.', 'Paint-mark every valve with its place (cam side or exhaust side) before it comes out.', 'Do all four valves together. A half-done head comes off again.'],
  tools: [['91.120', 'Valve spring press for all four valves'], ['91.360', 'Lapping device'], ['91.580', 'Seat puller, or weld an old valve to the seat'], ['91.650, 91.660', 'Seat fitting tools: inlet, exhaust'], ['91.670', 'Guide drift'], ['91.720, 91.940', 'Injector bush drift and locking-ring tool']],
  strip: [
    { t: 'Press the springs and take the cones', off: ['cones'], do: ['Fit press 91.120 over the head and screw the nut down until the cones are loose.', 'Pick out all eight halves with a magnet. Keep each pair together.'], why: 'The cones hold the full spring force. Keep your face away while the press is loaded.', trap: ['release the press with one cone half still in place', 'The spring kicks the rotocap out sideways.'], ref: 'M21200' },
    { t: 'Rotocaps and springs off', off: ['rotocap', 'springs'], do: ['Lift them off in order. Turn each rotocap by hand: it should move one way in steps, with no rust or grit.', 'Lay out each rotocap: body, retainer, disc spring, stop ring, six balls and six small springs.'], why: 'A rotocap that does not turn leaves the valve standing still. One sector stays hot and burns through.', ref: 'A21200' },
    { t: 'Valves out', off: ['inlet', 'exhaust'], do: ['Slide each valve out by hand. If it sticks, clean the stem end first. Never hammer it.', 'Note the deposit before you clean: soft black soot, hard white-grey ash, or a shiny streak from seat to edge.'], ref: 'M21200' },
    { t: 'Guide O-rings out', off: ['guiderings'], do: ['Pick the ring out of the top of each guide with a rounded tool.'], why: 'A screwdriver scratches the bore. The scratch then pumps oil into the port and builds carbon on the stem.', trap: ['use a screwdriver as a pick', 'The guide bore is scored and oil runs down the stem for the next 8,000 hours.'], ref: 'M21130' },
    { t: 'Guides out, if worn', off: ['guides'], do: ['Only if stem clearance is over 0.3 mm. Drive the guide out with 91.670.'], ref: 'M21130' },
    { t: 'Seats out, if worn', off: ['seatin', 'seatex', 'seatring'], do: ['Pull the seat with 91.580, or weld a turned-down old valve to it in opposite spots and knock it out.', 'Cover the machined face against weld spatter.', 'The exhaust seat has cooling water behind it. Take its O-rings (118) out of the bore.'], ref: 'M21120' },
    { t: 'Injector bush out, if it leaks', off: ['lockring', 'bush', 'bushring'], do: ['Hook the locking ring out with 91.940, then drive the bush down with 91.720.', 'Take its O-ring (119) out.'], why: 'This bush is all that keeps cooling water away from the injector.', ref: 'M21140' },
  ],
  checks: [
    { part: 'exhaust', t: 'Exhaust stem in its guide', how: 'Dial gauge on the stem, rock the valve both ways.', new: 0.12, limit: 0.3, unit: 'mm', up: 1, act: 'Change the guide, and the valve if its stem is worn.', ref: 'G09200' },
    { part: 'inlet', t: 'Valve rim thickness', how: 'Measure the straight rim above the face.', new: 6, limit: 5.5, unit: 'mm', up: 0, act: 'No more grinding below 5.5 mm. The valve is scrap at 4.5 mm.', ref: 'M21200, G09200' },
    { part: 'seatex', t: 'Depth ground off the exhaust seat', how: 'Compare with the seat drawing on G09200.', new: 0, limit: 0.12, unit: 'mm', up: 1, act: 'Change the seat ring.', ref: 'M21200' },
    { part: 'seatin', t: 'Press fit of a new seat ring', how: 'Measure ring and bore, subtract.', new: 0.07, limit: 0.03, unit: 'mm', up: 0, act: 'Under 0.030 mm the ring can fall out in service. Machine the head for an oversize ring.', ref: 'M21120' },
  ],
  build: [
    { t: 'Injector bush', on: ['bushring', 'bush', 'lockring'], do: ['New O-ring with grease. Drive the bush home and spring the locking ring into its groove.', 'Lap its bottom seat lightly with 91.350.'], ref: 'M21140, M52000' },
    { t: 'New exhaust seats: press only', on: ['seatring', 'seatex'], do: ['New O-rings with oil on them. Loctite 640 on the sealing surface.', 'Press or drive it in with 91.660. Do not cool it.', 'Water-test the head at 7 to 10 bar.'], tq: 'Water test 7 to 10 bar', why: 'The exhaust seat is water-cooled and sealed by O-rings. Nitrogen makes the rubber brittle and it cracks.', trap: ['freeze the exhaust seat in nitrogen like the inlet seat', 'The O-rings crack. Water leaks into the port and then the cylinder.'], ref: 'M21120' },
    { t: 'New inlet seats: freeze or press', on: ['seatin'], do: ['Check the press fit: 0.049 to 0.093 mm.', 'Cool the ring to −190 °C in nitrogen and drop it in, or press it with 91.650.'], ref: 'M21120' },
    { t: 'New guides and their O-rings', on: ['guides', 'guiderings'], do: ['Cool the guide to −70 °C and tap it home with 91.670.', 'Fit a new O-ring in the top of every guide with a rounded rod, at every overhaul, even if the guide stays.'], trap: ['reuse the guide O-rings because the guides were good', 'Exhaust blow-by has already cooked them. Oil leaks down the stem and cokes.'], ref: 'M21130, M21200' },
    { t: 'Face the valves and seats', on: [], do: ['Shiny unbroken ring: use again. A few shallow pits: lap with 91.360. Pits all round or grooves: grind.', 'Grind the valve to 30° less 0 to 5 minutes and the seat to 30° plus 0 to 5 minutes, with water on the wheel. Then dye check.', 'Blue test: contact must start at the outer edge and run 2 to 3 mm wide, all the way round.'], why: 'The small difference in angle makes the valve touch at the outside first. It closes the gap to the fire and flattens as it warms.', trap: ['lap until the contact covers the whole face', 'A wide seat runs at low pressure, traps carbon and blows by.'], ref: 'M21200' },
    { t: 'Valves in their old places', on: ['inlet', 'exhaust'], do: ['Oil on stem and guide. Each valve goes back to its marked seat.', 'Slide and turn it: it must move freely under its own weight.'], why: 'Inlet and exhaust valves are different metals (0.93 kg and 0.85 kg). An inlet valve in an exhaust seat burns in days.', trap: ['mix up an inlet and an exhaust valve', 'The inlet valve face cannot stand exhaust heat. It burns, drops, and takes piston, liner and turbocharger with it.'], ref: 'A21200, M21200' },
    { t: 'Springs, rotocaps, cones', on: ['springs', 'rotocap', 'cones'], do: ['Rotocap assembled with all six balls and springs, oiled.', 'Press down, set both cone halves level, release slowly. Tap each stem once with a soft hammer.'], why: 'The tap seats the cones. If one is cocked, it jumps out now and not at 720 rpm.', trap: ['skip the tap on the stem', 'A cocked cone works loose, the valve drops into the cylinder.'], ref: 'M21200' },
  ],
  after: ['Fill the ports with gas oil and wait. Nothing may weep past the faces.', 'Check rotation weekly: mark a rotocap and see that it moved.'],
  slips: [
    ['Inlet and exhaust valves mixed on the bench', 'One of the classic wrecks after overhaul in the insurers’ files: a burnt or broken valve head, then piston, liner and turbine blades.', 'Mark before removal, and have a second person check part numbers before the cones go in.'],
    ['Valve ground without water', 'Fine heat cracks in the hard facing. The rim breaks out later.', 'Water on the wheel, light cuts, dye check afterwards.'],
    ['Rotocaps cleaned and refitted without oil or with a ball missing', 'The valve stops turning. A burnt channel appears at one spot.', 'Count six balls and six springs per cap. Turn each by hand.'],
  ],
  rig(R, k, S) {
    const { add, ghost, oring } = R, { at, join, lathe, spring } = k, { VX, VZ, TIP } = S, pr = (g, xs) => S.pairs(g, xs);
    ghost('head', 'Cylinder head', S.headCasting(), 'blue');
    add('seatin', 'A21100-111', pr(S.seat(), [-1]), 'steel', { name: 'Inlet seat rings (111)', out: [0, -1.4, 0] });
    add('seatex', 'A21100-112', pr(S.seat(), [1]), 'brass', { name: 'Exhaust seat rings, water-cooled (112)', out: [0, -1.4, 0] });
    add('seatring', 'A21100-118', pr(oring(0.86, 0.06, 0.18), [1]), null, { name: 'O-rings, exhaust seats (118)', out: [0, -0.8, 0] });
    add('inlet', 'A21200-201', pr(at(S.valve(0.36, TIP - 0.09), [0, 0.09, 0]), [-1]), 'steel', { name: 'Inlet valves (201)', out: [0, -5.6, 0], clip: false });
    add('exhaust', 'A21200-202', pr(at(S.valve(0.36, TIP - 0.09), [0, 0.09, 0]), [1]), 'hot', { name: 'Exhaust valves (202)', out: [0, -5.6, 0], clip: false });
    add('guides', 'A21100-113', pr(S.guide()), 'bronze', { name: 'Valve guides (113)', out: [0, 1.9, 0] });
    add('guiderings', 'A21100-291', pr(oring(0.24, 0.055, 2.5)), null, { name: 'O-rings in the guide tops (291)', out: [0, 3.0, 0] });
    add('springs', 'A21200-203', pr(at(spring(0.3, 0.045, 5.5, 1.1), [0, 2.9, 0])), 'steel', { name: 'Valve springs (203)', out: [0, 3.4, 0], clip: false });
    add('rotocap', 'A21200-204', pr(S.rotocap()), 'dark', { name: 'Rotocaps (204)', out: [0, 4.4, 0] });
    add('cones', 'A21200-206', pr(S.cotter()), 'brass', { name: 'Conical clamping pieces (206)', out: [0, 5.2, 0] });
    add('bush', 'A21100-114', lathe([[0.1, 0.02], [0.3, 0.02], [0.34, 0.3], [0.34, 0.95], [0.29, 1.0], [0.29, 0.34], [0.22, 0.24], [0.1, 0.18]], 32), 'copper', { name: 'Injector bush (114)', out: [0, -3.0, 0] });
    add('bushring', 'A21100-119', oring(0.7, 0.06, 0.8), null, { name: 'O-ring, injector bush (119)', out: [0, -1.9, 0] });
    add('lockring', 'A21100-121', oring(0.62, 0.05, 1.03), 'steel', { name: 'Locking ring (121)', out: [0, 3.0, 0] });
    return { view: [-0.7, 0.25, 1.5] };
  },
};
