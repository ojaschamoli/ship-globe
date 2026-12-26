import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Fix, PositionSource, Status } from '../../src/native/position';
import { Way } from '../../src/route/way';
import type { Point } from '../../src/ship/track';
import { ShipWatch } from '../../src/ship/watch';

const HOUR = 3_600_000;
const NOW = Date.parse('2026-12-24T12:00:00Z');
const fix = (change: Partial<Fix> = {}): Fix => ({ time: NOW, lat: 0, lon: 0, accuracy: 5, speedKn: 12, course: 90, source: 'gps', ...change });

/** Every five minutes one position, sailing east at 12 knots until some hours before now. */
const sailed = (hours: number, until = 0): Point[] =>
  Array.from({ length: hours * 12 + 1 }, (_, i) => ({ time: NOW - (until + hours) * HOUR + (i * HOUR) / 12, lat: 0, lon: (i / 12 - hours - until) * 0.2, speedKn: 12, course: 90 }));

/** The device: tells what the test wants it to tell. */
function device(track: Point[] = []) {
  let say: (status: Status) => void = () => {};
  const asked: number[] = [];
  const source: PositionSource = {
    watch: (tell) => void (say = tell),
    allow: async () => {},
    type: async () => {},
    choose: async () => {},
    notSailed: async () => {},
    dismiss: async () => {}, trust: async () => {},
    record: async () => {},
    cabin: async () => ({ tries: 0, found: 0, longestGapMin: 0 }),
    async track(since) {
      asked.push(since);
      return track.filter((p) => p.time >= since);
    },
  };
  const tell = async (change: Partial<Status>): Promise<void> => {
    say({ mode: 'aboard', since: 0, ship: null, me: null, open: null, doubt: null, heading: null, saved: track.at(-1)?.time ?? null, recording: false, clockOffset: 0, gps: 'ok', satellites: { seen: 20, used: 12, firstFixMs: null }, ...change });
    await vi.advanceTimersByTimeAsync(0);
  };
  return { source, tell, track, asked };
}

beforeEach(() => vi.useFakeTimers({ now: NOW }));
afterEach(() => vi.useRealTimers());

describe('following the ship', () => {
  test('nobody knows where it is before the first position', () => {
    const { source, tell } = device();
    const watch = new ShipWatch(source);
    expect(watch.at(NOW)).toBeNull();
    expect(watch.status.gps).toBe('searching');
    tell({ gps: 'denied' });
    expect(watch.at(NOW)).toBeNull();
    expect(watch.status.gps).toBe('denied');
  });

  test('uses the right time when the clock of the device is wrong', () => {
    const { source, tell } = device();
    const watch = new ShipWatch(source);
    // The device is three hours slow.
    tell({ ship: fix({ time: NOW + 3 * HOUR }), clockOffset: 3 * HOUR });
    expect(watch.now()).toBe(NOW + 3 * HOUR);
    expect(watch.at(watch.now())!.sure).toBe('gps');
  });

  test('the estimate waits at the coast once it knows where land is', () => {
    const { source, tell } = device();
    const watch = new ShipWatch(source);
    tell({ ship: fix() });
    expect(watch.at(NOW + 10 * HOUR)!.lon).toBeCloseTo(2);
    watch.sea = (lon) => lon < 1;
    expect(watch.at(NOW + 10 * HOUR)!.lon).toBeCloseTo(1, 1);
    expect(watch.line.at(-1)!.points.at(-1)![2]).toBeLessThanOrEqual(60);
    tell({ ship: fix({ course: 270 }) });
    expect(watch.at(NOW + 10 * HOUR)!.lon, 'measured again for every new position').toBeCloseTo(-2);
  });

  test('a ship that waits for its owner has no line ahead', () => {
    const { source, tell } = device();
    const watch = new ShipWatch(source);
    tell({ ship: fix() });
    expect(watch.line.at(-1)!.points.length).toBeGreaterThan(1);
    tell({ ship: fix(), mode: 'ashore', me: fix({ lat: 0.05 }) });
    expect(watch.line.at(-1)!.points).toEqual([]);
    expect(watch.at(NOW + 10 * HOUR)).toMatchObject({ lon: 0, sure: 'lying' });
  });

  test('tells once it has heard from the device', async () => {
    const { source, tell } = device();
    const watch = new ShipWatch(source);
    let heard = false;
    void watch.heard.then(() => (heard = true));
    await Promise.resolve();
    expect(heard).toBe(false);
    await tell({});
    expect(heard).toBe(true);
  });
});

