import { describe, expect, test } from 'vitest';
import type { Grid } from '../../src/weather/grid';
import { growSea, resample, shape } from '../../src/weather/shape';

/** 8 by 8 degrees with quarter-degree cells, and the same with half-degree cells. */
const FINE: Grid = { width: 32, height: 32, lat0: 0, latStep: 0.25, lon0: 160, lonStep: 0.25 };
const HALF: Grid = { width: 16, height: 16, lat0: 0, latStep: 0.5, lon0: 160, lonStep: 0.5 };
const WORLD: Grid = { width: 36, height: 19, lat0: -90, latStep: 10, lon0: -180, lonStep: 10 };

/** A field made from the place of every cell. */
const field = (g: Grid, value: (lon: number, lat: number, i: number) => number): Float32Array =>
  Float32Array.from({ length: g.width * g.height }, (_, i) => value(g.lon0 + (i % g.width) * g.lonStep, g.lat0 + Math.floor(i / g.width) * g.latStep, i));
const flat = (g: Grid, value: number): Float32Array => field(g, () => value);
const at = (g: Grid, f: Float32Array, x: number, y: number): number => f[y * g.width + x];

describe('putting a forecast on the cells of the map', () => {
  test('changes nothing where the cells are the same', () => {
    const src = field(FINE, (lon, lat) => lon * 3 + lat);
    src[40] = NaN;
    expect(resample(src, FINE, FINE)).toEqual(src);
  });

  test('takes the mean of the cells around, the closer the more', () => {
    // One in the middle: a half-degree cell gives its own quarter-degree cell twice the weight of the neighbours.
    const src = field(FINE, (_lon, _lat, i) => (i === 10 * 32 + 10 ? 16 : 0));
    const out = resample(src, FINE, HALF);
    expect(at(HALF, out, 5, 5)).toBeCloseTo(4);
    const beside = field(FINE, (_lon, _lat, i) => (i === 10 * 32 + 11 ? 16 : 0));
    expect(at(HALF, resample(beside, FINE, HALF), 5, 5)).toBeCloseTo(2);
    expect(at(HALF, resample(beside, FINE, HALF), 6, 5)).toBeCloseTo(2);
  });

  test('keeps places right when the cells lie half a step off, as in the ocean files', () => {
    const ocean: Grid = { width: 96, height: 96, lat0: 1 / 24, latStep: 1 / 12, lon0: 160 + 1 / 24, lonStep: 1 / 12 };
    const out = resample(field(ocean, (lon, lat) => lon + lat * 10), ocean, FINE);
    expect(at(FINE, out, 12, 20)).toBeCloseTo(163 + 50, 3);
  });

  test('fills finer cells between coarse ones', () => {
    const out = resample(field(HALF, (lon) => lon), HALF, FINE);
    expect(at(FINE, out, 11, 11)).toBeCloseTo(162.75, 4);
  });

  test('leaves empty cells out of the mean, and stays empty where all are', () => {
    const src = field(FINE, (lon) => (lon < 162 ? 5 : NaN));
    const out = resample(src, FINE, HALF);
    expect(at(HALF, out, 3, 8)).toBe(5);
    // Its own cell is empty, but the one before is not.
    expect(at(HALF, out, 4, 8)).toBe(5);
    expect(at(HALF, out, 5, 8)).toBeNaN();
  });

  test('goes on across the last column of the world, but not past the edge of a window', () => {
    const coarse: Grid = { width: 18, height: 10, lat0: -90, latStep: 20, lon0: -180, lonStep: 20 };
    const src = field(WORLD, (lon) => (lon === 170 ? 8 : 0));
    expect(at(coarse, resample(src, WORLD, coarse), 0, 4)).toBeCloseTo(2);
    const edge = field(FINE, (lon) => (lon === 167.75 ? 8 : 0));
    expect(at(HALF, resample(edge, FINE, HALF), 0, 4)).toBe(0);
  });
});

describe('carrying the sea a little way inland', () => {
  test('one cell a time, as the mean of the sea beside it', () => {
    const src = field(FINE, (lon) => (lon < 162 ? 3 : NaN));
    const out = growSea(src, FINE, 2);
    expect([8, 9, 10].map((x) => at(FINE, out, x, 5))).toEqual([3, 3, NaN]);
    expect(at(FINE, src, 8, 5)).toBeNaN();
  });

  test('crosses 180 degrees on the whole world only', () => {
    const world = growSea(field(WORLD, (lon) => (lon === 170 ? 3 : NaN)), WORLD, 1);
    expect(at(WORLD, world, 0, 9)).toBe(3);
    const window = growSea(field(FINE, (lon) => (lon === 167.75 ? 3 : NaN)), FINE, 1);
    expect(at(FINE, window, 0, 9)).toBeNaN();
  });
});

