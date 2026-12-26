import { describe, expect, test } from 'vitest';
import { LAND, packLanes, readLanes, SHALLOW, walk, WATER } from '../../src/route/lanes';
import { world } from './route-world';

describe('a walk along a straight line', () => {
  const cells = (a: [number, number], b: [number, number]) => {
    const seen: [number, number, number][] = [];
    walk(a, b, (x, y, share) => seen.push([x - 3600, y - 1800, Number(share.toFixed(3))]) > 0);
    return seen;
  };

  test('goes through every cell that it touches', () => {
    expect(cells([0.01, -0.02], [0.13, -0.02])).toEqual([[0, 0, 0.333], [1, 0, 0.417], [2, 0, 0.25]]);
    expect(cells([0.13, -0.02], [0.01, -0.02]).map((c) => c[0])).toEqual([2, 1, 0]);
    expect(cells([0.02, 0.02], [0.02, -0.12]).map((c) => c[1])).toEqual([-1, 0, 1, 2]);
    // Flat over two columns: from the first row into the second.
    expect(cells([0.01, -0.03], [0.09, -0.07]).map(([x, y]) => [x, y])).toEqual([[0, 0], [1, 0], [0, 1], [1, 1]].filter(([x, y]) => x + y !== 5));
    expect(cells([0.02, -0.02], [0.02, -0.02])).toEqual([[0, 0, 1]]);
    // It ends on the corner of four cells.
    expect(cells([0.22, -0.18], [0.2, -0.2])).toEqual([[4, 3, 1]]);
    const long = cells([-7.3, 11.2], [3.1, -2.4]);
    expect(long.reduce((sum, c) => sum + c[2], 0)).toBeCloseTo(1, 1);
  });

  test('stops when it is told to', () => {
    let seen = 0;
    expect(walk([0, 0], [10, 0], () => ++seen < 5)).toBe(false);
    expect(seen).toBe(5);
  });
});

describe('the chart with the sea lanes', () => {
  const raw = world([10, -20, 12, 35, LAND], [12, 0, 12.05, 0.05, SHALLOW], [179.95, 50, 180, 51, LAND], [-180, 50, -179.9, 51, SHALLOW], [-180, -90, 180, -89.95, LAND]);
  raw.wide[720 * 1440 - 1] = raw.wide[0] = raw.wide[300 * 1440 + 700] = 1;
  raw.nodes = [[-0.25, 51.5], [179.99, -12.34], [-180, 0], [32.57, 29.93]];
  raw.ways = [[0, 1, null], [2, 1, null], [3, 0, 'suez'], [0, 2, 'panama'], [1, 3, 'babelmandeb']];
  const packed = packLanes(raw);
  const { chart, lon, lat, first, to, pass } = readLanes(packed);

  test('knows land, shallow and deep water', () => {
    expect([chart.at(11, 0), chart.at(9.99, 0), chart.at(10, 0), chart.at(12.01, 0.01), chart.at(12.01, 0.06), chart.at(0, -89.99)]).toEqual([LAND, WATER, LAND, SHALLOW, WATER, LAND]);
  });

  test('goes on across 180°, and ends at the poles', () => {
    expect([chart.at(179.97, 50.5), chart.at(180, 50.5), chart.at(-180, 50.5), chart.at(180.06, 50.5), chart.at(539.97, 50.5), chart.at(-180.02, 50.5)]).toEqual([LAND, SHALLOW, SHALLOW, SHALLOW, LAND, LAND]);
    expect([chart.at(0, 90), chart.at(0, -90)]).toEqual([WATER, LAND]);
  });

  test('knows where straight ways are safe', () => {
    expect([chart.isWide(-179.9, 89.9), chart.isWide(179.9, -89.9), chart.isWide(-4.9, 14.9), chart.isWide(-4.7, 14.9)]).toEqual([true, true, true, false]);
  });

  /** Where the ways from a crossing lead, and through which passage. */
  const from = (at: [number, number]) => {
    const i = [...lon].findIndex((x, k) => Math.abs(x - at[0]) < 0.003 && Math.abs(lat[k] - at[1]) < 0.003);
    return Array.from({ length: first[i + 1] - first[i] }, (_, k) => first[i] + k).map((k) => [Number(lon[to[k]].toFixed(2)), Number(lat[to[k]].toFixed(2)), pass[k]]).sort((a, b) => Number(a[0]) - Number(b[0]));
  };

  test('leads from every crossing in both directions', () => {
    expect(from([-0.25, 51.5])).toEqual([[-180, 0, 'panama'], [32.57, 29.93, 'suez'], [179.99, -12.34, null]]);
    expect(from([179.99, -12.34])).toEqual([[-180, 0, null], [-0.25, 51.5, null], [32.57, 29.93, 'babelmandeb']]);
    expect(from([-180, 0])).toHaveLength(2);
    expect(from([32.57, 29.93])).toHaveLength(2);
  });

  test('says when the file is not complete', () => {
    expect(() => readLanes(packed.subarray(0, packed.length - 3))).toThrow('not complete');
    expect(() => readLanes(packed.subarray(0, 500))).toThrow('not complete');
  });
});
