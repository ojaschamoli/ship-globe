// Pure calculations. Each one names its source; tests check them against the worked examples in the manual.
import { shopTest } from './content/plant.js';
export const lerpAt = (xs, ys, x) => { if (x <= xs[0]) return ys[0]; const n = xs.length - 1; if (x >= xs[n]) return ys[n]; const i = xs.findIndex(v => v >= x); const t = (x - xs[i - 1]) / (xs[i] - xs[i - 1]); return ys[i - 1] + (ys[i] - ys[i - 1]) * t; };
const mean = a => a.reduce((s, x) => s + x, 0) / a.length;
/** Shop-test value at any load (25–110%). set: 0, 1, 2 for one engine, undefined for the mean of three. */
export function shopAt(key, load, set) { const r = shopTest.rows.find(r => r[0] === key), rows = set == null ? shopTest.loads.map((_, i) => mean(r[4].map(s => s[i]))) : r[4][set]; return lerpAt(shopTest.loads, rows, load); }
/** G01310: correction factor for specific fuel consumption. */
export const sfocFactor = ({ tamb, pamb, tcw, lcv = 42700 }) => (100 + (tamb - 25) * 0.05 - (pamb - 1000) * 0.007 + (tcw - 25) * 0.07 - (lcv - 42700) / 427) / 100;
/** G01320: how much warmer the exhaust after the turbine is than at 25/25 °C. */
export const exhaustShift = (tamb, tcw) => (tamb - 25) * 1.5 + (tcw - 25) * 0.7;
/** G05200: calculated carbon aromaticity index, density at 15 °C and viscosity at 50 °C. */
export const ccai = (density, v50) => density - 81 - 141 * Math.log10(Math.log10(v50 + 0.85));
export const ccaiVerdict = (c, v50) => c < 840 ? 'Good ignition. No trouble expected.' : c <= 870 ? (v50 <= 180 ? 'Acceptable for fuel up to 180 cSt.' : 'Can cause trouble at part load with fuel over 180 cSt.') : 'Do not use. Expect knocking and hard starting.';
/** G01340: normal leak fuel in litres per hour for the whole engine, with the ±50% band. */
export const fuelDrain = (cyl, fuel) => { const v = 0.23 * { hfo: 0.5, mdo: 1, mgo: 2 }[fuel] * cyl; return { normal: v, low: v * 0.5, high: v * 1.5 }; };
/** M33100: crankshaft deflection in 1/100 mm. Positions seen in the turning order: x, p, t, s, y. */
export function deflection({ x, p, t, s, y }, flywheel) {
  const v = t - (x + y) / 2, h = p - s, ok = flywheel ? [-26, 12] : [-13, 13], act = flywheel ? [-28, 17] : [-15, 15];
  const verdict = v <= act[0] || v >= act[1] ? 'act' : v < ok[0] || v > ok[1] ? 'watch' : 'good';
  return { v, h, verdict, repeat: Math.abs(x - y) > 2 };
}
/** Water carried by air: Magnus formula. t °C, rh 0–1, p bar absolute. kg water per kg dry air. */
export const moisture = (t, rh, p) => { const e = 0.0061094 * Math.exp(17.625 * t / (t + 243.04)) * rh; return 0.622 * e / (p - e); };
/** G08100: water that condenses in the charge air cooler, kg per kg air. pCharge is gauge. */
export const condensate = ({ tamb, rh, tair, pcharge }) => { const a = moisture(tamb, rh, 1.013), b = moisture(tair, 1, pcharge + 1.013); return { in: a, holds: b, out: Math.max(0, a - b) }; };
export const amps = (kw, volts, pf) => kw * 1000 / (Math.sqrt(3) * volts * pf);
/** Fuel used per hour in kg from load and specific consumption. */
export const fuelPerHour = (kw, sfoc) => kw * sfoc / 1000;

