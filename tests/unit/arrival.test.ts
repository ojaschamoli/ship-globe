import { describe, expect, test } from 'vitest';
import { arrivalAt, averageSpeed, hasArrived, likelyArrival, speedAhead } from '../../src/route/arrival';
import { sail } from '../../src/ship/rhumb';
import type { Point } from '../../src/ship/track';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const NOW = Date.parse('2026-12-24T12:00:00Z');

/** A track with a position every five minutes, up to now: hours at a speed, one stretch after the other. */
function track(...stretches: [hours: number, kn: number][]): Point[] {
  const whole = stretches.reduce((sum, [hours]) => sum + hours, 0);
  let [time, place] = [NOW - whole * HOUR, { lon: 178, lat: 40 }];
  const points: Point[] = [{ time, ...place, speedKn: null, course: null }];
  for (const [hours, kn] of stretches)
    for (let i = 0; i < hours * 12; i++) {
      [time, place] = [time + 5 * MINUTE, sail(place, 75, kn / 12)];
      points.push({ time, lon: ((place.lon + 540) % 360) - 180, lat: place.lat, speedKn: kn, course: 75 });
    }
  return points;
}

describe('the average speed', () => {
  test('counts the last 24 hours', () => {
    expect(averageSpeed(track([30, 6], [12, 10], [12, 14]), NOW)).toBeCloseTo(12, 1);
  });

  test('counts since the ship last lay still', () => {
    expect(averageSpeed(track([10, 14], [3, 0], [4, 11]), NOW)).toBeCloseTo(11, 1);
    // Swinging at anchor is lying still.
    expect(averageSpeed(track([10, 14], [3, 0.4], [4, 11]), NOW)).toBeCloseTo(11, 1);
  });

  test('needs an hour of track', () => {
    expect(averageSpeed(track([5, 0], [0.5, 11]), NOW)).toBeNull();
    expect(averageSpeed(track([5, 0], [1, 11]), NOW)).toBeCloseTo(11, 1);
    expect(averageSpeed([], NOW)).toBeNull();
    // An old track says nothing about today.
    expect(averageSpeed(track([20, 12]), NOW + 48 * HOUR)).toBeNull();
  });

  test('has none for a ship that lies still now', () => {
    expect(averageSpeed(track([20, 12], [1, 0]), NOW)).toBeNull();
  });

  test('goes on over hours without GPS', () => {
    const with10Hours = track([20, 12]).filter(({ time }) => time < NOW - 14 * HOUR || time > NOW - 4 * HOUR);
    expect(averageSpeed(with10Hours, NOW)).toBeCloseTo(12, 1);
  });
});

describe('the end of the route', () => {
  /** Its last positions are at 15 miles from there. */
  const last = track([10, 12], [3, 0.1]).at(-1)!;
  const port = (miles: number, country = 'Japan') => ({ ...sail(last, 0, miles), name: 'Somewhere', country });
  const LONG_AGO = NOW - 1000 * HOUR;
  const arrived = (points: Point[], goal: ReturnType<typeof port>, { since = LONG_AGO, now = NOW } = {}) => hasArrived(points, goal, since, now);

  test('comes when the ship has rested for two hours near its port', () => {
    expect(arrived(track([10, 12], [2.1, 0.1]), port(15))).toBe(true);
    expect(arrived(track([10, 12], [1.5, 0.1]), port(15)), 'waiting for the pilot').toBe(false);
    expect(arrived(track([10, 12]), port(1)), 'sailing past').toBe(false);
  });

  test('not at an anchorage far away from it', () => {
    expect(arrived(track([10, 12], [70, 0.1]), port(45))).toBe(false);
  });

  test('has come when the ship was there while nobody looked, and has sailed again', () => {
    expect(arrived(track([10, 12], [30, 0.1], [20, 12]), port(15))).toBe(true);
    expect(arrived(track([10, 12], [1.5, 0.1], [20, 12]), port(15))).toBe(false);
  });

  test('does not come in the place where the port was chosen', () => {
    // At anchor off the port, where the owner says that the ship goes in. Then the tide turns the ship around its anchor.
    const anchored = track([10, 12], [24, 0]).map((p) => (p.time > NOW - 4 * HOUR ? { ...p, ...sail(p, 200, 0.7) } : p));
    const since = NOW - 5 * HOUR;
    expect(arrived(anchored, port(15), { since })).toBe(false);
    expect(arrived(anchored, port(15), { since, now: NOW + 9 * HOUR })).toBe(false);
    expect(arrived(track([10, 12], [24, 0], [2, 8], [2.1, 0]), port(15), { since })).toBe(true);
  });

  test('comes also while nobody watches a ship that lies still', () => {
    // The owner went ashore, or below deck, half an hour after the ship had stopped.
    const moored = track([10, 12], [0.5, 0]);
    expect(arrived(moored, port(15), { now: NOW + HOUR })).toBe(false);
    expect(arrived(moored, port(15), { now: NOW + 2 * HOUR })).toBe(true);
    // A ship that was sailing when it was last seen has not stopped there.
    expect(arrived(track([10, 12]), port(15), { now: NOW + 5 * HOUR })).toBe(false);
  });

  test('comes for a place on the sea when the ship passes close by', () => {
    expect(arrived(track([10, 12]), port(3, ''))).toBe(true);
    expect(arrived(track([10, 12]), port(8, ''))).toBe(false);
    expect(arrived([], port(0, ''))).toBe(false);
    // Six hours ago, when nobody looked at the app, or before the owner chose it.
    expect(arrived(track([10, 12], [6, 12]), port(3, ''))).toBe(true);
    expect(arrived(track([10, 12], [6, 12]), port(3, ''), { since: NOW - 5 * HOUR })).toBe(false);
  });
});

describe('the speed to count with', () => {
  test('is the one that was set, then the average, then the present one', () => {
    expect(speedAhead(13.5, 12, 9)).toEqual({ kn: 13.5, from: 'set' });
    expect(speedAhead(null, 12, 9)).toEqual({ kn: 12, from: 'average' });
    expect(speedAhead(null, null, 9)).toEqual({ kn: 9, from: 'now' });
  });
});

describe('the arrival', () => {
  test('is as far away as the miles take', () => {
    expect(arrivalAt(120, 12, NOW)).toBe(NOW + 10 * HOUR);
    expect(arrivalAt(0, 12, NOW)).toBe(NOW);
  });

  test('has no time while the ship lies still', () => {
    expect(arrivalAt(120, 0, NOW)).toBeNull();
    expect(arrivalAt(120, 0.4, NOW)).toBeNull();
  });

  test('has minutes in its last two days only', () => {
    expect(likelyArrival(NOW + 47.7 * HOUR, NOW)).toBe(NOW + 47.7 * HOUR);
    expect(likelyArrival(NOW + 90.7 * HOUR, NOW) % HOUR).toBe(0);
    expect(Math.abs(likelyArrival(NOW + 90.7 * HOUR, NOW) - NOW - 90.7 * HOUR)).toBeLessThanOrEqual(HOUR / 2);
  });
});
