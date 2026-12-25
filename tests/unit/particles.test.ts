import { describe, expect, test } from 'vitest';
import { Particles } from '../../src/flow/particles';
import { VectorField } from '../../src/weather/grid';

/** One particle that starts at a place and never needs another start. */
function one(lon: number, lat: number): { p: Particles; spawn: (out: [number, number]) => boolean } {
  const p = new Particles(1, () => 0.5);
  p.setCount(1);
  return { p, spawn: (out) => ((out[0] = lon), (out[1] = lat), true) };
}
const wind = (u: number, v: number) => (_lon: number, _lat: number, out: [number, number]) => ((out[0] = u), (out[1] = v), true);
/** The same numbers in every run of the tests. */
const random = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
/** A crowd in a view that is ten degrees wide. Weather is only in the first degrees of it. */
function crowd(count: number) {
  const next = random(11);
  const p = new Particles(count, random(7));
  p.setCount(count);
  const step = (width: number, times = 1) => {
    for (let i = 0; i < times; i++) p.step(0.05, (lon, _lat, out) => ((out[0] = 0.01), (out[1] = 0), lon < width), (out) => ((out[0] = next() * 10), (out[1] = 0), out[0] < width), 0.01);
  };
  /** How many can be seen up to this degree. */
  const seen = (width: number) => Array.from({ length: count }, (_, i) => i).filter((i) => p.row[i * 4 + 2] > 0 && lonOf(p.row[i * 4]) < width).length;
  return { p, step, seen };
}
const lonOf = (x: number) => x * 360 - 180;
const latOf = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;

describe('moving lines', () => {
  test('go east with an east-going wind, by the asked distance', () => {
    const { p, spawn } = one(20, 0);
    p.step(0, wind(10, 0), spawn, 0.02);
    p.step(1, wind(10, 0), spawn, 0.02);
    expect(lonOf(p.row[0])).toBeCloseTo(20.2, 3);
    expect(latOf(p.row[1])).toBeCloseTo(0, 3);
  });

  test('cross twice as many degrees of longitude at 60 north', () => {
    const { p, spawn } = one(20, 60);
    p.step(0, wind(10, 0), spawn, 0.02);
    p.step(1, wind(10, 0), spawn, 0.02);
    expect(lonOf(p.row[0])).toBeCloseTo(20.4, 2);
  });

  test('go north with a north-going wind', () => {
    const { p, spawn } = one(0, 30);
    p.step(0, wind(0, 5), spawn, 0.1);
    p.step(1, wind(0, 5), spawn, 0.1);
    expect(latOf(p.row[1])).toBeCloseTo(30.5, 2);
  });

  test('appear and disappear softly', () => {
    const { p, spawn } = one(0, 0);
    const seen: number[] = [];
    let ages = 0;
    for (let i = 0; i < 400; i++) {
      p.step(0.05, wind(1, 0), spawn, 0.01);
      if (p.row[3] === 0 && i > 0) break;
      seen.push(p.row[2]);
      ages = p.row[3];
    }
    expect(ages).toBeGreaterThan(20);
    expect(seen[0]).toBe(0);
    expect(seen[seen.length - 1]).toBeLessThan(0.15);
    expect(Math.max(...seen)).toBeCloseTo(1, 1);
  });

  test('start again when they reach a place without data', () => {
    const { p, spawn } = one(10, 0);
    const sea = (lon: number, _lat: number, out: [number, number]) => ((out[0] = 10), (out[1] = 0), lon < 11);
    for (let i = 0; i < 12; i++) p.step(1, sea, spawn, 0.02);
    expect(lonOf(p.row[0])).toBeLessThan(11.3);
    expect(p.row[3]).toBeLessThan(12);
  });

  test('stay hidden while there is nowhere to start', () => {
    const { p } = one(0, 0);
    p.step(0.05, wind(1, 0), () => false, 0.01);
    expect(p.row[2]).toBe(0);
  });

  test('do not crowd where a small part of the view has weather, or is sea', () => {
    const { step, seen } = crowd(2000);
    for (const _ of [1, 2, 3, 4, 5, 6]) {
      step(1, 40);
      // There is room for 200. A narrow strait may have some more, to show where its current goes.
      expect(seen(1)).toBeGreaterThan(200);
      expect(seen(1)).toBeLessThan(700);
    }
  });

  test('come at once when there is weather in more places', () => {
    const { p, step, seen } = crowd(2000);
    step(1, 60);
    p.wake();
    step(10, 2);
    expect(seen(10)).toBeGreaterThan(1900);
  });

  test('make room when the picture gets smaller', () => {
    const { p, step, seen } = crowd(2000);
    // All of them where they had room, which is a tenth of the view now.
    for (let i = 0; i < 80; i++) p.step(0.05, wind(0.01, 0), (out) => ((out[0] = (i * 0.618) % 1), (out[1] = 0), true), 0.01);
    expect(seen(1)).toBeGreaterThan(1800);
    p.thin(0.1);
    // They fade within half a second.
    step(10, 5);
    expect(seen(1)).toBeGreaterThan(1000);
    step(10, 7);
    expect(seen(1)).toBeLessThan(600);
    expect(seen(10)).toBeGreaterThan(1800);
  });

  test('cross 180 degrees without jumping back', () => {
    const { p, spawn } = one(179.9, 10);
    p.step(0, wind(10, 0), spawn, 0.02);
    const before = p.row[0];
    p.step(1, wind(10, 0), spawn, 0.02);
    expect(p.row[0]).toBeGreaterThan(before);
    expect(p.row[0] - before).toBeLessThan(0.001);
  });
});

describe('the wind a line follows', () => {
  const grid = { width: 4, height: 3, lat0: -90, latStep: 90, lon0: -180, lonStep: 90 };
  const flat = (v: number) => new Float32Array(12).fill(v);
  const frame = (u: Float32Array, v: Float32Array) => ({ time: 0, value: u, u, v });

  test('is blended between the two forecast times', () => {
    const field = new VectorField(grid, { a: frame(flat(10), flat(0)), b: frame(flat(20), flat(-4)), mix: 0.25 });
    const out: [number, number] = [0, 0];
    expect(field.at(33, 12, out)).toBe(true);
    expect(out[0]).toBeCloseTo(12.5);
    expect(out[1]).toBeCloseTo(-1);
  });

  test('is missing over land, and where nothing moves', () => {
    const u = flat(5);
    u[1 * 4 + 1] = NaN;
    const out: [number, number] = [0, 0];
    expect(new VectorField(grid, { a: frame(u, flat(0)), b: frame(u, flat(0)), mix: 0 }).at(-85, 0, out)).toBe(false);
    expect(new VectorField(grid, { a: frame(flat(0), flat(0)), b: frame(flat(0), flat(0)), mix: 0 }).at(10, 0, out)).toBe(false);
  });
});
