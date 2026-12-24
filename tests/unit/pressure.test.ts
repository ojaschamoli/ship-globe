import { expect, test } from 'vitest';
import { highsAndLows } from '../../src/weather/pressure';

const grid = { width: 360, height: 181, lat0: -90, latStep: 1, lon0: -180, lonStep: 1 };

/** Quiet air with a deep low at 55 N 30 W, a high at 35 N 179 E and a ripple too small to matter. */
const field = Float32Array.from({ length: 360 * 181 }, (_, i) => {
  const [lon, lat] = [(i % 360) - 180, Math.floor(i / 360) - 90];
  const bump = (la: number, lo: number, size: number, hPa: number) => {
    const east = (((lon - lo + 540) % 360) - 180) * Math.cos((lat * Math.PI) / 180);
    return hPa * Math.exp(-((lat - la) ** 2 + east ** 2) / size ** 2);
  };
  return 1012 + bump(55, -30, 8, -50) + bump(35, 179, 9, 24) + bump(-20, 60, 3, -1);
});

test('finds the storm and the high, across 180 degrees too, and nothing else', () => {
  const found = highsAndLows(grid, field);
  expect(found).toHaveLength(2);
  const low = found.find((f) => !f.high)!;
  const high = found.find((f) => f.high)!;
  expect([low.lon, low.lat, Math.round(low.hPa)]).toEqual([-30, 55, 962]);
  expect([high.lat, Math.round(high.hPa)]).toEqual([35, 1036]);
  expect(Math.abs(((high.lon - 179 + 540) % 360) - 180)).toBeLessThanOrEqual(1);
});

test('marks nothing at the edge of a window, where the air beyond is not known', () => {
  /** The same air, seen through a window. */
  const through = (west: number, south: number, size: number) => {
    const g = { width: size, height: size, lat0: south, latStep: 1, lon0: west, lonStep: 1 };
    const cells = Float32Array.from({ length: size * size }, (_, i) => field[(Math.floor(i / size) + south + 90) * 360 + (((i % size) + west + 180) % 360)]);
    return highsAndLows(g, cells);
  };
  // The storm at 55 N 30 W is well inside, then cut by the western edge, then just beyond it: the deepest cell of the last two is no centre.
  expect(through(-60, 30, 50).map((c) => [c.lon, c.lat, c.high])).toEqual([[-30, 55, false]]);
  expect(through(-33, 30, 50)).toEqual([]);
  expect(through(-28, 30, 50)).toEqual([]);
  // Across 180 degrees a window goes on in the same direction.
  expect(through(160, 15, 40).map((c) => [c.lat, c.high])).toEqual([[35, true]]);
});

test('looks past cells that are not there', () => {
  const holes = field.map((v, i) => (Math.floor(i / 360) - 90 > 60 ? NaN : v));
  expect(highsAndLows(grid, holes).filter((c) => c.lat > 0 && !c.high)).toEqual([]);
  expect(highsAndLows(grid, holes).filter((c) => c.high)).toHaveLength(1);
});
