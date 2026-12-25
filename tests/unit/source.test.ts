import { describe, expect, test } from 'vitest';
import type { Box } from '../../src/weather/grid';
import { Server } from '../../src/weather/server';
import { WeatherSource, type Ask, type Frame } from '../../src/weather/source';
import { MemoryVault, type Vault } from '../../src/weather/vault';
import { weatherServer } from './weather-server';

const HOUR = 3_600_000;
const at = (text: string) => Date.parse(`2026-12-${text}:00Z`);
const NOW = at('24T19:06');
const T = at('24T21:00');
const box = (west: number, south: number, east: number, north: number): Box => ({ west, south, east, north });
const ARABIA = box(52, -2, 100, 30);

async function open(vault: Vault = new MemoryVault()) {
  const site = weatherServer(at('24T06:00'));
  /** The newest run of the wind, every time the page is told of something new. */
  const told: number[] = [];
  const make = () => new WeatherSource(new Server(site.fetcher, { waits: [0, 0] }), vault, () => NOW, { patience: 15, runs: (runs) => told.push(runs.ecmwf_ifs025?.[0].at ?? 0) });
  const source = make();
  await source.refresh();
  site.asked.length = told.length = 0;
  /** The app is started again. Its memory is empty, the store on the device is not. */
  const restart = async () => {
    const again = make();
    await again.refresh();
    site.asked.length = 0;
    return again;
  };
  return { ...site, vault, source, restart, told };
}

const ask = (changes: Partial<Ask> = {}): Ask => ({ layer: 'wind', opinion: 'first', time: T, box: ARABIA, ...changes });
/** Every cell of a frame with its own place. */
const cells = ({ grid: g }: Frame) => Array.from({ length: g.width * g.height }, (_, i) => ({ i, lon: g.lon0 + (i % g.width) * g.lonStep, lat: g.lat0 + Math.floor(i / g.width) * g.latStep }));
const turned = (lon: number) => (lon >= 180 ? lon - 360 : lon);

describe('a window of the weather', () => {
  test('has the right value in every cell', async () => {
    const { source } = await open();
    const frame = await source.frame(ask());
    expect(frame).toMatchObject({ time: T, model: 'ecmwf_ifs025', run: at('24T06:00'), saved: false, grid: { width: 24, height: 16, lon0: 52, lat0: -2, lonStep: 2 } });
    for (const { i, lon, lat } of cells(frame)) expect([frame.u![i], frame.v![i]]).toEqual([lon, lat]);
  });

  test('also across 180 degrees, up to the pole, and all the way round', async () => {
    const { source } = await open();
    for (const b of [box(164, 22, 204, 54), box(-180, 38, 180, 90), box(-180, -90, 180, 90)]) {
      const frame = await source.frame(ask({ box: b }));
      expect(frame.grid.width * frame.grid.lonStep).toBe(b.east - b.west);
      for (const { i, lon, lat } of cells(frame)) expect([frame.u![i], frame.v![i]]).toEqual([turned(lon), lat]);
    }
  });

  test('is right for forecasts whose cells lie elsewhere', async () => {
    const { source } = await open();
    const currents = await source.frame(ask({ layer: 'currents' }));
    // Not at the edges, where cells outside of the window are missing from the mean.
    for (const { i, lon, lat } of cells(currents).filter((c) => c.lon > 54 && c.lat > 0)) {
      expect(currents.u![i]).toBeCloseTo(lon, 3);
      expect(currents.v![i]).toBeCloseTo(lat, 3);
    }
    const second = await source.frame(ask({ opinion: 'second' }));
    expect(second.model).toBe('ncep_gfs013');
    for (const { i, lat } of cells(second).filter((c) => c.lat > 0 && c.lat < 27)) expect(second.v![i]).toBeCloseTo(lat, 1);
  });

  test('pressure has cells of one degree or more, and the deck looks from above', async () => {
    const { source } = await open();
    const pressure = await source.frame(ask({ layer: 'pressure' }));
    expect(pressure.value[0]).toBeCloseTo(999.8, 3);
    expect((await source.frame(ask({ layer: 'deck' }))).value[0]).toBeCloseTo(90, 3);
  });

  test('is not asked for twice, also after a restart', async () => {
    const { source, restart, asked } = await open();
    await source.frame(ask());
    asked.length = 0;
    await source.frame(ask());
    const again = await restart();
    expect((await again.frame(ask())).saved).toBe(false);
    expect(asked).toHaveLength(0);
  });

  test('fails when the server has nothing and neither has the device', async () => {
    const { source, state } = await open();
    state.online = false;
    await expect(source.frame(ask())).rejects.toThrow();
  });
});