describe('making a layer out of a forecast', () => {
  const mid = 16 * 32 + 16;

  test('wind: speed and where it is going', () => {
    const { value, u, v } = shape('wind', [flat(FINE, 3), flat(FINE, -4)], FINE, FINE, 3);
    expect([value[mid], u![mid], v![mid]]).toEqual([5, 3, -4]);
  });

  test('waves: going away from where they come from, 1.56 metres a second for every second of period', () => {
    const { value, u, v, period } = shape('waves', [flat(FINE, 2), flat(FINE, 270), flat(FINE, 10)], FINE, FINE, 6);
    expect([value[mid], period![mid]]).toEqual([2, 10]);
    expect(u![mid]).toBeCloseTo(15.6, 4);
    expect(v![mid]).toBeCloseTo(0, 4);
  });

  test('directions either side of north make north, not south', () => {
    const { v } = shape('waves', [flat(FINE, 2), field(FINE, (_lon, _lat, i) => (i % 2 ? 350 : 10)), flat(FINE, 10)], FINE, HALF, 6);
    expect(v![8 * 16 + 8]).toBeLessThan(-15);
  });

  test('a wave height of exactly 0 is land or ice, not a calm sea', () => {
    const land = (lon: number) => lon >= 164;
    const waves = shape('waves', [field(FINE, (lon) => (land(lon) ? 0 : 2)), flat(FINE, 180), flat(FINE, 8)], FINE, FINE, 6);
    // One degree inland there are still colours, so that they reach every coast. Further in there is nothing.
    expect([15, 16, 19, 20].map((x) => at(FINE, waves.value, x, 9))).toEqual([2, 2, 2, NaN]);
    // But only the first of these is what the forecast says.
    expect([15, 16, 19, 20].map((x) => waves.own![9 * 32 + x])).toEqual([1, 0, 0, 0]);
  });

  test('no swell is a height of 0 without direction or period, as long as there are waves', () => {
    const none = (lon: number) => lon >= 164;
    const swell = shape('swell', [field(FINE, (lon) => (none(lon) ? 0 : 1)), flat(FINE, 90), field(FINE, (lon) => (none(lon) ? 0 : 12)), flat(FINE, 2)], FINE, FINE, 6);
    const [there, gone] = [9 * 32 + 5, 9 * 32 + 17];
    expect([swell.value[there], swell.period![there]]).toEqual([1, 12]);
    expect(swell.u![there]).toBeCloseTo(-12 * 1.56, 4);
    expect([swell.value[gone], swell.period![gone], swell.u![gone], swell.v![gone], swell.own![gone]]).toEqual([0, NaN, 0, 0, 1]);
  });

  test('a period no sea has is a fault of the forecast', () => {
    expect(shape('waves', [flat(FINE, 2), flat(FINE, 0), flat(FINE, 40)], FINE, FINE, 6).period![mid]).toBe(22);
  });

  test('rain: what fell since the step before, in an hour', () => {
    expect(shape('rain', [flat(FINE, 6)], FINE, FINE, 3).value[mid]).toBe(2);
    expect(shape('rain', [flat(FINE, 6)], FINE, FINE, 6).value[mid]).toBe(1);
    expect(shape('rain', [flat(FINE, -0.1)], FINE, FINE, 3).value[mid]).toBe(0);
  });

  test('clouds from space: thin high ones hide little', () => {
    const deck = (low: number, mid_: number, high: number) => shape('deck', [flat(FINE, low), flat(FINE, mid_), flat(FINE, high)], FINE, FINE, 6).value[mid];
    expect(deck(100, 0, 0)).toBeCloseTo(90, 3);
    expect(deck(0, 100, 0)).toBeCloseTo(75, 3);
    expect(deck(0, 0, 100)).toBeCloseTo(35, 3);
    expect(deck(0, 0, 0)).toBe(0);
  });

  test('the sky over the ship keeps its three heights of clouds apart', () => {
    const sky = shape('sky', [flat(FINE, 80), flat(FINE, 30), flat(FINE, 10)], FINE, FINE, 6);
    expect([sky.value[mid], sky.mid![mid], sky.high![mid]]).toEqual([80, 30, 10]);
  });

  test('air, gusts, clouds and pressure are shown as they come', () => {
    for (const layer of ['air', 'gusts', 'clouds', 'pressure'] as const) {
      const made = shape(layer, [flat(FINE, 17)], FINE, FINE, 6);
      expect([made.value[mid], made.u, made.own]).toEqual([17, undefined, undefined]);
    }
  });

  test('currents and the sea temperature stop at the coast', () => {
    const land = (lon: number) => lon >= 164;
    const current = shape('currents', [field(FINE, (lon) => (land(lon) ? NaN : 0.6)), field(FINE, (lon) => (land(lon) ? NaN : 0.8))], FINE, FINE, 3);
    expect(at(FINE, current.value, 5, 5)).toBeCloseTo(1);
    expect([current.own![5 * 32 + 15], current.own![5 * 32 + 16]]).toEqual([1, 0]);
    expect(at(FINE, current.u!, 17, 5)).toBeCloseTo(0.6);
    expect(shape('sea', [field(FINE, (lon) => (land(lon) ? NaN : 25))], FINE, FINE, 24).value[5 * 32 + 25]).toBeNaN();
  });
});
