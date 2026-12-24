import { describe, expect, test } from 'vitest';
import { journeyFor, VIEWS, zoomFor } from '../../src/map/journey';
import { Outlook, viewBox } from '../../src/map/view';

const [WIDE, HIGH] = [1280, 700];
const size = ({ west, south, east, north }: ReturnType<typeof viewBox>) => [east - west, north - south];

/** What the flat map shows at a zoom, in degrees along the equator. */
const flat = (pixels: number, zoom: number): number => (pixels / (512 * 2 ** zoom)) * 360;

describe('the part of the world on the screen', () => {
  test('close up, it is what the flat map shows', () => {
    const box = viewBox({ lon: 20, lat: 0, zoom: 10 }, WIDE, HIGH);
    expect(size(box)[0] / flat(WIDE, 10)).toBeCloseTo(1, 2);
    expect(size(box)[1] / flat(HIGH, 10)).toBeCloseTo(1, 2);
    expect((box.west + box.east) / 2).toBeCloseTo(20, 6);
  });

  test('far from the equator it is as wide, but less high', () => {
    const [wide, high] = size(viewBox({ lon: 20, lat: 60, zoom: 10 }, WIDE, HIGH));
    expect(wide / flat(WIDE, 10)).toBeCloseTo(1, 1);
    expect(high / (flat(HIGH, 10) * Math.cos(Math.PI / 3))).toBeCloseTo(1, 1);
  });

  test('further out, where the map bends into a globe, it is never less than either of them shows', () => {
    for (const lat of [0, 35, -60]) {
      const [wide, high] = size(viewBox({ lon: 20, lat, zoom: 5.5 }, WIDE, HIGH));
      expect(wide).toBeGreaterThan(flat(WIDE, 5.5));
      expect(wide).toBeLessThan(flat(WIDE, 5.5) * 1.25);
      expect(high).toBeGreaterThan(flat(HIGH, 5.5) * Math.cos((lat * Math.PI) / 180) * 0.99);
    }
  });

  test('goes on past 180 degrees', () => {
    const { west, east } = viewBox({ lon: 178, lat: 10, zoom: 5 }, WIDE, HIGH);
    expect(west).toBeLessThan(178);
    expect(east).toBeGreaterThan(182);
  });

  test('of the whole planet it is one half, less what lies behind the edge', () => {
    const { fit } = journeyFor(WIDE, HIGH);
    const { west, south, east, north } = viewBox({ lon: 0, lat: 0, zoom: fit }, WIDE, HIGH);
    expect(east).toBeGreaterThan(65);
    expect(east).toBeLessThan(90);
    expect([west, south]).toEqual([-east, -north].map((v) => expect.closeTo(v, 5)));
  });

  test('with a pole in sight it goes the whole way round', () => {
    const { fit } = journeyFor(WIDE, HIGH);
    const north = viewBox({ lon: 30, lat: 60, zoom: zoomFor(fit + 1, 60) }, WIDE, HIGH);
    expect([north.north, north.east - north.west]).toEqual([90, 360]);
    const south = viewBox({ lon: 30, lat: -60, zoom: zoomFor(fit + 1, -60) }, WIDE, HIGH);
    expect([south.south, south.east - south.west]).toEqual([-90, 360]);
  });
});

describe('which view to have weather for', () => {
  const journey = journeyFor(WIDE, HIGH);
  const ship = { lon: 4, lat: 52 };
  const at = (size: number, lon = 20, lat = 10) => ({ lon, lat, zoom: zoomFor(journey.fit + size, lat) });
  const seaOfTheShip = at(VIEWS[1], ship.lon, ship.lat);

  test('on the planet it is the sea around the ship, where the owner goes next', () => {
    expect(new Outlook().next(at(0), null, ship, journey, 0)).toEqual(seaOfTheShip);
    expect(new Outlook().next(at(0), null, null, journey, 0)).toBeNull();
  });

  test('during a flight it is the place where the flight ends', () => {
    const outlook = new Outlook();
    const there = at(VIEWS[2], 100, 0);
    for (const [i, size] of [0, 1, 2, 3].entries()) expect(outlook.next(at(size), there, ship, journey, i * 16)).toBe(there);
    expect(outlook.next(at(4), at(0), ship, journey, 80)).toEqual(seaOfTheShip);
  });

  test('moved sideways it follows at once', () => {
    const outlook = new Outlook();
    for (let i = 0; i < 5; i++) expect(outlook.next(at(3, 20 + i), null, ship, journey, i * 16)).toEqual(at(3, 20 + i));
  });

  test('while two fingers zoom it waits, because most of what they pass is never looked at', () => {
    const outlook = new Outlook();
    outlook.next(at(2.5), null, ship, journey, 0);
    let now = 1000;
    for (let size = 2.6; size < 5; size += 0.05) expect(outlook.next(at(size), null, ship, journey, (now += 16))).toBeNull();
    expect(outlook.next(at(5), null, ship, journey, now + 100)).toBeNull();
    expect(outlook.next(at(5), null, ship, journey, now + 360)).toEqual(at(5));
  });
});
