/**
 * Many small map tiles in one file: the length of the index, the index as JSON
 * ("z/x/y" -> [start, length]), then the tiles one after another.
 */

/** The file that holds the coasts for a map zoom: the whole planet, a sea, or a coast. */
export const landFile = (zoom: number): string => (zoom <= 2 ? 'land-far.json' : zoom <= 4 ? 'land-near.json' : 'land-close.json');

export function writePack(tiles: Map<string, Uint8Array>): Uint8Array {
  const index: Record<string, [number, number]> = {};
  let size = 0;
  for (const [key, bytes] of tiles) {
    index[key] = [size, bytes.length];
    size += bytes.length;
  }
  const head = new TextEncoder().encode(JSON.stringify(index));
  const out = new Uint8Array(4 + head.length + size);
  new DataView(out.buffer).setUint32(0, head.length, true);
  out.set(head, 4);
  for (const [key, bytes] of tiles) out.set(bytes, 4 + head.length + index[key][0]);
  return out;
}

export function readPack(file: ArrayBuffer): Map<string, Uint8Array> {
  const headLength = new DataView(file).getUint32(0, true);
  const start = 4 + headLength;
  if (start > file.byteLength) throw new Error('tile file is incomplete');
  const index: Record<string, [number, number]> = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, headLength)));
  const tiles = new Map<string, Uint8Array>();
  for (const [key, [from, length]] of Object.entries(index)) {
    if (start + from + length > file.byteLength) throw new Error('tile file is incomplete');
    tiles.set(key, new Uint8Array(file, start + from, length));
  }
  return tiles;
}
