import { Vector3, type RawShaderMaterial, type Texture, type WebGLRenderTarget } from 'three';
import { describe, expect, test } from 'vitest';
import type { Painter } from '../../src/ship3d/gpu';
import { heavensAt, towards } from '../../src/ship3d/heavens';
import { Sky, type SkyState } from '../../src/ship3d/sky';

const HOUR = 3_600_000;
const NOON = Date.parse('2026-06-21T12:00:00Z');
const at = (ms: number): SkyState => ({ ms, lon: 0, lat: 40, clouds: { low: 0.3, mid: 0, high: 0 }, rain: 0, windKn: 10, windFrom: 270, way: [0, 0] });

/** The sky over a ship at noon. Nobody paints it, but it says what should be painted. */
async function open() {
  /** How wide the pictures are that parts were painted of. */
  const widths: number[] = [];
  /** Where the sun stood when each was painted. */
  const suns = new Map<Texture, Vector3>();
  const painter = {
    paint({ uniforms }: RawShaderMaterial, { width, texture }: WebGLRenderTarget, _layer?: number, rows?: [number, number]) {
      if (rows) widths.push(width);
      if (rows) suns.set(texture, uniforms.uSunDir.value.clone());
      else if (uniforms.uFrom) suns.set(texture, suns.get(uniforms.uFrom.value)!);
    },
    renderer: { readRenderTargetPixelsAsync: () => Promise.resolve() },
  } as unknown as Painter;
  const sky = new Sky(painter, null);
  const ahead = new Vector3(0, 0, -1);
  sky.set(at(NOON));
  await sky.finish('fine', ahead);
  widths.length = 0;
  /** Thirty pictures a second on a slow device, until something is so. */
  const pictures = async (most: number, done = () => false, running = false): Promise<number> => {
    let n = 0;
    while (n < most && !done()) {
      n++;
      sky.update(1 / 30, 0.5, running, ahead);
      await Promise.resolve();
      await Promise.resolve();
    }
    return n;
  };
  const { uSunDir, uSkyMix, uSkyB } = sky.uniforms;
  const sunAt = (ms: number): Vector3 => new Vector3(...towards(heavensAt(ms, 0, 40).sun));
  /** The sun, and the light around it, are as at this time, and nothing is left of the last sky. */
  const shows = (ms: number) => () => uSkyMix.value.x === 1 && [uSunDir.value, suns.get(uSkyB.value)!].every((sun) => sun.distanceTo(sunAt(ms)) < 1e-6);
  return { sky, widths, pictures, shows, sunAt, mix: () => uSkyMix.value.x, sun: () => uSunDir.value, painted: () => suns.get(uSkyB.value)! };
}

const FINE = 2048;
const QUICK = 1024;

describe('the sky over the ship', () => {
  test('while time goes on as usual, it changes slowly and is always fine', async () => {
    const { sky, widths, pictures, mix } = await open();
    const between: number[] = [];
    for (let i = 0; i < 40; i++) {
      sky.set(at(NOON + i * 500));
      await pictures(15);
      if (mix() < 1) between.push(mix());
    }
    expect(new Set(widths)).toEqual(new Set([FINE]));
    expect(between.length).toBeGreaterThanOrEqual(4);
  });

  test.each([0, 3, 275, 300, 330, 350])('another hour has its own sky within a second, also %i pictures after the last one was begun', async (before) => {
    const { sky, widths, pictures, shows } = await open();
    await pictures(before);
    const evening = NOON + 7 * HOUR;
    sky.set(at(evening));
    expect(await pictures(200, shows(evening))).toBeLessThanOrEqual(30);
    // It gets finer, and then there is no need for another.
    await pictures(150);
    expect(widths.at(-1)).toBe(FINE);
    expect(widths.lastIndexOf(QUICK) - widths.indexOf(QUICK)).toBeLessThan(10);
    expect(shows(evening)()).toBe(true);
  });

  test('the sun waits for its sky', async () => {
    const { sky, pictures, sun, painted, mix } = await open();
    sky.set(at(NOON + 7 * HOUR));
    for (let i = 0; i < 20 && mix() === 1; i++) {
      await pictures(1);
      if (mix() === 1) expect(sun().distanceTo(painted())).toBeLessThan(0.01);
    }
  });

  test('while time runs, one quick sky follows the other', async () => {
    const { sky, widths, pictures, sun, sunAt } = await open();
    for (let i = 0; i < 60; i++) {
      sky.set(at(NOON + (i / 60) * 4 * HOUR));
      await pictures(1, undefined, true);
    }
    expect(widths.filter((w) => w === QUICK).length).toBeGreaterThan(50);
    // It is a little late, but no more than that.
    expect(sun().y).toBeLessThan(sunAt(NOON + 2.2 * HOUR).y);
  });
});
