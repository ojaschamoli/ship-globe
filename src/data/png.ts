/**
 * Greyscale PNG pictures as plain numbers. A canvas could read them too, but some
 * browsers change what a canvas gives back on purpose, and weather must stay exact.
 */
export interface Grey {
  width: number;
  height: number;
  /** One byte for every point, row after row. */
  bytes: Uint8Array;
}

const SIGNATURE = 0x89504e47;
const IDAT = 0x49444154;

export async function readPng(file: ArrayBuffer): Promise<Grey> {
  const view = new DataView(file);
  if (file.byteLength < 45 || view.getUint32(0) !== SIGNATURE) throw new Error('not a PNG picture');
  const [width, height] = [view.getUint32(16), view.getUint32(20)];
  // Eight bits a point, one channel, rows in order.
  if (view.getUint8(24) !== 8 || view.getUint8(25) !== 0 || view.getUint8(28) !== 0) throw new Error('not a plain greyscale picture');
  const parts: ArrayBuffer[] = [];
  for (let at = 8; at + 12 <= file.byteLength; at += view.getUint32(at) + 12) {
    if (view.getUint32(at + 4) === IDAT) parts.push(file.slice(at + 8, at + 8 + view.getUint32(at)));
  }
  const stream = new Blob(parts).stream().pipeThrough(new DecompressionStream('deflate'));
  const rows = new Uint8Array(await new Response(stream).arrayBuffer());
  if (rows.length !== (width + 1) * height) throw new Error('the picture is incomplete');
  return { width, height, bytes: unfilter(rows, width, height) };
}

/** Every row was written as the difference from its neighbours, in one of five ways. */
function unfilter(rows: Uint8Array, width: number, height: number): Uint8Array {
  const out = new Uint8Array(width * height);
  // Stands in for the row above the first one.
  let above = new Uint8Array(width);
  for (let y = 0; y < height; y++) {
    const from = y * (width + 1) + 1;
    const row = out.subarray(y * width, (y + 1) * width);
    let left = 0;
    let corner = 0;
    switch (rows[from - 1]) {
      case 0:
        row.set(rows.subarray(from, from + width));
        break;
      case 1:
        for (let x = 0; x < width; x++) row[x] = left = (rows[from + x] + left) & 255;
        break;
      case 2:
        for (let x = 0; x < width; x++) row[x] = rows[from + x] + above[x];
        break;
      case 3:
        for (let x = 0; x < width; x++) row[x] = left = (rows[from + x] + ((left + above[x]) >> 1)) & 255;
        break;
      case 4:
        for (let x = 0; x < width; x++) {
          const up = above[x];
          // Whichever of the three neighbours is closest to left + up - corner.
          const toLeft = Math.abs(up - corner);
          const toUp = Math.abs(left - corner);
          const toCorner = Math.abs(left + up - 2 * corner);
          left = (rows[from + x] + (toLeft <= toUp && toLeft <= toCorner ? left : toUp <= toCorner ? up : corner)) & 255;
          row[x] = left;
          corner = up;
        }
        break;
      default:
        throw new Error('the picture is damaged');
    }
    above = row;
  }
  return out;
}
