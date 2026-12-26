import { existsSync, readFileSync, statSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { beforeAll, describe, expect, test } from 'vitest';
import { arcMiles, type LonLat } from '../../src/route/arc';
import { type Ask, type Route, RouteFinder } from '../../src/route/find';
import { COLUMNS, FINE, LAND, type Lanes, readLanes, walk } from '../../src/route/lanes';

const FILE = 'public/data/lanes.json';
const place = (lon: number, lat: number) => ({ lon, lat });
const PORTS = {
  Shanghai: place(121.7, 31.35), Rotterdam: place(4.1, 51.95), Singapore: place(103.83, 1.24), Fujairah: place(56.42, 25.2),
  Norfolk: place(-76.33, 36.95), Busan: place(129.07, 35.08), LosAngeles: place(-118.2, 33.72), Vancouver: place(-123.1, 49.29),
  Qingdao: place(120.25, 36.05), Santos: place(-46.31, -23.95), Jubail: place(49.7, 27.05), Houston: place(-95.27, 29.73),
  Yokohama: place(139.68, 35.42), Primorsk: place(28.7, 60.35), Balboa: place(-79.56, 8.95),
};
type Port = keyof typeof PORTS;
/** In a canal a ship is on land, as the chart sees it. */
const CANALS = [[32.2, 29.9, 32.7, 31.4], [-80.1, 8.8, -79.4, 9.5]];

describe.skipIf(!existsSync(FILE) && !process.env.REQUIRE_DATA)('routes over the real seas', () => {
  let lanes: Lanes;
  let finder: RouteFinder;
  beforeAll(() => {
    const { data } = JSON.parse(readFileSync(FILE, 'utf8')) as { data: string };
    lanes = readLanes(gunzipSync(Buffer.from(data, 'base64')));
    finder = new RouteFinder(lanes);
  });

  /** Miles over land: before the ship is on the water, on the way, and to its berth. */
  function dry(line: LonLat[]): [number, number, number] {
    const seen: [land: boolean, miles: number][] = [];
    for (let i = 1; i < line.length; i++) {
      const miles = arcMiles(line[i - 1], line[i]);
      walk(line[i - 1], line[i], (x, y, share) => {
        const [lon, lat] = [((((x % COLUMNS) + COLUMNS) % COLUMNS) + 0.5) / FINE - 180, 90 - (y + 0.5) / FINE];
        const canal = CANALS.some(([west, south, east, north]) => lon > west && lon < east && lat > south && lat < north);
        return seen.push([lanes.chart.kind(x, y) === LAND && !canal, share * miles]) > 0;
      });
    }
    const wet = seen.map(([land]) => !land);
    const [from, to] = [wet.indexOf(true), wet.lastIndexOf(true)];
    const sum = (part: typeof seen): number => part.reduce((all, [land, miles]) => all + (land ? miles : 0), 0);
    return [sum(seen.slice(0, from)), sum(seen.slice(from, to + 1)), sum(seen.slice(to + 1))];
  }

  /** A route that every ship could sail. */
  function sound(ask: Ask): Route {
    const route = finder.find(ask)!;
    expect(route).not.toBeNull();
    const [start, way, end] = dry(route.line);
    expect(start).toBeLessThan(6);
    expect(way).toBeLessThan(0.05);
    expect(end).toBeLessThan(6);
    for (let i = 1; i < route.line.length; i++) expect(Math.abs(route.line[i][0] - route.line[i - 1][0])).toBeLessThan(10);
    return route;
  }

  test('take little room in the app', () => {
    expect(statSync(FILE).size).toBeLessThan(600_000);
  });

  // Distances from published tables.
  test.each<[Port, Port, number, Ask['avoid']?]>([
    ['Shanghai', 'Rotterdam', 10661], ['Shanghai', 'Rotterdam', 13490, { suez: true }], ['Singapore', 'Rotterdam', 8398], ['Fujairah', 'Singapore', 3313],
    ['Norfolk', 'Rotterdam', 3575], ['Busan', 'LosAngeles', 5270], ['Vancouver', 'Qingdao', 5128], ['Santos', 'Rotterdam', 5500],
    ['Jubail', 'Rotterdam', 6550], ['Jubail', 'Rotterdam', 11340, { suez: true }],
  ])('%s to %s is about %i miles', (from, to, known, avoid) => {
    const { miles, passes } = sound({ from: PORTS[from], to: PORTS[to], avoid });
    expect(Math.abs(miles / known - 1)).toBeLessThan(0.04);
    if (avoid?.suez) expect(passes).not.toContain('suez');
  });

  test('go through a canal or stay out of it, as the owner wants', () => {
    const ask = { from: PORTS.Houston, to: PORTS.Yokohama };
    expect(sound(ask).passes).toEqual(['panama']);
    expect(sound({ ...ask, avoid: { panama: true } }).passes).not.toContain('panama');
    const round = sound({ ...ask, avoid: { panama: true, suez: true } });
    expect(round.passes).toEqual([]);
    expect(round.miles).toBeGreaterThan(14_000);
    // Jeddah lies in the Red Sea, so no way leads there that stays out of it.
    const jeddah = { from: PORTS.Fujairah, to: place(39.15, 21.45) };
    expect(sound(jeddah).passes).toEqual(['babelmandeb']);
    expect(finder.find({ ...jeddah, avoid: { suez: true } })).toBeNull();
  });

  test('leave the Baltic by the Great Belt, not through the shallow Sound', () => {
    const { line } = sound({ from: PORTS.Primorsk, to: PORTS.Rotterdam });
    expect(line.some(([lon, lat]) => lon > 10.4 && lon < 11.4 && lat > 55 && lat < 55.7)).toBe(true);
    expect(line.some(([lon, lat]) => lon > 12.5 && lon < 13 && lat > 55.4 && lat < 55.8)).toBe(false);
  });

  test('pass south of Sri Lanka', () => {
    const { line } = sound({ from: place(80.33, 13.1), to: place(76.23, 9.97) });
    expect(Math.min(...line.map(([, lat]) => lat))).toBeLessThan(6);
  });

  // Nanjing, Baton Rouge, San Lorenzo, Portland, Hamburg, Reni, Manaus.
  test.each([[118.73, 32.08], [-91.19, 30.44], [-60.73, -32.74], [-122.72, 45.6], [9.93, 53.53], [28.3, 45.45], [-60.0, -3.13]])('lead down the river from %f, %f', (lon, lat) => {
    const { line } = sound({ from: place(lon, lat), to: PORTS.Singapore });
    // The first water is right beside the berth, not across the land at the nearest coast.
    expect(arcMiles(line[0], line[1])).toBeLessThan(8);
  });

  test('go to every port that takes tankers', () => {
    const ports = readFileSync('tools/tanker-ports.txt', 'utf8').split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.split(', '));
    expect(ports.length).toBeGreaterThan(600);
    // One in ten is enough here. The tool that makes the file looks at all of them.
    for (const [, lat, lon] of ports.filter((_, i) => i % 10 === 0)) sound({ from: PORTS.Fujairah, to: place(Number(lon), Number(lat)) });
  });

  test('keep the ship on the water when it moves off the route', () => {
    // Points let go on land: on Sicily near the coast, and in the middle of the Sahara.
    const { via, line } = sound({ from: PORTS.Jubail, to: PORTS.Rotterdam, via: [[15.1, 37.2]] });
    expect(arcMiles(via[0], [15.1, 37.2])).toBeLessThan(15);
    expect(Math.min(...line.map((spot) => arcMiles(spot, via[0])))).toBeLessThan(1);
    expect(finder.find({ from: PORTS.Jubail, to: PORTS.Rotterdam, via: [[10, 24]] })).toBeNull();
  });

  test('are found fast enough to follow a finger', () => {
    const started = performance.now();
    for (let i = 0; i < 5; i++) finder.find({ from: PORTS.Houston, to: PORTS.Yokohama, avoid: { panama: true } });
    expect((performance.now() - started) / 5).toBeLessThan(400);
  });
});
