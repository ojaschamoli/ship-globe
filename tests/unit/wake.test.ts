import { DataUtils } from 'three';
import { expect, it } from 'vitest';
import { hullOf } from '../../src/ship3d/hull';
import { shapeOf } from '../../src/ship3d/wake';

it('gives the water the outline of the hull at every height', () => {
  const hull = hullOf({ length: 183, beam: 32 });
  const { image } = shapeOf(hull);
  const { width, height } = image;
  const at = (share: number, up: number) => DataUtils.fromHalfFloat((image.data as Uint16Array)[Math.round(up * (height - 1)) * width + Math.round(share * (width - 1))]);
  for (const share of [0, 0.03, 0.2, 0.5, 0.9, 0.97, 1]) for (const up of [0, 0.4, 1]) {
    const [s, y] = [Math.round(share * (width - 1)) / (width - 1), Math.round(up * (height - 1)) / (height - 1)];
    expect(at(share, up)).toBeCloseTo(hull.half(s, y * hull.depth), 1);
  }
  expect(at(0.5, 1)).toBeCloseTo(16, 1);
});
