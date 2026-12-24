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
    const field = new VectorField(grid, { a: frame(flat(10), flat(0)), b: frame(flat(20), flat(-4)), mix: 0.25, exact: true });
    const out: [number, number] = [0, 0];
    expect(field.at(33, 12, out)).toBe(true);
    expect(out[0]).toBeCloseTo(12.5);
    expect(out[1]).toBeCloseTo(-1);
  });

  test('is missing over land, and where nothing moves', () => {
    const u = flat(5);
    u[1 * 4 + 1] = NaN;
    const out: [number, number] = [0, 0];
    expect(new VectorField(grid, { a: frame(u, flat(0)), b: frame(u, flat(0)), mix: 0, exact: true }).at(-85, 0, out)).toBe(false);
    expect(new VectorField(grid, { a: frame(flat(0), flat(0)), b: frame(flat(0), flat(0)), mix: 0, exact: true }).at(10, 0, out)).toBe(false);
  });
});
