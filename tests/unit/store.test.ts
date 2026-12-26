import { describe, expect, test } from 'vitest';
import type { Runs } from '../../src/weather/catalogue';
import { gridFor, type Box } from '../../src/weather/grid';
import type { Wait } from '../../src/weather/live';
import type { Ask, Frame } from '../../src/weather/source';
import type { LayerId } from '../../src/weather/sources';
import { WeatherStore, type Pair } from '../../src/weather/store';
import { runsFrom } from './weather-server';

const HOUR = 3_600_000;
const RUN = Date.parse('2026-12-24T06:00:00Z');
const NOW = RUN + 8 * HOUR;
/** The step before now, and the ones after it. */
const step = (n: number): number => RUN + (6 + 3 * n) * HOUR;
/** A moment between a step and the next one. */
const after = (n: number): number => step(n) + HOUR;

const HERE: Box = { west: 10, south: 10, east: 40, north: 30 };
const THERE: Box = { west: 100, south: -20, east: 130, north: 0 };

interface Asked extends Ask {
  given: boolean;
  give: (over?: Partial<Frame>) => Promise<void>;
  early: (over?: Partial<Frame>) => void;
  fail: () => Promise<void>;
  stopped: () => boolean;
}

/** A store whose source is played by the test. Time stands still until the test moves it. */
function open({ runs = runsFrom(RUN) as Runs | null, view = HERE, memory = 90_000_000 } = {}) {
  const clock = { ms: 1000 };
  const asked: Asked[] = [];
  const source = (ask: Ask, { early, signal }: Wait): Promise<Frame> =>
    new Promise((done, no) => {
      const { time, box, layer } = ask;
      const grid = gridFor(box, 4);
      const frame = (over: Partial<Frame> = {}): Frame => ({ time, grid, value: new Float32Array(grid.width * grid.height).fill((time - RUN) / HOUR), model: layer === 'deck' ? 'jma_gsm' : 'ecmwf_ifs025', run: RUN, saved: false, ...over });
      const settle = () => new Promise<void>((go) => setTimeout(go));
      const one: Asked = {
        ...ask,
        given: false,
        give: (over) => ((one.given = true), done(frame(over)), settle()),
        early: (over) => early?.(frame({ saved: true, ...over })),
        fail: () => ((one.given = true), no(new Error('no answer')), settle()),
        stopped: () => signal!.aborted,
      };
      signal?.addEventListener('abort', () => no(signal.reason));
      asked.push(one);
    });
  const store = new WeatherStore(source, () => clock.ms, memory);
  if (runs) store.setRuns(runs, NOW);
  store.look(view);
  /** Looks at the same thing for a while, as the page does with every picture. */
  const watch = (layer: LayerId, ms: number, pictures = 8) => {
    for (let i = 0; i < pictures; i++) {
      store.pair(layer, ms);
      clock.ms += 20;
    }
    return store.pair(layer, ms);
  };
  const waiting = () => asked.filter((a) => !a.given && !a.stopped());
  const giveAll = async (over?: Partial<Frame>) => {
    for (const a of waiting()) await a.give(over);
  };
  return { store, asked, clock, watch, waiting, giveAll };
}

const times = (list: Ask[]) => list.map((a) => a.time);

