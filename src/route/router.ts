import type { Ask, Route } from './find';
import type { RouteJob, RouteNews } from './route.worker';

interface Question {
  ask: Ask;
  done: (route: Route | null | undefined) => void;
  failed: (error: unknown) => void;
}

/** Finds routes in the background, one after the other. Only the newest question counts. */
export class Router {
  private worker: Promise<Worker> | null = null;
  /** The one that the worker is at, and the one after it. */
  private at: Question | null = null;
  private next: Question | null = null;

  /** @param load gets the file with the chart, which takes room and time only when somebody wants a route */
  constructor(
    private readonly load: () => Promise<ArrayBuffer>,
    private readonly start: () => Worker = startRouteWorker,
  ) {}

  /** The likely route, null when there is none, or undefined when something newer has been asked for. */
  find(ask: Ask): Promise<Route | null | undefined> {
    return new Promise((done, failed) => {
      this.next?.done(undefined);
      this.next = { ask, done, failed };
      void this.go();
    });
  }

  private async go(): Promise<void> {
    if (this.at || !this.next) return;
    [this.at, this.next] = [this.next, null];
    try {
      const worker = await (this.worker ??= this.open());
      this.send(worker, { ask: this.at.ask });
    } catch (error) {
      this.finish({ error });
    }
  }

  private async open(): Promise<Worker> {
    const chart = await this.load();
    const worker = this.start();
    worker.addEventListener('message', ({ data }: MessageEvent<RouteNews>) => this.finish('error' in data ? { error: new Error(data.error) } : data));
    worker.addEventListener('error', (event) => this.finish({ error: new Error(event.message) }));
    this.send(worker, { chart });
    return worker;
  }

  private finish(news: { route: Route | null } | { error: unknown }): void {
    const { at, next } = this;
    this.at = null;
    if ('error' in news) {
      // Whatever went wrong, the next question gets a new worker.
      this.worker = null;
      at?.failed(news.error);
    } else {
      at?.done(next ? undefined : news.route);
    }
    void this.go();
  }

  private send(worker: Worker, job: RouteJob): void {
    worker.postMessage(job, 'chart' in job ? [job.chart] : []);
  }
}

const startRouteWorker = (): Worker => new Worker(new URL('./route.worker.ts', import.meta.url), { type: 'module' });
