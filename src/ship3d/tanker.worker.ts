import { hullOf } from './hull';
import type { ShipLook } from './look';
import { buildTanker } from './tanker';

/** Builds the ship beside the page, which would stand still for a moment otherwise. */
self.addEventListener('message', ({ data }: MessageEvent<ShipLook>) => {
  const model = buildTanker(hullOf(data), data.paint);
  const { points, normals, colours, kinds, index, wires } = model;
  const arrays = [points, normals, colours, kinds, index, ...Object.values(wires)];
  (self as unknown as Worker).postMessage(model, [...new Set(arrays.map((a) => a.buffer as ArrayBuffer))]);
});