describe('weather for what is on the screen', () => {
  test('asks once for the two steps around a time, then blends between them', async () => {
    const { asked, watch, giveAll } = open();
    expect(watch('wind', step(0) + 1.5 * HOUR)).toBeNull();
    expect(times(asked)).toEqual([step(0), step(1)]);
    expect(asked.map((a) => [a.layer, a.opinion, a.later])).toEqual([['wind', 'first', false], ['wind', 'first', false]]);
    await giveAll();
    const pair = watch('wind', step(0) + 1.5 * HOUR)!;
    expect([pair.a.time, pair.b.time, pair.mix, pair.exact, pair.off]).toEqual([step(0), step(1), 0.5, true, 0]);
    expect(asked).toHaveLength(2);
  });

  test('a moment that has a step of its own needs no other, also at the very end and after it', async () => {
    const { store, asked, watch, giveAll } = open();
    const end = store.range(NOW)[1];
    const shown = ({ a, b, mix, exact, off }: Pair) => [a.time, b.time, mix, exact, off];
    for (const ms of [step(0), step(3), end]) {
      watch('wind', ms);
      await giveAll();
      expect(shown(watch('wind', ms)!)).toEqual([ms, ms, 0, true, 0]);
    }
    expect(shown(watch('wind', end + HOUR)!)).toEqual([end, end, 0, true, HOUR]);
    expect(times(asked)).toEqual([step(0), step(3), end]);
  });

  test('moving inside the window asks for nothing', async () => {
    const { store, asked, watch, giveAll } = open();
    watch('wind', after(0));
    await giveAll();
    for (let push = 0; push <= 4; push++) {
      store.look({ west: HERE.west + push, south: HERE.south - push, east: HERE.east + push, north: HERE.north - push });
      expect(watch('wind', after(0))!.exact).toBe(true);
    }
    expect(asked).toHaveLength(2);
  });

  test('the old window stays while the new one loads, and the two are never mixed', async () => {
    const { store, asked, watch } = open();
    watch('wind', step(0) + HOUR);
    await asked[0].give();
    await asked[1].give();
    const old = watch('wind', step(0) + HOUR)!;
    store.look(THERE);
    const same = watch('wind', step(0) + HOUR)!;
    expect([same.a, same.b]).toEqual([old.a, old.b]);
    expect([same.exact, same.off]).toEqual([false, 0]);
    expect(times(asked.slice(2))).toEqual([step(0), step(1)]);
    // The later step arrives first: nothing changes yet.
    await asked[3].give();
    expect(watch('wind', step(0) + HOUR)!.b).toBe(old.b);
    await asked[2].give();
    const fresh = watch('wind', step(0) + HOUR)!;
    expect(fresh.exact).toBe(true);
    expect(fresh.a.grid).toEqual(fresh.b.grid);
    expect(fresh.a.grid.lon0).not.toBe(old.a.grid.lon0);
  });

  test('time goes on in the old window while the new one loads', async () => {
    const { store, watch, giveAll } = open();
    watch('wind', step(0) + HOUR);
    await giveAll();
    watch('wind', step(0) + HOUR);
    store.look(THERE);
    expect(watch('wind', step(0) + 2 * HOUR)!.mix).toBeCloseTo(2 / 3);
    const beyond = watch('wind', step(4))!;
    expect([beyond.mix, beyond.off, beyond.exact]).toEqual([1, 9 * HOUR, false]);
    const before = watch('wind', step(0))!;
    expect([before.mix, before.off]).toEqual([0, 0]);
  });

  test('of a layer not shown before, the first step to arrive is better than nothing', async () => {
    const { asked, watch } = open();
    watch('rain', step(0) + HOUR);
    await asked[1].give();
    const pair = watch('rain', step(0) + HOUR)!;
    expect([pair.a, pair.exact, pair.off]).toEqual([pair.b, false, 2 * HOUR]);
  });

  test('the whole planet has its own window and steps', async () => {
    const { store, asked, watch } = open();
    watch('deck', step(0) + HOUR);
    expect(asked.map((a) => a.box)).toEqual(Array(2).fill({ west: -180, south: -90, east: 180, north: 90 }));
    store.look({ west: -120, south: -60, east: 60, north: 60 });
    watch('currents', NOW + 24 * HOUR);
    const [a, b] = asked.slice(2);
    expect([a.box.east - a.box.west, (b.time - a.time) / HOUR]).toEqual([360, 24]);
  });

  test('lines of pressure know the air further around', () => {
    const { asked, watch } = open({ view: { west: 10, south: 10, east: 14, north: 13 } });
    watch('wind', NOW);
    watch('pressure', NOW);
    const [wind, , pressure] = asked;
    expect(pressure.box.west).toBeLessThanOrEqual(2);
    expect(wind.box.west).toBeGreaterThan(pressure.box.west);
  });
});

