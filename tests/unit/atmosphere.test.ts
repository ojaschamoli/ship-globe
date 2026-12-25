import { describe, expect, test } from 'vitest';
import { daylight, sunlight } from '../../src/ship3d/atmosphere';

describe('sunlight that comes through the air', () => {
  test('from overhead keeps most of its blue', () => {
    const [red, green, blue] = sunlight(90);
    expect(blue).toBeGreaterThan(0.65);
    expect(red).toBeGreaterThan(green);
    expect(green).toBeGreaterThan(blue);
    expect(red).toBeLessThan(1);
  });

  test('is red at the horizon', () => {
    const [red, , blue] = sunlight(0.3);
    expect(red).toBeGreaterThan(10 * blue);
    expect(red).toBeGreaterThan(0.02);
  });

  // From 30 metres up the horizon lies 0.18 degrees lower, and half the sun is 0.27 more.
  test('ends when the whole sun is below it', () => {
    expect(sunlight(-0.4)[0]).toBeGreaterThan(0);
    expect(sunlight(-0.46)).toEqual([0, 0, 0]);
    expect(sunlight(-40)).toEqual([0, 0, 0]);
  });

  test('fades out while the sun sets, without a jump', () => {
    const steps = Array.from({ length: 61 }, (_, i) => sunlight(1.5 - i * 0.03)[0]);
    steps.slice(1).forEach((v, i) => {
      expect(v).toBeLessThanOrEqual(steps[i]);
      expect(steps[i] - v).toBeLessThan(0.02);
    });
  });

  test('is still there for a cloud after the sun has set at sea', () => {
    expect(sunlight(-0.8, 2.5)[0]).toBeGreaterThan(0.005);
  });
});

/** Lux on level ground under a clear sky, from tables of twilight and moonlight. */
describe('how bright it is', () => {
  const DARK = { altitude: -40, lit: 0 };
  test.each([
    ['at noon in the tropics', 90, DARK, 100_000, 140_000],
    ['with the sun 30 degrees high', 30, DARK, 45_000, 75_000],
    ['at sunset', 0, DARK, 250, 900],
    ['at the end of civil twilight', -6, DARK, 2, 5],
    ['at the end of nautical twilight', -12, DARK, 0.004, 0.02],
    ['under a full Moon', -40, { altitude: 80, lit: 1 }, 0.15, 0.35],
    ['under a half Moon', -40, { altitude: 80, lit: 0.5 }, 0.01, 0.04],
    ['under stars alone', -40, DARK, 0.0005, 0.003],
  ])('%s', (_, sun, moon, least, most) => {
    const lux = daylight(sun, moon);
    expect(lux).toBeGreaterThan(least);
    expect(lux).toBeLessThan(most);
  });

  test('never jumps', () => {
    for (let a = -30; a < 90; a += 0.25) expect(daylight(a + 0.25, DARK) / daylight(a, DARK)).toBeLessThan(1.35);
  });
});
