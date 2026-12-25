import { describe, expect, test } from 'vitest';
import { heavensAt, towards } from '../../src/ship3d/heavens';

const at = (iso: string) => Date.parse(iso);
const RAD = Math.PI / 180;

/** A star as the star file has it. */
const star = (raHours: number, dec: number) => {
  const [a, d] = [raHours * 15 * RAD, dec * RAD];
  return [Math.sin(a) * Math.cos(d), Math.sin(d), Math.cos(a) * Math.cos(d)];
};
/** Where a star stands: degrees from north, and over the horizon. */
const seen = (m: number[], s: number[]) => {
  const [east, up, south] = [0, 1, 2].map((r) => m[r * 3] * s[0] + m[r * 3 + 1] * s[1] + m[r * 3 + 2] * s[2]);
  return { azimuth: (Math.atan2(east, -south) / RAD + 360) % 360, altitude: Math.asin(up) / RAD };
};

describe('sun and Moon from a place at sea', () => {
  test('the midwinter sun at noon stands low in the south of Greenwich', () => {
    const { sun } = heavensAt(at('2026-12-21T12:00:00Z'), 0, 51.48);
    expect(Math.abs(sun.azimuth - 180)).toBeLessThan(1);
    expect(Math.abs(sun.altitude - 15.1)).toBeLessThan(0.3);
  });

  test('sets in the west on the equator in March', () => {
    const { sun } = heavensAt(at('2026-03-20T18:07:00Z'), 0, 0);
    expect(Math.abs(sun.azimuth - 270)).toBeLessThan(1);
    expect(Math.abs(sun.altitude)).toBeLessThan(1);
  });

  // Total eclipse of the sun over northern Spain. From the middle of the Earth the Moon would stand a degree beside it.
  test('the Moon covers the sun in Burgos on 12 August 2026', () => {
    const { sun, moon } = heavensAt(at('2026-08-12T18:29:30Z'), -3.7, 42.34);
    const [a, b] = [towards(sun), towards(moon)];
    expect(Math.acos(a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / RAD).toBeLessThan(0.05);
    expect(moon.lit).toBeLessThan(0.02);
  });

  test('is full at the lunar eclipse of 28 August 2026', () => {
    expect(heavensAt(at('2026-08-28T04:18:00Z'), 0, 0).moon.lit).toBeGreaterThan(0.98);
  });
});

describe('the stars', () => {
  const polaris = star(2.5303, 89.264);

  test.each([0, 5, 11, 17])('the Pole Star keeps its place over the north %i hours later', (hours) => {
    const { stars } = heavensAt(at('2026-12-25T00:00:00Z') + hours * 3_600_000, -30, 45);
    const { azimuth, altitude } = seen(stars, polaris);
    expect(Math.abs(altitude - 45)).toBeLessThan(0.9);
    expect(Math.min(azimuth, 360 - azimuth)).toBeLessThan(1.3);
  });

  test('Sirius stands in the south of London at midnight on New Year', () => {
    const { stars } = heavensAt(at('2026-01-01T00:03:00Z'), 0, 51.5);
    const { azimuth, altitude } = seen(stars, star(6.7525, -16.716));
    expect(Math.abs(azimuth - 180)).toBeLessThan(1);
    expect(Math.abs(altitude - 21.8)).toBeLessThan(0.3);
  });
});

test('a direction is east, up and south', () => {
  const close = (a: number[], b: number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 6));
  close(towards({ azimuth: 90, altitude: 0 }), [1, 0, 0]);
  close(towards({ azimuth: 0, altitude: 0 }), [0, 0, -1]);
  close(towards({ azimuth: 123, altitude: 90 }), [0, 1, 0]);
});
