import { describe, expect, test } from 'vitest';
import { compass, conditionsAt } from '../../src/weather/conditions';
import type { Frame, LayerId, Pair, WeatherStore } from '../../src/weather/store';

const GRID = { width: 4, height: 3, lat0: -90, latStep: 90, lon0: -180, lonStep: 90 };
const flat = (v: number) => new Float32Array(12).fill(v);
const RAD = Math.PI / 180;

/** Moves at a speed, coming from a direction. */
const from = (deg: number, speed: number) => ({ u: flat(-Math.sin(deg * RAD) * speed), v: flat(-Math.cos(deg * RAD) * speed), value: flat(speed) });

function store(frames: Partial<Record<LayerId, [Partial<Frame>, Partial<Frame>?]>>, mix = 0, exact = true) {
  return {
    layers: new Proxy({}, { get: () => GRID }),
    range: () => [0, 10],
    pair: (id: LayerId): Pair | null => {
      const f = frames[id];
      return f ? { a: { time: 0, value: flat(0), ...f[0] }, b: { time: 1, value: flat(0), ...(f[1] ?? f[0]) }, mix, exact } : null;
    },
  } as unknown as WeatherStore;
}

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
    const { current } = conditionsAt(store({ currents: [{ value: flat(1), u: flat(1), v: flat(0) }] }), 0, 0, 0);
    expect(current!.towards).toBeCloseTo(90);
    expect(current!.knots).toBeCloseTo(1.94, 2);
  });

  test('has no waves on land', () => {
    expect(conditionsAt(store({ waves: [{ ...from(0, 1), value: flat(NaN), period: flat(NaN) }] }), 0, 0, 0).waves).toBeNull();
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
  s.range = () => [0, 1000];
  expect(conditionsAt(s, 0, 0, 1000).current).not.toBeNull();
  expect(conditionsAt(s, 0, 0, 5_000_000).current).toBeNull();
});
