import { describe, expect, test } from 'vitest';
import { compass, conditionsAt, knownAt } from '../../src/weather/conditions';
import type { LayerId } from '../../src/weather/sources';
import type { Frame, Pair, PairSource } from '../../src/weather/store';

const GRID = { width: 4, height: 3, lat0: -90, latStep: 90, lon0: -180, lonStep: 90 };
const flat = (v: number) => new Float32Array(12).fill(v);
const RAD = Math.PI / 180;

/** Moves at a speed, coming from a direction. */
const from = (deg: number, speed: number) => ({ u: flat(-Math.sin(deg * RAD) * speed), v: flat(-Math.cos(deg * RAD) * speed), value: flat(speed) });

function store(frames: Partial<Record<LayerId, [Partial<Frame>, Partial<Frame>?]>>, mix = 0, exact = true) {
  const asked: LayerId[] = [];
  const frame = (time: number, fields: Partial<Frame>): Frame => ({ time, value: flat(0), grid: GRID, model: 'ecmwf_ifs025', run: 0, saved: false, ...fields });
  const source: PairSource & { asked: LayerId[] } = {
    asked,
    last: () => 10,
    pair: (id): Pair | null => {
      asked.push(id);
      const f = frames[id];
      return f ? { a: frame(0, f[0]), b: frame(1, f[1] ?? f[0]), mix, exact, off: 0 } : null;
    },
  };
  return source;
}

test('what cannot be had at the moment is told from what is on its way', () => {
  const source = { ...store({ wind: [from(270, 10)] }), ahead: () => {}, failing: (id: LayerId) => id === 'gusts' };
  const { wind, gusts, rain } = knownAt(source, 20, 30, 0, ['wind', 'gusts', 'rain']);
  expect([wind!.force, gusts, rain]).toEqual([5, null, undefined]);
});

