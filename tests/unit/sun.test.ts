import { describe, expect, test } from 'vitest';
import { morningSky, skyRotation, sunDirection, type Vec3 } from '../../src/astro/sun';

const DEG = 180 / Math.PI;
/** Planet axes: x through 90 E, y through the north pole, z through 0 E. */
const latOf = ([, y]: Vec3) => Math.asin(y) * DEG;
const lonOf = ([x, , z]: Vec3) => Math.atan2(x, z) * DEG;
const at = (iso: string) => Date.parse(iso);

describe('where the sun is overhead', () => {
  test('is over the Tropic of Capricorn at the December solstice', () => {
    expect(latOf(sunDirection(at('2026-12-21T20:50:00Z')))).toBeCloseTo(-23.44, 1);
  });

  test('is over the Tropic of Cancer at the June solstice', () => {
    expect(latOf(sunDirection(at('2026-06-21T08:24:00Z')))).toBeCloseTo(23.44, 1);
  });

  test('is over 0 degrees at noon UTC when the clock and the sun agree', () => {
    expect(Math.abs(lonOf(sunDirection(at('2026-04-15T12:00:00Z'))))).toBeLessThan(0.2);
  });

  test('moves west 15 degrees an hour', () => {
    expect(lonOf(sunDirection(at('2026-04-15T18:00:00Z')))).toBeCloseTo(-90, 0);
    expect(lonOf(sunDirection(at('2026-04-15T06:00:00Z')))).toBeCloseTo(90, 0);
  });

  test('is a direction of length one', () => {
    expect(Math.hypot(...sunDirection(at('2026-12-24T03:11:00Z')))).toBeCloseTo(1, 6);
  });
});

describe('how far the sky has turned', () => {
  // Greenwich sidereal time at 2026-01-01T00:00Z is 6 h 42 m, about 100.6 degrees.
  test('matches sidereal time', () => {
    expect(skyRotation(at('2026-01-01T00:00:00Z')) * DEG).toBeCloseTo(100.6, 0);
  });

  test('is back where it was after 23 hours 56 minutes 4 seconds', () => {
    const start = at('2026-12-24T00:00:00Z');
    const turned = (skyRotation(start + 86_164_091) - skyRotation(start)) * DEG;
    expect(Math.abs(((turned + 540) % 360) - 180)).toBeLessThan(0.01);
  });
});

describe('the sky of a morning', () => {
  const ms = at('2026-12-24T03:11:00Z');
  /** Degrees from one longitude to another, the short way. */
  const apart = (a: number, b: number) => ((((b - a + 180) % 360) + 360) % 360) - 180;

  test('has the sun in the east at every place, as high over the equator as on that day', () => {
    for (const lon of [-95, 0, 4, 179, -179]) {
      const { sun } = morningSky(ms, lon);
      expect(apart(lon, lonOf(sun))).toBeCloseTo(30, 6);
      expect(latOf(sun)).toBeCloseTo(latOf(sunDirection(ms)), 6);
      expect(Math.hypot(...sun)).toBeCloseTo(1, 6);
    }
  });

  test('has the stars where they belong beside the sun', () => {
    // A star over a longitude on the turning Earth is at that longitude plus the turn of the sky.
    const beside = (sun: Vec3, turn: number) => apart(0, lonOf(sun) + turn * DEG);
    for (const lon of [-95, 4, 179]) {
      const { sun, turn } = morningSky(ms, lon);
      expect(beside(sun, turn)).toBeCloseTo(beside(sunDirection(ms), skyRotation(ms)), 6);
    }
  });

  test('hardly moves from day to day', () => {
    const [one, next] = [morningSky(ms, 10), morningSky(ms + 86_400_000, 10)];
    expect(Math.abs(apart(one.turn * DEG, next.turn * DEG))).toBeLessThan(1.2);
    expect(Math.abs(latOf(one.sun) - latOf(next.sun))).toBeLessThan(0.5);
  });
});