describe('without a connection', () => {
  test('what was seen is still there, and beyond it is no data', async () => {
    const { source, restart, state } = await open();
    await source.frame(ask({ box: box(52, -2, 68, 14) }));
    state.online = false;
    const frame = await (await restart()).frame(ask({ box: box(28, -26, 92, 38) }));
    expect(frame.saved).toBe(true);
    let here = 0;
    for (const { i, lon, lat } of cells(frame)) {
      if (lon >= 52 && lon < 68 && lat >= -2 && lat < 14) expect(frame.u![i]).toBe(lon);
      if (Number.isNaN(frame.value[i])) continue;
      expect(frame.u![i]).toBe(lon);
      here++;
    }
    expect(here).toBeLessThan(500);
  });

  test('a step between two saved ones is their mean', async () => {
    const { source, state } = await open();
    for (const time of [at('24T18:00'), at('25T00:00')]) await source.frame(ask({ layer: 'rain', time }));
    state.online = false;
    const frame = await source.frame(ask({ layer: 'rain' }));
    expect(frame).toMatchObject({ time: T, saved: true });
    expect(frame.value.at(-1)).toBeCloseTo(1);
    // But not between steps that are too far apart to say anything about the time between.
    await expect(source.frame(ask({ layer: 'rain', time: at('25T03:00') }))).rejects.toThrow();
  });

  test('the saved forecast answers when the new one has not been seen', async () => {
    const { source, state } = await open();
    await source.frame(ask({ layer: 'rain' }));
    state.run = at('24T12:00');
    await source.refresh();
    state.online = false;
    const frame = await source.frame(ask({ layer: 'rain' }));
    expect(frame).toMatchObject({ run: at('24T06:00'), saved: true });
    // Three millimetres in three hours: the hours of an older run are still known.
    expect(frame.value.at(-1)).toBeCloseTo(1);
  });

  test('the second opinion falls back on the first, and says so', async () => {
    const { source, state } = await open();
    await source.frame(ask());
    state.online = false;
    expect(await source.frame(ask({ opinion: 'second' }))).toMatchObject({ model: 'ecmwf_ifs025', saved: true });
  });

  test('the lists of the last visit are used until new ones come', async () => {
    const { source, restart, state } = await open();
    state.online = false;
    const again = await restart();
    expect(again.runs).toEqual(source.runs);
    // A login page is not a list either.
    state.online = true;
    state.login = true;
    expect((await restart()).runs).toEqual(source.runs);
  });
});

describe('a slow connection', () => {
  test('shows the saved forecast first and the new one when it is here', async () => {
    const { source, state } = await open();
    await source.frame(ask());
    state.run = at('24T12:00');
    await source.refresh();
    state.delay = 20;
    const first: Frame[] = [];
    const last = await source.frame(ask(), { early: (frame) => first.push(frame) });
    expect(first.map((f) => [f.run, f.saved])).toEqual([[at('24T06:00'), true]]);
    expect(last).toMatchObject({ run: at('24T12:00'), saved: false });
  });

  test('says nothing early when it is fast enough', async () => {
    const { source } = await open();
    await source.frame(ask());
    const first: Frame[] = [];
    await source.frame(ask({ layer: 'rain' }), { early: (frame) => first.push(frame) });
    await new Promise((go) => setTimeout(go, 30));
    expect(first).toEqual([]);
  });

  test('stops when nobody waits any more', async () => {
    const { source, state, asked } = await open();
    state.delay = 5;
    const stop = new AbortController();
    const frame = source.frame(ask(), { signal: stop.signal });
    setTimeout(() => stop.abort(), 7);
    await expect(frame).rejects.toThrow();
    const count = asked.length;
    await new Promise((go) => setTimeout(go, 30));
    expect(asked).toHaveLength(count);
  });
});

