import { describe, expect, test } from 'vitest';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import sharp from 'sharp';
import { valuesOf, type Band } from '../../src/data/pack';
import { readPng } from '../../src/data/png';
import { bufferOf } from './helpers';

const DIR = 'public/data/weather/';
const HOUR = 3_600_000;

interface LayerInfo {
  source: string;
  run: string;
  width: number;
  height: number;
  lat0: number;
  latStep: number;
  lon0: number;
  lonStep: number;
  bands: Band[];
  times: string[];
  perFile: number;
  files: string[];
}

const built = existsSync(`${DIR}manifest.json`);

// The data is made by tools/build-weather.mjs and is not stored in the repository.
describe.skipIf(!built && !process.env.REQUIRE_DATA)('forecast files', () => {
  const layers = (): Record<string, LayerInfo> => JSON.parse(readFileSync(`${DIR}manifest.json`, 'utf8')).layers;
  const frame = async (l: LayerInfo, step: number): Promise<Float32Array[]> => {
    const { width, bytes } = await readPng(bufferOf(readFileSync(DIR + l.files[Math.floor(step / l.perFile)])));
    expect(width).toBe(l.width);
    const cells = l.width * l.height;
    const start = (step % l.perFile) * l.bands.length;
    return l.bands.map((band, b) => valuesOf(bytes.subarray((start + b) * cells, (start + b + 1) * cells), band));
  };
  const at = (l: LayerInfo, field: Float32Array, lat: number, lon: number): number =>
    field[Math.round((lat - l.lat0) / l.latStep) * l.width + Math.round((lon - l.lon0) / l.lonStep)];

  test('has all seven layers and every file they name', () => {
    expect(Object.keys(layers()).sort()).toEqual(['clouds', 'currents', 'pressure', 'rain', 'swell', 'waves', 'wind']);
    for (const l of Object.values(layers())) {
      expect(l.files).toHaveLength(Math.ceil(l.times.length / l.perFile));
      for (const f of l.files) expect(statSync(DIR + f).size).toBeGreaterThan(1000);
    }
  });

  test('covers ten days in even steps, nine for currents', () => {
    for (const [id, l] of Object.entries(layers())) {
      const t = l.times.map((x) => Date.parse(x));
      const step = id === 'currents' ? 24 : 6;
      t.slice(1).forEach((x, i) => expect(x - t[i]).toBe(step * HOUR));
      expect((t[t.length - 1] - t[0]) / HOUR).toBeGreaterThanOrEqual(id === 'currents' ? 192 : 240);
    }
  });

  test('has believable wind and pressure', async () => {
    const { wind, pressure } = layers();
    const [u, v] = await frame(wind, 1);
    const top = u.reduce((m, x, i) => Math.max(m, Math.hypot(x, v[i])), 0);
    expect(top).toBeGreaterThan(15);
    expect(top).toBeLessThan(100);
    const [whole, part] = await frame(pressure, 1);
    const hPa = whole.map((x, i) => x + part[i]);
    expect(Math.min(...hPa)).toBeGreaterThan(900);
    expect(Math.max(...hPa)).toBeLessThan(1085);
  });

  test('gives rain as millimetres an hour in short and long forecast steps alike', async () => {
    const { rain } = layers();
    for (const step of [3, 38]) {
      const [mm] = await frame(rain, step);
      let sum = 0;
      let area = 0;
      mm.forEach((x, i) => {
        const w = Math.cos(((rain.lat0 + Math.floor(i / rain.width) * rain.latStep) * Math.PI) / 180);
        sum += x * w;
        area += w;
      });
      // The whole Earth averages about 2.7 mm a day, which is 0.11 mm an hour.
      expect(sum / area).toBeGreaterThan(0.05);
      expect(sum / area).toBeLessThan(0.25);
    }
  });

  test('puts sea and land where they belong', async () => {
    for (const id of ['waves', 'swell', 'currents']) {
      const l = layers()[id];
      const [height] = await frame(l, 1);
      for (const [lat, lon] of [[18.5, 65], [25, 135], [0, -30], [-40, 80]]) expect(at(l, height, lat, lon), `${id} sea ${lat} ${lon}`).not.toBeNaN();
      if (id !== 'currents') expect(at(l, height, 88, 0), `${id} North Pole ice`).toBeNaN();
      for (const [lat, lon] of [[24, 45], [-25, 135], [40, -100], [0, 23]]) expect(at(l, height, lat, lon), `${id} land ${lat} ${lon}`).toBeNaN();
      expect(height.filter(Number.isNaN).length / height.length).toBeGreaterThan(0.2);
    }
  });
});

describe.skipIf(!existsSync('public/data/planet') && !process.env.REQUIRE_DATA)('all data files', () => {
  const files = () => readdirSync('public/data', { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => `${f.parentPath}/${f.name}`);

  // The page is shown by a service that hands out common file types only.
  test('are of a type every page host serves', () => {
    expect(files().filter((f) => !/\.(json|png|webp)$/.test(f))).toEqual([]);
  });

  test('are few and small enough to publish in one go', () => {
    expect(files().length).toBeLessThan(240);
    expect(files().reduce((sum, f) => sum + statSync(f).size, 0)).toBeLessThan(58 * 1024 * 1024);
  });

  test('hold the whole planet in sharp photos', async () => {
    for (const z of [0, 1, 2, 3]) {
      for (let i = 0; i < 4 ** z; i++) expect(existsSync(`public/data/planet/photo/${z}/${i % 2 ** z}/${Math.floor(i / 2 ** z)}.webp`)).toBe(true);
    }
    expect(await sharp('public/data/planet/photo/3/5/2.webp').metadata()).toMatchObject({ width: 1024, height: 1024 });
  });
});
