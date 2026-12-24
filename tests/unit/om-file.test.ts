import { describe, expect, test } from 'vitest';
import { nativeGrid, windowOf, type Box } from '../../src/weather/grid';
import { OmFile } from '../../src/weather/om-file';
import { Server } from '../../src/weather/server';
import { MemoryVault } from '../../src/weather/vault';
import { weatherServer } from './weather-server';

const WIND = ['wind_u_component_10m', 'wind_v_component_10m'];
const PATH = 'ecmwf_ifs025/2026/12/24/0600Z/2026-12-24T2100.om';
const box = (west: number, south: number, east: number, north: number): Box => ({ west, south, east, north });

function open(path = PATH, tail = 2000) {
  const site = weatherServer();
  const vault = new MemoryVault();
  const server = new Server(site.fetcher, { waits: [0, 0] });
  const again = () => new OmFile(path, tail, server, vault);
  return { ...site, vault, server, again, file: again() };
}

/** The window of a box in the test files, whose cells are 2 degrees. */
const cells = (b: Box) => (height: number, width: number) => windowOf(nativeGrid('poles', height, width), b).cells;

describe('where the cells of a forecast lie', () => {
  test('from pole to pole', () => {
    expect(nativeGrid('poles', 721, 1440)).toEqual({ width: 1440, height: 721, lat0: -90, latStep: 0.25, lon0: -180, lonStep: 0.25 });
  });

  test('half a cell off, as the ocean files have them', () => {
    const g = nativeGrid('centred', 2041, 4320);
    expect(g.lon0).toBeCloseTo(-179.958333, 5);
    expect(g.lat0).toBeCloseTo(-79.958333, 5);
    expect(g.lat0 + g.latStep * 2040).toBeCloseTo(90.041667, 5);
  });

  test('a little short of the poles, as the fine American model has them', () => {
    const g = nativeGrid('short', 1536, 3072);
    expect(g.lat0).toBeCloseTo(-89.912125, 6);
    expect(g.lat0 + g.latStep * 1535).toBeCloseTo(89.912125, 6);
  });

  test('a window has the cells inside the box, and knows its own place', () => {
    const { cells: c, grid } = windowOf(nativeGrid('poles', 721, 1440), box(168, -10, 216, 38));
    expect(c).toEqual({ y0: 320, y1: 512, x0: 1392, x1: 1584 });
    expect(grid).toEqual({ width: 192, height: 192, lat0: -10, latStep: 0.25, lon0: 168, lonStep: 0.25 });
    const pole = windowOf(nativeGrid('poles', 721, 1440), box(-180, 38, 180, 90));
    expect(pole.cells).toEqual({ y0: 512, y1: 721, x0: 0, x1: 1440 });
    const ocean = windowOf(nativeGrid('centred', 2041, 4320), box(48, -90, 56, -74));
    expect(ocean.cells.y0).toBe(0);
    expect(ocean.cells.x1 - ocean.cells.x0).toBe(96);
    expect(ocean.grid.lon0).toBeCloseTo(48.041667, 5);
  });
});

