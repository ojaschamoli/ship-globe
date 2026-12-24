import { describe, expect, test } from 'vitest';
import { thin, TrackLine, type Point } from '../../src/ship/track';

const HOUR = 3_600_000;
const START = Date.parse('2026-12-20T00:00:00Z');
const point = (hours: number, lon: number, lat: number, more: Partial<Point> = {}): Point => ({ time: START + hours * HOUR, lon, lat, speedKn: 12, course: 90, ...more });
/** Sailing east on the equator at 12 knots, one position every five minutes. */
const east = (hours: number, from = 0): Point[] => Array.from({ length: hours * 12 + 1 }, (_, i) => point(i / 12, from + (i / 12) * 0.2, 0));

describe('thinning a track', () => {
  test('a straight leg needs only its ends', () => {
    expect(thin(east(10), 0.002).map((p) => p.time)).toEqual([START, START + 10 * HOUR]);
  });

  test('keeps every point that lies further off the line than allowed', () => {
    const track = [point(0, 0, 0), point(1, 1, 0.001), point(2, 2, 0.5), point(3, 3, 0.001), point(4, 4, 0)];
    const kept = thin(track, 0.01);
    expect(kept.map((p) => p.lon)).toEqual([0, 1, 2, 3, 4]);
    expect(thin(track, 1).map((p) => p.lon)).toEqual([0, 4]);
  });

  test('a year of positions does not stop the page', () => {
    const year = Array.from({ length: 100_000 }, (_, i) => point(i / 12, (i / 100) % 170, Math.sin(i / 500) * 40));
    const before = performance.now();
    thin(year, 0.002);
    expect(performance.now() - before).toBeLessThan(1500);
  });
});

describe('the line behind the ship', () => {
  test('counts its miles back from the last position', () => {
    const [piece] = new TrackLine(east(10)).pieces;
    expect(piece.known).toBe(true);
    expect(piece.points.at(-1)).toEqual([2, 0, 0]);
    expect(piece.points[0][2]).toBeCloseTo(-120, 1);
  });

  test('is divided often enough to follow the planet', () => {
    const [{ points }] = new TrackLine(east(200)).pieces;
    expect(points[0][0]).toBe(0);
    for (let i = 1; i < points.length; i++) expect(points[i][0] - points[i - 1][0]).toBeLessThanOrEqual(1.01);
  });

  test('a gap of more than six hours is shown as a gap', () => {
    const track = [...east(2), ...east(2).map((p) => ({ ...p, time: p.time + 12 * HOUR, lon: p.lon + 3 }))];
    expect(new TrackLine(track).pieces.map((p) => p.known)).toEqual([true, false, true]);
    const short = [...east(2), ...east(2).map((p) => ({ ...p, time: p.time + 7 * HOUR, lon: p.lon + 3 }))];
    expect(new TrackLine(short).pieces.map((p) => p.known)).toEqual([true]);
  });

  test('crosses 180 degrees the short way', () => {
    const [{ points }] = new TrackLine([point(0, 179, 0), point(5, -179, 0)]).pieces;
    expect(points[0][0]).toBe(-181);
    expect(points.at(-1)).toEqual([-179, 0, 0]);
    expect(points[0][2]).toBeCloseTo(-120, 1);
  });

  test('is empty without positions, and a single one makes no line', () => {
    expect(new TrackLine([]).pieces).toEqual([]);
    expect(new TrackLine([point(0, 1, 1)]).pieces).toEqual([]);
  });
});

describe('where the ship was', () => {
  test('between two positions', () => {
    const line = new TrackLine([point(0, 0, 0), point(1, 0.2, 0, { course: 45, speedKn: 11 })]);
    const at = line.at(START + HOUR / 2)!;
    expect(at.lon).toBeCloseTo(0.1);
    expect(at.miles).toBeCloseTo(-6);
    expect(at.sure).toBe('recorded');
    expect(at.course).toBe(90);
    expect(at.speedKn).toBe(12);
  });

  test('works out what a typed position leaves open, and keeps the bow where it was at the berth', () => {
    const line = new TrackLine([point(0, 0, 0, { course: 200 }), point(1, 0.1, 0, { speedKn: null, course: null }), point(2, 0.3, 0, { speedKn: 0, course: null }), point(3, 0.3, 0)]);
    expect(line.at(START + 1.5 * HOUR)).toMatchObject({ course: 200, speedKn: expect.closeTo(12) });
    expect(line.at(START + 2.5 * HOUR)).toMatchObject({ course: 200, speedKn: 0 });
  });

  test('inside a gap it is an estimate, and before the first position nobody knows', () => {
    const line = new TrackLine([point(0, 0, 0), point(10, 2, 0)]);
    expect(line.at(START + 5 * HOUR)).toMatchObject({ sure: 'estimated' });
    expect(line.at(START - 1)).toBeNull();
    expect(line.at(START + 11 * HOUR)).toBeNull();
  });
});
