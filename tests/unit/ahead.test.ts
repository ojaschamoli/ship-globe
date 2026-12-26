import { describe, expect, test } from 'vitest';
import type { Fix, Status } from '../../src/native/position';
import { Way } from '../../src/route/way';
import { onRoute, shipAt, steady, type Ahead } from '../../src/ship/estimate';
import { rowsAhead, RowReader, worst, type Row } from '../../src/weather/ahead';
import type { Conditions } from '../../src/weather/conditions';
import { gridFor } from '../../src/weather/grid';
import type { LayerId } from '../../src/weather/sources';
import type { Frame, NearSource } from '../../src/weather/store';

const HOUR = 3_600_000;
const NOW = Date.parse('2026-12-24T20:00:00Z');
const RANGE: [number, number] = [NOW - 2 * HOUR, Date.parse('2027-01-03T18:00:00Z')];

const fix = (change: Partial<Fix> = {}): Fix => ({ time: NOW, lat: 0, lon: 0, accuracy: 10, speedKn: 12.5, course: 90, source: 'gps', ...change });
const status = (ship: Fix | null): Status => ({ mode: 'aboard', since: 0, ship, me: null, open: null, doubt: null, heading: null, saved: null, recording: false, clockOffset: 0, gps: 'ok', satellites: { seen: 14, used: 9, firstFixMs: null } });
const watch = (ship: Fix | null, ahead?: Ahead) => ({
  now: () => NOW,
  at: (ms: number) => shipAt(status(ship), NOW, ms, ahead),
  arrival: ahead?.isRoute ? ship!.time + (ahead.room / ahead.speedKn) * HOUR : null,
});
const lying = fix({ speedKn: 0, course: null });
/** 1000 sea miles to the east. */
const FAR = new Way([[0, 0], [1000 / 60, 0]]);
const times = (rows: Row[]): string[] => rows.map(({ ms }) => new Date(ms).toISOString().slice(5, 16));

describe('the rows of the table', () => {
  test('are at 00, 06, 12 and 18 UTC, until the forecast ends', () => {
    const { rows, end } = rowsAhead(RANGE, watch(lying));
    expect(times(rows).slice(0, 5)).toEqual(['12-25T00:00', '12-25T06:00', '12-25T12:00', '12-25T18:00', '12-26T00:00']);
    expect([rows.length, times(rows).at(-1), end]).toEqual([40, '01-03T18:00', 'forecast']);
  });

  test('stop when the ship arrives, and that is the last one', () => {
    const { rows, end } = rowsAhead(RANGE, watch(fix(), onRoute(FAR, 12.5)));
    expect([rows.length, ...times(rows).slice(-2), end]).toEqual([14, '12-28T00:00', '12-28T04:00', 'port']);
    expect(rows.at(-2)!.place.toGo).toBeCloseTo(50, 0);
    expect(rows.at(-1)!.place).toMatchObject({ toGo: 0, speedKn: 0 });
    expect(rows.at(-1)!.place.lon).toBeCloseTo(1000 / 60, 3);
  });

  test('one is enough when the ship arrives before the next of these times', () => {
    const { rows, end } = rowsAhead(RANGE, watch(fix(), onRoute(new Way([[0, 0], [25 / 60, 0]]), 12.5)));
    expect([times(rows), end]).toEqual([['12-24T22:00'], 'port']);
  });

  test('an arrival in some days is at a full hour, as in the rest of the app, and shows the port', () => {
    const miles = (hours: number): Way => new Way([[0, 0], [(hours * 12.5) / 60, 0]]);
    const early = rowsAhead(RANGE, watch(fix(), onRoute(miles(76.4), 12.5)));
    expect([...times(early.rows).slice(-2), early.end], 'there is no second row for midnight').toEqual(['12-27T18:00', '12-28T00:00', 'port']);
    expect(early.rows.at(-1)!.place).toMatchObject({ toGo: 0, speedKn: 0 });
    const late = rowsAhead(RANGE, watch(fix(), onRoute(miles(81.6), 12.5)));
    expect([...times(late.rows).slice(-2), late.end]).toEqual(['12-28T00:00', '12-28T06:00', 'port']);
    const soon = rowsAhead(RANGE, watch(fix(), onRoute(miles(5.5), 12.5)));
    expect(times(soon.rows)).toEqual(['12-25T00:00', '12-25T01:30']);
  });

  test('do not go on to a port that is further away than the forecast goes', () => {
    const { rows, end } = rowsAhead(RANGE, watch(fix(), onRoute(new Way([[0, 0], [80, 0]]), 12.5)));
    expect([rows.length, end]).toEqual([40, 'forecast']);
    expect(rows.at(-1)!.place.lon).toBeCloseTo((238 * 12.5) / 60, 1);
  });

  test('without a route nobody knows the way for longer than a day', () => {
    const { rows, end } = rowsAhead(RANGE, watch(fix(), steady(fix())));
    expect([times(rows), end]).toEqual([['12-25T00:00', '12-25T06:00', '12-25T12:00', '12-25T18:00'], 'unknown']);
  });

  test('a ship that lies still does so for all days, also when nobody has seen it since yesterday', () => {
    const { rows, end } = rowsAhead(RANGE, watch({ ...lying, time: NOW - 30 * HOUR }));
    expect([rows.length, end]).toEqual([40, 'forecast']);
  });

  test('there are none while nobody knows where the ship is', () => {
    expect(rowsAhead(RANGE, watch(null))).toEqual({ rows: [], end: 'unknown' });
    expect(rowsAhead(RANGE, watch(fix({ time: NOW - 80 * HOUR }), onRoute(FAR, 12.5)))).toEqual({ rows: [], end: 'unknown' });
  });
});

