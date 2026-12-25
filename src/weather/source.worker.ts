import type { Runs } from './catalogue';
import { meter } from './meter';
import { runSave, type Order, type Outcome } from './save';
import { Server } from './server';
import { WeatherSource, type Ask, type Frame } from './source';
import { DiskVault } from './vault';

/** From the page. refresh and now are the right time: the clock of the device may be wrong. */
export type Job = { id: number; ask: Ask } | { id: number; save: Order; now: number } | { id: number; refresh: number } | { stop: number };
export type News =
  | { id: number; frame: Frame; last: boolean }
  | { id: number; share: number }
  | { id: number; saved: Outcome | null }
  | { id: number; answered: boolean }
  | { id: number; error: string }
  | { runs: Runs }
  | { reached: boolean };

const tell = (news: News, transfer: ArrayBuffer[] = []): void => (self as unknown as Worker).postMessage(news, transfer);

/** How far the clock of the device is off. */
let off = 0;
const now = (): number => Date.now() + off;
const vault = new DiskVault(indexedDB);
const server = new Server((...a) => fetch(...a), { spent: meter(vault, now), reached: (reached) => tell({ reached }) });
const source = new WeatherSource(server, vault, now, { runs: (runs) => tell({ runs }) });
const working = new Map<number, AbortController>();

/** The page gets the numbers themselves, not a copy. */
const hand = (id: number, frame: Frame, last: boolean): void =>
  tell({ id, frame, last }, [...new Set([frame.value, frame.u, frame.v, frame.period, frame.own].flatMap((f) => (f ? [f.buffer as ArrayBuffer] : [])))]);

self.addEventListener('message', async ({ data }: MessageEvent<Job>) => {
  if ('stop' in data) return working.get(data.stop)?.abort();
  const { id } = data;
  const stop = new AbortController();
  working.set(id, stop);
  try {
    if ('refresh' in data) {
      off = data.refresh - Date.now();
      tell({ id, answered: await source.refresh() });
    } else if ('save' in data) {
      off = data.now - Date.now();
      tell({ id, saved: await runSave({ source, vault, now }, data.save, { signal: stop.signal, tell: (share) => tell({ id, share }) }) });
    } else {
      hand(id, await source.frame(data.ask, { signal: stop.signal, early: (frame) => hand(id, frame, false) }), true);
    }
  } catch (error) {
    if (!stop.signal.aborted) tell({ id, error: String(error) });
  }
  working.delete(id);
});
