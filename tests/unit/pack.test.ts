import { describe, expect, test } from 'vitest';
import { gzipSync } from 'node:zlib';
import { gunzip, planesOf, valuesOf, type Band } from '../../src/data/pack';

const W = 5;
const H = 4;
const SPEED: Band = { min: -50, max: 50 };
const DIRECTION: Band = { min: 0, max: 360, wrap: true };

/** To bytes and back again. */
const roundTrip = (frames: Float32Array[][], bands: Band[]): Float32Array[][] => {
  const bytes = planesOf(frames, bands);
  return frames.map((_, s) => bands.map((band, b) => valuesOf(bytes.subarray((s * bands.length + b) * W * H, (s * bands.length + b + 1) * W * H), band)));
};

const fill = (f: (x: number, y: number) => number): Float32Array =>
  Float32Array.from({ length: W * H }, (_, i) => f(i % W, Math.floor(i / W)));

describe('weather file format', () => {
  test('gives back every value to within half a step', () => {
    const steps = [
      [fill((x, y) => x * 3.1 - y * 7.7), fill((x, y) => y * 4.4 - x)],
      [fill((x, y) => 20 - x * y), fill((x) => -40 + x * 9)],
    ];
    const back = roundTrip(steps, [SPEED, SPEED]);
    const halfStep = (SPEED.max - SPEED.min) / 254 / 2;
    steps.forEach((bands, s) =>
      bands.forEach((band, b) =>
        band.forEach((v, i) => expect(Math.abs(back[s][b][i] - v)).toBeLessThanOrEqual(halfStep + 1e-4)),
      ),
    );
  });

  test('keeps places without data empty', () => {
    const field = fill((x, y) => (x === 2 && y === 1 ? NaN : 5));
    const [[back]] = roundTrip([[field]], [SPEED]);
    expect(back[1 * W + 2]).toBeNaN();
    expect(back.filter(Number.isNaN)).toHaveLength(1);
  });

  test('holds values outside the range at its ends', () => {
    const field = fill((x) => (x === 0 ? -900 : x === 1 ? 900 : 0));
    const [[back]] = roundTrip([[field]], [SPEED]);
    expect(back[0]).toBeCloseTo(-50, 3);
    expect(back[1]).toBeCloseTo(50, 3);
  });

  test('keeps directions near north, where 360 meets 0', () => {
    const field = fill((x) => [359, 0, 1, 180, 270][x]);
    const [[back]] = roundTrip([[field]], [DIRECTION]);
    const apart = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);
    field.forEach((v, i) => expect(apart(back[i], v)).toBeLessThanOrEqual(1.5));
  });

  test('gives light rain finer steps than heavy rain', () => {
    const RAIN: Band = { min: 0, max: 40, power: 2 };
    const field = fill((x) => [0, 0.1, 0.5, 5, 40][x]);
    const [[back]] = roundTrip([[field]], [RAIN]);
    expect(back[0]).toBe(0);
    expect(Math.abs(back[1] - 0.1)).toBeLessThan(0.01);
    expect(Math.abs(back[2] - 0.5)).toBeLessThan(0.02);
    expect(Math.abs(back[3] - 5)).toBeLessThan(0.1);
    expect(back[4]).toBeCloseTo(40, 3);
  });

  test('can use coarser steps where fine ones only cost space', () => {
    const COVER: Band = { min: 0, max: 100, levels: 50 };
    const POINTS: Band = { min: 0, max: 360, wrap: true, levels: 128 };
    const cover = fill((x, y) => x * 20 + y * 3.3);
    const from = fill((x, y) => x * 71 + y * 13);
    const [[a, b]] = roundTrip([[cover, from]], [COVER, POINTS]);
    cover.forEach((v, i) => expect(Math.abs(a[i] - v)).toBeLessThanOrEqual(1.001));
    from.forEach((v, i) => expect(Math.abs(((b[i] - v + 540) % 360) - 180)).toBeLessThanOrEqual(1.41));
    expect(new Set(a).size).toBeLessThan(new Set(cover).size + 1);
    expect(a.every((v) => Math.abs(v / 2 - Math.round(v / 2)) < 1e-4)).toBe(true);
  });

  test('unzips in the browser without a library', async () => {
    const raw = Uint8Array.from([1, 2, 3, 250]);
    const zipped = gzipSync(raw);
    const back = await gunzip(zipped.buffer.slice(zipped.byteOffset, zipped.byteOffset + zipped.byteLength) as ArrayBuffer);
    expect([...back]).toEqual([...raw]);
  });
});
