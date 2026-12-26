import { describe, expect, test } from 'vitest';
import { Catalogue, type Runs } from '../../src/weather/catalogue';
import { meter, monthNote } from '../../src/weather/meter';
import { Way } from '../../src/route/way';
import { planFor } from '../../src/weather/plan';
import { isDue, runSave, type Order } from '../../src/weather/save';
import { Server } from '../../src/weather/server';
import { WeatherSource, type Saved } from '../../src/weather/source';
import { MemoryVault } from '../../src/weather/vault';
import { runsFrom, weatherServer } from './weather-server';

const HOUR = 3_600_000;
const at = (text: string) => Date.parse(`2026-12-${text}:00Z`);
const SHIP = { lon: 65.2, lat: 18.7, speedKn: 12, course: 284 };
const ORDER: Order = { ship: SHIP, level: 'low' };

function open() {
  const site = weatherServer(at('24T06:00'));
  const vault = new MemoryVault();
  const clock = { now: at('24T19:06') };
  const now = () => clock.now;
  /** The app, or its hidden page, as it starts: its memory is empty, the store on the device is not. */
  const start = (runs?: (runs: Runs) => void) => ({ source: new WeatherSource(new Server(site.fetcher, { waits: [0, 0], spent: meter(vault, now, 0) }), vault, now, { runs }), vault, now });
  return { ...site, vault, clock, start };
}

const quiet = () => new Promise((go) => setTimeout(go, 5));

describe('saving the forecast', () => {
  test('a save that was cut off goes on from there, and loads next to nothing twice', async () => {
    const whole = open();
    await runSave(whole.start(), ORDER);
    const { start, state, vault, bytes } = open();
    const cut = await runSave(start(), ORDER, { tell: (share) => (state.online = share < 0.5) });
    expect(cut).toMatchObject({ complete: false });
    expect(await vault.note('saved')).toBeUndefined();
    const half = bytes();
    expect(half).toBeGreaterThan(whole.bytes() * 0.3);
    state.online = true;
    expect(await runSave(start(), ORDER)).toMatchObject({ complete: true });
    // Only the four steps that were on their way are asked for again.
    expect(bytes()).toBeLessThan(whole.bytes() * 1.06);
  });

  test('the last complete one stays until the new one is complete', async () => {
    const { start, state, vault, clock } = open();
    await runSave(start(), ORDER);
    const old = (await vault.note<Saved>('saved'))!;
    clock.now += 12 * HOUR;
    state.run = at('24T18:00');
    await runSave(start(), ORDER, { tell: (share) => (state.online = share < 0.5) });
    expect(await vault.note('saved')).toEqual(old);
    const { source } = start();
    await source.refresh();
    const last = { layer: 'wind' as const, opinion: 'first' as const, time: old.until, box: old.box };
    expect(await source.frame(last)).toMatchObject({ run: at('24T06:00'), saved: true });
    state.online = true;
    const next = await runSave(start(), ORDER);
    expect(await vault.note('saved')).toEqual(next);
    expect((await vault.files()).every((f) => f.path.includes('/1800Z/'))).toBe(true);
  });

  test('what is saved and what is looked at both count towards the month', async () => {
    const { start, vault, bytes, asked } = open();
    const app = start();
    await app.source.refresh();
    await app.source.frame({ layer: 'gusts', opinion: 'first', time: at('30T18:00'), box: { west: -60, south: 22, east: -28, north: 46 } });
    await quiet();
    const seen = (await vault.note<number>(monthNote(app.now())))!;
    expect(seen).toBeGreaterThan(bytes());
    await runSave(start(), ORDER);
    await quiet();
    const all = (await vault.note<number>('used 2026-12'))!;
    expect(all).toBeGreaterThan(seen + (bytes() - seen) * 0.9);
    // Every request costs something, also when little comes back.
    expect(all).toBeGreaterThanOrEqual(bytes() + asked.length * 500);
  });

  test('the login page of a WiFi leaves the saved forecast alone', async () => {
    const { start, state, vault, clock } = open();
    const old = await runSave(start(), ORDER);
    const files = await vault.files();
    clock.now += 12 * HOUR;
    state.login = true;
    expect(await runSave(start(), ORDER)).toMatchObject({ complete: false });
    expect(await vault.note('saved')).toEqual(old);
    expect(await vault.files()).toEqual(files);
  });

  test.each([['from the start', 0], ['on the way', 0.5]])('a WiFi that blocks the server leaves it alone too: %s', async (_, from) => {
    const { start, state, vault, clock } = open();
    const old = await runSave(start(), ORDER);
    clock.now += 12 * HOUR;
    state.run = at('24T18:00');
    state.blocked = from === 0;
    const cut = await runSave(start(), ORDER, { tell: (share) => (state.blocked = share >= from) });
    expect(cut).toMatchObject({ complete: false });
    expect(await vault.note('saved')).toEqual(old);
    expect((await vault.files()).filter((f) => f.path.includes('/0600Z/')).length).toBeGreaterThan(30);
  });

  test('without an answer from the server the last save does not become a new one', async () => {
    const { start, state, vault, clock } = open();
    const old = await runSave(start(), ORDER);
    clock.now += HOUR;
    state.online = false;
    expect(await runSave(start(), { ...ORDER, again: true })).toMatchObject({ complete: false, bytes: 0 });
    expect(await vault.note('saved')).toEqual(old);
  });

  test('nothing at all is not a save', async () => {
    const { start, state, vault, clock } = open();
    const old = await runSave(start(), ORDER);
    clock.now += 12 * HOUR;
    state.run = at('24T18:00');
    state.gone = true;
    expect(await runSave(start(), ORDER)).toMatchObject({ complete: false });
    expect(await vault.note('saved')).toEqual(old);
  });

  test('two pages at once save only one time', async () => {
    const { start, asked } = open();
    const [one, two] = await Promise.all([runSave(start(), ORDER), runSave(start(), ORDER)]);
    expect(one).toMatchObject({ complete: true });
    expect(two).toBeNull();
    const parts = asked.filter((a) => a.path.endsWith('.om')).map((a) => `${a.path} ${a.range}`);
    expect(new Set(parts).size).toBe(parts.length);
  });

  test('the page hears of a new forecast that a save has found', async () => {
    const { start, state } = open();
    const told: number[] = [];
    const app = start((runs) => told.push(runs.ecmwf_ifs025?.[0].at ?? 0));
    await app.source.refresh();
    state.run = at('24T12:00');
    await runSave(app, ORDER);
    expect(told.at(-1)).toBe(at('24T12:00'));
  });

  test('does nothing while the last one is good, unless the owner asks', async () => {
    const { start, asked, clock } = open();
    await runSave(start(), ORDER);
    asked.length = 0;
    clock.now += 9 * HOUR;
    expect(await runSave(start(), ORDER)).toBeNull();
    expect(asked).toHaveLength(0);
    expect(await runSave(start(), { ...ORDER, again: true })).toMatchObject({ complete: true, at: clock.now });
  });
});

