import { expect, test } from 'vitest';
import { alertsFor } from '../../src/starlink/alerts';
import type { Pass } from '../../src/starlink/passes';

const MINUTE = 60_000;
const T = Date.UTC(2026, 11, 27, 19, 42, 20);
const spot = (azimuth: number, altitude: number) => ({ ms: T, azimuth, altitude });
const pass = (change: Partial<Pass> = {}): Pass => ({
  satellites: Array.from({ length: 22 }, (_, i) => i), train: true, from: spot(290, 11), top: spot(200, 55.4), to: spot(110, 30),
  begin: T - 2 * MINUTE, until: T + 9 * MINUTE, at: T, every: 20_000, magnitude: 2.6, easy: true, ...change,
});

test('the alert for a train comes ten minutes before it, and says when and where to look', () => {
  expect(alertsFor([pass()], () => 240, null, T - 60 * MINUTE)).toEqual([
    { at: T - 10 * MINUTE, until: T + 9 * MINUTE, title: 'Starlink train at 19:42 UTC', text: '55° up, 40° off port bow, bearing 200°. From WNW to ESE.' },
  ]);
});

test('has the time of the clocks on board, and the sky direction for an owner who is not on a ship under way', () => {
  const [{ title, text }] = alertsFor([pass({ train: false, satellites: [3] })], () => null, 330, T - 60 * MINUTE);
  expect(title).toBe('Bright satellite at 19:42 UTC');
  expect(text).toBe('01:12 ship time. 55° up in the SSW, bearing 200°. From WNW to ESE.');
});

test('there is none for what needs binoculars, nor for what comes too soon or has gone', () => {
  const at = (ms: number, change: Partial<Pass> = {}) => pass({ at: ms, ...change });
  const passes = [at(T, { easy: false }), at(T + 9 * MINUTE), at(T + 11 * MINUTE), at(T + 60 * MINUTE)];
  expect(alertsFor(passes, () => null, null, T).map((a) => a.at)).toEqual([T + MINUTE, T + 50 * MINUTE]);
});
