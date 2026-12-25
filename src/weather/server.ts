/**
 * Open-Meteo's public copy of the forecasts of the large weather services, under two names of the same server.
 * A browser opens six connections to a name, and over a long link most of the time goes into waiting for answers.
 */
const HOSTS = ['https://openmeteo.s3.amazonaws.com', 'https://openmeteo.s3.us-west-2.amazonaws.com'];
const FOLDER = '/data_spatial/';
const EACH = 6;
/** Milliseconds for one answer to arrive in full. */
const PATIENCE = 25_000;
/** What the server says when it does not have something. Other refusals, such as 403, come from a WiFi that lets nothing through. */
const GONE = [404, 410, 416];
/** What a request costs besides its contents: the headers both ways, in bytes. */
const ENVELOPE = 1500;

export type Part = { from: number; to: number } | { last: number };

export interface Answer {
  from: number;
  bytes: Uint8Array;
  /** Of the whole file. */
  size: number;
  /** Changes when the file does. */
  tag: string;
}

export interface Wish {
  /** Lets everything else go first. */
  later?: boolean;
  signal?: AbortSignal;
  /** Hears what this one cost, in bytes. */
  spent?: (bytes: number) => void;
}

export interface ServerOptions {
  /** Milliseconds before the second and the third try. */
  waits?: number[];
  /** Hears what every request cost, in bytes. */
  spent?: (bytes: number) => void;
  /** Hears after every request whether the server answered. */
  reached?: (yes: boolean) => void;
}

/** An answer that asking again will not change, such as a file that is not there. */
export class Refused extends Error {}

/** Ends a request that takes too long, or that nobody wants any more. Not every device has a web engine that can join two signals by itself. */
async function within<T>(ms: number, wanted: AbortSignal | undefined, make: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const stop = new AbortController();
  const late = setTimeout(() => stop.abort(new Error('no answer')), ms);
  const unwanted = (): void => stop.abort(wanted!.reason);
  wanted?.addEventListener('abort', unwanted);
  try {
    wanted?.throwIfAborted();
    return await make(stop.signal);
  } finally {
    clearTimeout(late);
    wanted?.removeEventListener('abort', unwanted);
  }
}

export class Server {
  /** True from the first try that fails until one works. */
  lost = false;
  private readonly waiting: { later: boolean; go: (host: number) => void }[] = [];
  /** Requests on their way to each name. */
  private readonly open = HOSTS.map(() => 0);

  constructor(
    private readonly fetcher: typeof fetch,
    private readonly options: ServerOptions = {},
  ) {}

  /** Part of a file, checked to be exactly what was asked for. */
  part(path: string, part: Part, wish: Wish = {}): Promise<Answer> {
    const range = 'last' in part ? `bytes=-${part.last}` : `bytes=${part.from}-${part.to - 1}`;
    // Kept in the vault, so not also by the browser.
    return this.ask(path, wish, { Range: range }, 'no-store', async (res) => {
      if (res.status !== 206) {
        // Perhaps the whole file, and that can be forty megabytes.
        void res.body?.cancel();
        throw new Error('not a part');
      }
      const bytes = new Uint8Array(await res.arrayBuffer());
      const [, first, last, size] = (/^bytes (\d+)-(\d+)\/(\d+)$/.exec(res.headers.get('Content-Range') ?? '') ?? []).map(Number);
      const from = 'last' in part ? Math.max(0, size - part.last) : part.from;
      const to = 'last' in part ? size : Math.min(size, part.to);
      if (first !== from || last !== to - 1 || bytes.length !== to - from) throw new Error('not the part that was asked for');
      return { answer: { from, bytes, size, tag: res.headers.get('ETag') ?? '' }, bytes: bytes.length };
    });
  }

  /** One of the server's lists of what it has. */
  list(path: string, wish: Wish = {}): Promise<unknown> {
    // The browser asks whether the list has changed. If not, only a few bytes come back.
    return this.ask(path, wish, {}, 'no-cache', async (res) => {
      const text = await res.text();
      return { answer: JSON.parse(text) as unknown, bytes: text.length };
    });
  }

  private async ask<T>(path: string, wish: Wish, headers: Record<string, string>, cache: RequestCache, read: (res: Response) => Promise<{ answer: T; bytes: number }>): Promise<T> {
    const { waits = [600, 2000], reached } = this.options;
    const spent = (bytes: number): void => {
      this.options.spent?.(bytes);
      wish.spent?.(bytes);
    };
    let failed: number | undefined;
    for (let tried = 0; ; tried++) {
      const host = await this.turn(wish, failed);
      try {
        const answer = await within(PATIENCE, wish.signal, async (signal) => {
          spent(ENVELOPE);
          const res = await this.fetcher(HOSTS[host] + FOLDER + path, { headers, signal, cache });
          if (GONE.includes(res.status)) throw new Refused(`${res.status} for ${path}`);
          if (!res.ok) throw new Error(`${res.status} for ${path}`);
          const { answer, bytes } = await read(res);
          spent(bytes);
          return answer;
        });
        this.lost = false;
        reached?.(true);
        return answer;
      } catch (error) {
        if (error instanceof Refused || wish.signal?.aborted) throw error;
        this.lost = true;
        failed = host;
        if (tried === waits.length) {
          reached?.(false);
          throw error;
        }
      } finally {
        this.done(host);
      }
      await new Promise((go) => setTimeout(go, waits[tried]));
    }
  }

  /** Waits for a free connection, and tells to which name. @param failed the name that has just not answered */
  private async turn({ later = false, signal }: Wish, failed?: number): Promise<number> {
    signal?.throwIfAborted();
    // The first name as long as it has room: its connections are open already, and a new one takes three times as long.
    const free = this.open.findIndex((n, host) => n < EACH && host !== failed);
    if (free >= 0) {
      this.open[free]++;
      return free;
    }
    return new Promise((go, no) => {
      const place = { later, go };
      this.waiting.push(place);
      signal?.addEventListener('abort', () => {
        const i = this.waiting.indexOf(place);
        if (i < 0) return;
        this.waiting.splice(i, 1);
        no(signal.reason);
      });
    });
  }

  /** Hands a connection to the next in line. */
  private done(host: number): void {
    const first = this.waiting.findIndex((w) => !w.later);
    const next = this.waiting.splice(first < 0 ? 0 : first, 1)[0];
    if (next) next.go(host);
    else this.open[host]--;
  }
}
