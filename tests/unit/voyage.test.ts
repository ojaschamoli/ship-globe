import { describe, expect, test } from 'vitest';
import { Voyage, formatPosition } from '../../src/ship/voyage';

const HOUR = 3_600_000;
const LEFT = Date.parse('2026-12-20T00:00:00Z');
const trip = (line: [number, number][], speedKn = 12.5) =>
  new Voyage({ from: 'A', to: 'B', departed: new Date(LEFT).toISOString(), speedKn, line });

/** Sea miles between two places on a sphere. */
function miles(a: { lon: number; lat: number }, b: { lon: number; lat: number }): number {
  const r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return (2 * Math.asin(Math.sqrt(h)) / r) * 60;
}

describe('the sample voyage', () => {
  const west = trip([[-10, 0], [-40, 0]]);

  test('starts at the first port at departure', () => {
    const s = west.at(LEFT);
    expect([s.lon, s.lat, s.done]).toEqual([-10, 0, 0]);
    expect(west.at(LEFT - 5 * HOUR).lon).toBe(-10);
  });

  test('covers 300 miles in a day at 12.5 knots', () => {
    expect(Math.abs(miles(west.at(LEFT), west.at(LEFT + 24 * HOUR)) - 300)).toBeLessThan(1);
  });

  test('knows its course', () => {
    expect(west.at(LEFT + HOUR).course).toBeCloseTo(270, 1);
    expect(trip([[0, 0], [0, 30]]).at(LEFT + HOUR).course).toBeCloseTo(0, 1);
  });

  test('stops at the last port', () => {
    const s = west.at(LEFT + 1000 * HOUR);
    expect(s.lon).toBeCloseTo(-40, 6);
    expect(s.done).toBe(1);
    expect(s.speedKn).toBe(0);
    expect(west.eta).toBeCloseTo(LEFT + (1800 / 12.5) * HOUR, -5);
    expect(west.distanceNm).toBeCloseTo(1800, -1);
  });

  test('splits the line into the way done and the way ahead, joined at the ship', () => {
    const now = LEFT + 50 * HOUR;
    const here = west.at(now);
    const behind = west.track(now);
    const ahead = west.route(now);
    expect(behind[0]).toEqual([-10, 0]);
    expect(behind.at(-1)).toEqual([here.lon, here.lat]);
    expect(ahead[0]).toEqual([here.lon, here.lat]);
    expect(ahead.at(-1)![0]).toBeCloseTo(-40, 6);
  });

  test('crosses 180 degrees without a jump', () => {
    const pacific = trip([[170, 40], [-170, 42], [-150, 40]]);
    const line = [...pacific.track(LEFT + 60 * HOUR), ...pacific.route(LEFT + 60 * HOUR).slice(1)];
    line.slice(1).forEach(([lon, lat], i) => {
      expect(Math.abs(lon - line[i][0])).toBeLessThan(1.01);
      expect(Math.abs(lat - line[i][1])).toBeLessThan(1.01);
    });
  });

  test('turns smoothly at a corner instead of snapping round', () => {
    const bend = trip([[0, 0], [5, 0], [5, 5]]);
    const corner = LEFT + (300 / 12.5) * HOUR;
    const turn = Math.abs(bend.at(corner + 0.1 * HOUR).course - bend.at(corner - 0.1 * HOUR).course);
    expect(turn).toBeLessThan(20);
  });
});

describe('writing a position', () => {
  test('uses degrees and decimal minutes', () => {
    expect(formatPosition(18.7017, 65.1733)).toEqual(["18°42.1'N", "065°10.4'E"]);
    expect(formatPosition(-0.5, -65.1733)).toEqual(["00°30.0'S", "065°10.4'W"]);
  });

  test('never writes 60 minutes', () => {
    expect(formatPosition(9.99999, 0)).toEqual(["10°00.0'N", "000°00.0'E"]);
  });

  test('brings longitudes past 180 back', () => {
    expect(formatPosition(0, 190)[1]).toBe("170°00.0'W");
  });
});

test('the path carries its sea miles, for drawing the route', () => {
  const v = trip([[-10, 0], [-40, 0]]);
  const { path } = v;
  expect(path[0]).toEqual([-10, 0, 0]);
  expect(path[path.length - 1][2]).toBeCloseTo(v.distanceNm);
  path.slice(1).forEach((p, i) => expect(p[2]).toBeGreaterThan(path[i][2]));
  expect(v.sailed(LEFT + 10 * HOUR)).toBeCloseTo(125);
});
