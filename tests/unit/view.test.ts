import { describe, expect, test } from 'vitest';
import { CLOSEST, CLOSEST_ZOOM, journeyFor, planetZoom, VIEWS, zoomFor } from '../../src/map/journey';
import { aimBelow, around, glide, isClear, nearestView, Outlook, replaySize, sizeFor, viewBox } from '../../src/map/view';

const [WIDE, HIGH] = [1280, 700];
const size = ({ west, south, east, north }: ReturnType<typeof viewBox>) => [east - west, north - south];

/** What the flat map shows at a zoom, in degrees along the equator. */
const flat = (pixels: number, zoom: number): number => (pixels / (512 * 2 ** zoom)) * 360;

describe('where a place belongs on the map', () => {
  test('is a little above its middle, because the panel below covers more than the one above', () => {
    expect(aimBelow(800, null)).toBe(-24);
  });

  test('is the middle of what an open card leaves free', () => {
    expect(aimBelow(850, { top: 400, bottom: 700 })).toBe(125);
    expect(aimBelow(850, { top: 40, bottom: 700 }), 'never higher than without the card').toBe(-25.5);
  });

  test('is clear of the panels', () => {
    const clear = (x: number, y: number, free: { top: number; bottom: number } | null = null): boolean => isClear({ x, y }, 400, 850, free);
    expect([clear(200, 420), clear(200, 100), clear(200, 760), clear(20, 420), clear(350, 420)]).toEqual([true, false, false, false, false]);
    const open = { top: 400, bottom: 700 };
    expect([clear(200, 550, open), clear(200, 390, open), clear(200, 690, open)], 'a card is open').toEqual([true, false, false]);
  });
});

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

describe('showing a whole route', () => {
  test('its middle has the ends equally far away', () => {
    const { lon, lat, radius } = around([[0, 0], [5, 0], [20, 0]]);
    expect(lon).toBeCloseTo(10, 0);
    expect(lat).toBeCloseTo(0, 1);
    expect(radius).toBeCloseTo(10, 0);
  });

  test('works across 180° and near the ice', () => {
    expect(Math.abs(around([[170, 40], [190, 40]]).lon)).toBeCloseTo(180, 0);
    expect(Math.abs(around([[-175, 40], [175, 40]]).lon)).toBeCloseTo(180, 0);
    const north = around([[0, 80], [90, 80], [180, 80], [270, 80]]);
    expect(north.lat).toBeGreaterThan(88);
    expect(north.radius).toBeCloseTo(10, 0);
  });

  test('a long one shows on the planet, a short one on the weather map', () => {
    expect(sizeFor(70)).toBe(0);
    expect(sizeFor(16)).toBeGreaterThan(1);
    // Nothing in between, where the one turns into the other.
    for (let radius = 0.05; radius < 90; radius *= 1.1) expect(sizeFor(radius) <= 1.2 || sizeFor(radius) >= 2.3).toBe(true);
    expect(sizeFor(3)).toBeCloseTo(3.6, 1);
    expect(sizeFor(0)).toBe(6.2);
  });
});

describe('the closest view to what is asked for', () => {
  const [HEIGHT, journey] = [915, journeyFor(412, 915)];
  const nearest = (lat: number, size: number) => nearestView({ lon: 10, lat, zoom: zoomFor(journey.fit + size, lat) }, HEIGHT, journey);

  test('the planet and the weather map show any sea in the middle', () => {
    for (const lat of [-78, -40, 0, 42, 78]) {
      for (const size of [0, 1, 2.5, 4.3, 6.2]) expect(nearest(lat, size)).toEqual({ lon: 10, lat, zoom: zoomFor(journey.fit + size, lat) });
    }
  });

  test('the flat map does not end on the screen', () => {
    const { lat, zoom } = nearest(84.9, 9);
    const world = 512 * 2 ** zoom;
    const y = (0.5 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / (2 * Math.PI)) * world;
    expect(y).toBeCloseTo(HEIGHT / 2, 3);
    expect(nearest(-84.9, 9).lat).toBeCloseTo(-lat, 6);
  });

  test('has a limit further out and closer', () => {
    expect(planetZoom(nearest(60, -20).zoom, 60)).toBeCloseTo(-2, 6);
    expect(nearest(0, 20).zoom).toBe(CLOSEST_ZOOM);
    expect(Math.abs(nearest(90, 0).lat)).toBeLessThan(86);
  });
});

describe('the view of a replay', () => {
  test('has the planet close by on a long voyage, and the coasts on a short one', () => {
    expect(replaySize(60)).toBe(0.5);
    expect(replaySize(36)).toBe(0.5);
    // Between the planet and the map there is nothing good to look at.
    expect(replaySize(12)).toBe(1.2);
    expect(replaySize(2)).toBeCloseTo(sizeFor(2), 9);
    expect(replaySize(0.01)).toBe(CLOSEST);
  });

  test('glides after the ship, the short way round', () => {
    let here = { lon: 179, lat: 10 };
    const ship = { lon: 181, lat: 12 };
    const first = glide(here, ship, 1 / 60);
    expect(first.lon).toBeGreaterThan(179);
    expect(first.lon).toBeLessThan(179.4);
    for (let i = 0; i < 60; i++) here = glide(here, ship, 1 / 60);
    expect(Math.abs(here.lon - 181)).toBeLessThan(0.02);
    expect(Math.abs(here.lat - 12)).toBeLessThan(0.02);
    expect(glide({ lon: -179, lat: 0 }, { lon: 539, lat: 0 }, 10).lon).toBeCloseTo(-181, 6);
  });

  test('does as much in one long step as in many short ones, and never too much', () => {
    const [from, to] = [{ lon: 0, lat: 0 }, { lon: 30, lat: 0 }];
    let here = from;
    for (let i = 0; i < 10; i++) here = glide(here, to, 0.02);
    expect(glide(from, to, 0.2).lon).toBeCloseTo(here.lon, 6);
    expect(glide(from, to, 1000).lon).toBeCloseTo(30, 6);
  });

  test('stays off the poles', () => {
    expect(glide({ lon: 0, lat: 79 }, { lon: 0, lat: 88 }, 100).lat).toBe(80);
  });
});
