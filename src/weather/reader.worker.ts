import { LocalReader, type Shape } from './reader';

export type Job = { name: string; picture: ArrayBuffer } | { id: number; name: string; shape: Shape; index: number };

const reader = new LocalReader();
const answer = (message: unknown, transfer: ArrayBuffer[] = []): void => (self as unknown as Worker).postMessage(message, transfer);

self.addEventListener('message', async ({ data }: MessageEvent<Job>) => {
  if ('picture' in data) return reader.add(data.name, data.picture);
  try {
    const fields = await reader.frame(data.name, data.shape, data.index);
    answer({ id: data.id, fields }, Object.values(fields).map((f) => f.buffer as ArrayBuffer));
  } catch (error) {
    answer({ id: data.id, error: String(error) });
  }
});
answer({ ready: true });
