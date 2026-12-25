import { describe, expect, it } from 'vitest';
import { hullOf } from '../../src/ship3d/hull';
import { HULL_PAINTS } from '../../src/ship3d/look';
import { buildTanker, KIND, type Lamp } from '../../src/ship3d/tanker';

const deg = (v: number): number => Math.round(v * 10) / 10;

describe.each([[183, 32], [100, 16], [333, 60], [144, 24], [250, 44]])('a tanker of %i x %i m', (length, beam) => {
  const hull = hullOf({ length, beam });
  const ship = buildTanker(hull, 'navy');
  const count = ship.points.length / 3;
  const points = Array.from({ length: count }, (_, i) => ship.points.subarray(i * 3, i * 3 + 3));

  it('is light enough for a phone', () => {
    expect(ship.index.length / 3 + ship.wires.index.length / 3).toBeLessThan(70_000);
  });

  it('has no broken points, and all that belongs to a point', () => {
    expect(ship.points.every(Number.isFinite)).toBe(true);
    expect(ship.wires.points.every(Number.isFinite)).toBe(true);
    expect(ship.normals).toHaveLength(count * 4);
    expect(ship.colours).toHaveLength(count * 4);
    expect(ship.kinds).toHaveLength(count * 4);
    expect(Math.max(...ship.index.filter((_, i) => i % 7 === 0))).toBeLessThan(count);
    for (let i = 0; i < count; i++) {
      const [x, y, z] = ship.normals.subarray(i * 4, i * 4 + 3);
      expect(Math.hypot(x, y, z) / 127).toBeCloseTo(1, 1);
    }
  });

  it('keeps every part inside its length and beam, and above its keel', () => {
    for (const [x, y, z] of points) {
      expect(Math.abs(x)).toBeLessThanOrEqual(beam / 2 + 0.05);
      expect(Math.abs(z)).toBeLessThanOrEqual(length / 2 + 0.05);
      expect(y).toBeGreaterThanOrEqual(-0.01);
    }
  });

  it('looks the same from both sides along the hull', () => {
    const shell = points.filter((_, i) => ship.kinds[i * 4] === KIND.hull);
    const key = (x: number, y: number, z: number): string => [Math.abs(x), y, z].map((v) => v.toFixed(2)).join();
    const starboard = new Set(shell.filter(([x]) => x > 0.01).map(([x, y, z]) => key(x, y, z)));
    const port = new Set(shell.filter(([x]) => x < -0.01).map(([x, y, z]) => key(x, y, z)));
    expect(starboard.size).toBeGreaterThan(500);
    expect([...port].filter((k) => !starboard.has(k))).toEqual([]);
  });

  it('turns the outside of its hull outwards', () => {
    for (let i = 0; i < count; i++) {
      if (ship.kinds[i * 4] !== KIND.hull || Math.abs(points[i][0]) < 1) continue;
      const nx = ship.normals[i * 4];
      if (Math.abs(nx) > 20) expect(Math.sign(nx)).toBe(Math.sign(points[i][0]));
    }
  });

  it('sees the sea from the bridge over its own bow', () => {
    // SOLAS V/22: not more than two ship lengths, or 500 m, are hidden, here in ballast.
    const eye = ship.eye;
    const bow = hull.top;
    const water = hull.draught.ballast;
    const ahead = -length / 2;
    const hidden = ((bow - water) * (eye[2] - ahead)) / (eye[1] - bow);
    expect(eye[1]).toBeGreaterThan(bow);
    expect(hidden).toBeLessThan(Math.min(2 * length, 500));
  });

  it('carries the lights that the collision rules ask for', () => {
    const { lamps } = ship;
    const is = (r: number, g: number, b: number) => ({ color }: Lamp) => color.every((v, i) => Math.abs(v - [r, g, b][i]) < 0.35);
    const arc = ({ from, to }: Lamp): number => deg(to - from);
    expect(lamps).toHaveLength(5);

    const [fore, after] = lamps.filter((l) => arc(l) === 225).sort((a, b) => a.at[2] - b.at[2]);
    for (const mast of [fore, after]) {
      expect(is(1, 1, 1)(mast)).toBe(true);
      expect([mast.from, mast.to]).toEqual([-112.5, 112.5]);
      expect(mast.at[0]).toBeCloseTo(0, 1);
    }
    // The after one higher, and at least half a length further aft, or 100 m.
    expect(after.at[1] - fore.at[1]).toBeGreaterThan(4.5);
    expect(after.at[2] - fore.at[2]).toBeGreaterThan(Math.min(length / 2, 100));

    const red = lamps.find(is(1, 0, 0))!, green = lamps.find(is(0, 1, 0.3))!;
    expect([red.from, red.to]).toEqual([-112.5, 0]);
    expect([green.from, green.to]).toEqual([0, 112.5]);
    expect(red.at[0]).toBeLessThan(-0.4 * beam);
    expect(green.at[0]).toBeGreaterThan(0.4 * beam);
    expect(red.at[1]).toBeCloseTo(green.at[1], 3);
    // Not higher above the hull than three quarters of the forward masthead light.
    expect(red.at[1] - hull.depth).toBeLessThan(0.75 * (after.at[1] - hull.depth));

    const stern = lamps.find((l) => arc(l) === 135)!;
    expect([stern.from, stern.to]).toEqual([112.5, 247.5]);
    expect(is(1, 1, 1)(stern)).toBe(true);
    expect(stern.at[2]).toBeGreaterThan(0.48 * length);
  });

  it('has windows, some of them lit at night, but none ahead of the bridge that would blind the lookout', () => {
    const glass = Array.from({ length: count }, (_, i) => i).filter((i) => ship.kinds[i * 4] === KIND.glass);
    const lit = glass.filter((i) => ship.kinds[i * 4 + 1] > 0);
    expect(glass.length / 4).toBeGreaterThan(40);
    expect(lit.length / 4).toBeGreaterThan(8);
    expect(lit.length).toBeLessThan(0.6 * glass.length);
    for (const i of lit) expect(ship.normals[i * 4 + 2]).toBeGreaterThan(-60);
  });
});

it('paints the hull in the chosen colour, and leaves the rest', () => {
  const hull = hullOf({ length: 183, beam: 32 });
  const [navy, red] = [buildTanker(hull, 'navy'), buildTanker(hull, 'red')];
  expect(Object.keys(HULL_PAINTS)).toEqual(['navy', 'black', 'red', 'green', 'grey', 'blue']);
  const shades = (ship: typeof navy, kind: number): Set<string> => new Set(Array.from({ length: ship.kinds.length / 4 }, (_, i) => i).filter((i) => ship.kinds[i * 4] === kind).map((i) => ship.colours.subarray(i * 4, i * 4 + 3).join()));
  expect(shades(navy, KIND.hull).size).toBe(1);
  expect(shades(navy, KIND.hull)).not.toEqual(shades(red, KIND.hull));
  expect(navy.points).toEqual(red.points);
});
