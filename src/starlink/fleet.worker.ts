import { answer, type FleetJob } from './fleet-work';

const work = answer();

self.addEventListener('message', ({ data }: MessageEvent<FleetJob>) => {
  const news = work(data);
  const list = 'answer' in news && news.answer instanceof Float32Array ? [news.answer.buffer as ArrayBuffer] : [];
  (self as unknown as Worker).postMessage(news, list);
});
