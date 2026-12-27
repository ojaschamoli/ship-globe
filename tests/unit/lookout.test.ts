import { describe, expect, test } from 'vitest';
import type { Chances } from '../../src/starlink/fleet-work';
import { Lookout, trackFrom } from '../../src/starlink/lookout';
import type { SavedList } from '../../src/starlink/supply';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const T0 = Date.UTC(2026, 11, 27, 12);
const NOTHING: Chances = { passes: [], dark: true, next: null };

/** A made-up fleet that writes down what it is asked. */
function pretend({ list = { at: T0, text: 'first' } as SavedList | null, lat = 20 } = {}) {
  const asked: string[] = [];
  const world = { now: T0, lat, lon: -50, known: true, list };
  const fleet = {
    sats: null,
    load: async (text: string) => (asked.push(`load ${text}`), 3),
    states: async (ms: number) => (asked.push(`states ${(ms - T0) / MINUTE}`), new Float32Array(18)),
    passes: async (track: { lat: number[] }, from: number) => (asked.push(`passes ${track.lat[0]} ${(from - T0) / MINUTE}`), { ...NOTHING }),
  };
  const lookout = new Lookout(fleet as never, world as never, () => (world.known ? { lon: world.lon, lat: world.lat } : null), () => world.now);
  return { asked, world, lookout };
}

test('the way of the ship is a place every half hour, five days ahead', () => {
  const track = trackFrom((ms) => ({ lon: 179 + (ms - T0) / HOUR / 24, lat: 10 }), T0)!;
  expect(track).toMatchObject({ from: T0, step: 30 * MINUTE });
  expect(track.lon).toHaveLength(5 * 48 + 1);
  expect(track.lon.at(-1)).toBeCloseTo(184, 6);
  expect(trackFrom((ms) => (ms > T0 + HOUR ? null : { lon: 1, lat: 1 }), T0)).toBeNull();
});

describe('what can be seen', () => {
  test('is worked out once, and again after half an hour', async () => {
    const { asked, world, lookout } = pretend();
    expect(lookout.chances).toBeNull();
    expect(await lookout.look()).toBe(true);
    expect(lookout.chances).toEqual(NOTHING);
    world.now += 20 * MINUTE;
    expect(await lookout.look()).toBe(false);
    world.now += 11 * MINUTE;
    expect(await lookout.look()).toBe(true);
    expect(asked).toEqual(['load first', 'passes 20 0', 'passes 20 31']);
  });

  test('is worked out again when the ship will be somewhere else', async () => {
    const { asked, world, lookout } = pretend();
    await lookout.look();
    world.lat = 20.1;
    expect(await lookout.look()).toBe(false);
    world.lat = 21;
    expect(await lookout.look()).toBe(true);
    expect(asked.at(-1)).toBe('passes 21 0');
  });

  test('does not hold for another list', async () => {
    const { asked, world, lookout } = pretend();
    await lookout.look();
    world.list = { at: T0 + HOUR, text: 'second' };
    const looking = lookout.look();
    // Numbers of the old list would point at other satellites.
    expect(lookout.chances).toBeNull();
    expect(lookout.states).toBeNull();
    expect(await looking).toBe(true);
    expect(asked).toEqual(['load first', 'passes 20 0', 'load second', 'passes 20 0']);
  });

  test('needs a list and a place', async () => {
    const without = pretend({ list: null });
    expect(await without.lookout.look()).toBe(false);
    expect(without.asked).toEqual([]);
    const { asked, world, lookout } = pretend();
    world.known = false;
    expect(await lookout.look()).toBe(false);
    expect(asked).toEqual(['load first']);
  });

  test('is asked for only once at a time', async () => {
    const { asked, lookout } = pretend();
    await Promise.all([lookout.look(), lookout.look()]);
    expect(asked).toEqual(['load first', 'passes 20 0']);
  });
});

test('the places of all satellites are asked for every five minutes', async () => {
  const { asked, world, lookout } = pretend();
  await lookout.place();
  expect(lookout.states).toMatchObject({ at: T0 });
  world.now += 4 * MINUTE;
  await lookout.place();
  world.now += 2 * MINUTE;
  await lookout.place();
  expect(lookout.states!.at).toBe(T0 + 6 * MINUTE);
  expect(asked).toEqual(['load first', 'states 0', 'states 6']);
});
