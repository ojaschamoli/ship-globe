import { describe, expect, test } from 'vitest';
import type { Vec3 } from '../../src/astro/sun';
import { brightnessOf, glints } from '../../src/starlink/glints';
import { EARTH_KM, eyeAt } from '../../src/starlink/orbit';

/** The satellites, so many km above a place that is so many degrees round the Earth from the owner, who stands at 0°, 0°. */
const above = (...places: [east: number, km: number][]) =>
  Float32Array.from(places.flatMap(([east, km]) => {
    const [a, far] = [(east * Math.PI) / 180, 1 + km / EARTH_KM];
    return [Math.sin(a) * far, 0, Math.cos(a) * far, 0, 0.001, 0];
  }));
const eye = eyeAt(0, 0, 0, 0);
/** The sun, so many degrees below the western horizon of the owner. */
const sun = (below: number): Vec3 => [-Math.cos((below * Math.PI) / 180), 0, -Math.sin((below * Math.PI) / 180)];

describe('the satellites that can be seen now', () => {
  test('are those in the sunlight above the dark', () => {
    const found = glints(above([-3, 480], [40, 480], [0, 480]), [5.5, 5.5, 5.5], 0, eye, sun(12));
    expect(found.map(({ i }) => i)).toEqual([0, 2]);
    expect(found[0].azimuth).toBeCloseTo(270, 0);
    expect(found[1].altitude).toBeGreaterThan(88);
  });

  test('are fainter when they are further away', () => {
    const [near, far] = glints(above([0, 480], [-8, 480]), [5.5, 5.5], 0, eye, sun(12));
    expect(near.magnitude).toBeCloseTo(5.5 + 5 * Math.log10(0.48), 1);
    expect(far.magnitude).toBeGreaterThan(near.magnitude + 1);
  });

  test('are none by day, nor when they are too faint or in the shadow of the Earth', () => {
    expect(glints(above([0, 480]), [5.5], 0, eye, sun(2))).toEqual([]);
    expect(glints(above([0, 480]), [9.5], 0, eye, sun(12))).toEqual([]);
    expect(glints(above([10, 480]), [5.5], 0, eye, sun(40))).toEqual([]);
  });

  test('go on by themselves', () => {
    const [a] = glints(above([0, 480]), [5.5], 0, eye, sun(12));
    const [b] = glints(above([0, 480]), [5.5], 60, eye, sun(12));
    expect(a.altitude - b.altitude).toBeGreaterThan(20);
  });
});

test('a new list of the same length has its own brightness', () => {
  const [old, young] = [[{ magnitude: 5.5 }, { magnitude: 6.2 }], [{ magnitude: 6.2 }, { magnitude: 5.5 }]];
  expect([...brightnessOf(old)].map((m) => +m.toFixed(1))).toEqual([5.5, 6.2]);
  expect([...brightnessOf(young)].map((m) => +m.toFixed(1))).toEqual([6.2, 5.5]);
  expect(brightnessOf(old)).toBe(brightnessOf(old));
});
