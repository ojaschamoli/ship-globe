import { describe, expect, test } from 'vitest';
import { isKnown, seaAhead, shipAt, typedFix, wayAhead, type ShipNow } from '../../src/ship/estimate';
import type { Fix, Status } from '../../src/native/position';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const NOON = Date.parse('2026-12-24T12:00:00Z');

const fix = (more: Partial<Fix> = {}): Fix => ({ time: NOON, lat: 0, lon: 0, accuracy: 10, speedKn: 12, course: 90, source: 'gps', ...more });
const status = (ship: Fix | null, heading: number | null = null): Status => ({ mode: 'aboard', since: 0, ship, me: null, open: null, heading, saved: null, recording: false, clockOffset: 0, gps: 'ok', satellites: { seen: 14, used: 9, firstFixMs: null } });
/** The ship as shown at a moment, some time after its last position. */
const after = (ms: number, more: Partial<Fix> = {}, heading: number | null = null): ShipNow => shipAt(status(fix(more), heading), NOON + ms, NOON + ms)!;

describe('the ship while its owner is away', () => {
  /** The owner left thirty hours ago, from a ship that still moved a little. */
  const waiting = (change: Partial<Status>): ShipNow => shipAt({ ...status(fix({ speedKn: 3, course: 90 }), 75), ...change }, NOON + 30 * HOUR, NOON + 30 * HOUR)!;

  test('lies where they left it, and nothing about it grows doubtful', () => {
    expect(waiting({ mode: 'ashore' })).toEqual({ lon: 0, lat: 0, speedKn: 0, course: 75, sure: 'lying', since: NOON, radiusNm: 10 / 1852, miles: 0 });
  });

  test('does so too while they are only a walk away', () => {
    expect(waiting({ me: fix({ lat: 0.005 }) })).toMatchObject({ lon: 0, speedKn: 0, sure: 'lying' });
  });

  test('is drawn as a ship, not as a guess', () => {
    expect(isKnown(waiting({ mode: 'ashore' }))).toBe(true);
    expect(isKnown(waiting({}))).toBe(false);
  });
});

describe('where the ship is now', () => {
  test('is unknown before the first position', () => {
    expect(shipAt(status(null), NOON, NOON)).toBeNull();
  });

  test('is by GPS for two minutes after a position, then estimated', () => {
    expect(after(90_000).sure).toBe('gps');
    expect(after(2 * MINUTE).sure).toBe('estimated');
    expect(after(2 * MINUTE).since).toBe(NOON);
  });

  test('moves on at the last course and speed', () => {
    const { lon, lat, sure } = after(6 * HOUR);
    expect(lon).toBeCloseTo(1.2, 4);
    expect(lat).toBeCloseTo(0, 6);
    expect(sure).toBe('estimated');
  });

  test('keeps a steady course, as a ship does, also far north', () => {
    const { lon, lat } = after(10 * HOUR, { lat: 60, lon: 10, course: 45 });
    expect((lat - 60) * 60).toBeCloseTo(120 * Math.SQRT1_2, 1);
    // One minute of longitude is a little more than half as long up there.
    expect(((lon - 10) * 60 * Math.cos(((60 + lat) / 2) * (Math.PI / 180))) / (120 * Math.SQRT1_2)).toBeCloseTo(1, 3);
  });

  test('moves smoothly with a fresh position too', () => {
    expect(after(MINUTE).lon).toBeCloseTo(0.2 / 60, 5);
  });

  test('stops after 24 hours and says that the place is old', () => {
    const [day, later] = [after(24 * HOUR), after(30 * HOUR)];
    expect(day.sure).toBe('estimated');
    expect(later.sure).toBe('last-known');
    expect(later.lon).toBeCloseTo(day.lon, 6);
    expect(later.radiusNm, 'the ship may have sailed on').toBeGreaterThan(day.radiusNm + 6 * 12 - 1);
  });

  test('a ship that lies still stays where it is', () => {
    const { lon, lat, speedKn } = after(9 * HOUR, { lon: 5, lat: 5, speedKn: 0, course: null });
    expect([lon, lat, speedKn]).toEqual([5, 5, 0]);
  });

  test('a place without a speed stays too', () => {
    expect(after(5 * HOUR, { speedKn: null, course: null }).lon).toBe(0);
  });

  test('keeps the bow where it last pointed when it lies still', () => {
    expect(after(0, { speedKn: 0, course: null }, 284).course).toBe(284);
    expect(after(0, { speedKn: 0, course: null }).course).toBeNull();
    expect(after(0, {}, 284).course).toBe(90);
  });

  test('crosses 180° without a jump', () => {
    const { lon } = after(HOUR, { lon: 179.9 });
    expect(lon).toBeCloseTo(180.1, 6);
  });

  test('stays on the planet at the poles', () => {
    expect(after(24 * HOUR, { lat: 89, course: 0, speedKn: 20 }).lat).toBeLessThanOrEqual(90);
  });
});

