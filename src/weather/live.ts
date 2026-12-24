import type { Runs } from './catalogue';
import type { Ask, Frame } from './source';
import type { Job, News } from './source.worker';

export interface Wait {
  /** Gets a saved forecast if the server takes long. */
  early?: (frame: Frame) => void;
  signal?: AbortSignal;
}

/** Where the page gets its weather from. All the work is done in the background, so the picture never waits for it. */
export class LiveWeather {
  private readonly waiting = new Map<number, { early?: (frame: Frame) => void; done: (frame: Frame) => void; failed: (error: unknown) => void }>();
  private jobs = 0;

  /**
   * @param now the right time
   * @param hear is told which forecasts there are, and whether the server answers
   */
  constructor(
    private readonly worker: Worker,
    private readonly now: () => number,
    hear: { runs: (runs: Runs) => void; reached: (yes: boolean) => void },
  ) {
    worker.addEventListener('message', ({ data }: MessageEvent<News>) => {
      if ('runs' in data) return hear.runs(data.runs);
      if ('reached' in data) return hear.reached(data.reached);
      const job = this.waiting.get(data.id);
      if (!job) return;
      if ('frame' in data && !data.last) return job.early?.(data.frame);
      this.waiting.delete(data.id);
      if ('frame' in data) job.done(data.frame);
      else job.failed(new Error(data.error));
    });
    worker.addEventListener('error', (event) => {
      for (const job of this.waiting.values()) job.failed(new Error(event.message));
      this.waiting.clear();
    });
  }

  /** Looks for new forecasts. */
  refresh(): void {
    this.send({ refresh: this.now() });
  }

  frame(ask: Ask, { early, signal }: Wait = {}): Promise<Frame> {
    return new Promise((done, failed) => {
      signal?.throwIfAborted();
      const id = ++this.jobs;
      this.waiting.set(id, { early, done, failed });
      this.send({ id, ask });
      signal?.addEventListener('abort', () => {
        if (!this.waiting.delete(id)) return;
        this.send({ stop: id });
        failed(signal.reason);
      });
    });
  }

  private send(job: Job): void {
    this.worker.postMessage(job);
  }
}

export const startWorker = (): Worker => new Worker(new URL('./source.worker.ts', import.meta.url), { type: 'module' });
