import { describe, expect, test } from 'vitest';
import { LiveWeather } from '../../src/weather/live';
import type { Ask, Frame } from '../../src/weather/source';
import type { Job, News } from '../../src/weather/source.worker';

const ASK = { layer: 'wind' } as Ask;
const frame = (run: number) => ({ run }) as Frame;

/** The background worker, played by the test. */
function open() {
  const heard: Job[] = [];
  const listeners: Record<string, (event: unknown) => void> = {};
  const worker = { postMessage: (job: Job) => heard.push(job), addEventListener: (type: string, listener: (event: unknown) => void) => (listeners[type] = listener) } as unknown as Worker;
  const told: unknown[] = [];
  const weather = new LiveWeather(worker, () => 77, { runs: (runs) => told.push(runs), reached: (yes) => told.push(yes) });
  return { heard, told, weather, say: (data: News) => listeners.message({ data }), crash: () => listeners.error({ message: 'out of memory' }) };
}

describe('weather from the background', () => {
  test('every answer reaches the one who asked', async () => {
    const { weather, heard, say } = open();
    const [one, two] = [weather.frame(ASK), weather.frame(ASK)];
    const [a, b] = heard as { id: number }[];
    say({ id: b.id, frame: frame(2), last: true });
    say({ id: a.id, frame: frame(1), last: true });
    expect([(await one).run, (await two).run]).toEqual([1, 2]);
  });

  test('a saved forecast may come before the answer', async () => {
    const { weather, heard, say } = open();
    const early: number[] = [];
    const last = weather.frame(ASK, { early: (f) => early.push(f.run) });
    const { id } = heard[0] as { id: number };
    say({ id, frame: frame(1), last: false });
    say({ id, frame: frame(2), last: true });
    expect([early, (await last).run]).toEqual([[1], 2]);
  });

  test('one who gives up is not kept waiting, and the work is stopped', async () => {
    const { weather, heard, say } = open();
    const stop = new AbortController();
    const given = weather.frame(ASK, { signal: stop.signal });
    stop.abort();
    await expect(given).rejects.toThrow();
    const { id } = heard[0] as { id: number };
    expect(heard[1]).toEqual({ stop: id });
    say({ id, frame: frame(1), last: true });
    await expect(weather.frame(ASK, { signal: stop.signal })).rejects.toThrow();
    expect(heard).toHaveLength(2);
  });

  test('whoever looks for new forecasts hears whether the server answered', async () => {
    const { weather, heard, say } = open();
    const [one, two] = [weather.refresh(), weather.refresh()];
    expect(heard[0]).toMatchObject({ refresh: 77 });
    const [a, b] = heard as { id: number }[];
    say({ id: b.id, answered: false });
    say({ id: a.id, answered: true });
    expect([await one, await two]).toEqual([true, false]);
  });

  test('a failure and a crash are heard by those who wait', async () => {
    const { weather, heard, say, crash } = open();
    const one = weather.frame(ASK);
    say({ id: (heard[0] as { id: number }).id, error: 'nothing here' });
    await expect(one).rejects.toThrow('nothing here');
    const two = weather.frame(ASK);
    crash();
    await expect(two).rejects.toThrow('out of memory');
  });

  test('a save tells how far it is, and at the end what is on the device', async () => {
    const { weather, heard, say } = open();
    const order = { ship: { lon: 65, lat: 18, speedKn: 12, course: 284 }, level: 'low' as const };
    const shares: number[] = [];
    const saving = weather.save(order, { tell: (share) => shares.push(share) });
    const { id } = heard[0] as { id: number };
    // With the right time: the clock of the device may be wrong.
    expect(heard).toEqual([{ id, save: order, now: 77 }]);
    say({ id, share: 0.5 });
    say({ id, share: 1 });
    const saved = { complete: true, bytes: 9 };
    say({ id, saved });
    expect([shares, await saving]).toEqual([[0.5, 1], saved]);
  });

  test('a save that is no longer wanted is stopped', async () => {
    const { weather, heard } = open();
    const stop = new AbortController();
    const saving = weather.save({ ship: { lon: 65, lat: 18, speedKn: 12, course: 284 }, level: 'low' }, { signal: stop.signal });
    stop.abort();
    await expect(saving).rejects.toThrow();
    expect(heard.at(-1)).toEqual({ stop: (heard[0] as { id: number }).id });
  });

  test('tells which forecasts there are, and asks for them with the right time', () => {
    const { weather, heard, told, say } = open();
    weather.refresh();
    expect(heard).toEqual([{ id: 1, refresh: 77 }]);
    say({ runs: { jma_gsm: [] } });
    say({ reached: false });
    expect(told).toEqual([{ jma_gsm: [] }, false]);
  });
});
