import { describe, expect, test } from 'vitest';
import { eyeOf } from '../../src/map/gl';

/** Column-major product, as WebGL wants it. */
const times = (a: number[], b: number[]) => Array.from({ length: 16 }, (_, i) => [0, 1, 2, 3].reduce((s, k) => s + a[(i % 4) + k * 4] * b[Math.floor(i / 4) * 4 + k], 0));
const move = (x: number, y: number, z: number) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
const turnY = (a: number) => [Math.cos(a), 0, -Math.sin(a), 0, 0, 1, 0, 0, Math.sin(a), 0, Math.cos(a), 0, 0, 0, 0, 1];
const lens = (f: number, aspect: number, near: number, far: number) => [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0];

describe('finding the camera in the map matrix', () => {
  // Camera 4 radii out, looking at the planet after it has been turned by 0.7 radians.
  const m = times(times(lens(3, 0.5, 0.1, 10), move(0, 0, -4)), turnY(0.7));

  test('gives the camera position', () => {
    const { position } = eyeOf(m);
    expect(position[0]).toBeCloseTo(-4 * Math.sin(0.7), 5);
    expect(position[1]).toBeCloseTo(0, 5);
    expect(position[2]).toBeCloseTo(4 * Math.cos(0.7), 5);
  });

  test('gives rays that meet the points the matrix draws there', () => {
    const { position, centre, right, up } = eyeOf(m);
    const p = [0.3, -0.5, 0.6];
    const clip = [0, 1, 2, 3].map((r) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]);
    const [x, y] = [clip[0] / clip[3], clip[1] / clip[3]];
    p.forEach((v, i) => expect(position[i] + clip[3] * (centre[i] + x * right[i] + y * up[i])).toBeCloseTo(v, 5));
  });
});
