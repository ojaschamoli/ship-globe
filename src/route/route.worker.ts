import { unpack } from '../data/unpack';
import { type Ask, type Route, RouteFinder } from './find';
import { readLanes } from './lanes';

/** From the page: first the file with the chart, then the questions. */
export type RouteJob = { chart: ArrayBuffer } | { ask: Ask };
/** Every question gets one of these. */
export type RouteNews = { route: Route | null } | { error: string };

const tell = (news: RouteNews): void => (self as unknown as Worker).postMessage(news);
let finder: Promise<RouteFinder>;

self.addEventListener('message', async ({ data }: MessageEvent<RouteJob>) => {
  if ('chart' in data) {
    finder = unpack(data.chart).then((bytes) => new RouteFinder(readLanes(new Uint8Array(bytes))));
    // The question that comes next hears about it.
    finder.catch(() => {});
    return;
  }
  try {
    tell({ route: (await finder).find(data.ask) });
  } catch (error) {
    tell({ error: String(error) });
  }
});
