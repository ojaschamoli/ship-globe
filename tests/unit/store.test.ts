import { describe, expect, test, vi } from 'vitest';
import { planesOf, type Band } from '../../src/data/pack';
import { LocalReader, type Reader } from '../../src/weather/reader';
import { WeatherStore, type LayerId } from '../../src/weather/store';
import { greyPng } from './helpers';

const HOUR = 3_600_000;
const START = Date.parse('2026-12-24T00:00:00Z');
const GRID = { width: 4, height: 3, lat0: -90, latStep: 90, lon0: -180, lonStep: 90 };
const SPEED: Band = { min: -40, max: 40 };
const HEIGHT: Band = { min: 0, max: 12 };
const FROM: Band = { min: 0, max: 360, wrap: true };
const PERIOD: Band = { min: 0, max: 25 };

const flat = (v: number) => new Float32Array(12).fill(v);
const iso = (h: number) => new Date(START + h * HOUR).toISOString();

/** Six steps of wind (east at 1, 2, 3... m/s) and waves, two steps to a file. */
function site() {
  const steps = [0, 1, 2, 3, 4, 5];
  const layer = (id: string, bands: Band[], step: (s: number) => Float32Array[]) => {
    const files = [0, 1, 2].map((n) => [`${id}-${n}.png`, greyPng(planesOf([step(n * 2), step(n * 2 + 1)], bands), 4)] as const);
    return {
      info: { source: 'test', run: iso(-6), ...GRID, bands, times: steps.map((s) => iso(s * 6)), perFile: 2, files: files.map(([f]) => f) },
      files,
    };
  };
  const wind = layer('wind', [SPEED, SPEED], (s) => [flat(s + 1), flat(0)]);
  const waves = layer('waves', [HEIGHT, FROM, PERIOD], () => [flat(2), flat(270), flat(8)]);
  const pressure = layer('pressure', [{ min: 880, max: 1134 }, { min: 0, max: 1 }], () => [flat(1012), flat(0.5)]);
  const bodies = new Map<string, ArrayBuffer | string>([
    ['manifest.json', JSON.stringify({ made: iso(1), layers: { wind: wind.info, waves: waves.info, pressure: pressure.info } })],
    ...wind.files, ...waves.files, ...pressure.files,
  ]);
  const asked: string[] = [];
  const state = { online: true };
  const fetcher = (async (url: string) => {
    const name = String(url).split('/').pop()!;
    asked.push(name);
    if (!state.online) throw new TypeError('network down');
    const body = bodies.get(name);
    return body === undefined ? new Response(null, { status: 404 }) : new Response(body as BodyInit);
  }) as unknown as typeof fetch;
  return { fetcher, asked, state };
}

/** Waits for something to come true, however busy the computer is. */
const until = (check: () => unknown) => vi.waitFor(() => expect(check()).toBeTruthy(), { timeout: 4000, interval: 2 });
/** Asks for a moment until its weather is here. */
const arrives = (store: WeatherStore, layer: LayerId, ms: number) => until(() => store.pair(layer, ms)?.exact);

/** Remembers which steps were asked for and which are done. */
function watched(): Reader & { made: string[]; done: string[] } {
  const local = new LocalReader();
  const [made, done]: string[][] = [[], []];
  return {
    made,
    done,
    add: (name, picture) => local.add(name, picture),
    async frame(name, shape, index) {
      made.push(`${name}#${index}`);
      const fields = await local.frame(name, shape, index);
      done.push(`${name}#${index}`);
      return fields;
    },
  };
}

