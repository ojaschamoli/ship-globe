import { crc32, deflateSync } from 'node:zlib';

const chunk = (kind: string, body: Uint8Array): Buffer => {
  const named = Buffer.concat([Buffer.from(kind, 'latin1'), body]);
  const out = Buffer.alloc(named.length + 8);
  out.writeUInt32BE(body.length, 0);
  named.copy(out, 4);
  out.writeUInt32BE(crc32(named), named.length + 4);
  return out;
};

/** The five ways a PNG may write a row: what it takes away from each value. */
const TAKEN = [
  () => 0,
  (left: number) => left,
  (_: number, up: number) => up,
  (left: number, up: number) => Math.floor((left + up) / 2),
  (left: number, up: number, corner: number) => [left, up, corner].sort((p, q) => Math.abs(left + up - corner - p) - Math.abs(left + up - corner - q))[0],
];

/** A small greyscale PNG. @param filters which way to write each row, used in turn */
export function greyPng(values: Uint8Array, width: number, filters = [0], parts = 1): ArrayBuffer {
  const height = values.length / width;
  const rows = Buffer.alloc((width + 1) * height);
  for (let y = 0; y < height; y++) {
    const filter = filters[y % filters.length];
    rows[y * (width + 1)] = filter;
    for (let x = 0; x < width; x++) {
      const at = (dx: number, dy: number): number => (x - dx < 0 || y - dy < 0 ? 0 : values[(y - dy) * width + x - dx]);
      rows[y * (width + 1) + 1 + x] = values[y * width + x] - TAKEN[filter](at(1, 0), at(0, 1), at(1, 1));
    }
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head[8] = 8;
  const packed = deflateSync(rows);
  const share = Math.ceil(packed.length / parts);
  const file = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', head),
    ...Array.from({ length: parts }, (_, i) => chunk('IDAT', packed.subarray(i * share, (i + 1) * share))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  return bufferOf(file);
}

export const bufferOf = (bytes: Uint8Array): ArrayBuffer => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
