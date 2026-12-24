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
}

/** Byte 0 means "no data" in ordinary bands, which leaves 1 to 255 for values. */
const LEVELS = 254;

function toByte(value: number, band: Band): number {
  if (Number.isNaN(value)) return 0;
  if (band.wrap) return Math.round((value / 360) * 256) & 255;
  const share = (value - band.min) / (band.max - band.min);
  return 1 + Math.round(Math.min(1, Math.max(0, share)) * LEVELS);
}

function toValue(byte: number, band: Band): number {
  if (band.wrap) return (byte / 256) * 360;
  if (byte === 0) return NaN;
  return band.min + ((byte - 1) / LEVELS) * (band.max - band.min);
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

export function decodeFrames(bytes: Uint8Array, width: number, height: number, bands: Band[], steps: number): Float32Array[][] {
  const cells = width * height;
  if (bytes.length !== steps * bands.length * cells) {
    throw new Error(`weather file has ${bytes.length} bytes, expected ${steps * bands.length * cells}`);
  }
  const plain = new Uint8Array(bytes.length);
  let start = 0;
  return Array.from({ length: steps }, () =>
    bands.map((band) => {
      for (let y = 0, i = start; y < height; y++) {
        for (let x = 0; x < width; x++, i++) plain[i] = bytes[i] + guessAt(plain, start, x, y, width);
      }
      const values = Float32Array.from({ length: 256 }, (_, byte) => toValue(byte, band));
      const field = new Float32Array(cells);
      for (let i = 0; i < cells; i++) field[i] = values[plain[start + i]];
      start += cells;
      return field;
    }),
  );
}

export async function gunzip(bytes: ArrayBuffer): Promise<Uint8Array> {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