/** Compare one set of readings with the shop test and say what the pattern points to. */
export function compare(load, r, tamb = 28, tcw = 30) {
  const tol = { exh: 25, pmax: 8, rack: 1.2, tc: 1500, air: 0.2, tcout: 25 }, d = {}, rows = [];
  for (const [key, label, unit, digits] of shopTest.rows) {
    if (r[key] == null || Number.isNaN(r[key])) continue; const base = shopAt(key, load), shift = key === 'tcout' ? exhaustShift(tamb, tcw) - exhaustShift(28, 30) : 0, diff = r[key] - base - shift;
    d[key] = diff > tol[key] ? 1 : diff < -tol[key] ? -1 : 0; rows.push({ key, label, unit, digits, value: r[key], base: base + shift, diff, state: d[key] });
  }
  const hints = [];
  if (d.tc > 0 && d.air >= 0) hints.push(['Turbocharger fast, air pressure normal or high', 'Turbine side fouled, mostly the nozzle ring. Plan a turbine wash and compare again.', 'turbocharger']);
  if (d.air < 0 && d.tc <= 0) hints.push(['Air pressure low, turbocharger not fast', 'Look at the filter mat, compressor fouling, air or gas leaks, or worn bearings.', 'turbocharger']);
  if (d.air < 0 && d.tc > 0) hints.push(['Air pressure low although the turbocharger is fast', 'Compressor or filter dirty, or air leaking after the compressor.', 'turbocharger']);
  if (d.exh > 0 && d.pmax < 0) hints.push(['Exhaust hot, firing pressure low', 'Late or poor combustion: injectors, injection timing, compression.', 'injector']);
  if (d.exh > 0 && d.pmax > 0) hints.push(['Exhaust hot, firing pressure high', 'The engine carries more load than you think. Check kW and rack.', 'combustion']);
  if (d.exh > 0 && !d.pmax && d.air === 0 && !d.tc) hints.push(['Exhaust hot, the rest normal', 'Check cooling-water and air temperature after the cooler, then injectors.', 'aircooler']);
  if (d.exh <= 0 && d.pmax > 0) hints.push(['Firing pressure high, exhaust not hot', 'Early injection. Check timing after any work on pumps or cam gear.', 'camshaft']);
  if (d.rack > 0 && !(d.exh > 0)) hints.push(['Rack further out than at the shop test', 'Worn pumps or a fuel with less heat. Compare pump by pump.', 'fuelpump']);
  if (d.rack > 0 && d.exh > 0) hints.push(['More fuel and hotter exhaust', 'Efficiency is falling: air side, injectors or pumps. Start with the air side.', 'turbocharger']);
  return { rows, hints };
}

/** One engine's cylinders against their own mean: exhaust ±50 °C normal, ±70 alarm; firing pressure ±5 bar (G01400). */
export function cylinders(exh, pmax) {
  const m = a => { const v = a.filter(Number.isFinite); return v.length > 1 ? mean(v) : NaN; }, me = m(exh), mp = m(pmax);
  const rows = exh.map((e, i) => { const de = e - me, dp = pmax[i] - mp, s = !Number.isFinite(de) ? 'none' : Math.abs(de) >= 70 ? 'act' : Math.abs(de) > 50 ? 'watch' : 'good', sp = !Number.isFinite(dp) ? 'none' : Math.abs(dp) > 5 ? 'act' : 'good'; return { n: i + 1, de, dp, exh: s, pmax: sp }; });
  const hints = []; for (const r of rows) {
    const hot = r.de > 25, cold = r.de < -25, hi = r.dp > 5, lo = r.dp < -5; if (!hot && !cold && !hi && !lo) continue;
    hints.push([`Cylinder ${r.n}`, hot && lo ? 'Hot exhaust with low firing pressure: poor or late combustion. Injector first, then exhaust valve and compression.' : hot && hi ? 'Hot exhaust with high firing pressure: this cylinder gets too much fuel. Check its rack position.' : cold && lo ? 'Cool exhaust with low firing pressure: this cylinder gets too little fuel. Check rack, pump plunger and delivery valve.' : cold && hi ? 'Cool exhaust with high firing pressure: injection is early. Check timing of this pump.' : hot ? 'Hot exhaust alone: injector, a leaking exhaust valve, or a faulty sensor. Swap the sensor first.' : cold ? 'Cool exhaust alone: less fuel than the others, or a faulty sensor.' : hi ? 'High firing pressure alone: early injection or more fuel. Check timing and rack.' : 'Low firing pressure alone: compression, late injection or a leaking indicator cock.', hot && lo ? 'injector' : lo || hi || cold ? 'fuelpump' : 'cylinderhead']);
  } return { me, mp, rows, hints };
}

/** A simple engine and governor, for feeling droop and gain. Returns speed in rpm and fuel in % over time. */
export function simulate({ from = 0, to = 50, droop = 0, p = 1, i = 1, seconds = 14, dt = 0.01 }) {
  const n0 = 720, out = []; let load = from, fuel = from, act = from, integ, n; const target = f => n0 * (1 - droop / 100 * (f - from) / 100);
  n = n0; integ = from;
  for (let t = 0; t <= seconds; t += dt) {
    if (t >= 1) load = to; const e = (target(act) - n) / n0 * 100;
    integ += e * 14 * i * dt; integ = Math.max(-10, Math.min(110, integ)); fuel = Math.max(0, Math.min(110, integ + e * 16 * p));
    act += (fuel - act) * dt / 0.12; n += (act - load) / 100 * n0 / 5.5 * dt - (n - n0) * 0.02 * dt; out.push([t, n, act]);
  }
  return out;
}
