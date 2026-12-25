import { PerspectiveCamera, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { SECTORS, sectorsIn } from '../../src/ship3d/water';

/** The sectors in which some of the sea on the screen lies. */
function seen(camera: PerspectiveCamera): Set<number> {
  const all = new Set<number>();
  for (let i = 0; i <= 60; i++) for (let j = 0; j <= 60; j++) {
    const ray = new Vector3(i / 30 - 1, j / 30 - 1, 0.5).unproject(camera).sub(camera.position).normalize();
    if (ray.y > -0.0005) continue;
    all.add(Math.floor((((Math.atan2(ray.x, -ray.z) / (2 * Math.PI)) + 1) % 1) * SECTORS));
  }
  return all;
}

it('draws every part of the sea that is in the picture, and not much more', () => {
  for (const [wide, high] of [[1280, 800], [360, 800]]) for (let turn = 0; turn < 360; turn += 17) for (const up of [3, 40, 200, 380]) {
    const camera = new PerspectiveCamera(40, wide / high, 1, 60_000);
    const a = (turn * Math.PI) / 180;
    camera.position.set(Math.sin(a) * 300, up, -Math.cos(a) * 300);
    camera.lookAt(0, 8, 0);
    camera.updateMatrixWorld();
    const [first, count] = sectorsIn(camera);
    const drawn = new Set(Array.from({ length: count }, (_, i) => (first + i) % SECTORS));
    const needed = seen(camera);
    expect([...needed].filter((s) => !drawn.has(s))).toEqual([]);
    if (count < SECTORS) expect(drawn.size).toBeLessThanOrEqual(needed.size + 3);
  }
});

it('draws all of it when the eye looks straight down', () => {
  const camera = new PerspectiveCamera(40, 1.6, 1, 60_000);
  camera.position.set(0, 300, 1);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  expect(sectorsIn(camera)[1]).toBe(SECTORS);
});