describe('asking no more than needed', () => {
  test('steps that the slider only passes are not asked for', () => {
    const { store, asked, clock, watch } = open();
    for (let n = 0; n < 24; n++) {
      store.pair('wind', after(n));
      clock.ms += 16;
    }
    expect(asked).toEqual([]);
    watch('wind', after(24));
    expect(times(asked)).toEqual([step(24), step(24) + 6 * HOUR]);
  });

  test('what nobody waits for any more is stopped', async () => {
    const { asked, watch, waiting } = open();
    watch('wind', after(0));
    watch('wind', after(8), 80);
    expect(asked.map((a) => a.stopped())).toEqual([true, true, false, false]);
    // Coming back asks again.
    watch('wind', after(0));
    expect(times(waiting())).toContain(step(0));
  });

  test('a screen that was locked for a while does not stop what is on its way', () => {
    const { asked, clock, watch } = open();
    watch('wind', after(0));
    clock.ms += 60_000;
    watch('wind', after(0));
    expect(asked.map((a) => a.stopped())).toEqual([false, false]);
  });

  test('a device that draws only three pictures a second gets its weather too', async () => {
    const { store, asked, clock, giveAll } = open();
    const slowly = (ms: number, pictures: number) => {
      for (let i = 0; i < pictures; i++) {
        store.pair('wind', ms);
        clock.ms += 330;
      }
    };
    // A step that is in one picture only is one that the slider passes.
    slowly(after(4), 1);
    slowly(after(0), 2);
    expect(times(asked)).toEqual([step(0), step(1)]);
    slowly(after(0), 3);
    expect(asked.map((a) => a.stopped())).toEqual([false, false]);
    await giveAll();
    expect(store.pair('wind', after(0))!.exact).toBe(true);
    expect(asked).toHaveLength(2);
  });

  test('while playing, the next steps are asked for before they are needed, after everything else', async () => {
    const { store, asked, watch, giveAll } = open();
    watch('wind', step(0) + HOUR);
    store.ahead('wind', step(0) + HOUR);
    expect(times(asked)).toEqual([0, 1, 2, 3, 4, 5].map(step));
    expect(asked.map((a) => a.later)).toEqual([false, false, true, true, true, true]);
    await giveAll();
    expect(watch('wind', step(2) + HOUR)!.exact).toBe(true);
    store.ahead('wind', step(1) + HOUR);
    expect(times(asked)).toEqual([0, 1, 2, 3, 4, 5, 6].map(step));
  });

  test('a step asked for early is not asked for twice when its time comes', () => {
    const { store, asked, watch } = open();
    watch('wind', after(0));
    store.ahead('wind', after(0));
    watch('wind', after(3));
    expect(times(asked)).toEqual([0, 1, 2, 3, 4, 5].map(step));
  });

  test('forgets what was not seen for longest when memory runs short', async () => {
    const { asked, watch, giveAll } = open({ view: { west: -120, south: -60, east: 60, north: 60 }, memory: 1_000_000 });
    const big = { value: new Float32Array(100_000) };
    for (const n of [0, 2, 4]) {
      watch('wind', after(n), 120);
      await giveAll(big);
    }
    const before = asked.length;
    expect(watch('wind', after(4))!.exact).toBe(true);
    expect(asked).toHaveLength(before);
    watch('wind', after(0));
    expect(asked.length).toBeGreaterThan(before);
  });
});

