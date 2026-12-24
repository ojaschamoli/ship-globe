import type { Pair } from './store';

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

/** The direction things move in, blended between two forecast times. Makes no garbage. */
export class VectorField {
  constructor(
    private readonly g: Grid,
    private readonly pair: Pair,
  ) {}

  /** Writes metres a second towards east and north. False where there is no data or no movement. */
  at(lon: number, lat: number, out: [number, number]): boolean {
    const { g } = this;
    const { a, b, mix } = this.pair;
    const y = (lat - g.lat0) / g.latStep;
    if (y < 0 || y > g.height - 1) return false;
    const across = (lon - g.lon0) / g.lonStep;
    const x = across - Math.floor(across / g.width) * g.width;
    const x0 = Math.floor(x) % g.width;
    const y0 = Math.min(g.height - 2, Math.floor(y));
    const fx = x - Math.floor(x);
    const fy = y - y0;
    const i00 = y0 * g.width + x0;
    const i01 = y0 * g.width + ((x0 + 1) % g.width);
    const i10 = i00 + g.width;
    const i11 = i01 + g.width;
    // Coasts: use the nearest cell alone, so lines run up to the shore and stop there.
    const near = fy < 0.5 ? (fx < 0.5 ? i00 : i01) : fx < 0.5 ? i10 : i11;
    const read = (f: Float32Array): number => {
      const v = (f[i00] * (1 - fx) + f[i01] * fx) * (1 - fy) + (f[i10] * (1 - fx) + f[i11] * fx) * fy;
      return Number.isNaN(v) ? f[near] : v;
    };
    out[0] = read(a.u!) * (1 - mix) + read(b.u!) * mix;
    out[1] = read(a.v!) * (1 - mix) + read(b.v!) * mix;
    return out[0] * out[0] + out[1] * out[1] > 1e-6;
  }
}