describe('when to save', () => {
  const saved: Saved = { at: at('24T06:12'), bytes: 1, complete: true, until: 0, restUntil: 0, box: { west: 36, south: -2, east: 84, north: 46 } };
  const due = (hours: number, ship = {}) => isDue(saved, { ...SHIP, ...ship }, saved.at + hours * HOUR);

  test('twice a day', () => {
    expect(isDue(undefined, SHIP, saved.at)).toBe(true);
    expect(due(0.1)).toBe(false);
    expect(due(9.9)).toBe(false);
    expect(due(10)).toBe(true);
  });

  test('at once when the ship is somewhere else', () => {
    expect(due(1, { lon: 83 })).toBe(true);
    expect(due(1, { lon: -60 })).toBe(true);
    expect(due(1, { lat: -1 })).toBe(true);
    expect(due(1, { lon: 80, lat: 40 })).toBe(false);
  });

  test('also when the clock of the device was wrong and the last one lies in the future', () => {
    expect(due(-3)).toBe(true);
  });

  /** The places of a ship at some speed on its way north, every six hours. */
  const north = (lat: number, speedKn: number) => Array.from({ length: 29 }, (_, i) => ({ lon: 65.2, lat: lat + (i * 6 * speedKn) / 60 }));

  test('at once when the route leaves the box within a day', () => {
    expect(due(1, { lat: 37, way: north(37, 12) })).toBe(false);
    expect(due(1, { lat: 39, way: north(39, 12) })).toBe(true);
    expect(due(1, { lat: 39 })).toBe(false);
  });

  test('never again right after a save, whatever the route', () => {
    const now = at('24T19:06');
    const catalogue = new Catalogue(runsFrom(at('24T06:00')), now);
    for (let i = 0; i < 300; i++) {
      const [lon, lat, speedKn] = [((i * 47) % 360) - 180, ((i * 31) % 140) - 70, 6 + (i % 20)];
      const way = new Way([[lon, lat], [lon + 9 * Math.sin(i), lat + 5 * Math.cos(i)], [lon - 70 * Math.sin(2 * i), 70 * Math.cos(3 * i)]]);
      const ship = { ...way.at(0), speedKn, way: Array.from({ length: 29 }, (_, k) => way.at(k * 6 * speedKn)) };
      for (const level of ['normal', 'low'] as const) {
        const { box } = planFor(ship, level, catalogue, now);
        expect(isDue({ ...saved, at: now, box }, ship, now), `${level} ${JSON.stringify(way.line)} at ${speedKn} kn`).toBe(false);
      }
    }
  });
});
