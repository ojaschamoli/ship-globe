import type { Runs } from './catalogue';
import { Server } from './server';
import { WeatherSource, type Ask, type Frame } from './source';
import { DiskVault } from './vault';

/** From the page. refresh carries the right time: the clock of the device may be wrong. */
export type Job = { id: number; ask: Ask } | { stop: number } | { refresh: number };
export type News = { id: number; frame: Frame; last: boolean } | { id: number; error: string } | { runs: Runs } | { reached: boolean };

const tell = (news: News, transfer: ArrayBuffer[] = []): void => (self as unknown as Worker).postMessage(news, transfer);

/** How far the clock of the device is off. */
let off = 0;
const now = (): number => Date.now() + off;
const vault = new DiskVault(indexedDB);
let unwritten = 0;

/** Adds up what this month has cost, a few seconds at a time. */
function spent(bytes: number): void {
  if (!unwritten) {
    setTimeout(() => {
      void vault.addUp(`used ${new Date(now()).toISOString().slice(0, 7)}`, unwritten);
      unwritten = 0;
    }, 3000);
  }
  unwritten += bytes;
}

const server = new Server((...a) => fetch(...a), { spent, reached: (reached) => tell({ reached }) });
const source = new WeatherSource(server, vault, now);
const working = new Map<number, AbortController>();

/** The page gets the numbers themselves, not a copy. */
const hand = (id: number, frame: Frame, last: boolean): void =>
  tell({ id, frame, last }, [...new Set([frame.value, frame.u, frame.v, frame.period, frame.own].flatMap((f) => (f ? [f.buffer as ArrayBuffer] : [])))]);

self.addEventListener('message', async ({ data }: MessageEvent<Job>) => {
  if ('refresh' in data) {
    off = data.refresh - Date.now();
    return source.refresh((runs) => tell({ runs }));
  }
  if ('stop' in data) return working.get(data.stop)?.abort();
  const { id, ask } = data;
  const stop = new AbortController();
  working.set(id, stop);
  try {
    hand(id, await source.frame(ask, { signal: stop.signal, early: (frame) => hand(id, frame, false) }), true);
  } catch (error) {
    if (!stop.signal.aborted) tell({ id, error: String(error) });
  }
  working.delete(id);
});
