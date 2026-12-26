import { COLUMNS, ROWS, WATER, type Raw } from '../../src/route/lanes';

/** From west to east and from south to north, in degrees, and what is there. */
export type Patch = [west: number, south: number, east: number, north: number, kind: number];

/** A world of deep water with a few patches of something else. No lanes yet. */
export function world(...patches: Patch[]): Raw {
  const cells = new Uint8Array(COLUMNS * ROWS).fill(WATER);
  for (const [west, south, east, north, kind] of patches)
    for (let y = Math.round((90 - north) * 20); y < Math.round((90 - south) * 20); y++) for (let x = Math.round((west + 180) * 20); x < Math.round((east + 180) * 20); x++) cells[y * COLUMNS + x] = kind;
  return { cells, wide: new Uint8Array(1440 * 720), nodes: [], ways: [] };
}
