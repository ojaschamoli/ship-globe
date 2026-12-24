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
