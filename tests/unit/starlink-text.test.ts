import { describe, expect, test } from 'vitest';
import type { Pass } from '../../src/starlink/passes';
import { aboveText, cloudText, emptyText, passFacts, passTime, passTitle, wayText, whereText } from '../../src/ui/starlink-text';

const MINUTE = 60_000;
const T = Date.UTC(2026, 11, 27, 19, 42, 20);
const spot = (azimuth: number, altitude: number, after = 0) => ({ ms: T + after * MINUTE, azimuth, altitude });
const pass = (change: Partial<Pass> = {}): Pass => ({
  satellites: [4], train: false, from: spot(290, 11, -2), top: spot(200, 55.4), to: spot(110, 30, 2),
  begin: T - 2 * MINUTE, until: T + 2 * MINUTE, at: T, every: 0, magnitude: 5.4, easy: false, ...change,
});

describe('the words for a pass', () => {
  test('say what comes', () => {
    expect(passTitle(pass())).toBe('One satellite');
    expect(passTitle(pass({ satellites: [1, 2, 3] }))).toBe('3 in a row');
    expect(passTitle(pass({ satellites: Array.from({ length: 23 }, (_, i) => i), train: true }))).toBe('Train of 23');
  });

  test('say when, in UTC, in ship time and in how long', () => {
    expect(passTime(T, T - 190 * MINUTE, null)).toEqual({ time: '19:42', more: 'in 3 h 10 min' });
    expect(passTime(T, T - 190 * MINUTE, 180)).toEqual({ time: '19:42', more: 'in 3 h 10 min, 22:42 ship time' });
    expect(passTime(T, T - 25.4 * MINUTE, 330)).toEqual({ time: '19:42', more: 'in 25 min, 01:12 ship time' });
    expect(passTime(T, T + MINUTE, null)).toEqual({ time: '19:42', more: 'now' });
    // More than a day ahead, the day has to be named.
    expect(passTime(T, T - 30 * 60 * MINUTE, null)).toEqual({ time: '19:42', more: 'Sun 27 Dec' });
  });

  test('say where to look, from the bow if the course is known', () => {
    expect(whereText(spot(200, 55.4), 240)).toBe('55° up, 40° off port bow, bearing 200°');
    expect(whereText(spot(200, 55.4), null)).toBe('55° up in the SSW, bearing 200°');
    expect(whereText(spot(5, 24.6), 5)).toBe('25° up, dead ahead, bearing 005°');
    expect(whereText(spot(359.8, 24.6), null)).toBe('25° up in the N, bearing 000°');
    expect(whereText(spot(200, 84), 240)).toBe('Right overhead');
  });

  test('say which way it goes, and how close they follow', () => {
    expect(wayText(pass())).toBe('From WNW to ESE');
    expect(passFacts(pass(), 10)).toBe('From WNW to ESE. Clear sky.');
    expect(passFacts(pass({ satellites: [1, 2], every: 62_000 }), null)).toBe('From WNW to ESE, about 1 min apart. No cloud forecast.');
    expect(passFacts(pass({ satellites: [1, 2], every: 21_000 }), 100)).toBe('From WNW to ESE, about 20 s apart. Overcast.');
    expect(passFacts(pass({ satellites: [1, 2], every: 3_000 }), undefined)).toBe('From WNW to ESE, close together.');
    // A long train goes on for a while after the time on the list.
    expect(passFacts(pass({ satellites: [1, 2], every: 62_000, until: T + 24 * MINUTE }), 0)).toBe('From WNW to ESE, about 1 min apart, until 20:06. Clear sky.');
  });

  test('say what the forecast makes of the sky', () => {
    expect([0, 20, 55, 80, 97].map(cloudText)).toEqual(['Clear sky', 'A few clouds', 'Half cloudy', 'Mostly cloudy', 'Overcast']);
  });
});

describe('the words around the list', () => {
  test('count what is above the horizon', () => {
    expect(aboveText(412)).toBe('412 above your horizon now');
    expect(aboveText(null)).toBe('');
  });

  test('explain an empty list, and give the next chance', () => {
    expect(emptyText({ dark: true, next: null })).toBe('None can be seen in the next 5 days: they are all in the shadow of the Earth when the sky is dark here.');
    expect(emptyText({ dark: false, next: null })).toBe('None can be seen in the next 5 days: the sky does not get dark enough here.');
    expect(emptyText({ dark: false, next: T })).toBe('None in the next 24 hours: the sky does not get dark enough. The next chance is on Sun 27 Dec, 19:42 UTC.');
    expect(emptyText({ dark: true, next: T })).toBe('None in the next 24 hours. The next chance is on Sun 27 Dec, 19:42 UTC.');
  });
});
