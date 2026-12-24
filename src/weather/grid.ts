/** Rows run from south to north, columns from west to east and all the way round. */
export interface Grid {
  width: number;
  height: number;
  lat0: number;
  latStep: number;
  lon0: number;
  lonStep: number;
}

/**
 * The value at a place, blended from the four cells around it. Empty cells are
 * left out of the blend, but where the nearest cell is empty the answer is too.
 */
export function sampleGrid(g: Grid, field: Float32Array, lon: number, lat: number): number {
  const rowAt = (lat - g.lat0) / g.latStep;
  if (rowAt < -0.5 || rowAt > g.height - 0.5) return NaN;
  const y = Math.min(g.height - 1, Math.max(0, rowAt));
  const across = (lon - g.lon0) / g.lonStep;
  const x = across - Math.floor(across / g.width) * g.width;

  const y0 = Math.floor(y);
  const x0 = Math.floor(x) % g.width;
  const y1 = Math.min(y0 + 1, g.height - 1);
  const x1 = (x0 + 1) % g.width;
  const fy = y - y0;
  const fx = x - Math.floor(x);

  const nearest = field[(fy < 0.5 ? y0 : y1) * g.width + (fx < 0.5 ? x0 : x1)];
  if (Number.isNaN(nearest)) return NaN;

  let sum = 0;
  let weight = 0;
  const add = (value: number, w: number): void => {
    if (Number.isNaN(value)) return;
    sum += value * w;
    weight += w;
  };
  add(field[y0 * g.width + x0], (1 - fx) * (1 - fy));
  add(field[y0 * g.width + x1], fx * (1 - fy));
  add(field[y1 * g.width + x0], (1 - fx) * fy);
  add(field[y1 * g.width + x1], fx * fy);
  return sum / weight;
}
