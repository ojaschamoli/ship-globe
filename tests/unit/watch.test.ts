import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Fix, PositionSource, Status } from '../../src/native/position';
import { ShipWatch } from '../../src/ship/watch';

const HOUR = 3_600_000;
const NOW = Date.parse('2026-12-24T12:00:00Z');
const fix = (change: Partial<Fix> = {}): Fix => ({ time: NOW, lat: 0, lon: 0, accuracy: 5, speedKn: 12, course: 90, source: 'gps', ...change });

/** The device: tells what the test wants it to tell. */
function device() {
  let say: (status: Status) => void = () => {};
  const source: PositionSource = { watch: (tell) => void (say = tell), allow: async () => {}, type: async () => {} };
  const tell = (change: Partial<Status>): void => say({ mode: 'aboard', ship: null, me: null, heading: null, recording: false, clockOffset: 0, gps: 'ok', satellites: { seen: 20, used: 12 }, ...change });
  return { source, tell };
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
    expect(watch.way.at(-1)![2]).toBeLessThanOrEqual(60);
    tell({ ship: fix({ course: 270 }) });
    expect(watch.at(NOW + 10 * HOUR)!.lon, 'measured again for every new position').toBeCloseTo(-2);
  });

  test('tells once it has heard from the device', async () => {
    const { source, tell } = device();
    const watch = new ShipWatch(source);
    let heard = false;
    void watch.heard.then(() => (heard = true));
    await Promise.resolve();
    expect(heard).toBe(false);
    tell({});
    await Promise.resolve();
    expect(heard).toBe(true);
  });
});
