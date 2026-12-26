import { describe, expect, test } from 'vitest';
import { arrivalAt, averageSpeed, speedAhead } from '../../src/route/arrival';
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
});