describe('reading a window of a forecast file', () => {
  test('gives the right value in every cell', async () => {
    const { file } = open();
    const [u, v] = await file.read(WIND, cells(box(52, -2, 100, 30)));
    expect(u).toHaveLength(24 * 16);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 24; x++) expect([u[y * 24 + x], v[y * 24 + x]]).toEqual([52 + 2 * x, -2 + 2 * y]);
  });

  test('goes on across 180 degrees and up to the pole', async () => {
    const { file } = open();
    const [u, v] = await file.read(WIND, cells(box(164, 70, 204, 90)));
    expect(u).toHaveLength(20 * 11);
    expect([...u.slice(0, 20)]).toEqual([164, 166, 168, 170, 172, 174, 176, 178, -180, -178, -176, -174, -172, -170, -168, -166, -164, -162, -160, -158]);
    expect(v[10 * 20]).toBe(90);
  });

  test('downloads a small part, and the same window only once', async () => {
    const { file, again, bytes, asked } = open();
    await file.read(WIND, cells(box(52, -2, 100, 30)));
    expect(bytes()).toBeLessThan(20_000);
    const before = asked.length;
    await file.read(WIND, cells(box(52, -2, 100, 30)));
    // Also after a restart: it was kept on the device.
    await again().read(WIND, cells(box(60, 6, 84, 22)));
    expect(asked).toHaveLength(before);
  });

  test('two that want the same at the same moment share one download', async () => {
    const { file, state, parts } = open();
    state.delay = 3;
    const one = () => file.read(WIND, cells(box(52, -2, 100, 30)));
    await Promise.all([one(), one(), one()]);
    const ranges = parts().map((p) => p.range);
    expect(new Set(ranges).size).toBe(ranges.length);
  });

  test('joins its requests to a few for the map, and wastes nothing for the saver', async () => {
    // Three that lie far apart in the file.
    const some = ['wind_u_component_10m', 'temperature_2m', 'swell_wave_period'];
    const map = open();
    await map.file.read(some, cells(box(52, -2, 100, 30)), { most: 1 });
    const saver = open();
    await saver.file.read(some, cells(box(52, -2, 100, 30)), { most: Infinity });
    expect(saver.parts().length).toBeGreaterThan(map.parts().length);
    expect(saver.bytes()).toBeLessThan(map.bytes());
  });

  test('asks for the index of all its variables at once', async () => {
    // Four steps follow each other: the very end, the names, the index of both variables, and the values.
    const { file, parts } = open(PATH, 1200);
    await file.read(WIND, cells(box(52, -2, 100, 30)));
    expect(parts()).toHaveLength(4);
  });

  test('says which variable is missing', async () => {
    const { file } = open();
    await expect(file.read(['ice_cream'], cells(box(52, -2, 100, 30)))).rejects.toThrow('ice_cream');
  });

  test('starts again when the file changed on the server in between', async () => {
    const { file, state } = open();
    await file.read(WIND, cells(box(52, -2, 60, 6)));
    state.tag = 'two';
    await expect(file.read(WIND, cells(box(100, 30, 132, 38)))).rejects.toThrow('changed');
    const [u] = await file.read(WIND, cells(box(100, 30, 132, 38)));
    expect(u[0]).toBe(100);
  });

  test('one that is given up leaves the download to the other that still wants it', async () => {
    const { file, state } = open();
    state.delay = 4;
    const stop = new AbortController();
    const given = file.read(WIND, cells(box(52, -2, 100, 30)), { signal: stop.signal });
    const wanted = file.read(WIND, cells(box(52, -2, 100, 30)));
    setTimeout(() => stop.abort(), 2);
    await expect(given).rejects.toThrow();
    expect((await wanted)[0][0]).toBe(52);
  });

  test('stops the downloads that nobody wants any more', async () => {
    const { file, state, asked } = open();
    state.delay = 4;
    const stop = new AbortController();
    const given = file.read(WIND, cells(box(52, -2, 100, 30)), { signal: stop.signal });
    setTimeout(() => stop.abort(), 2);
    await expect(given).rejects.toThrow();
    const count = asked.length;
    await new Promise((go) => setTimeout(go, 20));
    expect(asked).toHaveLength(count);
  });
});

describe('reading without a connection', () => {
  test('gives what is here and leaves the rest empty', async () => {
    const { file, again, state } = open();
    await file.read(WIND, cells(box(52, -2, 68, 14)));
    state.online = false;
    const [u, v] = (await again().recall(WIND, cells(box(28, -26, 92, 38))))!;
    let empty = 0;
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 32; x++) {
        const [lon, lat, i] = [28 + 2 * x, -26 + 2 * y, y * 32 + x];
        if (lon >= 52 && lon < 68 && lat >= -2 && lat < 14) expect([u[i], v[i]]).toEqual([lon, lat]);
        // Close neighbours were cheaper to read along. What is there must be right.
        else if (Number.isNaN(u[i])) empty++;
        else expect(u[i]).toBe(lon);
      }
    }
    expect(empty).toBeGreaterThan(500);
  });

  test('asks nothing, and says when nothing at all is here', async () => {
    const { file, again, asked } = open();
    expect(await file.recall(WIND, cells(box(52, -2, 68, 14)))).toBeNull();
    expect(asked).toHaveLength(0);
    const [east] = WIND;
    await file.read([east], cells(box(52, -2, 68, 14)));
    const before = asked.length;
    // Another place, and another variable.
    expect(await again().recall([east], cells(box(-60, -74, -44, -58)))).toBeNull();
    expect(await again().recall(['swell_wave_period'], cells(box(52, -2, 68, 14)))).toBeNull();
    expect(asked).toHaveLength(before);
  });
});

describe('saving a window', () => {
  test('puts all of it into the store and promises to keep it, also what was only looked at before', async () => {
    const { file, again, vault, state } = open();
    await file.read(WIND, cells(box(52, -2, 68, 14)));
    // Dropped from the store, but still in memory: that is not saved.
    await vault.forget([PATH]);
    await file.save([...WIND, 'pressure_msl'], cells(box(52, -2, 100, 30)));
    expect(await vault.files()).toEqual([{ path: PATH, saved: true }]);
    state.online = false;
    const [u, , p] = (await again().recall([...WIND, 'pressure_msl'], cells(box(52, -2, 100, 30))))!;
    expect([...u].some(Number.isNaN)).toBe(false);
    expect(p[0]).toBeCloseTo(999.8);
  });

  test('says when the device is full', async () => {
    const { server } = open();
    const full = new MemoryVault();
    full.add = async () => false;
    await expect(new OmFile(PATH, 2000, server, full).save(WIND, cells(box(52, -2, 68, 14)))).rejects.toThrow('full');
  });
});