/** @param metres of waves, @param knots of wind: undefined while it loads or cannot be had, null where there is none */
const sea = (metres?: number | null, knots?: number | null): Conditions => ({ waves: metres == null ? metres : { metres }, wind: knots == null ? knots : { knots, from: 0, force: 0 } });

describe('the worst moment', () => {
  test.each([
    ['has the highest waves', [sea(2.5, 10), sea(5, 20), sea(3, 25)], 1],
    ['or the strongest wind', [sea(2, 20), sea(4.4, 30), sea(1, 40)], 2],
    ['is the first of two that are as bad', [sea(1, 5), sea(4, 10), sea(2, 34)], 1],
    ['begins at 2 m of waves', [sea(1.9, 16.4), sea(2, 5)], 1],
    ['and at 17 knots of wind', [sea(1.9, 16.4), sea(0.5, 17)], 1],
    ['is none below that', [sea(1.94, 16.4), sea(0.5, 3)], null],
    ['is told by the numbers that the table shows', [sea(1.9, 16.4), sea(1.96, 3), sea(0.5, 16.6)], 1],
    ['is not one of which nothing is known', [sea(), sea(2.1, 8), sea()], 1],
    ['can be one of which only a part is known', [sea(2.1, 8), sea(undefined, 30), sea(3, undefined)], 1],
    ['can be in a port, where no waves are', [sea(null, 25), sea(null, 10)], 0],
    ['does not exist in an empty table', [], null],
  ] as const)('%s', (_, rows, index) => {
    expect(worst(rows)).toBe(index);
  });
});

/** The weather around the ship, as the test has it arrive. */
function service() {
  const here = new Map<string, Partial<Frame>>();
  const failed = new Set<string>();
  let asked: string[] = [];
  const key = (layer: LayerId, ms: number): string => `${layer} ${new Date(ms).toISOString().slice(5, 16)}`;
  const near = (lon: number, lat: number): NearSource => ({
    last: () => Infinity,
    pair(layer, ms) {
      asked.push(key(layer, ms));
      const frame = here.get(key(layer, ms));
      if (!frame) return null;
      const grid = gridFor({ west: Math.floor(lon) - 2, east: Math.floor(lon) + 3, south: Math.floor(lat) - 2, north: Math.floor(lat) + 3 }, 1);
      const field = (value: number) => new Float32Array(grid.width * grid.height).fill(value);
      const a: Frame = { time: ms, grid, value: field(5), u: field(3), v: field(4), period: field(8), model: 'ecmwf_ifs025', run: 1000, saved: false, ...frame };
      return { a, b: a, mix: 0, exact: true, off: 0 };
    },
    ahead: () => {},
    failing: (layer, ms) => !here.has(key(layer, ms)) && failed.has(key(layer, ms)),
  });
  return {
    near,
    /** Which rows were asked about since the last time. */
    asked: () => ((rows) => ((asked = []), rows))([...new Set(asked.map((a) => a.split(' ')[1]))]),
    give: (row: Row, frame: Partial<Frame> = {}, layers: LayerId[] = ['wind', 'gusts', 'waves', 'swell']) => layers.forEach((layer) => here.set(key(layer, row.ms), frame)),
    fail: (row: Row, layers: LayerId[] = ['wind', 'gusts', 'waves', 'swell']) => layers.forEach((layer) => failed.add(key(layer, row.ms))),
  };
}