describe('new forecasts', () => {
  test('are used as soon as the server lists them, and the page hears of them', async () => {
    const { source, state, told } = await open();
    state.run = at('24T12:00');
    await source.refresh();
    expect(told.at(-1)).toBe(at('24T12:00'));
    expect((await source.frame(ask())).run).toBe(at('24T12:00'));
  });

  test('nothing is told when nothing is new', async () => {
    const { source, told } = await open();
    await source.refresh();
    expect(told).toEqual([]);
  });

  test('a file that changed on the server is read again from its beginning', async () => {
    const { source, state } = await open();
    await source.frame(ask({ box: box(52, -2, 60, 6) }));
    state.tag = 'two';
    expect((await source.frame(ask({ box: box(-60, 22, -28, 30) }))).u![0]).toBe(-60);
  });
});

describe('saving', () => {
  const plan = { box: ARABIA, limit: 24_000_000, first: 4, steps: [
    ...[at('24T18:00'), T].flatMap((time) => (['wind', 'rain'] as const).map((layer) => ({ layer, time }))),
    ...[at('24T18:00'), T].map((time) => ({ layer: 'air' as const, time })),
  ] };

  test('keeps everything in the plan, and it all works without a connection', async () => {
    const { source, restart, state, bytes, vault } = await open();
    const told: number[] = [];
    const saved = await source.save(plan, { tell: (share) => told.push(share) });
    expect(saved).toMatchObject({ at: NOW, complete: true, until: T, restUntil: T, box: ARABIA });
    expect(saved.bytes).toBeGreaterThan(bytes());
    expect(told.at(-1)).toBe(1);
    expect(await vault.note('saved')).toEqual(saved);
    state.online = false;
    const again = await restart();
    for (const { layer, time } of plan.steps) {
      const frame = await again.frame(ask({ layer, time }));
      expect([...frame.value].some(Number.isNaN)).toBe(false);
    }
  });

  test('costs nothing the second time, and the next forecast takes the place of this one', async () => {
    const { source, state, vault, asked } = await open();
    await source.save(plan);
    asked.length = 0;
    await source.save(plan);
    expect(asked).toHaveLength(0);
    const old = (await vault.files()).map((f) => f.path);
    state.run = at('24T12:00');
    await source.refresh();
    await source.save(plan);
    const now = (await vault.files()).map((f) => f.path);
    expect(now).toHaveLength(old.length);
    expect(now.filter((path) => old.includes(path))).toEqual([]);
  });

  test('goes on where it was cut off, and keeps the old one until then', async () => {
    const { source, state, vault, asked } = await open();
    await source.save(plan);
    const old = (await vault.files()).map((f) => f.path);
    state.run = at('24T12:00');
    await source.refresh();
    asked.length = 0;
    state.delay = 2;
    setTimeout(() => (state.online = false), 9);
    const cut = await source.save(plan);
    expect(cut.complete).toBe(false);
    expect((await vault.files()).map((f) => f.path)).toEqual(expect.arrayContaining(old));
    expect(await vault.note('saved')).toMatchObject({ complete: true });
    state.online = true;
    state.delay = 0;
    expect((await source.save(plan)).complete).toBe(true);
    expect((await vault.files()).map((f) => f.path).filter((path) => old.includes(path))).toEqual([]);
  });

  test('stops at its limit and says how far it got', async () => {
    const times = Array.from({ length: 8 }, (_, i) => T + i * 3 * HOUR);
    const steps = [...times.flatMap((time) => (['wind', 'rain'] as const).map((layer) => ({ layer, time }))), ...times.map((time) => ({ layer: 'air' as const, time }))];
    const long = { ...plan, steps, first: 16 };
    const all = await (await open()).source.save(long);
    const some = await (await open()).source.save({ ...long, limit: all.bytes * 0.5 });
    expect(some.complete).toBe(true);
    expect(some.bytes).toBeLessThan(all.bytes * 0.8);
    expect(some.until).toBeGreaterThan(T);
    expect(some.until).toBeLessThan(all.until);
    expect(some.restUntil).toBe(0);
  });

  test('does not claim more than the forecast has', async () => {
    const { source } = await open();
    const late = await source.save({ ...plan, steps: [...plan.steps, { layer: 'air', time: T + 30 * 24 * HOUR }] });
    expect(late).toMatchObject({ complete: true, restUntil: T });
  });
});