describe('weather at a place', () => {
  test('says where the wind comes from, in knots and Beaufort', () => {
    const { wind } = conditionsAt(store({ wind: [from(270, 10)] }), 20, 30, 0);
    expect(wind!.knots).toBeCloseTo(19.4, 1);
    expect(wind!.from).toBeCloseTo(270, 3);
    expect(wind!.force).toBe(5);
  });

  test('turns the short way between two times', () => {
    const { wind } = conditionsAt(store({ wind: [from(350, 10), from(10, 10)] }, 0.5), 0, 0, 0);
    expect(Math.min(wind!.from, 360 - wind!.from)).toBeLessThan(0.01);
    expect(wind!.knots).toBeCloseTo(19.4, 1);
  });

  test('gives waves their height, direction and seconds between crests', () => {
    const { waves } = conditionsAt(store({ waves: [{ ...from(225, 14), value: flat(3), period: flat(9) }, { ...from(225, 14), value: flat(5), period: flat(11) }] }, 0.5), 0, 0, 0);
    expect(waves!.metres).toBeCloseTo(4);
    expect(waves!.seconds).toBeCloseTo(10);
    expect(waves!.from).toBeCloseTo(225, 3);
  });

  const noSwell = { value: flat(0), u: flat(0), v: flat(0), period: flat(NaN) };

  test('gives no direction and no period where there is no swell', () => {
    expect(conditionsAt(store({ swell: [noSwell] }), 0, 0, 0).swell).toEqual({ metres: 0 });
  });

  test('swell that is there at only one of the two times keeps its period and direction', () => {
    const { swell } = conditionsAt(store({ swell: [noSwell, { ...from(300, 14), value: flat(2), period: flat(9) }] }, 0.25), 0, 0, 0);
    expect(swell!.metres).toBeCloseTo(0.5);
    expect(swell!.seconds).toBeCloseTo(9);
    expect(swell!.from).toBeCloseTo(300, 3);
  });

  test('says where a current goes to', () => {
    const { currents } = conditionsAt(store({ currents: [{ value: flat(1), u: flat(1), v: flat(0) }] }), 0, 0, 0);
    expect(currents!.towards).toBeCloseTo(90);
    expect(currents!.knots).toBeCloseTo(1.94, 2);
  });

  test('has no waves on land', () => {
    expect(conditionsAt(store({ waves: [{ ...from(0, 1), value: flat(NaN), period: flat(NaN) }] }), 0, 0, 0).waves).toBeNull();
  });

  test('says nothing about the sea where only the colours go on over the land', () => {
    const own = new Uint8Array(12).fill(1);
    // The cell at 0 N 0 E, the third in the middle row, is land.
    own[4 + 2] = 0;
    const sea = { ...from(0, 1), value: flat(2), period: flat(8), own };
    const s = store({ waves: [sea], swell: [sea], currents: [sea], sea: [{ value: flat(21), own }] });
    const inland = conditionsAt(s, 10, 5, 0);
    expect([inland.waves, inland.swell, inland.currents, inland.sea]).toEqual([null, null, null, null]);
    const afloat = conditionsAt(s, 60, 5, 0);
    expect([afloat.waves!.metres, afloat.swell!.seconds, afloat.sea]).toEqual([2, 8, 21]);
    expect(afloat.currents!.knots).toBeGreaterThan(1);
  });

  // They come from two forecasts, and no gust is weaker than the wind it belongs to.
  test('never shows gusts below the wind', () => {
    const [calm, strong] = [3.6, 12].map((gusts) => conditionsAt(store({ wind: [{ value: flat(4.6), u: flat(4.6), v: flat(0) }], gusts: [{ value: flat(gusts) }] }), 0, 0, 0));
    expect(calm.gusts).toBeCloseTo(calm.wind!.knots, 5);
    expect(strong.gusts).toBeCloseTo(23.3, 1);
  });

  test('knows gusts in knots and the temperature of air and sea', () => {
    const c = conditionsAt(store({ gusts: [{ value: flat(15) }], air: [{ value: flat(-4) }, { value: flat(-2) }], sea: [{ value: flat(28.5) }] }, 0.5), 0, 0, 0);
    expect(c.gusts).toBeCloseTo(29.2, 1);
    expect([c.air, c.sea]).toEqual([-3, 28.5]);
  });

  test('reads only what is wanted, because the rest would have to be loaded', () => {
    const s = store({ wind: [from(270, 10)], air: [{ value: flat(9) }] });
    const c = conditionsAt(s, 0, 0, 0, ['wind']);
    expect(new Set(s.asked)).toEqual(new Set(['wind']));
    expect(c.wind!.force).toBe(5);
    expect(c.air).toBeUndefined();
  });

  test('tells "still loading" from "nothing here", and never shows old numbers', () => {
    expect(conditionsAt(store({}), 0, 0, 0).wind).toBeUndefined();
    expect(conditionsAt(store({ wind: [from(270, 10)] }, 0, false), 0, 0, 0).wind).toBeUndefined();
  });

  test('knows rain, clouds and pressure', () => {
    const c = conditionsAt(store({ rain: [{ value: flat(1.2) }], clouds: [{ value: flat(80) }], pressure: [{ value: flat(1010) }, { value: flat(1014) }] }, 0.25), 0, 0, 0);
    expect([c.rain, c.clouds, c.pressure].map((v) => Math.round(v! * 10) / 10)).toEqual([1.2, 80, 1011]);
  });

  test('names directions', () => {
    expect([0, 22.5, 247.5, 350, 361, -90].map(compass)).toEqual(['N', 'NNE', 'WSW', 'N', 'N', 'W']);
  });
});

test('has no currents after their forecast has ended', () => {
  const s = store({ currents: [{ value: flat(1), u: flat(1), v: flat(0) }] });
  s.last = () => 1000;
  expect(conditionsAt(s, 0, 0, 1000).currents).not.toBeNull();
  expect(conditionsAt(s, 0, 0, 5_000_000).currents).toBeNull();
});
