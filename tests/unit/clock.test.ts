import { describe, expect, test } from 'vitest';
import { Clock } from '../../src/clock';

const HOUR = 3_600_000;
const START = Date.parse('2026-12-24T00:00:00Z');
const END = START + 240 * HOUR;

function clock(hoursNow: number) {
  const world = { now: START + hoursNow * HOUR };
  return { world, clock: new Clock([START, END], () => world.now) };
}
const hours = (c: Clock) => (c.time - START) / HOUR;

describe('the shown time', () => {
  test('starts now and keeps up with the real time', () => {
    const { world, clock: c } = clock(14);
    expect(hours(c)).toBe(14);
    world.now += HOUR;
    c.tick(1, true);
    expect(hours(c)).toBe(15);
    expect(c.live).toBe(true);
  });

  test('stays where it was put until the owner returns to now', () => {
    const { world, clock: c } = clock(14);
    c.seek(START + 100 * HOUR);
    world.now += HOUR;
    c.tick(1, true);
    expect(hours(c)).toBe(100);
    expect(c.live).toBe(false);
    c.goLive();
    expect(hours(c)).toBe(15);
  });

  test('plays six hours a second', () => {
    const { clock: c } = clock(14);
    c.play(true);
    c.tick(0.5, true);
    expect(hours(c)).toBe(17);
    expect(c.live).toBe(false);
  });

  test('waits while the next weather is still loading', () => {
    const { clock: c } = clock(14);
    c.play(true);
    c.tick(1, false);
    expect(hours(c)).toBe(14);
    expect(c.playing).toBe(true);
  });

  test('a long pause between two pictures does not make it jump', () => {
    const { clock: c } = clock(14);
    c.play(true);
    c.tick(30, true);
    expect(hours(c)).toBeLessThan(16);
  });

  test('stops at the end of the forecast, and plays again from now', () => {
    const { clock: c } = clock(14);
    c.seek(END - HOUR);
    c.play(true);
    c.tick(0.25, true);
    expect(c.time).toBe(END);
    expect(c.playing).toBe(false);
    c.play(true);
    expect(hours(c)).toBe(14);
  });

  test('grabbing the slider stops playing', () => {
    const { clock: c } = clock(14);
    c.play(true);
    c.seek(START + 50 * HOUR);
    expect(c.playing).toBe(false);
  });

  test('opened after the forecast has ended, it shows the last moment and plays from the start', () => {
    const { clock: c } = clock(24 * 13);
    expect(c.time).toBe(END);
    c.tick(1, true);
    expect(c.time).toBe(END);
    c.play(true);
    expect(c.time).toBe(START);
  });
});
