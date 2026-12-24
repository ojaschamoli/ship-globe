/**
 * Weather as bytes: every value becomes a step between the least and the most of its
 * band. The files hold these bytes as greyscale pictures of the world, one below another.
 */

export interface Band {
  min: number;
  max: number;
  /** Directions: 0 to 360 uses all 256 values, and there is no "no data" value. */
  wrap?: boolean;
  /** Above 1, small values get finer steps than large ones. Used for rain. */
  power?: number;
  /** How many steps to use, when fewer than the byte allows are enough. */
  levels?: number;
}

/** Byte 0 means "no data" in ordinary bands, which leaves 1 to 255 for values. */
const levelsOf = (band: Band): number => band.levels ?? (band.wrap ? 256 : 254);

function toByte(value: number, band: Band): number {
  if (Number.isNaN(value)) return 0;
  const levels = levelsOf(band);
  if (band.wrap) return ((Math.round((value / 360) * levels) % levels) + levels) % levels;
  const share = (value - band.min) / (band.max - band.min);
  return 1 + Math.round(Math.min(1, Math.max(0, share)) ** (1 / (band.power ?? 1)) * levels);
}

function toValue(byte: number, band: Band): number {
  const levels = levelsOf(band);
  if (band.wrap) return (byte / levels) * 360;
  if (byte === 0) return NaN;
  return band.min + ((byte - 1) / levels) ** (band.power ?? 1) * (band.max - band.min);
}

/** One byte a value: for every step, one map after another. */
export function planesOf(steps: Float32Array[][], bands: Band[]): Uint8Array {
  const maps = steps.flatMap((step) => step.map((values, b) => values.map((v) => toByte(v, bands[b]))));
  const out = new Uint8Array(maps.reduce((sum, m) => sum + m.length, 0));
  let start = 0;
  for (const map of maps) {
    out.set(map, start);
    start += map.length;
  }
  return out;
}

/** Turns one plane of bytes into real values. */
export function valuesOf(plane: Uint8Array, band: Band): Float32Array {
  const table = Float32Array.from({ length: 256 }, (_, byte) => toValue(byte, band));
  const out = new Float32Array(plane.length);
  for (let i = 0; i < plane.length; i++) out[i] = table[plane[i]];
  return out;
}

export async function gunzip(bytes: ArrayBuffer): Promise<Uint8Array> {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
