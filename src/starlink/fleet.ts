import type { Chances, FleetAnswer, FleetAsk, FleetJob, FleetNews } from './fleet-work';
import type { Sat } from './list';
import type { Track } from './passes';

interface Waiting {
  done: (answer: never) => void;
  failed: (error: Error) => void;
}

/** All satellites. Their orbits are worked out in the background, so the picture never waits for them. */
export class Fleet {
  /** Who they are, in the order of the list. */
  sats: Pick<Sat, 'name' | 'launch' | 'epoch'>[] | null = null;
  private worker: Worker | null = null;
  private readonly waiting = new Map<number, Waiting>();
  private jobs = 0;

  constructor(private readonly start: () => Worker = startFleet) {}

  /** Takes a new list. @returns how many satellites are in it */
  async load(text: string): Promise<number> {
    this.sats = await this.ask<NonNullable<Fleet['sats']>>({ load: text });
    return this.sats.length;
  }

  /** Where they all are at a moment, see Orbits. */
  states(ms: number): Promise<Float32Array> {
    return this.ask({ states: ms });
  }

  /** The way of one satellite, once around the Earth. */
  around(satellite: number, ms: number): Promise<Float32Array> {
    return this.ask({ around: satellite, ms });
  }

  /** What can be seen on the way in the next 24 hours. */
  passes(track: Track, from: number): Promise<Chances> {
    return this.ask({ track, from });
  }

  private ask<Answer extends FleetAnswer>(ask: FleetAsk): Promise<Answer> {
    return new Promise<Answer>((done, failed) => {
      const id = ++this.jobs;
      this.waiting.set(id, { done, failed });
      (this.worker ??= this.open()).postMessage({ ...ask, id } satisfies FleetJob);
    });
  }

  private open(): Worker {
    const worker = this.start();
    worker.addEventListener('message', ({ data }: MessageEvent<FleetNews>) => {
      const job = this.waiting.get(data.id);
      this.waiting.delete(data.id);
      if ('error' in data) job?.failed(new Error(data.error));
      else job?.done(data.answer as never);
    });
    worker.addEventListener('error', (event) => {
      for (const job of this.waiting.values()) job.failed(new Error(event.message));
      this.waiting.clear();
      this.worker = null;
    });
    return worker;
  }
}

const startFleet = (): Worker => new Worker(new URL('./fleet.worker.ts', import.meta.url), { type: 'module' });
