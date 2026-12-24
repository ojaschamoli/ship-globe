import { expect, test } from 'vitest';
import { readPack, writePack } from '../../src/data/tilepack';

test('gives back every tile byte for byte', () => {
  const tiles = new Map([
    ['0/0/0', Uint8Array.from([1, 2, 3])],
    ['4/15/7', Uint8Array.from([255, 0, 9, 9, 9])],
    ['2/1/3', new Uint8Array(0)],
  ]);
  const file = writePack(tiles);
  const back = readPack(file.buffer as ArrayBuffer);
  expect([...back.keys()].sort()).toEqual([...tiles.keys()].sort());
  for (const [key, bytes] of tiles) expect([...back.get(key)!]).toEqual([...bytes]);
});

test('says so when a download was cut short', () => {
  const file = writePack(new Map([['0/0/0', new Uint8Array(100)]]));
  expect(() => readPack(file.slice(0, file.length - 10).buffer as ArrayBuffer)).toThrow(/incomplete/);
});
