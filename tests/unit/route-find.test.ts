import { describe, expect, test } from 'vitest';
import { arcMiles, type LonLat } from '../../src/route/arc';
import { type Route, RouteFinder } from '../../src/route/find';
import { LAND, packLanes, type Raw, readLanes } from '../../src/route/lanes';
import { world } from './route-world';

const place = (lon: number, lat: number) => ({ lon, lat });

/** What must be true of every route. */
function sound(route: Route | null, from: LonLat, to: LonLat): Route {
  expect(route).not.toBeNull();
  const { line, miles } = route!;
  expect(line[0]).toEqual(from);
  expect([((line.at(-1)![0] + 540) % 360) - 180, line.at(-1)![1]]).toEqual([expect.closeTo(to[0], 6), to[1]]);
  let sum = 0;
  for (let i = 1; i < line.length; i++) {
    const leg = arcMiles(line[i - 1], line[i]);
    sum += leg;
    // Long legs are cut, so that they bend with the planet. None runs back around it.
    expect(leg).toBeLessThan(61);
    expect(Math.abs(line[i][0] - line[i - 1][0])).toBeLessThan(10);
  }
  expect(Math.abs(sum - miles)).toBeLessThanOrEqual(miles * 0.001);
  return route!;
}

describe('a route in a small world', () => {
  // A wall from pole to pole with one canal, and a lane along the equator all around the planet.
  const raw: Raw = world([9, -90, 11, 90, LAND], [30, 10, 50, 30, LAND]);
  for (let lon = 12; lon < 369; lon++) raw.nodes.push([lon < 180 ? lon : lon - 360, 0]);
  raw.ways = raw.nodes.map((_, i): Raw['ways'][number] => (i ? [i - 1, i, null] : [raw.nodes.length - 1, 0, 'panama']));
  const lane = raw.nodes.length;
  for (let lat = -45; lat <= 45; lat += 3) for (let lon = -30; lon <= 6; lon += 3) if (lat) raw.nodes.push([lon, lat]);
  // Deep water west of the wall, with a mesh of ways over it.
  const at = new Map(raw.nodes.map((n, i) => [String(n), i]));
  for (const [lon, lat] of raw.nodes.slice(lane)) for (const [x, y] of [[3, 0], [0, 3], [3, 3], [3, -3]]) {
    const next = at.get(String([lon + x, lat + y]));
    if (next !== undefined) raw.ways.push([at.get(String([lon, lat]))!, next, null]);
  }
  for (let y = 80; y < 640; y++) for (let x = 0; x < (180 + 8) * 4; x++) raw.wide[y * 1440 + x] = 1;
  const lanes = readLanes(packLanes(raw));
  const finder = new RouteFinder(lanes);

  test('goes through the passage', () => {
    const { miles, passes } = sound(finder.find({ from: place(1, 1), to: place(19, 1) }), [1, 1], [19, 1]);
    expect(passes).toEqual(['panama']);
    expect(miles).toBeGreaterThan(1085);
    expect(miles).toBeLessThan(1130);
  });

  test('goes around the planet when the owner avoids it', () => {
    const { miles, passes, line } = sound(finder.find({ from: place(1, 1), to: place(19, 1), avoid: { panama: true } }), [1, 1], [19, 1]);
    expect(passes).toEqual([]);
    expect(miles).toBeGreaterThan(20_400);
    expect(miles).toBeLessThan(20_700);
    for (const [lon, lat] of line) expect(lanes.chart.at(lon, lat)).not.toBe(LAND);
    expect(sound(finder.find({ from: place(1, 1), to: place(19, 1), avoid: { suez: true } }), [1, 1], [19, 1]).passes).toEqual(['panama']);
  });

  test('is straight over the wide sea', () => {
    const { miles, line } = sound(finder.find({ from: place(-29, 38), to: place(5, 40) }), [-29, 38], [5, 40]);
    expect(miles / arcMiles([-29, 38], [5, 40])).toBeLessThan(1.001);
    // On the planet that way bends to the north.
    expect(Math.max(...line.map(([, lat]) => lat))).toBeGreaterThan(40.3);
  });

  test('passes the places that the owner chose, in their order', () => {
    const { line, via, miles } = sound(finder.find({ from: place(1, 1), to: place(-20, 1), via: [[-3.123, 30.456], [-10, -20.5]] }), [1, 1], [-20, 1]);
    expect(via).toEqual([[-3.123, 30.456], [-10, -20.5]]);
    const where = via.map((v) => line.findIndex((p) => arcMiles(p, v) < 0.01));
    expect(where[0]).toBeGreaterThan(0);
    expect(where[1]).toBeGreaterThan(where[0]);
    expect(miles).toBeGreaterThan(1750 + 3080 + 1400);
  });

  test('moves a chosen place from the shore to the water', () => {
    const { via } = sound(finder.find({ from: place(1, 1), to: place(-20, 1), via: [[9.21, 5]] }), [1, 1], [-20, 1]);
    expect(lanes.chart.at(...via[0])).not.toBe(LAND);
    expect(arcMiles(via[0], [9.21, 5])).toBeLessThan(18);
    expect(finder.find({ from: place(1, 1), to: place(-20, 1), via: [[40, 20]] })).toBeNull();
  });

  test('does not exist to a place far inland, or where no way leads', () => {
    expect(finder.find({ from: place(1, 1), to: place(40, 20) })).toBeNull();
    expect(finder.find({ from: place(40, 20), to: place(1, 1) })).toBeNull();
    expect(finder.find({ from: place(1, 1), to: place(150, 60) })).toBeNull();
  });

  test('is short to a place close by', () => {
    const { line, miles } = sound(finder.find({ from: place(2, 41), to: place(2.2, 41.1) }), [2, 41], [2.2, 41.1]);
    expect(line).toHaveLength(2);
    expect(miles).toBeCloseTo(arcMiles([2, 41], [2.2, 41.1]), 1);
    expect(sound(finder.find({ from: place(2, 41), to: place(2, 41) }), [2, 41], [2, 41]).miles).toBe(0);
  });
});
