import test from 'node:test'; import assert from 'node:assert/strict';
import * as c from '../js/calc.js'; import { shopTest } from '../js/content/plant.js';
const near = (a, b, d) => assert.ok(Math.abs(a - b) <= d, `${a} is not within ${d} of ${b}`);
test('fuel consumption correction, example on G01310', () => { const f = c.sfocFactor({ tamb: 30, pamb: 990, tcw: 30 }); near(f, 1.0067, 1e-6); near(186 * f, 187.2, 0.06); });
test('exhaust correction, example on G01320', () => { assert.equal(c.exhaustShift(35, 35), 22); assert.equal(290 + c.exhaustShift(35, 35), 312); });
test('condensate, example on G08100', () => { const r = c.condensate({ tamb: 30, rh: 0.8, tair: 45, pcharge: 2.8 }); near(r.in, 0.021, 0.001); near(r.holds, 0.016, 0.001); near(r.out, 0.005, 0.0012); });
test('CCAI: 991 kg/m³ and 380 cSt', () => { near(c.ccai(991, 380), 852, 2); assert.match(c.ccaiVerdict(852, 380), /part load/); assert.match(c.ccaiVerdict(880, 380), /Do not use/); assert.match(c.ccaiVerdict(830, 380), /No trouble/); });
test('leak fuel on G01340', () => { const d = c.fuelDrain(6, 'hfo'); near(d.normal, 0.69, 1e-9); near(d.high, 1.035, 1e-9); });
test('deflection limits on M33100', () => {
  assert.equal(c.deflection({ x: 0, p: 2, t: -20, s: 1, y: 0 }, true).verdict, 'good'); assert.equal(c.deflection({ x: 0, p: 2, t: -20, s: 1, y: 0 }, false).verdict, 'act');
  assert.equal(c.deflection({ x: 0, p: 0, t: 14, s: 0, y: 0 }, false).verdict, 'watch'); const d = c.deflection({ x: 0, p: 5, t: 10, s: 2, y: 2 }); assert.equal(d.v, 9); assert.equal(d.h, 3); });
test('alternator current equals the name plate', () => near(c.amps(900, 450, 0.8), 1443.4, 0.5));
test('shop test reads back its own points and interpolates', () => { shopTest.loads.forEach((l, i) => assert.equal(c.shopAt('rack', l, 1), shopTest.rows[2][4][1][i])); near(c.shopAt('air', 62.5, 1), 2, 1e-9); near(c.shopAt('tc', 100), 57600, 1); });
test('readings equal to the shop test raise no hint', () => { const r = Object.fromEntries(shopTest.rows.map(x => [x[0], c.shopAt(x[0], 75)])); assert.deepEqual(c.compare(75, r).hints, []); });
test('fast turbocharger with hot exhaust points to the turbine', () => { const h = c.compare(75, { tc: 54500, air: 2.6, exh: 375, pmax: 160, rack: 18 }).hints; assert.equal(h[0][2], 'turbocharger'); });
test('governor simulation: isochronous returns to 720, droop settles below, too much gain does not blow up', () => {
  near(c.simulate({ to: 50 }).at(-1)[1], 720, 0.6); near(c.simulate({ to: 100, droop: 5 }).at(-1)[1], 684, 1.5);
  const dip = Math.min(...c.simulate({ from: 0, to: 33 }).map(r => r[1])); assert.ok(dip < 718 && dip > 690, `dip ${dip}`); for (const r of c.simulate({ p: 3, i: 3 })) assert.ok(Number.isFinite(r[1])); });
test('one hot cylinder with low firing pressure points to the injector', () => { const r = c.cylinders([380, 385, 445, 382, 378, 384], [181, 182, 170, 183, 180, 182]); assert.equal(r.hints.length, 1); assert.equal(r.hints[0][2], 'injector'); assert.equal(r.rows[2].exh, 'watch'); assert.equal(r.rows[2].pmax, 'act'); assert.equal(r.rows[0].exh, 'good'); });
