import sharp from 'sharp';
import { describe, expect, test } from 'vitest';
import { readPng } from '../../src/data/png';
import { bufferOf, greyPng } from './helpers';

const W = 37;
const H = 29;
/** Slopes, steps and noise, going round past 0 and 255. */
const values = Uint8Array.from({ length: W * H }, (_, i) => {
  const [x, y] = [i % W, Math.floor(i / W)];
  return y < 10 ? x * 9 + y * 5 : y < 20 ? (x > 17 ? 250 : 3) : (i * 7919) % 256;
});

describe('greyscale pictures as numbers', () => {
  test.each([0, 1, 2, 3, 4])('row filter %i gives back every value', async (filter) => {
    expect(await readPng(greyPng(values, W, [filter]))).toEqual({ width: W, height: H, bytes: values });
  });

  test('filters may change from row to row, and the data may come in several parts', async () => {
    expect((await readPng(greyPng(values, W, [4, 0, 3, 1, 2], 3))).bytes).toEqual(values);
  });

  test('reads what a common image tool writes', async () => {
    const file = await sharp(values, { raw: { width: W, height: H, channels: 1 } }).toColourspace('b-w').png({ compressionLevel: 9, adaptiveFiltering: true }).toBuffer();
    expect((await readPng(bufferOf(file))).bytes).toEqual(values);
  });

  test('refuses files that are cut short, no pictures, or in colour', async () => {
    const file = greyPng(values, W);
    await expect(readPng(file.slice(0, file.byteLength - 40))).rejects.toThrow();
    await expect(readPng(file.slice(0, 20))).rejects.toThrow();
    await expect(readPng(new TextEncoder().encode('<!DOCTYPE html>'.repeat(9)).buffer as ArrayBuffer)).rejects.toThrow(/not a PNG/);
    const colour = await sharp({ create: { width: 4, height: 4, channels: 3, background: '#f00' } }).png().toBuffer();
    await expect(readPng(bufferOf(colour))).rejects.toThrow(/greyscale/);
  });
});
