import { describe, expect, test } from 'vitest';
import { above, cameraAt, fly, type Camera } from '../../src/ship3d/flight';

const DEG = Math.PI / 180;
/** Where the camera looks, as it stands in a world of east, up and south. */
const sight = ({ heading, down }: Camera): number[] => [Math.sin(heading) * Math.cos(down), -Math.sin(down), -Math.cos(heading) * Math.cos(down)];
const STAND = { eye: [100, 30, 180], at: [0, 14, 40] } as const;
const stand = { eye: [...STAND.eye], at: [...STAND.at] } as { eye: [number, number, number]; at: [number, number, number] };

describe('from the ship\'s own directions to those of the world', () => {
  test('a ship heading north has its bow in the north and starboard in the east', () => {
    const { eye } = cameraAt(stand, 0);
    expect(eye.map(Math.round)).toEqual([100, 30, -180]);
  });

  test('a ship heading east has its bow in the east and starboard in the south', () => {
    const { eye } = cameraAt(stand, 90);
    expect(eye.map(Math.round)).toEqual([180, 30, 100]);
  });

  test.each([0, 37, 90, 200, 359])('on course %s the camera looks at what it should', (course) => {
    const camera = cameraAt(stand, course);
    const target = cameraAt({ eye: stand.at, at: stand.eye }, course).eye;
    const way = target.map((v, i) => v - camera.eye[i]);
    const long = Math.hypot(...way);
    sight(camera).forEach((v, i) => expect(v).toBeCloseTo(way[i] / long, 6));
  });
});

describe('the flight from the map to the ship', () => {
  const map = above({ width: 360, height: 590, fov: 40, ship: { length: 183, x: 180, y: 300, pixels: 58 } });

  test('begins straight above, north up, with the ship as long as its picture on the map', () => {
    expect(map.down).toBeCloseTo(90 * DEG);
    expect(map.heading).toBe(0);
    // So many metres are on the screen from top to bottom.
    const metres = 2 * map.eye[1] * Math.tan(20 * DEG);
    expect((183 / metres) * 590).toBeCloseTo(58, 3);
  });

  test('begins with the ship where it is on the map', () => {
    const metres = (2 * map.eye[1] * Math.tan(20 * DEG)) / 590;
    expect(-map.eye[0] / metres + 180).toBeCloseTo(180);
    expect(-map.eye[2] / metres + 295).toBeCloseTo(300);
    const aside = above({ width: 360, height: 590, fov: 40, ship: { length: 183, x: 100, y: 200, pixels: 58 } });
    // The ship is left of the middle and above it: the camera hangs further to the east and to the south.
    expect(aside.eye[0]).toBeGreaterThan(0);
    expect(aside.eye[2]).toBeGreaterThan(0);
  });

  test.each([0, 100, 200, 300])('ends where the camera around the ship is, on course %s', (course) => {
    const end = cameraAt(stand, course);
    const last = fly(map, end, 1);
    last.eye.forEach((v, i) => expect(v).toBeCloseTo(end.eye[i], 6));
    sight(last).forEach((v, i) => expect(v).toBeCloseTo(sight(end)[i], 6));
    const first = fly(map, end, 0);
    first.eye.forEach((v, i) => expect(v).toBeCloseTo(map.eye[i], 6));
  });

  test.each([0, 100, 200, 300])('comes down without a jump, a detour or a dip into the sea, on course %s', (course) => {
    const end = cameraAt(stand, course);
    const steps = Array.from({ length: 101 }, (_, i) => fly(map, end, i / 100));
    for (let i = 1; i < steps.length; i++) {
      const [a, b] = [steps[i - 1], steps[i]];
      expect(b.eye[1]).toBeLessThanOrEqual(a.eye[1] + 1e-6);
      expect(b.eye[1]).toBeGreaterThanOrEqual(end.eye[1] - 1e-6);
      expect(Math.hypot(...b.eye)).toBeLessThan(Math.hypot(...a.eye) * 1.01);
      const turned = Math.acos(Math.min(1, sight(a).reduce((sum, v, k) => sum + v * sight(b)[k], 0)));
      expect(turned / DEG).toBeLessThan(6);
      expect(Math.abs(b.heading - a.heading) / DEG).toBeLessThan(7);
    }
    // Never more than half a turn.
    expect(Math.abs(steps[100].heading) / DEG).toBeLessThan(181);
  });
});
