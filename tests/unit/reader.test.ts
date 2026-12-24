import { describe, expect, test } from 'vitest';
import { gzipSync } from 'node:zlib';
import { encodeFrames, type Band } from '../../src/data/pack';
import { LocalReader, type Shape } from '../../src/weather/reader';

const HEIGHT: Band = { min: 0, max: 16, power: 2 };
const FROM: Band = { min: 0, max: 360, wrap: true, levels: 180 };
const PERIOD: Band = { min: 0, max: 24, levels: 120 };
const flat = (v: number) => new Float32Array(8).fill(v);
const zip = (bytes: Uint8Array) => gzipSync(bytes).buffer.slice(0) as ArrayBuffer;
const waves: Shape = { layer: 'waves', width: 4, height: 2, bands: [HEIGHT, FROM, PERIOD] };

function file(frames: Float32Array[][], bands: Band[]): ArrayBuffer {
  const z = gzipSync(encodeFrames(frames, 4, 2, bands));
  return z.buffer.slice(z.byteOffset, z.byteOffset + z.byteLength) as ArrayBuffer;
}

describe('weather reader', () => {
  test('gives waves a speed and direction from their period and where they come from', async () => {
    const reader = new LocalReader();
    reader.add('w', file([[flat(1), flat(90), flat(6)], [flat(3), flat(230), flat(10)]], [HEIGHT, FROM, PERIOD]));
    const { value, u, v, period } = await reader.frame('w', waves, 1);
    expect(value[3]).toBeCloseTo(3, 1);
    expect(period![3]).toBeCloseTo(10, 1);
    // Coming from 230 they go to 50 degrees: mostly east, a little north.
    expect(u![3]).toBeCloseTo(15.6 * Math.sin((50 * Math.PI) / 180), 1);
    expect(v![3]).toBeCloseTo(15.6 * Math.cos((50 * Math.PI) / 180), 1);
  });

  test('knows land from a calm sea', async () => {
    const some = (land: number, calm: number) => Float32Array.from([land, calm, land, calm, land, calm, land, calm]);
    const reader = new LocalReader();
    reader.add('w', file([[some(NaN, 0), some(0, 0), some(NaN, 0)]], [HEIGHT, FROM, PERIOD]));
    const { value, u } = await reader.frame('w', waves, 0);
    expect(value[0]).toBeNaN();
    expect(u![0]).toBeNaN();
    expect([value[1], u![1]]).toEqual([0, 0]);
  });

  test('refuses a damaged file and one it does not have', async () => {
    const reader = new LocalReader();
    reader.add('bad', zip(new Uint8Array([1, 2, 3])).slice(0, 12));
    await expect(reader.frame('bad', waves, 0)).rejects.toThrow();
    await expect(reader.frame('none', waves, 0)).rejects.toThrow();
  });
});