describe('the way the ship has come', () => {
  test('joins the ship, and the miles run on through it', async () => {
    const { source, tell } = device(sailed(10, 0.05));
    const watch = new ShipWatch(source);
    await tell({ ship: fix() });
    const [behind, last, ahead] = watch.line;
    expect(behind.points[0][2]).toBeCloseTo(-120, 0);
    expect(last.points.map(([, , miles]) => Math.round(miles * 10) / 10)).toEqual([0, 0.6]);
    expect(ahead.points[0]).toEqual([0, 0, expect.closeTo(0.6)]);
    expect(watch.at(NOW)!.miles).toBeCloseTo(0.6);
    expect(watch.at(NOW + HOUR)!.miles).toBeCloseTo(12.6);
  });

  test('shows where the ship was', async () => {
    const { source, tell } = device(sailed(10));
    const watch = new ShipWatch(source);
    await tell({ ship: fix() });
    expect(watch.at(NOW - 5 * HOUR)).toMatchObject({ lon: expect.closeTo(-1), sure: 'recorded' });
    // Nothing is known about yesterday.
    expect(watch.at(NOW - 24 * HOUR)).toMatchObject({ lon: 0, sure: 'unsaved' });
  });

  test('asks only for what is new', async () => {
    const { source, tell, track, asked } = device(sailed(10));
    const watch = new ShipWatch(source);
    await tell({ ship: fix() });
    await tell({ ship: fix() });
    expect(asked).toHaveLength(1);
    vi.setSystemTime(NOW + HOUR / 12);
    track.push({ ...track.at(-1)!, time: NOW + HOUR / 12, lon: 0.0167 });
    await tell({ ship: fix({ time: NOW + HOUR / 12, lon: 0.0167 }) });
    expect(asked).toEqual([expect.any(Number), NOW]);
    expect(watch.at(NOW - 5 * HOUR)!.sure).toBe('recorded');
    expect(watch.at(NOW + HOUR / 24)!.lon).toBeCloseTo(0.00833);
  });

  test('is gone once the owner has left the ship', async () => {
    const { source, tell, track } = device(sailed(2));
    const watch = new ShipWatch(source);
    await tell({ ship: fix() });
    expect(watch.line[0].points.length).toBeGreaterThan(1);
    // The device keeps the track, but gives only that of the ship the owner is on.
    track.length = 0;
    await tell({ mode: 'left', ship: null, saved: null, me: fix() });
    expect(watch.at(NOW)).toBeNull();
    expect(watch.line.flatMap((piece) => piece.points)).toEqual([]);
  });

  test('starts again when a position was taken back', async () => {
    const { source, tell, track } = device(sailed(2));
    const watch = new ShipWatch(source);
    // Typed with a wrong degree, and corrected.
    track.push({ time: NOW + 60_000, lat: 40, lon: 0, speedKn: null, course: null });
    await tell({ ship: fix({ time: NOW + 60_000, lat: 40, source: 'typed' }) });
    expect(watch.line[0].points.at(-1)![1]).toBe(40);
    track.pop();
    track.push({ time: NOW + 120_000, lat: 0.1, lon: 0, speedKn: null, course: null });
    await tell({ ship: fix({ time: NOW + 120_000, lat: 0.1, source: 'typed' }) });
    expect(Math.max(...watch.line.flatMap((piece) => piece.points.map(([, lat]) => lat)))).toBeCloseTo(0.1);
  });
});

