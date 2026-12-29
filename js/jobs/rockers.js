// Rocker gear, yokes, push rods and the two settings that follow. Sheets M21210, A21200, A23000.
export default {
  id: 'rockers', title: 'Rockers and valve clearance', mod: 'cylinderhead', group: 'Cylinder', scope: 'one cylinder', ref: 'M21210', time: [1, 1], kg: 14,
  line: 'Balance the yoke first, set 0.5 mm second. In the wrong order both settings are wrong.',
  stop: ['Engine cold, blocked and tagged. Turning bar in hand, nobody near the flywheel.', 'Turn this cylinder to firing TDC. Both push rods must turn freely between your fingers.'],
  tools: [['–', 'Feeler gauges, dial gauge with magnet foot'], ['–', 'Torque wrench 70, 130 and 180 Nm, screwdriver to hold the adjusting screws']],
  strip: [
    { t: 'Rocker support nuts off', off: ['nuts'], do: ['Back both adjusting screws off, then loosen the two support nuts a little at a time.'], why: 'If a valve is still open, the support is under spring load.', ref: 'A21200' },
    { t: 'Lift the rocker shaft with both arms', off: ['support', 'rockin', 'rockex', 'spacers'], do: ['Keep the arms on the shaft. Inlet and exhaust bodies differ (311 and 321).', 'Slide the arms off and look at bushes, ball seats and clip springs.'], ref: 'A21200' },
    { t: 'Yokes and their guide pins', off: ['yokes', 'guidepin'], do: ['Lift the yokes and mark which way round they sat.', 'Look at the guide pin for a bright worn side. That is a yoke that ran tilted.'], ref: 'A21200' },
    { t: 'Push rods out', off: ['pushrods', 'ballseats'], do: ['Lift them out and roll them on a flat plate. Look at both ball seats.', 'Clean the oil bore through each rod.'], why: 'All the oil for the rockers comes up through the push rod.', ref: 'A23000, M23000' },
  ],
  checks: [
    { part: 'support', t: 'Rocker bush on its shaft', how: 'Dial gauge on the arm, lift and press.', new: 0.03, limit: 0.2, unit: 'mm', up: 1, act: 'Change the bush (317).', ref: 'G09200' },
    { part: 'guidepin', t: 'Yoke on its guide pin', how: 'Pin Ø20, measure bore and pin.', new: 0.05, limit: 0.2, unit: 'mm', up: 1, act: 'Change yoke and pin together.', ref: 'G09200' },
    { part: 'pushrods', t: 'Push rod straightness', how: 'Roll it on a flat plate.', ok: 'Rolls without a visible gap', bad: 'A bent rod means a valve met something or was stuck. Find that before you fit a new rod.', ref: 'M23000' },
  ],
  build: [
    { t: 'Push rods and yokes', on: ['ballseats', 'pushrods', 'guidepin', 'yokes'], do: ['Oil both ball ends. Rods down into the swing arms, feel them sit.', 'Yokes on their pins, right way round.'], ref: 'A23000' },
    { t: 'Rocker shaft and arms', on: ['spacers', 'rockin', 'rockex', 'support', 'nuts'], do: ['Adjusting screws well back. Seat the support on its two spacers.', 'Tighten both nuts evenly to 180 Nm with Molykote.'], tq: '180 Nm', ref: 'M21210' },
    { t: 'Balance the yokes', on: [], do: ['Loosen the yoke lock nut. Press the side without a screw down on its valve stem (A).', 'Turn the yoke screw until it just touches the other stem (B).', 'Press A and measure at B, press B and measure at A. Change the screw until both gaps are the same.', 'Hold the screw, lock at 70 Nm, and measure again.'], tq: 'Yoke lock nut 70 Nm', why: 'The yoke rocks a little on its pin. Equal gaps mean both valves open and close together.', trap: ['set the 0.5 mm first and the yoke after', 'Moving the yoke screw changes the clearance again. One valve opens late and the pin wears on one side until the yoke breaks.'], ref: 'M21210' },
    { t: 'Set 0.5 mm', on: [], do: ['Put 0.5 mm between rocker and yoke. Dial gauge on the yoke.', 'Turn the rocker screw down until the gauge needle just moves.', 'Hold the screw, lock at 130 Nm, press the push-rod side down and measure again.'], tq: 'Rocker lock nut 130 Nm, clearance 0.5 mm cold', why: 'Too tight and the hot valve never closes: it burns. Too loose and it hammers the seat.', trap: ['measure without pressing the push-rod side down', 'You read the oil film in the ball seat as clearance. The true gap is smaller than you think.'], ref: 'M21210' },
    { t: 'Prove it turns', on: [], do: ['Turn the engine two full turns and measure both clearances again.', 'Prelubricate and see oil at every rocker.'], ref: 'M15000' },
  ],
  after: ['Measure again after about 50 running hours, then at the interval on G09100.', 'A clearance that keeps closing means the seat is sinking. A clearance that opens means the tappet, cam or push-rod seat is wearing.'],
  slips: [
    ['Clearance set with the wrong cylinder at firing TDC', 'The valves of that cylinder are on their cams. Set there, they stay open when the cam comes round, and touch the piston.', 'Feel both push rods. If either is tight, you are on the wrong TDC: turn one full turn.'],
    ['Lock nut tightened without holding the screw', 'The screw turns with the nut and 0.5 becomes 0.35.', 'Always measure again after locking.'],
    ['Not checked after 50 hours', 'New ball seats and stems bed in. Clearances drift apart and exhaust temperatures spread.', 'Write the 50-hour check into the log on the day of the job.'],
  ],
  rig(R, k, S) {
    const { add, ghost, nut } = R, { at, join, onX, pin, ball, slab, shape, hex, ring, stud } = k, { VX, TIP, ROCK } = S, one = [-1, 1];
    ghost('head', 'Cylinder head', S.headCasting(), 'blue');
    ghost('stems', 'Valve stems and rotocaps', join(S.pairs(at(pin(0.08, 1.7, 18), [0, TIP - 0.85, 0])), S.pairs(S.rotocap())), 'dark', { clip: false });
    add('guidepin', 'A21200-416', one.map(x => at(pin(0.1, 1.75, 20), [x * VX, 3.05, 0])), 'polished', { name: 'Yoke guide pins (416)', out: [0, 2.4, 0] });
    add('yokes', 'A21200-410', one.map(x => at(S.yoke(), [x * VX, 0, 0])), 'forged', { name: 'Yokes with adjusting screw (410, 420)', n: 2, out: [0, 2.7, 0], clip: false });
    add('rockin', 'A21200-310', at(S.rocker(), [-VX, ROCK.y, ROCK.z]), 'steel', { name: 'Rocker arm, inlet (310)', out: [-1.8, 3.6, 0.4], clip: false });
    add('rockex', 'A21200-320', at(S.rocker(), [VX, ROCK.y, ROCK.z]), 'steel', { name: 'Rocker arm, exhaust (320)', out: [1.8, 3.6, 0.4], clip: false });
    add('support', 'A21200-330', join(at(slab(shape([[-0.55, 0.08], [0.55, 0.08], [0.3, ROCK.y - 2.0], [-0.3, ROCK.y - 2.0]]), 0.42, 0.03), [0, 2.3, ROCK.z], [0, Math.PI / 2, 0]), onX(pin(0.26, 1.7, 28), 0).translate(0, ROCK.y, ROCK.z)), 'dark', { name: 'Rocker support and shaft (330)', out: [0, 3.6, 0.4], clip: false });
    add('spacers', 'A21200-907', one.map(z => at(ring(0.09, 0.16, 0.08), [0, 2.34, ROCK.z + z * 0.36])), 'brass', { name: 'Spacers under the support (907)', out: [0, 1.6, 2.2] });
    add('nuts', 'A21200-902', one.map(z => at(nut(0.16, 0.16), [0, ROCK.y + 0.32, ROCK.z + z * 0.16])), 'steel', { name: 'Support nuts M16 (902)', out: [0, 5.2, 0.4] });
    add('pushrods', 'A23000-101', one.map(x => at(pin(0.1, 6.4, 18), [x * 0.5, ROCK.y - 3.83, 2.42])), 'steel', { name: 'Push rods (101)', out: [0, 2.6, 2.4], clip: false });
    add('ballseats', 'A23000-102', one.flatMap(x => one.map(s => at(ball(0.14), [x * 0.5, ROCK.y - 3.83 + s * 3.28, 2.42]))), 'polished', { name: 'Ball seats (102)', out: [0, 2.6, 3.4], clip: false });
    return { view: [-0.8, 0.5, 1.5] };
  },
};
