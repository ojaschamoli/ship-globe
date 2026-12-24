import { describe, expect, test } from 'vitest';
import { gzipSync } from 'node:zlib';
import { encodeFrames, type Band } from '../../src/data/pack';
import { LocalReader, type Reader } from '../../src/weather/reader';
import { WeatherStore } from '../../src/weather/store';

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
    const files = [0, 1, 2].map((n) => [`${id}-${n}.bin`, gzipSync(encodeFrames([step(n * 2), step(n * 2 + 1)], 4, 3, bands))] as const);
    return {
      info: { source: 'test', run: iso(-6), ...GRID, bands, times: steps.map((s) => iso(s * 6)), perFile: 2, files: files.map(([f]) => f) },
      files,
    };
  };
  const wind = layer('wind', [SPEED, SPEED], (s) => [flat(s + 1), flat(0)]);
  const waves = layer('waves', [HEIGHT, FROM, PERIOD], () => [flat(2), flat(270), flat(8)]);
  const pressure = layer('pressure', [{ min: 880, max: 1134 }, { min: 0, max: 1 }], () => [flat(1012), flat(0.5)]);
  const bodies = new Map<string, Uint8Array | string>([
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

const settle = () => new Promise((r) => setTimeout(r, 25));

describe('weather store', () => {
  test('asks once for what it needs, then blends between the two nearest times', async () => {
    const { fetcher, asked } = site();
    const store = await WeatherStore.open('data/', fetcher);
    expect(store.pair('wind', START + 3 * HOUR)).toBeNull();
    store.pair('wind', START + 3 * HOUR);
    await settle();
    expect(asked.filter((n) => n === 'wind-0.bin')).toHaveLength(1);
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
    store.pair('wind', START + 9 * HOUR);
    await settle();
    const pair = store.pair('wind', START + 9 * HOUR)!;
    expect([pair.a.time, pair.b.time]).toEqual([START + 6 * HOUR, START + 12 * HOUR]);
    expect(pair.exact).toBe(true);
  });

  test('keeps showing the last weather when the connection drops, and tries again', async () => {
    const { fetcher, asked, state } = site();
    let now = 0;
    const store = await WeatherStore.open('data/', fetcher, () => now);
    store.pair('wind', START);
    await settle();
    expect(store.pair('wind', START)!.exact).toBe(true);
    state.online = false;
    expect(store.pair('wind', START + 25 * HOUR)!.exact).toBe(false);
    await settle();
    expect(store.pair('wind', START + 25 * HOUR)!.a.time).toBe(START);
    const before = asked.length;
    store.pair('wind', START + 25 * HOUR);
    expect(asked.length).toBe(before);
    now = 3001;
    state.online = true;
    store.pair('wind', START + 25 * HOUR);
    await settle();
    const back = store.pair('wind', START + 25 * HOUR)!;
    expect(back.exact).toBe(true);
    expect(back.a.time).toBe(START + 24 * HOUR);
  });

  test('shows the nearest loaded time when nothing has been shown yet', async () => {
    const { fetcher, state } = site();
    const store = await WeatherStore.open('data/', fetcher);
    store.prepare('wind', START);
    await settle();
    state.online = false;
    const pair = store.pair('wind', START + 25 * HOUR)!;
    expect(pair.exact).toBe(false);
    expect(pair.a.time).toBe(START + 6 * HOUR);
    await settle();
    expect(store.failing).toBe(true);
  });

  test('has the next step ready before it is needed', async () => {
    const { fetcher } = site();
    const store = await WeatherStore.open('data/', fetcher);
    store.prepare('wind', START + 9 * HOUR);
    await settle();
    expect(store.pair('wind', START + 9 * HOUR)?.exact).toBe(true);
  });

  test('downloads ahead without making frames, and downloads nothing twice', async () => {
    const { fetcher, asked } = site();
    const store = await WeatherStore.open('data/', fetcher);
    store.prefetch('wind', START + 25 * HOUR);
    store.prefetch('wind', START + 25 * HOUR);
    await settle();
    expect(asked.filter((n) => n.startsWith('wind'))).toEqual(['wind-2.bin']);
    store.pair('wind', START + 25 * HOUR);
    await settle();
    expect(store.pair('wind', START + 25 * HOUR)!.exact).toBe(true);
    expect(asked.filter((n) => n.startsWith('wind'))).toEqual(['wind-2.bin']);
  });

  test('plays through the whole forecast without ever asking twice for a step', async () => {
    const { fetcher } = site();
    const made: string[] = [];
    const local = new LocalReader();
    const reader: Reader = { add: (name, zipped) => local.add(name, zipped), frame: (name, shape, index) => (made.push(`${name}#${index}`), local.frame(name, shape, index)) };
    const store = await WeatherStore.open('data/', fetcher, () => 0, reader);
    for (let h = 0; h <= 30; h += 3) {
      store.prepare('wind', START + (h + 6) * HOUR);
      store.pair('wind', START + h * HOUR);
      await settle();
      expect(store.pair('wind', START + h * HOUR)!.exact).toBe(true);
    }
    expect(new Set(made).size).toBe(made.length);
    expect(made).toHaveLength(6);
  });

  test('downloads a damaged file again', async () => {
    const { fetcher, asked } = site();
    let now = 0;
    let broken = true;
    const local = new LocalReader();
    const reader: Reader = { add: (name, zipped) => local.add(name, zipped), frame: (...job) => (broken ? Promise.reject(new Error('damaged')) : local.frame(...job)) };
    const store = await WeatherStore.open('data/', fetcher, () => now, reader);
    store.pair('wind', START);
    await settle();
    expect(store.pair('wind', START)).toBeNull();
    expect(store.failing).toBe(true);
    broken = false;
    now = 3001;
    store.pair('wind', START);
    await settle();
    expect(asked.filter((n) => n === 'wind-0.bin')).toHaveLength(2);
    expect(store.pair('wind', START)!.exact).toBe(true);
    expect(store.failing).toBe(false);
  });

  test('says when something new has arrived', async () => {
    const { fetcher } = site();
    const store = await WeatherStore.open('data/', fetcher);
    let calls = 0;
    store.onChange(() => calls++);
    store.pair('wind', START);
    await settle();
    expect(calls).toBeGreaterThan(0);
  });

  test('stays inside the saved forecast when opened days later', async () => {
    const { fetcher } = site();
    const store = await WeatherStore.open('data/', fetcher);
    const late = START + 20 * 24 * HOUR;
    expect(store.range('wind')).toEqual([START, START + 30 * HOUR]);
    expect(store.clampTime(late)).toBe(START + 30 * HOUR);
    expect(store.clampTime(START - HOUR)).toBe(START);
    expect(store.ageHours(late)).toBeCloseTo(20 * 24 + 6);
  });

  test('turns "waves from the west" into arrows pointing east', async () => {
    const { fetcher } = site();
    const store = await WeatherStore.open('data/', fetcher);
    store.pair('waves', START);
    await settle();
    const { a } = store.pair('waves', START)!;
    expect(a.value[5]).toBeCloseTo(2, 1);
    expect(a.u![5]).toBeGreaterThan(0);
    expect(Math.abs(a.v![5])).toBeLessThan(0.2);
  });

  test('puts pressure back together from its two parts', async () => {
    const { fetcher } = site();
    const store = await WeatherStore.open('data/', fetcher);
    store.pair('pressure', START);
    await settle();
    expect(store.pair('pressure', START)!.a.value[0]).toBeCloseTo(1012.5, 1);
  });
});
