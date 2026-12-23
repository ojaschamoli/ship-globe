// Shop-test and reference data. Every table names the sheet it comes from.
export const shopTest = {
  loads: [25, 50, 75, 100, 110], ref: 'Shop test, G01400',
  rows: [ // key, label, unit, digits, [set1, set2, set3] at each load
    ['exh', 'Exhaust after cylinders, mean', '°C', 0, [[304.5, 302.8, 331.2, 383.7, 414.0], [311.5, 309.7, 334.0, 386.7, 420.2], [309.3, 304.2, 335.3, 387.0, 415.3]]],
    ['pmax', 'Firing pressure, mean', 'bar', 0, [[81.3, 124.5, 160.0, 181.5, 190.5], [80.3, 124.0, 160.3, 181.5, 190.7], [81.0, 124.0, 161.0, 182.3, 191.2]]],
    ['rack', 'Fuel rack, mean', 'mm', 1, [[9.8, 14.1, 18.1, 22.6, 24.3], [9.6, 13.9, 17.8, 22.4, 24.4], [9.1, 13.9, 17.9, 22.4, 24.0]]],
    ['tc', 'Turbocharger speed', 'rpm', 0, [[30900, 43700, 51900, 57600, 59700], [30600, 43800, 51800, 57600, 59800], [30100, 43600, 52000, 57600, 59700]]],
    ['air', 'Charge air pressure', 'bar', 2, [[0.6, 1.5, 2.4, 3.2, 3.5], [0.6, 1.5, 2.5, 3.2, 3.5], [0.6, 1.5, 2.5, 3.2, 3.5]]],
    ['tcout', 'Exhaust after turbine', '°C', 0, [[291, 269, 265, 301, 325], [293, 268, 268, 301, 327], [288, 269, 265, 300, 322]]],
  ],
};
export const index = { loads: [25, 50, 75, 100, 110], v: [3.0, 4.2, 5.6, 7.2, 7.9] };

