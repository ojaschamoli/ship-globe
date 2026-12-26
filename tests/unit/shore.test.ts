import { describe, expect, test } from 'vitest';
import { type Chart, LAND, packLanes, readLanes, SHALLOW, walk } from '../../src/route/lanes';
import { Shore } from '../../src/route/shore';
import type { LonLat } from '../../src/route/arc';
import { type Patch, world } from './route-world';

const chart = (...patches: Patch[]) => readLanes(packLanes(world(...patches))).chart;
const open = chart();

/** What a ship meets on the way, in every cell that it goes through, and in those that it only touches. */
function under(map: Chart, way: LonLat[], touch = true): number[] {
  const seen: number[] = [];
  for (let i = 1; i < way.length; i++) walk(way[i - 1], way[i], (x, y, share) => (touch || share > 1e-6 ? seen.push(map.kind(x, y)) : 1) > 0);
  return seen;
}

describe('the ways from a place to the sea around it', () => {
  test('are as long as they are on the planet', () => {
    const shore = new Shore(open, [30, 60]);
    expect(shore.cost([32, 60])).toBeGreaterThan(59);
    expect(shore.cost([32, 60])).toBeLessThan(63);
    expect(shore.cost([30, 63])).toBeCloseTo(180, 0);
    expect(shore.cost([33, 61.7])).toBeLessThan(140);
    expect(shore.cost([30, 64])).toBe(Infinity);
    expect(shore.cost([-150, 60])).toBe(Infinity);
  });

  test('lead around land', () => {
    const wall: Patch = [30.5, 58, 30.7, 61, LAND];
    const map = chart(wall);
    const shore = new Shore(map, [30, 60]);
    // North about: 60 miles up, over the end of the wall, and down again.
    expect(shore.cost([31.2, 60])).toBeGreaterThan(122);
    expect(shore.cost([31.2, 60])).toBeLessThan(150);
    const way = shore.way([31.2, 60]);
    expect(under(map, way)).not.toContain(LAND);
    // Straight up, over the end and down: that takes few points.
    expect(way.length).toBeGreaterThan(2);
    expect(way.length).toBeLessThan(8);
    expect(new Shore(open, [30, 60]).way([31.2, 60.7])).toHaveLength(2);
  });

  test('cross land from a berth to the nearest water, and never again', () => {
    // The berth lies 0.2° inland. Behind the water is a bar of land, 0.1° wide and very long.
    const map = chart([0, 0, 0.3, 10, LAND], [0.8, 0, 0.9, 10, LAND]);
    const shore = new Shore(map, [0.1, 5]);
    const [berth, water, ...rest] = shore.way([0.6, 5]);
    expect(map.at(...berth)).toBe(LAND);
    expect(under(map, [water, ...rest])).not.toContain(LAND);
    expect(water[0] - berth[0]).toBeLessThan(0.3);
    expect(shore.cost([0.6, 5])).toBeLessThan(800);
    expect(shore.cost([1.2, 5])).toBe(Infinity);
  });

  test('leave a berth on the side where the water is, even when that is the longer way', () => {
    // An island 18 miles wide and 72 miles long. The berth lies 4 miles from its western shore.
    const map = chart([10, 0, 10.3, 1.2, LAND]);
    const [berth, water, ...rest] = new Shore(map, [10.07, 0.6]).way([10.6, 0.6]);
    expect(berth).toEqual([10.07, 0.6]);
    expect(water[0]).toBeLessThan(10);
    expect(under(map, [water, ...rest])).not.toContain(LAND);
  });

  test('touch no land in a maze of small islands, wherever in its cell a place lies', () => {
    // The same numbers in every run.
    let seed = 7;
    const random = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const cell = (): number => Math.floor(random() * 40) / 20;
    const islands = Array.from({ length: 420 }, (): Patch => {
      const [x, y] = [cell(), cell()];
      return [x, y, x + 0.05, y + 0.05, LAND];
    });
    const map = chart(...islands);
    // Places in the middle of cells, and right on their edges and corners.
    const place = (): LonLat => {
      for (;;) {
        const spot: LonLat = [cell() + Math.floor(random() * 5) / 80, cell() + Math.floor(random() * 5) / 80];
        if (map.at(...spot) !== LAND) return spot;
      }
    };
    let ways = 0;
    for (let i = 0; i < 25; i++) {
      const shore = new Shore(map, place());
      for (let k = 0; k < 12; k++) {
        const way = shore.way(place());
        if (!way.length) continue;
        ways++;
        expect(under(map, way).includes(LAND) ? way : 'on water').toBe('on water');
      }
    }
    expect(ways).toBeGreaterThan(150);
  });

  test('do not start far inland', () => {
    const shore = new Shore(chart([0, 0, 8, 8, LAND]), [4, 7]);
    expect(shore.cost([4, 8.2])).toBe(Infinity);
    expect(shore.way([4, 8.2])).toEqual([]);
  });

  test('keep off a bank, unless the way around it is much longer', () => {
    const bank = chart([1, -0.5, 1.5, 0.5, SHALLOW]);
    expect(under(bank, new Shore(bank, [0.7, 0]).way([1.8, 0]), false)).not.toContain(SHALLOW);
    const bar = chart([1, -4, 1.1, 4, SHALLOW]);
    expect(new Shore(bar, [0.7, 0]).cost([1.4, 0])).toBeLessThan(70);
  });

  test('go on across 180°', () => {
    const shore = new Shore(open, [179.5, -10]);
    expect(shore.cost([-179.5, -10])).toBeLessThan(62);
    const way = shore.way([-179.5, -10]);
    for (let i = 1; i < way.length; i++) expect(Math.abs(way[i][0] - way[i - 1][0])).toBeLessThan(2);
    expect(way.at(-1)![0]).toBeCloseTo(180.5, 0);
  });

  test('are as good from the other end', () => {
    const map = chart([30.5, 58, 30.7, 61, LAND], [31, 60.5, 31.4, 61.4, SHALLOW]);
    const ends: LonLat[] = [[30, 60], [31.8, 60.9]];
    expect(new Shore(map, ends[0]).cost(ends[1])).toBeCloseTo(new Shore(map, ends[1]).cost(ends[0]), 0);
  });
});
