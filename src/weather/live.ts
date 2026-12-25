import type { Runs } from './catalogue';
import type { Order, Outcome } from './save';
import type { Ask, Frame } from './source';
import type { Job, News } from './source.worker';

export interface Wait {
  /** Gets a saved forecast if the server takes long. */
  early?: (frame: Frame) => void;
  signal?: AbortSignal;
}

interface Waiting {
  /** Gets what comes before the answer. */
  part?: (part: Frame | number) => void;
  done: (answer: Frame | Outcome | boolean | null) => void;
  failed: (error: unknown) => void;
}

/** Where the page gets its weather from. All the work is done in the background, so the picture never waits for it. */
export class LiveWeather {
  private readonly waiting = new Map<number, Waiting>();
  private jobs = 0;

  /**
   * @param now the right time
   * @param hear is told which forecasts there are, and whether the server answers
   */
  constructor(
    private readonly worker: Worker,
    private readonly now: () => number,
    hear: { runs?: (runs: Runs) => void; reached?: (yes: boolean) => void } = {},
  ) {
    worker.addEventListener('message', ({ data }: MessageEvent<News>) => {
      if ('runs' in data) return hear.runs?.(data.runs);
      if ('reached' in data) return hear.reached?.(data.reached);
      const job = this.waiting.get(data.id);
      if (!job) return;
      if ('share' in data) return job.part?.(data.share);
      if ('frame' in data && !data.last) return job.part?.(data.frame);
      this.waiting.delete(data.id);
      if ('error' in data) job.failed(new Error(data.error));
      else job.done('frame' in data ? data.frame : 'saved' in data ? data.saved : data.answered);
    });
    worker.addEventListener('error', (event) => {
      for (const job of this.waiting.values()) job.failed(new Error(event.message));
      this.waiting.clear();
    });
  }

  /** Looks for new forecasts. False when the server did not answer. */
  refresh(): Promise<boolean> {
    return this.ask({ refresh: this.now() });
  }

  frame(ask: Ask, { early, signal }: Wait = {}): Promise<Frame> {
    return this.ask({ ask }, early, signal);
  }

  /**
   * Puts the forecast around the ship on the device.
   * @param tell hears how much of it is done, from 0 to 1
   * @returns null when the last save is still good
   */
  save(save: Order, { tell, signal }: { tell?: (share: number) => void; signal?: AbortSignal } = {}): Promise<Outcome | null> {
    return this.ask({ save, now: this.now() }, tell, signal);
  }

  private ask<Part extends Frame | number, Answer extends Frame | Outcome | boolean | null>(job: { ask: Ask } | { save: Order; now: number } | { refresh: number }, part?: (part: Part) => void, signal?: AbortSignal): Promise<Answer> {
    return new Promise((done, failed) => {
      signal?.throwIfAborted();
      const id = ++this.jobs;
      this.waiting.set(id, { part, done, failed } as Waiting);
      this.send({ id, ...job });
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
