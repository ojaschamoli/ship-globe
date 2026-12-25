import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, test } from 'vitest';
import { Orbit, type Stand } from '../../src/ship3d/orbit';

const FOV = 40;
const SHIPS = [{ length: 60, beam: 10 }, { length: 183, beam: 32 }, { length: 333, beam: 60 }];
/** What is left for the picture above the time slider: phone, small tablet, tablet, tablet on its side, phone on its side. */
const SCREENS = [[360, 590], [412, 700], [800, 1070], [1280, 610], [800, 270]] as const;
const of = (ship = SHIPS[1], [width, height]: readonly [number, number] = SCREENS[0]): Orbit => {
  const orbit = new Orbit(ship);
  orbit.fit(width / height, FOV);
  orbit.start('starboard');
  return orbit;
};
/** Degrees from the bow, clockwise as seen from above. */
const around = ({ eye }: Stand): number => ((Math.atan2(eye[0], eye[2]) * 180) / Math.PI + 360) % 360;
const away = ({ eye, at }: Stand): number => Math.hypot(...eye.map((v, i) => v - at[i]));
const rest = (orbit: Orbit): Stand => {
  orbit.release();
  for (let i = 0; i < 300; i++) orbit.tick(1 / 60);
  return orbit.stand;
};

describe('one finger', () => {
  test('walks the camera around the ship, against the finger', () => {
    const orbit = of();
    const before = orbit.stand;
    // Whoever pushes the ship to the right sees more of its other end: the camera has gone to the left.
    for (let i = 0; i < 10; i++) orbit.drag(0.02, 0);
    expect(around(orbit.stand) - around(before)).toBeGreaterThan(20);
    expect(orbit.stand.eye[1]).toBeCloseTo(before.eye[1], 6);
  });

  test('goes all the way round, as often as the owner likes', () => {
    const orbit = of();
    const seen = new Set<number>();
    for (let i = 0; i < 200; i++) {
      orbit.drag(0.03, 0);
      seen.add(Math.floor(around(orbit.stand) / 30));
    }
    expect(seen.size).toBe(12);
  });

  test('lifts the camera until it looks down on the deck, and never over the top', () => {
    const orbit = of();
    const { eye } = orbit.stand;
    orbit.drag(0, 0.1);
    expect(orbit.stand.eye[1]).toBeGreaterThan(eye[1] + 5);
    for (let i = 0; i < 100; i++) orbit.drag(0, 0.1);
    const { eye: high, at } = orbit.stand;
    const steep = (Math.atan2(high[1] - at[1], Math.hypot(high[0] - at[0], high[2] - at[2])) * 180) / Math.PI;
    expect(steep).toBeGreaterThan(65);
    expect(steep).toBeLessThan(86);
  });

  test.each([0, 2.1, 8, 14])('never goes under the waves of a %s m sea', (metres) => {
    const orbit = of();
    orbit.sea = metres;
    for (const [out, scale] of [[0, 1], [30, 0.9], [60, 1.1]]) {
      for (let i = 0; i < out; i++) orbit.pinch(scale);
      for (let i = 0; i < 100; i++) orbit.drag(0.01, -0.1);
      // The highest crest of an hour is about as high above still water as the significant height says.
      expect(orbit.stand.eye[1]).toBeGreaterThan(metres + 1.5);
      expect(rest(orbit).eye[1]).toBeGreaterThan(metres + 1.5);
    }
  });

  test('lets go gently: the camera glides on a little and comes to rest', () => {
    const orbit = of();
    for (let i = 0; i < 10; i++) {
      orbit.drag(0.01, 0);
      orbit.tick(1 / 60);
    }
    orbit.release();
    const before = around(orbit.stand);
    orbit.tick(1 / 60);
    const first = around(orbit.stand) - before;
    expect(first).toBeGreaterThan(0.3);
    const after = around(rest(orbit)) - before;
    expect(after).toBeGreaterThan(first * 3);
    expect(after).toBeLessThan(60);
    const still = around(orbit.stand);
    orbit.tick(1);
    expect(around(orbit.stand)).toBeCloseTo(still, 2);
  });

  test('a finger that stops before it lifts leaves the camera where it is', () => {
    const orbit = of();
    for (let i = 0; i < 10; i++) {
      orbit.drag(0.01, 0);
      orbit.tick(1 / 60);
    }
    for (let i = 0; i < 20; i++) orbit.tick(1 / 60);
    const before = around(orbit.stand);
    expect(around(rest(orbit))).toBeCloseTo(before, 1);
  });
});