describe('the route', () => {
  test('is the line ahead of the ship, all the way to the port', async () => {
    const { source, tell } = device(sailed(10));
    const watch = new ShipWatch(source);
    await tell({ ship: fix() });
    watch.route = { way: new Way([[-1, 0], [2, 0], [2, 3]]), speedKn: null };
    expect(watch.line.at(-1)).toEqual({ points: [[0, 0, 0], [2, 0, expect.closeTo(120, 1)], [2, 3, expect.closeTo(300, 1)]], known: true });
    // It goes on from where the ship is, a little beside it as well.
    await tell({ ship: fix({ lon: 0.5, lat: 0.02 }) });
    const ahead = watch.line.at(-1)!.points;
    expect(ahead[0].slice(0, 2)).toEqual([0.5, 0.02]);
    expect(ahead.at(-1)!.slice(0, 2)).toEqual([2, 3]);
    watch.route = null;
    expect(watch.line.at(-1)!.points.at(-1)![1]).toBeCloseTo(0.02, 1);
  });

  /** Two degrees east and three north from 0°, 0°: 300 miles. */
  const ROUTE = [[0, 0], [2, 0], [2, 3]] as [number, number][];

  test('is what the ship follows, at its average speed', async () => {
    const { source, tell } = device(sailed(10));
    const watch = new ShipWatch(source);
    // Just now it goes a little faster than it did all day.
    await tell({ ship: fix({ speedKn: 13 }) });
    expect(watch.average).toBeCloseTo(12, 1);
    watch.route = { way: new Way(ROUTE), speedKn: null };
    expect(watch.speed).toEqual({ kn: expect.closeTo(12, 1), from: 'average' });
    expect(watch.at(NOW + 15 * HOUR)).toMatchObject({ lon: expect.closeTo(2, 1), lat: expect.closeTo(1, 1), course: 0, toGo: expect.closeTo(120, 0) });
    // The ship has passed the first ten hours of its line on the map.
    expect(watch.at(NOW + 10 * HOUR)!.miles).toBeCloseTo(120, 0);
  });

  test('is sailed with the speed that the owner has set', async () => {
    const { source, tell } = device(sailed(10));
    const watch = new ShipWatch(source);
    await tell({ ship: fix() });
    watch.route = { way: new Way(ROUTE), speedKn: 10 };
    expect(watch.speed).toEqual({ kn: 10, from: 'set' });
    expect(watch.at(NOW + 29 * HOUR)!.toGo).toBeCloseTo(10, 0);
    expect(watch.at(NOW + 31 * HOUR)).toMatchObject({ lon: 2, lat: 3, speedKn: 0, toGo: 0 });
    watch.route = { way: new Way(ROUTE), speedKn: null };
    expect(watch.at(NOW + 26 * HOUR)!.toGo, 'the average again').toBe(0);
  });

  test('does not carry off a ship that lies still', async () => {
    const { source, tell } = device();
    const watch = new ShipWatch(source);
    await tell({ ship: fix({ speedKn: 0, course: null }) });
    watch.route = { way: new Way(ROUTE), speedKn: null };
    expect(watch.at(NOW + 20 * HOUR)).toMatchObject({ lon: 0, lat: 0, speedKn: 0, toGo: expect.closeTo(300, 0) });
    expect(watch.arrival).toBeNull();
    expect(watch.line.at(-1)!.points, 'the line is there all the same').toHaveLength(3);
    await tell({ ship: fix({ speedKn: 11 }), mode: 'ashore', me: fix({ lat: 0.05 }) });
    expect(watch.at(NOW + 20 * HOUR)).toMatchObject({ lon: 0, lat: 0, sure: 'lying' });
    expect(watch.arrival).toBeNull();
  });

  test('begins now for a ship at rest whose owner has set a speed', async () => {
    const { source, tell } = device();
    const watch = new ShipWatch(source);
    // It has not been seen since it came to its berth, longer ago than any estimate goes.
    const berth = fix({ time: NOW - 80 * HOUR, speedKn: 0, course: null });
    await tell({ ship: berth, heading: 45 });
    watch.route = { way: new Way(ROUTE), speedKn: 12 };
    const there = { lon: 0, lat: 0, speedKn: 0, course: 45, sure: 'last-known', toGo: expect.closeTo(300, 0) };
    expect([watch.at(NOW - HOUR), watch.at(NOW)]).toMatchObject([there, there]);
    expect(watch.at(NOW + 5 * HOUR)).toMatchObject({ lon: expect.closeTo(1, 2), lat: expect.closeTo(0, 3), speedKn: 12, course: 90, sure: 'estimated', since: berth.time, toGo: expect.closeTo(240, 0) });
    expect(watch.at(NOW + 100 * HOUR)).toMatchObject({ lon: 2, lat: 3, speedKn: 0, toGo: 0 });
    expect(watch.arrival).toBeCloseTo(NOW + 25 * HOUR, -5);
    // Also while its owner is ashore.
    await tell({ ship: berth, mode: 'ashore' });
    expect(watch.at(NOW)).toMatchObject({ lon: 0, sure: 'lying' });
    expect(watch.at(NOW + 5 * HOUR)).toMatchObject({ lon: expect.closeTo(1, 2), sure: 'estimated' });
  });

  test('ends when the ship arrives', async () => {
    const { source, tell } = device(sailed(10));
    const watch = new ShipWatch(source);
    expect(watch.arrival, 'nobody knows where the ship is').toBeNull();
    await tell({ ship: fix() });
    expect(watch.arrival, 'there is no route').toBeNull();
    watch.route = { way: new Way(ROUTE), speedKn: 10 };
    expect(watch.arrival! - NOW).toBeCloseTo(30 * HOUR, -5);
    expect(watch.at(watch.arrival!)!.toGo).toBeCloseTo(0, 3);
  });

  test('tells the way of a ship whose speed nobody knows, once it is set', async () => {
    const { source, tell } = device();
    const watch = new ShipWatch(source);
    await tell({ ship: fix({ source: 'typed', speedKn: null, course: null }) });
    watch.route = { way: new Way(ROUTE), speedKn: null };
    expect(watch.at(NOW + 5 * HOUR)!.lon).toBe(0);
    watch.route = { way: new Way(ROUTE), speedKn: 12 };
    expect(watch.at(NOW + 5 * HOUR)!.lon).toBeCloseTo(1);
  });

  test('goes on across 180° with the longitudes of the ship', async () => {
    const { source, tell } = device();
    const watch = new ShipWatch(source);
    await tell({ ship: fix({ lon: -179.5, lat: 40, course: 270 }) });
    watch.route = { way: new Way([[-170, 40], [-179, 40], [178, 40], [175, 40]]), speedKn: null };
    expect(watch.line.at(-1)!.points.map(([lon]) => lon)).toEqual([-179.5, -182, -185]);
  });
});

describe('the track for the average speed', () => {
  test('has the saved positions and the newest one', async () => {
    const { source, tell } = device(sailed(1));
    const watch = new ShipWatch(source);
    expect(watch.track).toEqual([]);
    await tell({ ship: fix({ time: NOW + 60_000, lon: 0.0033 }) });
    expect(watch.track).toHaveLength(14);
    expect(watch.track.at(-1)).toMatchObject({ time: NOW + 60_000, lon: 0.0033 });
    await tell({ ship: fix() });
    expect(watch.track).toHaveLength(13);
  });
});