describe('reading the rows', () => {
  const { rows } = rowsAhead(RANGE, watch(fix(), onRoute(FAR, 12.5)));

  test('a few at a time, from the first one on', () => {
    const { near, asked, give } = service();
    const reader = new RowReader(rows, near);
    reader.read(false);
    expect(asked()).toEqual(times(rows).slice(0, 6));
    expect(reader.readings.map((r) => r.loading)).toEqual(Array(14).fill(true));
    give(rows[0]);
    give(rows[2]);
    reader.read(false);
    reader.read(false);
    expect(asked()).toEqual([times(rows)[0], ...times(rows).slice(1, 8)]);
    expect(reader.readings.map((r) => r.loading).slice(0, 4)).toEqual([false, true, false, true]);
    expect(reader.readings[0].weather).toMatchObject({ gusts: expect.any(Number), waves: { metres: 5, seconds: 8 }, swell: { metres: 5 } });
    expect(Object.keys(reader.readings[0].weather)).toEqual(['wind', 'gusts', 'waves', 'swell']);
  });

  test('says when there is something new', () => {
    const { near, give } = service();
    const reader = new RowReader(rows, near);
    expect(reader.read(false)).toBe(false);
    give(rows[0], {}, ['wind']);
    expect([reader.read(false), reader.read(false)]).toEqual([true, false]);
    expect(reader.readings[0]).toMatchObject({ loading: true, weather: { wind: { knots: expect.any(Number) }, waves: undefined } });
    give(rows[0]);
    expect([reader.read(false), reader.read(false)]).toEqual([true, false]);
  });

  test('a complete row is not asked about again', () => {
    const { near, asked, give } = service();
    const reader = new RowReader(rows, near);
    rows.forEach((row) => give(row));
    reader.read(false);
    asked();
    reader.read(false);
    expect(asked()).toEqual([]);
    expect(reader.done).toBe(rows.length);
  });

  test('a row that cannot be had does not hold up the others, and is tried again', () => {
    const { near, asked, give, fail } = service();
    const reader = new RowReader(rows, near);
    rows.slice(0, 7).forEach((row) => fail(row));
    fail(rows[7], ['gusts']);
    give(rows[7], {}, ['wind', 'waves', 'swell']);
    reader.read(false);
    expect(asked()).toEqual(times(rows).slice(0, 14));
    expect(reader.readings.map((r) => r.loading)).toEqual([...Array(8).fill(false), ...Array(6).fill(true)]);
    expect(reader.done).toBe(8);
    give(rows[0]);
    expect(reader.read(false)).toBe(true);
    expect(reader.readings[0].weather.wind).toBeTruthy();
  });

  test('a saved forecast is there at once, and makes room for the fresh one', () => {
    const { near, give } = service();
    const reader = new RowReader(rows, near);
    rows.forEach((row) => give(row, { saved: true, run: 500 }));
    reader.read(false);
    expect([reader.done, reader.readings[0].run]).toEqual([rows.length, 500]);
    give(rows[0], { run: 900 });
    expect(reader.read(false)).toBe(true);
    expect(reader.readings.map((r) => r.run)).toEqual([900, ...Array(13).fill(500)]);
  });

  test('without a connection what is saved is all there is, until the server answers again', () => {
    const { near, asked, give } = service();
    const reader = new RowReader(rows, near);
    rows.forEach((row) => give(row, { saved: true, run: 500 }));
    reader.read(true);
    asked();
    reader.read(true);
    expect(asked()).toEqual([]);
    reader.read(false);
    expect(asked()).toHaveLength(rows.length);
  });

  test('knows the oldest forecast in it', () => {
    const { near, give } = service();
    const reader = new RowReader(rows, near);
    expect(reader.oldest).toBe(Infinity);
    rows.forEach((row) => give(row, { run: 900 }));
    give(rows[3], { run: 700 }, ['swell']);
    reader.read(false);
    expect(reader.oldest).toBe(700);
  });
});
