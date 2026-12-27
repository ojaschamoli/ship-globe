import { describe, expect, test } from 'vitest';
import { existsSync, readdirSync, statSync } from 'node:fs';
import sharp from 'sharp';

describe.skipIf(!existsSync('public/data/planet') && !process.env.REQUIRE_DATA)('all data files', () => {
  const files = () => readdirSync('public/data', { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => `${f.parentPath}/${f.name}`);

  // The weather comes live. The planet, the places for Find, the sea lanes and the star chart travel with the app, which has to stay small enough to load over a slow link.
  test('are small enough for the app', () => {
    expect([...new Set(files().map((f) => f.split('/')[2]))].sort()).toEqual(['lanes.json', 'places.json', 'planet', 'sky']);
    expect(files().reduce((sum, f) => sum + statSync(f).size, 0)).toBeLessThan(16 * 1024 * 1024);
  });

  test('hold the whole planet in sharp photos', async () => {
    for (const z of [0, 1, 2, 3]) {
      for (let i = 0; i < 4 ** z; i++) expect(existsSync(`public/data/planet/photo/${z}/${i % 2 ** z}/${Math.floor(i / 2 ** z)}.webp`)).toBe(true);
    }
    expect(await sharp('public/data/planet/photo/3/5/2.webp').metadata()).toMatchObject({ width: 1024, height: 1024 });
  });
});
