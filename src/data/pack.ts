/**
 * Weather file format: one byte per value, stored as the difference from a
 * guess made from its left and upper neighbours. Weather is smooth, so most
 * differences are tiny and gzip shrinks them well.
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

/** The median of left, up and left + up - corner: exact on slopes, safe at edges. */
function guess(left: number, up: number, corner: number): number {
  if (corner >= Math.max(left, up)) return Math.min(left, up);
  if (corner <= Math.min(left, up)) return Math.max(left, up);
  return left + up - corner;
}

function guessAt(field: Uint8Array, start: number, x: number, y: number, width: number): number {
  const i = start + y * width + x;
  if (x === 0) return y === 0 ? 0 : field[i - width];
  if (y === 0) return field[i - 1];
  return guess(field[i - 1], field[i - width], field[i - width - 1]);
}

export function encodeFrames(frames: Float32Array[][], width: number, height: number, bands: Band[]): Uint8Array {
  const cells = width * height;
  const plain = new Uint8Array(frames.length * bands.length * cells);
  const out = new Uint8Array(plain.length);
  let start = 0;
  for (const step of frames) {
    bands.forEach((band, b) => {
      for (let i = 0; i < cells; i++) plain[start + i] = toByte(step[b][i], band);
      for (let y = 0, i = start; y < height; y++) {
        for (let x = 0; x < width; x++, i++) out[i] = plain[i] - guessAt(plain, start, x, y, width);
      }
      start += cells;
    });
  }
  return out;
}

/** Undoes the guessing, in place. The result has one byte per value, plane after plane. */
export function restore(bytes: Uint8Array, width: number, height: number): Uint8Array {
  const cells = width * height;
  for (let start = 0; start < bytes.length; start += cells) {
    for (let i = start + 1; i < start + width; i++) bytes[i] += bytes[i - 1];
    for (let row = start + width; row < start + cells; row += width) {
      let corner = bytes[row - width];
      let left = (bytes[row] += corner);
      left &= 255;
      // The same guess as above, written out: this runs millions of times.
      for (let i = row + 1; i < row + width; i++) {
        const up = bytes[i - width];
        const high = left > up ? left : up;
        const low = left > up ? up : left;
        left = (bytes[i] + (corner >= high ? low : corner <= low ? high : left + up - corner)) & 255;
        bytes[i] = left;
        corner = up;
      }
    }
  }
  return bytes;
}

/** Turns one plane of bytes into real values. */
export function valuesOf(plane: Uint8Array, band: Band): Float32Array {
  const table = Float32Array.from({ length: 256 }, (_, byte) => toValue(byte, band));
  const out = new Float32Array(plane.length);
  for (let i = 0; i < plane.length; i++) out[i] = table[plane[i]];
  return out;
}

export function decodeFrames(bytes: Uint8Array, width: number, height: number, bands: Band[], steps: number): Float32Array[][] {
  const cells = width * height;
  if (bytes.length !== steps * bands.length * cells) {
    throw new Error(`weather file has ${bytes.length} bytes, expected ${steps * bands.length * cells}`);
  }
  const plain = restore(bytes.slice(), width, height);
  return Array.from({ length: steps }, (_, s) =>
    bands.map((band, b) => {
      const start = (s * bands.length + b) * cells;
      return valuesOf(plain.subarray(start, start + cells), band);
    }),
  );
}

export async function gunzip(bytes: ArrayBuffer): Promise<Uint8Array> {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