describe('a bad connection', () => {
  test('is told for as long as one of the needed steps is missing', async () => {
    const { store, asked, clock, watch } = open();
    watch('wind', step(0) + HOUR);
    expect(store.failing('wind', step(0) + HOUR)).toBe(false);
    await asked[0].fail();
    await asked[1].fail();
    expect(store.failing('wind', step(0) + HOUR)).toBe(true);
    clock.ms += 3000;
    watch('wind', step(0) + HOUR);
    await asked[2].give();
    expect(store.failing('wind', step(0) + HOUR)).toBe(true);
    await asked[3].give();
    expect(store.failing('wind', step(0) + HOUR)).toBe(false);
    expect(watch('wind', step(0) + HOUR)!.exact).toBe(true);
  });

  test('is tried again after longer and longer pauses, and at once when the server answers', async () => {
    const { store, asked, clock, watch } = open();
    const pauses: number[] = [];
    for (let i = 0; i < 4; i++) {
      watch('wind', after(0));
      const from = clock.ms;
      for (const a of asked.slice(-2)) await a.fail();
      const n = asked.length;
      while (asked.length === n) watch('wind', after(0), 1);
      pauses.push(Math.round((clock.ms - from) / 1000));
    }
    expect(pauses).toEqual([3, 8, 20, 20]);
    for (const a of asked.slice(-2)) await a.fail();
    const n = asked.length;
    watch('wind', after(0));
    expect(asked).toHaveLength(n);
    store.answered();
    watch('wind', after(0));
    expect(asked).toHaveLength(n + 2);
  });

  test('keeps the last weather on the screen, but does not call it right', async () => {
    const { asked, watch, giveAll } = open();
    watch('wind', after(0));
    await giveAll();
    watch('wind', after(0));
    watch('wind', after(9));
    for (const a of asked.slice(2)) await a.fail();
    const pair = watch('wind', after(9))!;
    expect(pair.exact).toBe(false);
    expect(pair.a.time).toBe(step(0));
  });
});

describe('a saved forecast', () => {
  test('is shown while the server takes long, and makes room for the fresh one', async () => {
    const { asked, watch } = open();
    watch('wind', after(0));
    asked[0].early({ run: RUN - 12 * HOUR });
    asked[1].early({ run: RUN - 12 * HOUR });
    const saved = watch('wind', after(0))!;
    expect([saved.exact, saved.a.saved, saved.a.run]).toEqual([true, true, RUN - 12 * HOUR]);
    expect(asked).toHaveLength(2);
    await asked[0].give();
    await asked[1].give();
    expect(watch('wind', after(0))!.a.saved).toBe(false);
  });

  test('is asked for again now and then, and at once when the server answers', async () => {
    const { store, asked, clock, watch, giveAll } = open();
    watch('wind', after(0));
    await giveAll({ saved: true, run: RUN - 24 * HOUR });
    expect(watch('wind', after(0), 40)!.exact).toBe(true);
    expect(asked).toHaveLength(2);
    clock.ms += 20_000;
    watch('wind', after(0));
    expect(asked).toHaveLength(4);
    await giveAll({ saved: true, run: RUN - 24 * HOUR });
    store.answered();
    watch('wind', after(0));
    expect(asked).toHaveLength(6);
    await giveAll();
    expect(watch('wind', after(0))!.a).toMatchObject({ saved: false, run: RUN });
    expect(asked).toHaveLength(6);
  });
});

describe('a new forecast', () => {
  test('takes the place of the old one as soon as it is here', async () => {
    const { store, asked, watch, giveAll } = open();
    watch('wind', after(0));
    await giveAll();
    store.setRuns(runsFrom(RUN + 6 * HOUR), NOW);
    const old = watch('wind', after(1))!;
    expect([old.a.run, old.exact]).toEqual([RUN, false]);
    await giveAll({ run: RUN + 6 * HOUR });
    expect(watch('wind', after(1))!.a.run).toBe(RUN + 6 * HOUR);
    expect(asked.length).toBe(4);
  });

  test('is no reason to stop playing: the old one is still right enough', async () => {
    const { store, asked, watch, giveAll } = open();
    watch('wind', after(3));
    await giveAll();
    store.setRuns(runsFrom(RUN + 6 * HOUR), NOW);
    const pair = watch('wind', after(3))!;
    expect([pair.exact, pair.a.run]).toEqual([true, RUN]);
    expect(asked).toHaveLength(4);
  });
});

