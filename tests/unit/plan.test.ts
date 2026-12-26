import { describe, expect, test } from 'vitest';
import type { LonLat } from '../../src/route/arc';
import { Way } from '../../src/route/way';
import type { ShipNow } from '../../src/ship/estimate';
import type { Place } from '../../src/ship/rhumb';
import { Catalogue } from '../../src/weather/catalogue';
import { planFor, sailing, type SavePlan } from '../../src/weather/plan';
import type { LayerId } from '../../src/weather/sources';
import { runsFrom } from './weather-server';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOW = Date.parse('2026-12-24T19:06:00Z');
const catalogue = new Catalogue(runsFrom(Date.parse('2026-12-24T06:00:00Z')), NOW);
const STILL = { lon: 65.2, lat: 18.7, speedKn: 0, course: null };
const plan = (ship: Partial<Parameters<typeof planFor>[0]> = {}, level: 'normal' | 'low' = 'normal') => planFor({ ...STILL, ...ship }, level, catalogue, NOW);
/** The first week of a ship on this route. */
function week(line: LonLat[], speedKn = 13) {
  const way = new Way(line);
  const places: Place[] = Array.from({ length: 29 }, (_, i) => way.at(i * 6 * speedKn));
  return { ...way.at(0), speedKn, way: places };
}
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
    expect(new Set(steps.map((s) => s.layer))).toEqual(new Set(['wind', 'gusts', 'waves', 'swell', 'rain', 'pressure', 'currents']));
    expect(limit).toBeLessThan(plan().limit);
  });

  test('what matters most comes first, each from now on', () => {
    const { steps, first } = plan();
    const [must, rest] = [steps.slice(0, first), steps.slice(first)];
    expect(new Set(must.map((s) => s.layer))).toEqual(new Set(['wind', 'gusts', 'waves', 'swell', 'rain', 'pressure']));
    expect(new Set(rest.map((s) => s.layer))).toEqual(new Set(['currents', 'clouds', 'air', 'sea']));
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

describe('where to save for a ship on a route', () => {
  const size = ({ box }: SavePlan) => ({ wide: box.east - box.west, high: box.north - box.south });
  const blocks = (p: SavePlan) => Math.round((size(p).wide / 8) * Math.ceil(size(p).high / 8));
  /** Degrees around the places of a way. */
  const least = (p: SavePlan, places: Place[]) => Math.min(...places.flatMap(({ lon, lat }) => Object.values(room(p, lon, lat))));

  test('a wide and low box for one that sails east', () => {
    const atlantic = week([[-60, 40], [0, 40]]);
    const p = plan(atlantic);
    expect(size(p).wide).toBeGreaterThanOrEqual(64);
    expect(size(p).high).toBeLessThanOrEqual(32);
    expect(least(p, atlantic.way), 'all seven days').toBeGreaterThanOrEqual(3);
    // Without the route it would only be known that the ship sails east.
    expect(least(plan({ ...atlantic, way: undefined }), atlantic.way)).toBeLessThan(2);
  });

  test('a tall one on the way down to the Cape', () => {
    const africa = week([[-18, 14], [-18, 6], [12, -32]]);
    const p = plan(africa);
    expect(size(p).high).toBeGreaterThan(size(p).wide);
    expect(least(p, africa.way)).toBeGreaterThanOrEqual(8);
  });

  test('as much around one that lies in port as without a route', () => {
    const inPort = { lon: 4.1, lat: 51.9, speedKn: 0, course: null };
    const p = plan({ ...inPort, way: Array.from({ length: 29 }, () => inPort) });
    expect(size(p)).toEqual({ wide: 48, high: 48 });
    expect(least(p, [inPort])).toBeGreaterThanOrEqual(20);
  });

  test('the first days when a small box cannot hold them all', () => {
    const north = week([[-150, 55], [-240, 50]], 15);
    const p = plan(north, 'low');
    const held = (q: SavePlan) => north.way.findIndex((place) => least(q, [place]) < 2);
    // Two and a half days at this latitude, where the box without a route has less than two.
    expect(held(p)).toBe(11);
    expect(held(plan({ ...north, way: undefined }, 'low'))).toBeLessThan(9);
  });

  test('never more than was promised, and always 8 degrees around the ship', () => {
    // Every start and every direction, with a bend after two days, also across 180 degrees.
    for (let i = 0; i < 400; i++) {
      const [lon, lat, course] = [((i * 47) % 360) - 180, ((i * 31) % 140) - 70, (i * 77) % 360];
      const [x, y] = [Math.sin(course), Math.cos(course)];
      const line: LonLat[] = [[lon, lat], [lon + 10 * x, Math.max(-75, Math.min(75, lat + 10 * y))], [lon + 60 * y, Math.max(-75, Math.min(75, lat - 40 * x))]];
      for (const [level, most] of [['normal', 36], ['low', 16]] as const) {
        const p = plan(week(line, 8 + (i % 14)), level);
        const why = `${level} ${JSON.stringify(line)}`;
        expect(blocks(p), why).toBeLessThanOrEqual(most);
        expect(blocks(p), why).toBeGreaterThanOrEqual(most - 1);
        expect((p.box.west + 180) % 8 + ((p.box.south + 90) % 8), why).toBe(0);
        expect(p.box.west, why).toBeGreaterThanOrEqual(-180);
        expect(p.box.west, why).toBeLessThan(180);
        expect(least(p, [{ lon, lat }]), why).toBeGreaterThanOrEqual(8);
      }
    }
  });
});

describe('the ship as the saver needs it', () => {
  const at = (toGo?: number) => (ms: number): ShipNow => ({ lon: (ms - NOW) / HOUR, lat: 0, course: 90, speedKn: 12, sure: 'estimated', since: NOW, radiusNm: 0, miles: 0, toGo });

  test('has its places for the next seven days when it follows a route', () => {
    const { way, ...ship } = sailing(at(3000), NOW)!;
    expect(ship).toEqual({ lon: 0, lat: 0, course: 90, speedKn: 12 });
    expect(way).toHaveLength(29);
    expect(way!.slice(0, 3)).toEqual([{ lon: 0, lat: 0 }, { lon: 6, lat: 0 }, { lon: 12, lat: 0 }]);
    expect(way!.at(-1)!.lon).toBe(7 * 24);
  });

  test('has none without a route, and is nothing while nobody knows where it is', () => {
    expect(sailing(at(), NOW)).toEqual({ lon: 0, lat: 0, course: 90, speedKn: 12 });
    expect(sailing(() => null, NOW)).toBeNull();
  });
});
