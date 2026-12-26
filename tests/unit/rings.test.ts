import { describe, expect, test } from 'vitest';
import type { LonLat } from '../../src/route/arc';
import { putRing, ringsOn, takeRing, type Ring } from '../../src/route/rings';
import { Way } from '../../src/route/way';
import type { Place } from '../../src/ship/rhumb';

/** A flat screen of 400 by 400 with ten pixels for a degree and a place in its middle. */
const screen = (lon: number, lat: number, scale = 10) => (place: Place) => {
  const [x, y] = [200 + (place.lon - lon) * scale, 200 - (place.lat - lat) * scale];
  return x >= 0 && x <= 400 && y >= 0 && y <= 400 ? { x, y } : null;
};
const east = new Way(Array.from({ length: 31 }, (_, i): LonLat => [i, 0]));
const place = (ring: Ring): number[] => [ring.place.lon, ring.place.lat].map((v) => Math.round(v * 10) / 10);

describe('the rings on the route', () => {
  test('one lies in the middle of a way that nobody has moved', () => {
    const rings = ringsOn(east, [], screen(15, 0));
    expect(rings.map(({ moved, at }) => [moved, at])).toEqual([[false, 0]]);
    expect(place(rings[0])[0]).toBeCloseTo(15, 0);
  });

  test('lie on the moved points, and on every stretch between them', () => {
    const rings = ringsOn(east, [[12, 0]], screen(15, 0));
    expect(rings.map(({ moved, at }) => [moved, at])).toEqual([[true, 0], [false, 0], [false, 1]]);
    expect(rings.map((ring) => Math.round(ring.place.lon))).toEqual([12, 6, 21]);
  });

  test('only what is in sight counts', () => {
    // From 25° E on, with the port at 30° E.
    const [ring] = ringsOn(east, [], screen(45, 0));
    expect(ring).toBeUndefined();
    const [near] = ringsOn(east, [], screen(30, 0));
    expect(place(near)[0]).toBeCloseTo(20, 0);
  });

  test('what the ship has sailed has no ring', () => {
    const [ring] = ringsOn(east, [], screen(15, 0), 600);
    expect(place(ring)[0]).toBeCloseTo(20, 0);
  });

  test('a short stretch has no room for one', () => {
    expect(ringsOn(east, [[4, 0]], screen(15, 0)).map(({ moved, at }) => [moved, at])).toEqual([[true, 0], [false, 1]]);
    // Closer it has.
    expect(ringsOn(east, [[4, 0]], screen(4, 0, 40)).map(({ moved, at }) => [moved, at])).toEqual([[true, 0], [false, 0], [false, 1]]);
  });

  test('two parts of a stretch in sight: the longer one gets it', () => {
    // Out of the screen in the south and back.
    const way = new Way([[0, 0], [0, -30], [10, -30], [10, 0], [26, 0]]);
    const [ring] = ringsOn(way, [], screen(10, 10));
    expect(ring.place.lon).toBeGreaterThan(9);
  });
});

describe('moving a ring', () => {
  const via: LonLat[] = [[1, 1], [2, 2], [3, 3]];
  const ring = (moved: boolean, at: number): Ring => ({ moved, at, place: { lon: 0, lat: 0 } });

  test('a moved point goes to another place', () => {
    expect(putRing(via, ring(true, 1), [9, 9])).toEqual([[1, 1], [9, 9], [3, 3]]);
  });

  test('a stretch gets a new point, in its order', () => {
    expect(putRing(via, ring(false, 0), [9, 9])).toEqual([[9, 9], ...via]);
    expect(putRing(via, ring(false, 3), [9, 9])).toEqual([...via, [9, 9]]);
  });

  test('a tap takes a moved point away, and leaves a stretch alone', () => {
    expect(takeRing(via, ring(true, 0))).toEqual([[2, 2], [3, 3]]);
    expect(takeRing(via, ring(false, 1))).toBeNull();
  });
});