describe('weather store', () => {
  test('asks once for what it needs, then blends between the two nearest times', async () => {
    const { fetcher, asked } = site();
    const store = await WeatherStore.open('data/', fetcher);
    expect(store.pair('wind', START + 3 * HOUR)).toBeNull();
    await arrives(store, 'wind', START + 3 * HOUR);
    expect(asked.filter((n) => n === 'wind-0.png')).toHaveLength(1);
    const pair = store.pair('wind', START + 3 * HOUR)!;
    expect(pair.exact).toBe(true);
    expect([pair.a.time, pair.b.time]).toEqual([START, START + 6 * HOUR]);
    expect(pair.mix).toBeCloseTo(0.5);
    expect(pair.a.value[5]).toBeCloseTo(1, 0);
    expect(pair.b.value[5]).toBeCloseTo(2, 0);
  });

  test('blends across the join between two files', async () => {
    const { fetcher } = site();
    const store = await WeatherStore.open('data/', fetcher);
    await arrives(store, 'wind', START + 9 * HOUR);
    const pair = store.pair('wind', START + 9 * HOUR)!;
    expect([pair.a.time, pair.b.time]).toEqual([START + 6 * HOUR, START + 12 * HOUR]);
    expect(pair.exact).toBe(true);
  });

  test('keeps showing the last weather when the connection drops, and tries again', async () => {
    const { fetcher, asked, state } = site();
    let now = 0;
    const store = await WeatherStore.open('data/', fetcher, () => now);
    await arrives(store, 'wind', START);
    state.online = false;
    expect(store.pair('wind', START + 25 * HOUR)!.exact).toBe(false);
    await until(() => store.failing);
    expect(store.pair('wind', START + 25 * HOUR)!.a.time).toBe(START);
    const before = asked.length;
    store.pair('wind', START + 25 * HOUR);
    expect(asked.length).toBe(before);
    now = 3001;
    state.online = true;
    await arrives(store, 'wind', START + 25 * HOUR);
    const back = store.pair('wind', START + 25 * HOUR)!;
    expect(back.a.time).toBe(START + 24 * HOUR);
    expect(store.failing).toBe(false);
  });

  test('shows the nearest loaded time when nothing has been shown yet', async () => {
    const { fetcher, state } = site();
    const reader = watched();
    const store = await WeatherStore.open('data/', fetcher, undefined, reader);
    store.prepare('wind', START);
    await until(() => reader.done.length === 2);
    state.online = false;
    const pair = store.pair('wind', START + 25 * HOUR)!;
    expect(pair.exact).toBe(false);
    expect(pair.a.time).toBe(START + 6 * HOUR);
    await until(() => store.failing);
  });

  test('has the next step ready before it is needed', async () => {
    const { fetcher } = site();
    const reader = watched();
    const store = await WeatherStore.open('data/', fetcher, undefined, reader);
    store.prepare('wind', START + 9 * HOUR);
    await until(() => reader.done.length === 2);
    expect(store.pair('wind', START + 9 * HOUR)?.exact).toBe(true);
  });

  test('downloads ahead without making frames, and downloads nothing twice', async () => {
    const { fetcher, asked } = site();
    const reader = watched();
    const downloaded: string[] = [];
    const store = await WeatherStore.open('data/', fetcher, undefined, { ...reader, add: (name, picture) => (downloaded.push(name), reader.add(name, picture)) });
    store.prefetch('wind', START + 25 * HOUR);
    store.prefetch('wind', START + 25 * HOUR);
    await until(() => downloaded.length);
    expect(reader.made).toEqual([]);
    await arrives(store, 'wind', START + 25 * HOUR);
    expect(asked.filter((n) => n.startsWith('wind'))).toEqual(['wind-2.png']);
  });

  test('plays through the whole forecast without ever asking twice for a step', async () => {
    const { fetcher } = site();
    const reader = watched();
    const store = await WeatherStore.open('data/', fetcher, () => 0, reader);
    for (let h = 0; h <= 30; h += 3) {
      store.prepare('wind', START + (h + 6) * HOUR);
      await arrives(store, 'wind', START + h * HOUR);
    }
    expect(new Set(reader.made).size).toBe(reader.made.length);
    expect(reader.made).toHaveLength(6);
  });

  test('downloads a damaged file again', async () => {
    const { fetcher, asked } = site();
    let now = 0;
    let broken = true;
    const local = new LocalReader();
    const reader: Reader = { add: (name, picture) => local.add(name, picture), frame: (...job) => (broken ? Promise.reject(new Error('damaged')) : local.frame(...job)) };
    const store = await WeatherStore.open('data/', fetcher, () => now, reader);
    store.pair('wind', START);
    await until(() => store.failing);
    expect(store.pair('wind', START)).toBeNull();
    broken = false;
    now = 3001;
    await arrives(store, 'wind', START);
    expect(asked.filter((n) => n === 'wind-0.png')).toHaveLength(2);
    expect(store.failing).toBe(false);
  });

  test('holds the last weather when opened days later', async () => {
    const { fetcher } = site();
    const store = await WeatherStore.open('data/', fetcher);
    const late = START + 20 * 24 * HOUR;
    expect(store.range('wind')).toEqual([START, START + 30 * HOUR]);
    await arrives(store, 'wind', late);
    const { b, mix } = store.pair('wind', late)!;
    expect([b.time, mix]).toEqual([START + 30 * HOUR, 1]);
  });

  test('turns "waves from the west" into arrows pointing east', async () => {
    const { fetcher } = site();
    const store = await WeatherStore.open('data/', fetcher);
    await arrives(store, 'waves', START);
    const { a } = store.pair('waves', START)!;
    expect(a.value[5]).toBeCloseTo(2, 1);
    expect(a.u![5]).toBeGreaterThan(0);
    expect(Math.abs(a.v![5])).toBeLessThan(0.2);
  });

  test('puts pressure back together from its two parts', async () => {
    const { fetcher } = site();
    const store = await WeatherStore.open('data/', fetcher);
    await arrives(store, 'pressure', START);
    expect(store.pair('pressure', START)!.a.value[0]).toBeCloseTo(1012.5, 1);
  });
});
