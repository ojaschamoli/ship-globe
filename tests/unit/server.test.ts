import { afterEach, describe, expect, test, vi } from 'vitest';
import { Server } from '../../src/weather/server';
import { weatherServer } from './weather-server';

const PATH = 'ecmwf_ifs025/2026/12/24/0600Z/2026-12-24T2100.om';
const quick = { waits: [0, 0] };
afterEach(() => vi.useRealTimers());

describe('asking the weather server', () => {
  test('gives part of a file, with the place and the size of the whole', async () => {
    const { fetcher, asked } = weatherServer();
    const server = new Server(fetcher, quick);
    const middle = await server.part(PATH, { from: 100, to: 164 });
    expect([middle.from, middle.bytes.length, middle.size]).toEqual([100, 64, 114144]);
    const last = await server.part(PATH, { last: 24 });
    expect([last.from, last.bytes.length]).toEqual([114120, 24]);
    expect(asked.map((a) => a.range)).toEqual(['bytes=100-163', 'bytes=-24']);
  });

  test('refuses an answer that was cut off, and asks again', async () => {
    const { fetcher, state, asked } = weatherServer();
    state.cut = 2;
    const answer = await new Server(fetcher, quick).part(PATH, { from: 0, to: 1000 });
    expect(answer.bytes.length).toBe(1000);
    expect(asked).toHaveLength(3);
  });

  test('asks under the other name after a failure', async () => {
    const { fetcher, state, busy } = weatherServer();
    state.cut = 1;
    await new Server(fetcher, quick).part(PATH, { from: 0, to: 1000 });
    expect(Object.values(busy)).toEqual([1, 1]);
  });

  test('gives up after three times', async () => {
    const { fetcher, state, asked } = weatherServer();
    state.cut = 9;
    await expect(new Server(fetcher, quick).part(PATH, { from: 0, to: 1000 })).rejects.toThrow();
    expect(asked).toHaveLength(3);
  });

  test('never takes a login page for weather', async () => {
    const { fetcher, state } = weatherServer();
    state.login = true;
    const server = new Server(fetcher, quick);
    await expect(server.part(PATH, { from: 0, to: 20 })).rejects.toThrow();
    await expect(server.list('ecmwf_ifs025/latest.json')).rejects.toThrow();
  });

  test('a WiFi that lets nothing through counts as no connection', async () => {
    const { fetcher, state } = weatherServer();
    state.blocked = true;
    const heard: boolean[] = [];
    const server = new Server(fetcher, { ...quick, reached: (yes) => heard.push(yes) });
    await expect(server.part(PATH, { from: 0, to: 20 })).rejects.toThrow('403');
    expect([server.lost, heard]).toEqual([true, [false]]);
  });

  test('does not ask again for a file that is not there', async () => {
    const { fetcher, asked } = weatherServer();
    await expect(new Server(fetcher, quick).part('ecmwf_ifs025/nothing', { last: 20 })).rejects.toThrow('404');
    expect(asked).toHaveLength(1);
  });

  test('keeps to six requests at a time for each of its two names, and lets the map go before the saver', async () => {
    const { fetcher, state, busy, asked } = weatherServer();
    state.delay = 5;
    const server = new Server(fetcher, quick);
    const saving = Array.from({ length: 20 }, (_, i) => server.part(PATH, { from: i, to: i + 1 }, { later: true }));
    const seen = server.part(PATH, { from: 500, to: 501 });
    await Promise.all([...saving, seen]);
    expect(Object.values(busy)).toEqual([6, 6]);
    expect(asked.findIndex((a) => a.range === 'bytes=500-500')).toBe(12);
  });

  test('stays with one name while that has room, because its connections are open already', async () => {
    const { fetcher, state, busy } = weatherServer();
    state.delay = 5;
    const server = new Server(fetcher, quick);
    await Promise.all(Array.from({ length: 6 }, (_, i) => server.part(PATH, { from: i, to: i + 1 })));
    expect(Object.values(busy)).toEqual([6]);
  });

  test('counts what it costs, with the envelope of every request', async () => {
    const { fetcher } = weatherServer();
    let used = 0;
    const server = new Server(fetcher, { ...quick, spent: (bytes) => (used += bytes) });
    await server.part(PATH, { from: 0, to: 1000 });
    expect(used).toBeGreaterThan(2000);
    expect(used).toBeLessThan(3000);
  });

  test('stops asking when nobody wants the answer any more', async () => {
    const { fetcher, state, asked } = weatherServer();
    state.delay = 5;
    const server = new Server(fetcher, quick);
    const stop = new AbortController();
    const answers = Array.from({ length: 20 }, (_, i) => server.part(PATH, { from: i, to: i + 1 }, { signal: stop.signal }));
    stop.abort();
    expect((await Promise.allSettled(answers)).every((a) => a.status === 'rejected')).toBe(true);
    expect(asked.length).toBeLessThanOrEqual(12);
  });

  test('works on a web engine that cannot join signals by itself', async () => {
    const { any } = AbortSignal;
    Reflect.deleteProperty(AbortSignal, 'any');
    try {
      const { fetcher } = weatherServer();
      const answer = await new Server(fetcher, quick).part(PATH, { from: 0, to: 64 }, { signal: new AbortController().signal });
      expect(answer.bytes).toHaveLength(64);
    } finally {
      AbortSignal.any = any;
    }
  });

  test('gives up on an answer that does not come, and asks again', async () => {
    vi.useFakeTimers();
    let asked = 0;
    const silent = ((_: string, { signal }: { signal: AbortSignal }) =>
      new Promise((_, no) => {
        asked++;
        signal.addEventListener('abort', () => no(signal.reason));
      })) as unknown as typeof fetch;
    const end = expect(new Server(silent, quick).part(PATH, { last: 20 })).rejects.toThrow('no answer');
    await vi.advanceTimersByTimeAsync(24_900);
    expect(asked).toBe(1);
    await vi.advanceTimersByTimeAsync(200);
    expect(asked).toBe(2);
    await vi.advanceTimersByTimeAsync(50_000);
    await end;
    expect([asked, vi.getTimerCount()]).toEqual([3, 0]);
  });

  test('says whether the server can be reached', async () => {
    const { fetcher, state } = weatherServer();
    const told: boolean[] = [];
    const server = new Server(fetcher, { ...quick, reached: (yes) => told.push(yes) });
    await server.part(PATH, { last: 24 });
    state.online = false;
    await server.part(PATH, { last: 24 }).catch(() => {});
    expect([told[0], told.at(-1)]).toEqual([true, false]);
  });
});