describe('how sure the place is', () => {
  test('the circle starts as large as GPS is off, and grows with time and speed', () => {
    expect(after(0, { accuracy: 1852 }).radiusNm).toBeCloseTo(1);
    expect(after(10 * HOUR, { accuracy: 1852 }).radiusNm).toBeCloseTo(1 + 10 * (0.5 + 0.12 * 12));
    expect(after(10 * HOUR, { accuracy: 0, speedKn: 0, course: null }).radiusNm).toBeCloseTo(5);
  });
});

describe('another moment on the time slider', () => {
  const now = NOON + MINUTE;
  test('ahead is an estimate, never GPS', () => {
    const ahead = shipAt(status(fix()), now, NOON + 5 * HOUR)!;
    expect(ahead.sure).toBe('estimated');
    expect(ahead.lon).toBeCloseTo(1, 4);
  });

  test('ahead by more than a day the ship waits where the estimate ends', () => {
    const ahead = shipAt(status(fix()), now, NOON + 70 * HOUR)!;
    expect(ahead.lon).toBeCloseTo(4.8, 4);
  });

  test('before the position it stays at the position', () => {
    expect(shipAt(status(fix()), now, NOON - 5 * HOUR)!.lon).toBe(0);
  });
});

describe('land ahead', () => {
  const coast = (lon: number): boolean => lon < 1;
  test('the estimate waits at the coast instead of sailing over land', () => {
    const room = seaAhead(fix(), coast);
    expect(room).toBeGreaterThan(55);
    expect(room).toBeLessThanOrEqual(60);
    const { lon, sure } = shipAt(status(fix()), NOON + 20 * HOUR, NOON + 20 * HOUR, room)!;
    expect(lon).toBeLessThanOrEqual(1);
    expect(sure).toBe('estimated');
  });

  test('a ship in a river first has to reach the sea', () => {
    const river = (lon: number): boolean => lon > 0.2 && lon < 1;
    expect(seaAhead(fix(), river)).toBeGreaterThan(50);
  });

  test('but not without end', () => {
    expect(seaAhead(fix(), () => false)).toBeLessThanOrEqual(30);
    expect(seaAhead(fix(), () => true)).toBe(Infinity);
  });
});

describe('a typed position', () => {
  const place = { lat: 1, lon: 0 };
  test('counts as a position', () => {
    const typed = typedFix(place, null, NOON);
    expect(typed).toMatchObject({ lat: 1, lon: 0, time: NOON, source: 'typed', speedKn: null, course: null });
    expect(shipAt(status(typed), NOON + MINUTE, NOON + MINUTE)!.sure).toBe('typed');
    expect(shipAt(status(typed), NOON + HOUR, NOON + HOUR)!.sure).toBe('estimated');
  });

  test('gives course and speed together with the position before it', () => {
    const typed = typedFix(place, fix({ time: NOON - 5 * HOUR }), NOON);
    expect(typed.speedKn).toBeCloseTo(12, 1);
    expect(typed.course).toBeCloseTo(0, 3);
  });

  test('keeps the speed on the display when the owner typed that too', () => {
    const typed = typedFix({ ...place, speedKn: 13.4, course: 284 }, fix({ time: NOON - 5 * HOUR }), NOON);
    expect(typed).toMatchObject({ speedKn: 13.4, course: 284 });
  });

  test('does not compare with a position that is too old, too new, or too far away to be true', () => {
    const last = fix({ speedKn: 11, course: 80 });
    expect(typedFix(place, { ...last, time: NOON - 30 * HOUR }, NOON)).toMatchObject({ speedKn: null, course: null });
    // Minutes apart, the rounding of the numbers says more than the ship's way. The speed by GPS is better then.
    expect(typedFix(place, { ...last, time: NOON - 5 * MINUTE }, NOON)).toMatchObject({ speedKn: 11, course: 80 });
    expect(typedFix(place, { ...last, time: NOON - HOUR }, NOON)).toMatchObject({ speedKn: null, course: null });
  });
});

describe('the line ahead of the ship', () => {
  test('goes as far as the estimate, in steps that follow the planet', () => {
    const way = wayAhead(fix(), Infinity);
    expect(way[0]).toEqual([0, 0, 0]);
    expect(way.at(-1)![0]).toBeCloseTo(4.8, 4);
    expect(way.at(-1)![2]).toBe(288);
    expect(Math.max(...way.slice(1).map(([lon], i) => lon - way[i][0]))).toBeLessThanOrEqual(0.5);
    expect(after(6 * HOUR).miles, 'the ship sails along it').toBe(72);
  });

  test('ends at the coast, and is not there for a ship that lies still', () => {
    expect(wayAhead(fix(), 59).at(-1)![2]).toBe(59);
    expect(wayAhead(fix({ speedKn: 0, course: null }), Infinity)).toEqual([]);
  });
});

test('a guess never looks like a known position', () => {
  const kinds: ShipNow['sure'][] = ['gps', 'typed', 'recorded', 'estimated', 'last-known', 'unsaved'];
  expect(kinds.filter((sure) => isKnown({ sure }))).toEqual(['gps', 'typed', 'recorded']);
});
