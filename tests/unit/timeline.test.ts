import { describe, expect, test } from 'vitest';
import { dayTicks, daylight, formatMoment, timeToX, xToTime, type Range } from '../../src/ui/timeline';

const HOUR = 3_600_000;
const START = Date.parse('2026-12-24T00:00:00Z');
const TEN_DAYS: Range = [START, START + 240 * HOUR];

describe('time slider', () => {
  test('a place on the slider and its time belong together', () => {
    for (const hours of [0, 3.5, 77.7, 239, 240]) {
      const t = START + hours * HOUR;
      expect(Math.abs(xToTime(timeToX(t, TEN_DAYS, 290), TEN_DAYS, 290) - t)).toBeLessThan(60_000);
    }
    expect(timeToX(START + 120 * HOUR, TEN_DAYS, 300)).toBeCloseTo(150);
  });

  test('a finger beyond the ends stays inside the forecast', () => {
    expect(xToTime(-40, TEN_DAYS, 290)).toBe(TEN_DAYS[0]);
    expect(xToTime(999, TEN_DAYS, 290)).toBe(TEN_DAYS[1]);
  });

  test('names every day once', () => {
    const ticks = dayTicks(TEN_DAYS);
    expect(ticks.length).toBe(10);
    expect(ticks.map((t) => t.label).slice(0, 3)).toEqual(['Thu 24', 'Fri 25', 'Sat 26']);
    expect(ticks[9].label).toBe('Sat 2');
    expect(ticks[1].ms).toBe(START + 24 * HOUR);
  });

  test('names a first day that starts in the middle', () => {
    const ticks = dayTicks([START + 9 * HOUR, START + 66 * HOUR]);
    expect(ticks.map((t) => t.label)).toEqual(['Thu 24', 'Fri 25', 'Sat 26']);
    expect(ticks[0].ms).toBe(START + 9 * HOUR);
  });

  test('leaves out the name of a day with no room for it, but not its mark', () => {
    const ticks = dayTicks([START + 18 * HOUR, START + 54 * HOUR]);
    expect(ticks.map((t) => t.label)).toEqual(['', 'Fri 25', '']);
    expect(ticks.map((t) => (t.ms - START) / HOUR)).toEqual([18, 24, 48]);
  });

  test('finds the hours of daylight', () => {
    const upFrom8To16 = (ms: number) => ((ms - START) / HOUR) % 24 >= 8 && ((ms - START) / HOUR) % 24 < 16;
    const days = daylight([START, START + 48 * HOUR], upFrom8To16);
    expect(days.map(([a, b]) => [Math.round((a - START) / HOUR), Math.round((b - START) / HOUR)])).toEqual([[8, 16], [32, 40]]);
  });

  test('daylight may already have begun, and may never end', () => {
    expect(daylight(TEN_DAYS, () => true)).toEqual([TEN_DAYS]);
    expect(daylight(TEN_DAYS, () => false)).toEqual([]);
  });

  test('writes a moment to the nearest ten minutes', () => {
    expect(formatMoment(START + 14 * HOUR + 4 * 60_000)).toBe('Thu 24 Dec, 14:00');
    expect(formatMoment(START + 24 * HOUR - 60_000)).toBe('Fri 25 Dec, 00:00');
    expect(formatMoment(START + 240 * HOUR)).toBe('Sun 3 Jan, 00:00');
  });
});