export const alarms = [ // what, normal, alarm, trip
  ['Engine speed', '720 rpm', '–', '113% and 115%'], ['Fuel pressure, heavy fuel', '7–10 bar', '6 bar', '–'], ['Fuel pressure, plant always on diesel', '7–8 bar', '6 bar', '–'], ['Fuel temperature, heavy fuel', '110–140 °C', '150 °C', '–'], ['Fuel temperature, diesel', '30–45 °C', '–', '–'], ['Fuel filter difference', '–', '1.5 bar', '–'], ['Leak fuel tank', '–', 'high level', '–'],
  ['Lubricating oil, engine inlet', '4–5 bar', '3.5 bar', '3.0 bar'], ['Lubricating oil, before filter', '4.2–5.2 bar', '–', '–'], ['Lubricating oil filter difference', '0.1–1.0 bar', '1.5 bar', '–'], ['Lubricating oil temperature, inlet', '60–70 °C', '80 °C', '–'], ['Lubricating oil, turbocharger', '2–4 bar', '1.5 bar', '–'], ['Prelubrication', '–', 'about 0.1 bar, blocks start', '–'], ['Main bearing temperature (option)', '–', '95 °C', '100 °C'], ['Oil mist (option)', '–', 'high', 'high'],
  ['LT water pressure', '1.0–4.5 bar', 'static + 0.4 bar', '–'], ['LT water in', '30–40 °C', '45 °C', '–'], ['LT water after air cooler', '35–50 °C', '–', '–'], ['HT water pressure', '2.5–4.5 bar', 'static + 0.4 bar', '–'], ['HT water in', '70–80 °C', '–', '–'], ['HT water out', '75–85 °C', '90 °C', '95 °C'],
  ['Firing pressure', '210 bar max, ±5 from mean', '–', '–'], ['Charge air pressure, full load', '3.3–4.3 bar', '–', '–'], ['Charge air temperature', '35–55 °C', '–', '–'], ['Exhaust after cylinder, from mean', '±50 °C', '±70 °C', '–'], ['Exhaust before turbine', '420–550 °C', '580 °C', '–'], ['Exhaust after turbine', '230–350 °C', '450 °C', '–'], ['Starting air after reducer', '5–7 bar', '4.5 bar', '–'],
];
export const hydraulic = [ // what, stud, tighten, loosen
  ['Main bearing cap', 'M39', 1200, 1220], ['Main bearing side stud', 'M30', 850, 870], ['Cylinder head', 'M39', 1100, 1120], ['Connecting rod shaft', 'M20', 1150, 1170], ['Big end', 'M30', 950, 970], ['Counterweight', '–', 850, 870], ['Flywheel', '–', 1050, 1070],
];
export const torques = [ // what, size, Nm, note, sheet
  ['Block to base frame', 'M24', '550', 'Molykote', 'A11000'], ['Base frame', 'M20', '150', '', 'A11100'], ['Frame to foundation', 'M20', '320', '', 'A11100'], ['Rocker adjusting nut', 'M16', '130', 'Molykote', 'A21200'], ['Yoke adjusting nut', 'M12', '70', 'Molykote', 'A21200'], ['Rocker support', 'M16', '180', 'Molykote', 'A21200'], ['Swing arm support', 'M12', '70', 'Molykote', 'A23000'], ['Camshaft joint', 'M16', '270', 'Loctite 243', 'A25000'], ['Flywheel gear rim', 'M16', '170', 'Molykote', 'A33300'], ['Alternator to flywheel', 'M24', '600', 'Molykote', 'A33300'], ['Vibration damper', 'M22', '600', 'Molykote', 'A33400'], ['Pump drive gear', 'M20', '500', 'Molykote', 'A33400'], ['Crank gear halves', 'M16', '170', 'Molykote', 'A35000'], ['Crank gear to shaft', 'M20', '340', 'Molykote', 'A35000'], ['Idle gear', 'M16', '170', 'Molykote', 'A35000'], ['Cam gear', 'M16', '230', 'Molykote', 'A35000'], ['Injection pump, head screws', 'M12 and M14', '100', 'Molykote', 'A51000'], ['Injection pump to block', 'M16', '170', 'Molykote', 'A51000'], ['Pump deflector', '–', '160', '', 'M51000'], ['Injector nozzle nut', '–', '300', 'Molykote or Copaslip', 'A52000'], ['Injector adjusting nut', 'M18', '100', 'Molykote', 'A52000'], ['Injector clamp', 'M16', '200', 'Molykote', 'A52000'], ['High-pressure block', 'M12', '10, 30, 60', 'crosswise', 'A52300'], ['Fuel filter cover', '–', '40', 'Loctite 243, exact', 'M56000'], ['Oil pump gear', '–', '250', '', 'G09400'], ['Water pump gear', '–', '280', '', 'G09400'], ['Water pump impeller', '–', '120', 'left-hand thread', 'G09400'], ['Exhaust pipe', '–', '80', '', 'G09400'], ['Turbocharger foot', 'M16', '230', '', 'G09400'], ['Feed module', '–', '50', '', 'G09400'],
];
export const replace = [ // hours, what (G09101)
  [4000, 'Pump deflectors (2 per cylinder), injector O-rings, injection-block O-rings, lubricating oil cartridges, air cooler gaskets, turbocharger filter mat, crankcase door O-rings'], [8000, 'Injector nozzles, pump sealing rings, feed-pipe O-rings'], [12000, 'Thermostat O-rings, turbocharger nozzle ring'], [16000, 'Piston rings, flame ring, head and liner gasket and O-rings, indicator valve, delivery valve, injector bush, oil pump bushes, water pump seals, valve stem seals'], [24000, 'Main bearings, big-end bearings, inlet and exhaust valves with seats and guides'], [32000, 'Thrust washers, small-end bearings, camshaft bearings, pump plungers'],
];
export const manhours = [ // job, people, hours each (G09110)
  ['Main bearing', 2, 2], ['Big-end bearing', 1, 1.5], ['Camshaft bearing', 2, 3], ['Cylinder unit', 2, 4], ['Cylinder head', 2, 1], ['Valves', 1, 1], ['Seat ring', 1, 1.5], ['Piston with rod', 2, 1], ['Piston rings', 1, 1], ['Liner', 1, 1], ['Injector', 1, 2], ['Injection pump', 1, 0.5], ['Oil filter', 1, 1], ['Oil pump', 1, 1], ['Oil cooler', 1, 4], ['Water pump', 1, 1], ['Charge air cooler', 2, 3],
];
export const interlocks = ['Turning bar out', 'Not in stop', 'Prelubrication has pressure', 'Standing still for 5 seconds', 'Not on blocking', 'Speed sensors healthy'];