describe('two fingers', () => {
  test('move the camera closer and further away', () => {
    const orbit = of();
    const before = away(orbit.stand);
    orbit.pinch(1.5);
    const near = away(orbit.stand);
    expect(near).toBeLessThan(before * 0.8);
    orbit.pinch(1 / 1.5);
    expect(away(orbit.stand)).toBeCloseTo(before, 3);
  });

  test.each(SHIPS)('never bring the camera into a ship of $length m', (ship) => {
    const orbit = of(ship);
    for (let i = 0; i < 40; i++) orbit.pinch(1.2);
    // The hull with everything on its deck, and the house with its mast at the stern.
    const boxes = [{ from: -0.5, to: 0.5, high: 0.16 }, { from: -0.5, to: -0.28, high: 0.27 }];
    for (let turn = 0; turn < 260; turn++) {
      orbit.drag(4 / 150, 0);
      for (let i = 0; i < 40; i++) orbit.drag(0, -0.1);
      for (let rise = 0; rise < 24; rise++) {
        orbit.drag(0, 0.05);
        const [x, y, z] = orbit.stand.eye;
        const { length, beam } = ship;
        const clear = Math.min(...boxes.map(({ from, to, high }) => Math.hypot(Math.max(0, Math.abs(x) - beam / 2), Math.max(0, y - high * length), Math.max(0, from * length - z, z - to * length))));
        expect(clear).toBeGreaterThan(4);
      }
    }
  });

  test('further out than the last distance ask to leave', () => {
    const orbit = of();
    let asked = 0;
    let far = 0;
    for (let i = 0; i < 40 && !asked; i++) {
      if (orbit.pinch(0.93)) asked = i;
      else far = away(orbit.stand);
    }
    expect(asked).toBeGreaterThan(5);
    // Whoever only goes a little too far does not leave, and comes back to the last distance.
    const other = of();
    let last = 0;
    while (last < far * 0.97) {
      expect(other.pinch(0.99)).toBe(false);
      last = away(other.stand);
    }
    const back = away(rest(other));
    expect(back).toBeLessThan(last * 0.98);
    expect(other.pinch(0.99)).toBe(false);
  });
});

describe('the first look', () => {
  /** Where a place on the ship is on the screen: -1 to 1 from left to right and from bottom to top. */
  const seen = ({ eye, at }: Stand, aspect: number, place: number[]): [number, number] => {
    const camera = new PerspectiveCamera(FOV, aspect, 1, 60_000);
    camera.position.set(eye[0], eye[1], -eye[2]);
    camera.lookAt(at[0], at[1], -at[2]);
    camera.updateMatrixWorld();
    const { x, y } = new Vector3(place[0], place[1], -place[2]).project(camera);
    return [x, y];
  };

  for (const ship of SHIPS) for (const screen of SCREENS) {
    test(`a ship of ${ship.length} m fills a screen of ${screen.join(' by ')} without being cut off`, () => {
      const orbit = of(ship, screen);
      const { length, beam } = ship;
      const hull = [-1, 1].flatMap((side) => [-0.5, 0.42].map((along) => [side * beam * 0.5, 0.05 * length, along * length]));
      const corners = [...hull, [0, 0.06 * length, 0.5 * length], [0, 0.24 * length, -0.4 * length]].map((place) => seen(orbit.stand, screen[0] / screen[1], place));
      const [xs, ys] = [0, 1].map((k) => corners.map((c) => c[k]));
      for (const v of [...xs, ...ys]) expect(Math.abs(v)).toBeLessThan(0.97);
      const [wide, high] = [xs, ys].map((v) => (Math.max(...v) - Math.min(...v)) / 2);
      expect(Math.max(wide, high)).toBeGreaterThan(0.55);
      // In the middle of the picture, more or less.
      expect(Math.abs(Math.max(...xs) + Math.min(...xs)) / 2).toBeLessThan(0.16);
    });
  }

  test('is at the bow, from the side that the owner is told to stand on', () => {
    const orbit = of();
    expect(around(orbit.stand)).toBeGreaterThan(15);
    expect(around(orbit.stand)).toBeLessThan(60);
    orbit.start('port');
    expect(around(orbit.stand)).toBeGreaterThan(300);
    expect(around(orbit.stand)).toBeLessThan(345);
  });

  test('turning the device keeps the ship on the screen', () => {
    const orbit = of(SHIPS[1], SCREENS[3]);
    const before = around(orbit.stand);
    orbit.fit(SCREENS[2][0] / SCREENS[2][1], FOV);
    expect(Math.abs(around(orbit.stand) - before)).toBeLessThan(15);
    const [x] = seen(orbit.stand, SCREENS[2][0] / SCREENS[2][1], [0, 10, 88]);
    expect(Math.abs(x)).toBeLessThan(0.97);
  });
});