describe('the second opinion', () => {
  test('is asked for when the owner wants it, for the layers that have one', async () => {
    const { store, asked, watch, giveAll } = open();
    watch('wind', after(0));
    await giveAll();
    watch('wind', after(0));
    store.opinion = 'second';
    const pair = watch('wind', after(0))!;
    expect([pair.exact, pair.off, pair.a.model]).toEqual([false, 0, 'ecmwf_ifs025']);
    expect(asked.slice(2).map((a) => a.opinion)).toEqual(['second', 'second']);
    await giveAll({ model: 'ncep_gfs013' });
    expect(watch('wind', after(0))).toMatchObject({ exact: true, a: { model: 'ncep_gfs013' } });
    // Swell has one source only: nothing new to ask for.
    store.opinion = 'first';
    watch('swell', after(0));
    await giveAll();
    const n = asked.length;
    store.opinion = 'second';
    expect(watch('swell', after(0))!.exact).toBe(true);
    expect(asked).toHaveLength(n);
  });
});

describe('weather at one place', () => {
  test('uses what the map has', async () => {
    const { store, asked, watch, giveAll } = open();
    watch('wind', after(0));
    await giveAll();
    expect(store.near(20, 20).pair('wind', after(0))).toMatchObject({ exact: true, a: { time: step(0) } });
    expect(asked).toHaveLength(2);
  });

  test('asks for a small window elsewhere, which serves while a ship sails through it', async () => {
    const { store, asked, clock, giveAll } = open();
    const read = (lon: number, lat: number) => {
      for (let i = 0; i < 6; i++) {
        store.near(lon, lat).pair('waves', after(0));
        clock.ms += 120;
      }
      return store.near(lon, lat).pair('waves', after(0));
    };
    expect(read(-150.4, 5.2)).toBeNull();
    const [{ box }] = asked;
    expect(box).toEqual({ west: -153, south: 3, east: -148, north: 8 });
    await giveAll();
    expect(read(-150.4, 5.2)!.exact).toBe(true);
    expect(read(-150.9, 5.9)!.exact).toBe(true);
    expect(read(-151.3, 5.9)!.exact).toBe(true);
    expect(asked).toHaveLength(2);
    expect(read(-152.4, 5.9)).not.toBeNull();
    expect(read(-140, 5)).toBeNull();
    expect(asked).toHaveLength(4);
  });

  test('beside a pole and at 180 degrees too', () => {
    const { store, asked, clock } = open();
    for (const [lon, lat] of [[179.5, 0], [-179.5, 0], [0, 89.5], [0, -89.5]]) {
      for (let i = 0; i < 6; i++) {
        store.near(lon, lat).pair('air', after(0));
        clock.ms += 120;
      }
    }
    const boxes = asked.map((a) => a.box);
    expect(boxes.every((b) => b.south >= -90 && b.north <= 90 && b.east > b.west)).toBe(true);
    expect(boxes.map((b) => [b.west, b.east])).toEqual([[177, 182], [177, 182], [178, 183], [178, 183], [-2, 3], [-2, 3], [-2, 3], [-2, 3]]);
  });

  test('while playing, only what is here already is read', () => {
    const { store, asked, clock } = open();
    for (let i = 0; i < 20; i++) {
      expect(store.near(-150, 5, false).pair('waves', after(0))).toBeNull();
      clock.ms += 120;
    }
    expect(asked).toEqual([]);
  });

  test('while Ship view plays, the next steps around the ship are asked for early, and only once', async () => {
    const { store, asked, clock, giveAll } = open({ view: THERE });
    const look = (lon: number, lat: number, ms: number) => {
      for (let i = 0; i < 8; i++) {
        const near = store.near(lon, lat);
        near.pair('wind', ms);
        near.ahead('wind', ms);
        clock.ms += 20;
      }
    };
    look(20.9, 20.5, after(0));
    const early = asked.filter((a) => a.later);
    expect(times(early)).toEqual([2, 3, 4, 5].map(step));
    expect(times(asked.filter((a) => !a.later))).toEqual([step(0), step(1)]);
    await giveAll();
    // One degree further on, the same small windows still serve.
    look(21.4, 20.6, after(1));
    expect(times(asked.slice(6))).toEqual([step(6)]);
  });

  test('is failing when a step does not come and nothing older is there', async () => {
    const { store, asked, clock, giveAll } = open({ view: THERE });
    const near = store.near(20.9, 20.5);
    for (let i = 0; i < 8; i++) {
      near.pair('wind', after(0));
      clock.ms += 20;
    }
    expect(near.failing('wind', after(0))).toBe(false);
    await asked[0].fail();
    expect(near.failing('wind', after(0))).toBe(true);
    clock.ms += 5000;
    for (let i = 0; i < 8; i++) {
      near.pair('wind', after(0));
      clock.ms += 20;
    }
    await giveAll();
    expect(near.failing('wind', after(0))).toBe(false);
  });

  test('is failing without any forecast only when the server does not answer', () => {
    const { store } = open({ runs: null });
    expect(store.near(20, 20).failing('wind', NOW)).toBe(false);
    store.lost = true;
    expect(store.near(20, 20).failing('wind', NOW)).toBe(true);
  });

  test('its small window is not drawn on the map', async () => {
    const { store, asked, clock, watch, giveAll } = open();
    for (let i = 0; i < 6; i++) {
      store.near(20, 20).pair('waves', after(0));
      clock.ms += 120;
    }
    expect(asked).toHaveLength(2);
    await giveAll();
    expect(store.near(20, 20).pair('waves', after(0))).not.toBeNull();
    expect(store.pair('waves', after(0))).toBeNull();
    watch('waves', after(0));
    await asked[2].give();
    expect(store.pair('waves', after(0))!.a.grid).toEqual(gridFor(asked[2].box, 4));
  });

  test('the coarse weather of the whole planet does not count', async () => {
    const { store, asked, clock, watch, giveAll } = open({ view: { west: -120, south: -60, east: 60, north: 60 } });
    watch('waves', after(0));
    await giveAll();
    for (let i = 0; i < 6; i++) {
      store.near(20, 20).pair('waves', after(0));
      clock.ms += 120;
    }
    expect(asked).toHaveLength(4);
  });
});

