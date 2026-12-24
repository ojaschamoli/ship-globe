import { LocalReader, type Fields, type Reader, type Shape } from './reader';

const PATIENCE = 6000;

class WorkerReader implements Reader {
  private readonly waiting = new Map<number, { done: (fields: Fields) => void; failed: (error: Error) => void }>();
  private jobs = 0;

  constructor(private readonly worker: Worker) {
    worker.addEventListener('message', ({ data }: MessageEvent<{ id: number; fields?: Fields; error?: string }>) => {
      const job = this.waiting.get(data.id);
      this.waiting.delete(data.id);
      if (data.fields) job?.done(data.fields);
      else job?.failed(new Error(data.error));
    });
  }

  add(name: string, picture: ArrayBuffer): void {
    this.worker.postMessage({ name, picture }, [picture]);
  }

  frame(name: string, shape: Shape, index: number): Promise<Fields> {
    return new Promise((done, failed) => {
      const id = ++this.jobs;
      this.waiting.set(id, { done, failed });
      this.worker.postMessage({ id, name, shape, index });
    });
  }
}

/** A reader in the background, or one on the page itself where background work is not allowed. */
export async function openReader(): Promise<Reader> {
  try {
    const worker = new Worker(new URL('./reader.worker.ts', import.meta.url), { type: 'module' });
    await new Promise<void>((ready, failed) => {
      worker.addEventListener('message', () => ready(), { once: true });
      worker.addEventListener('error', () => failed(new Error('the background reader did not start')), { once: true });
      setTimeout(() => failed(new Error('the background reader did not answer')), PATIENCE);
    });
    return new WorkerReader(worker);
  } catch {
    return new LocalReader();
  }
}
