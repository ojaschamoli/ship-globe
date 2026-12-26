import { describe, expect, test } from 'vitest';
import type { LonLat } from '../../src/route/arc';
import { Way } from '../../src/route/way';
import { between, sail } from '../../src/ship/rhumb';

const place = ([lon, lat]: LonLat) => ({ lon, lat });

describe('the way ahead', () => {
  const way = new Way([[0, 0], [10, 0], [10, 5], [4, 5]]);

  test('knows its miles, and the place and course after some of them', () => {
    expect(way.miles).toBeCloseTo(600 + 300 + 360 * Math.cos((5 * Math.PI) / 180), 1);
    expect(way.at(0)).toMatchObject({ lon: 0, lat: 0, course: 90 });
    expect(way.at(300).lon).toBeCloseTo(5, 6);
    expect(way.at(750).lat).toBeCloseTo(2.5, 6);
    expect(way.at(750).course).toBeCloseTo(0, 6);
    expect(way.at(1000)).toMatchObject({ lat: 5 });
    expect(way.at(1000).course).toBeCloseTo(270, 6);
  });

  test('ends at the port, and does not begin before the ship', () => {
    expect(way.at(5000).lon).toBeCloseTo(4, 6);
    expect(way.at(5000).course).toBeCloseTo(270, 6);
    expect(way.at(-20)).toMatchObject({ lon: 0, lat: 0 });
  });

  test('goes on across 180°', () => {
    const pacific = new Way([[170, 40], [179, 40], [-178, 40], [-170, 38]]);
    expect(pacific.miles).toBeCloseTo(between(place([170, 40]), place([182, 40])).miles + between(place([-178, 40]), place([-170, 38])).miles, 1);
    const there = pacific.at(between(place([170, 40]), place([181, 40])).miles);
    expect(((there.lon % 360) + 360) % 360).toBeCloseTo(181, 4);
    expect(there.course).toBeCloseTo(90, 6);
    // No step runs back around the planet.
    const line = pacific.line;
    for (let i = 1; i < line.length; i++) expect(Math.abs(line[i][0] - line[i - 1][0])).toBeLessThan(13);
    expect(pacific.nearest({ lon: -179, lat: 40.05 })).toMatchObject({ off: expect.closeTo(3, 1) });
    expect(pacific.nearest({ lon: 181, lat: 40.05 }).miles).toBeCloseTo(pacific.nearest({ lon: -179, lat: 40.05 }).miles, 4);
  });

  test('finds a ship three miles beside it', () => {
    const beside = sail(place([5, 0]), 0, 3);
    const { miles, off } = way.nearest(beside);
    expect(off).toBeCloseTo(3, 2);
    expect(miles).toBeCloseTo(300, 1);
    expect(way.nearest({ lon: -1, lat: 0 })).toMatchObject({ miles: 0, off: expect.closeTo(60, 1) });
    expect(way.nearest({ lon: 3, lat: 5 }).miles).toBeCloseTo(way.miles, 4);
  });

  test('is not cut short where it comes near itself', () => {
    // Out to a point and back on nearly the same line, then on to the south.
    const loop = new Way([[0, 0], [5, 0], [5, 0.02], [0, 0.02], [0, -5]]);
    const ship = { lon: 1, lat: 0.02 };
    expect(loop.nearest(ship).miles).toBeCloseTo(60, 0);
    expect(loop.nearest(ship, 350).miles).toBeCloseTo(300 + 1.2 + 240, 0);
    expect(loop.from(ship).miles).toBeGreaterThan(loop.miles - 62);
  });

  test('begins at the ship and joins the line ahead of it', () => {
    const ship = sail(place([5, 0]), 180, 4);
    const rest = way.from(ship);
    expect(rest.line[0]).toEqual([ship.lon, ship.lat]);
    // Not at right angles, and not back.
    expect(rest.at(0).course).toBeGreaterThan(50);
    expect(rest.at(0).course).toBeLessThan(80);
    expect(rest.miles).toBeGreaterThan(way.miles - 300);
    expect(rest.miles).toBeLessThan(way.miles - 300 + 2);
    expect(rest.line.at(-1)).toEqual([4, 5]);
    // Just before the port there is only the port left.
    expect(way.from({ lon: 4.05, lat: 5.05 }).line).toHaveLength(2);
  });

  test('can be a single place', () => {
    const here = new Way([[4, 51.9], [4, 51.9]]);
    expect(here.miles).toBe(0);
    expect(here.at(10)).toMatchObject({ lon: 4, lat: 51.9 });
    expect(Number.isFinite(here.at(10).course)).toBe(true);
    expect(here.nearest({ lon: 4, lat: 52 }).off).toBeCloseTo(6, 1);
  });
});