describe('the time there is weather for', () => {
  test('is ten days from the step before now, also before anything is known', () => {
    const { store } = open({ runs: null });
    expect(store.range(NOW)).toEqual([step(0), RUN + 252 * HOUR]);
    expect(store.pair('wind', NOW)).toBeNull();
    expect(store.near(0, 0).last('wind')).toBe(Infinity);
    store.setRuns(runsFrom(RUN), NOW);
    expect(store.range(NOW)).toEqual([step(0), RUN + 252 * HOUR]);
  });

  test('moves on with the time', () => {
    const { store, asked, watch } = open();
    expect(store.range(NOW + 6 * HOUR)).toEqual([step(2), RUN + 258 * HOUR]);
    watch('wind', NOW + 246 * HOUR);
    expect(times(asked)).toEqual([RUN + 252 * HOUR, RUN + 258 * HOUR]);
  });

  test('ends where the forecast ends', () => {
    const { store } = open({ runs: runsFrom(RUN, 8) });
    expect(store.range(NOW)).toEqual([step(0), RUN + 8 * 24 * HOUR]);
    expect(store.near(0, 0).last('wind')).toBe(RUN + 8 * 24 * HOUR);
  });

  test('a saved forecast that has ended leaves the slider alone, but shows nothing', () => {
    const { store, asked, watch } = open({ runs: runsFrom(RUN - 20 * 24 * HOUR) });
    expect(store.range(NOW)).toEqual([step(0), RUN + 252 * HOUR]);
    expect(watch('wind', NOW)).toBeNull();
    expect(asked).toEqual([]);
    expect(store.near(0, 0).last('wind')).toBe(RUN - 4 * 24 * HOUR);
  });
});
