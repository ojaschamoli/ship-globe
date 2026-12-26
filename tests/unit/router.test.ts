import { gzipSync } from 'node:zlib';
import { describe, expect, test } from 'vitest';
import { unpack } from '../../src/data/unpack';
import type { Ask, Route } from '../../src/route/find';
import { Router } from '../../src/route/router';

const ask = (lat: number): Ask => ({ from: { lon: 0, lat: 0 }, to: { lon: 9, lat } });
const route = (miles: number): Route => ({ line: [], miles, passes: [], via: [] });
/** Lets everything run that waits for an answer that is already there. */
const settle = () => new Promise((go) => setTimeout(go));

/** The background worker, played by the test. */
function open(load: () => Promise<ArrayBuffer> = async () => new ArrayBuffer(3)) {
  const heard: unknown[] = [];
  const listeners: Record<string, (event: unknown) => void> = {};
  let started = 0;
  const start = () => {
    started++;
    return { postMessage: (data: unknown) => heard.push(data), addEventListener: (type: string, listener: (event: unknown) => void) => (listeners[type] = listener) } as unknown as Worker;
  };
  return { router: new Router(load, start), heard, starts: () => started, say: (data: unknown) => listeners.message({ data }), crash: () => listeners.error({ message: 'out of memory' }) };
}

describe('routes from the background', () => {
  test('the chart is loaded once, when the first route is wanted', async () => {
    let loads = 0;
    const { router, heard, say, starts } = open(async () => (loads++, new ArrayBuffer(3)));
    await settle();
    expect([loads, starts()]).toEqual([0, 0]);
    const first = router.find(ask(1));
    await settle();
    expect(heard).toEqual([{ chart: expect.any(ArrayBuffer) }, { ask: ask(1) }]);
    say({ route: route(5) });
    expect((await first)!.miles).toBe(5);
    const second = router.find(ask(2));
    await settle();
    say({ route: null });
    expect(await second).toBeNull();
    expect([loads, starts(), heard.length]).toEqual([1, 1, 3]);
  });

  test('a newer question makes an older one worthless', async () => {
    const { router, heard, say } = open();
    const answers = [1, 2, 3].map((lat) => router.find(ask(lat)));
    await settle();
    // The second one was never looked for.
    expect(await answers[1]).toBeUndefined();
    expect(heard.slice(1)).toEqual([{ ask: ask(1) }]);
    say({ route: route(1) });
    expect(await answers[0]).toBeUndefined();
    await settle();
    expect(heard.slice(1)).toEqual([{ ask: ask(1) }, { ask: ask(3) }]);
    say({ route: route(3) });
    expect((await answers[2])!.miles).toBe(3);
  });

  test('a failure is heard, and the next question starts afresh', async () => {
    const { router, say, crash, starts } = open();
    const one = router.find(ask(1));
    await settle();
    say({ error: 'the sea lanes are not complete' });
    await expect(one).rejects.toThrow('not complete');
    const two = router.find(ask(2));
    await settle();
    crash();
    await expect(two).rejects.toThrow('out of memory');
    const three = router.find(ask(3));
    await settle();
    say({ route: route(3) });
    expect((await three)!.miles).toBe(3);
    expect(starts()).toBe(3);
  });

  test('a chart that cannot be loaded is tried again with the next question', async () => {
    let loads = 0;
    const { router, say } = open(async () => {
      if (!loads++) throw new Error('404');
      return new ArrayBuffer(3);
    });
    await expect(router.find(ask(1))).rejects.toThrow('404');
    const again = router.find(ask(2));
    await settle();
    say({ route: route(2) });
    expect((await again)!.miles).toBe(2);
  });
});

describe('our own data files', () => {
  test('are text on the outside and compressed bytes on the inside', async () => {
    const bytes = Uint8Array.from({ length: 5000 }, (_, i) => (i * 7) % 251);
    const file = new TextEncoder().encode(JSON.stringify({ about: 'where it is from', data: gzipSync(bytes).toString('base64') }));
    expect(new Uint8Array(await unpack(file.buffer as ArrayBuffer))).toEqual(bytes);
  });
});
