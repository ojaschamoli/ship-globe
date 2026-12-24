import { describe, expect, test } from 'vitest';
import { Catalogue } from '../../src/weather/catalogue';
import { planFor, type SavePlan } from '../../src/weather/plan';
import type { LayerId } from '../../src/weather/sources';
import { runsFrom } from './weather-server';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOW = Date.parse('2026-12-24T19:06:00Z');
const catalogue = new Catalogue(runsFrom(Date.parse('2026-12-24T06:00:00Z')), NOW);
const STILL = { lon: 65.2, lat: 18.7, speedKn: 0, course: null };
const plan = (ship = {}, level: 'normal' | 'low' = 'normal') => planFor({ ...STILL, ...ship }, level, catalogue, NOW);
const times = (p: SavePlan, layer: LayerId) => p.steps.filter((s) => s.layer === layer).map((s) => s.time);
/** How many degrees there are on each side of a place, all the way round if need be. */
const room = ({ box }: SavePlan, lon: number, lat: number) => ({ west: (lon - box.west + 720) % 360, east: (box.east - lon + 720) % 360, south: lat - box.south, north: box.north - lat });

describe('what to save', () => {
  test('normal: 48 by 48 degrees for 7 days, in 40 steps after the present one', () => {
    const { box, steps } = plan();
    expect([box.east - box.west, box.north - box.south]).toEqual([48, 48]);
    const wind = times(plan(), 'wind');
    expect(wind).toHaveLength(41);
    expect(wind[0]).toBe(Date.parse('2026-12-24T18:00:00Z'));
    expect(wind.at(-1)! - NOW).toBeGreaterThanOrEqual(7 * DAY - 6 * HOUR);
    expect(wind.at(-1)! - NOW).toBeLessThanOrEqual(7 * DAY + 6 * HOUR);
    expect(new Set(steps.map((s) => s.layer))).toEqual(new Set(['wind', 'waves', 'swell', 'rain', 'pressure', 'currents', 'gusts', 'clouds', 'air', 'sea']));
  });

  test('low: 32 by 32 degrees for 5 days, with fewer layers', () => {
    const { box, steps, limit } = plan({}, 'low');
    expect([box.east - box.west, box.north - box.south]).toEqual([32, 32]);
    expect(times(plan({}, 'low'), 'wind')).toHaveLength(33);
    expect(new Set(steps.map((s) => s.layer))).toEqual(new Set(['wind', 'waves', 'swell', 'rain', 'pressure', 'currents']));
    expect(limit).toBeLessThan(plan().limit);
  });

  test('what matters most comes first, each from now on', () => {
    const { steps, first } = plan();
    const [must, rest] = [steps.slice(0, first), steps.slice(first)];
    expect(new Set(must.map((s) => s.layer))).toEqual(new Set(['wind', 'waves', 'swell', 'rain', 'pressure']));
    expect(new Set(rest.map((s) => s.layer))).toEqual(new Set(['currents', 'gusts', 'clouds', 'air', 'sea']));
    for (const part of [must, rest]) expect(part.map((s) => s.time)).toEqual(part.map((s) => s.time).sort((a, b) => a - b));
  });

  test('stays below the 25 megabytes that were promised', () => {
    expect(plan().limit).toBeLessThanOrEqual(24_500_000);
  });
});

describe('where to save', () => {
  test('all around a ship that lies still, on whole blocks of the files', () => {
    const { box } = plan();
    expect((box.west + 180) % 8 + ((box.south + 90) % 8)).toBe(0);
    for (const side of Object.values(room(plan(), 65.2, 18.7))) expect(side).toBeGreaterThanOrEqual(20);
  });

  test('ahead of a moving ship as far as it gets in the week, and still a day behind it', () => {
    const p = room(plan({ speedKn: 12.6, course: 284 }), 65.2, 18.7);
    expect(p.west).toBeGreaterThanOrEqual(34);
    expect(p.east).toBeGreaterThanOrEqual(8);
    const north = room(plan({ lon: -30, lat: 10, speedKn: 13, course: 5 }), -30, 10);
    expect(north.north).toBeGreaterThanOrEqual(34);
    expect(north.south).toBeGreaterThanOrEqual(8);
  });

  test('a slow ship needs less ahead', () => {
    const p = room(plan({ speedKn: 3, course: 90 }), 65.2, 18.7);
    expect(p.east).toBeGreaterThan(p.west);
    expect(p.west).toBeGreaterThanOrEqual(16);
  });

  test('degrees are shorter in the north, so there are more of them ahead', () => {
    const p = room(plan({ lon: -40, lat: 58, speedKn: 9, course: 270 }), -40, 58);
    expect(p.west).toBeGreaterThanOrEqual(34);
  });

  test('works across 180 degrees and near the poles', () => {
    const { box } = plan({ lon: 178, lat: -40, speedKn: 13, course: 90 });
    expect(box.east).toBeGreaterThan(180);
    expect(box.west).toBeGreaterThanOrEqual(-180);
    expect(box.west).toBeLessThan(180);
    const south = plan({ lon: -178, lat: -78, speedKn: 13, course: 200 }).box;
    expect(south.south).toBeGreaterThanOrEqual(-90);
    expect(south.north - south.south).toBe(48);
    expect(plan({ lon: 20, lat: 80, speedKn: 13, course: 0 }).box.north).toBeLessThanOrEqual(90);
  });
});
