import type { LonLat } from './arc.ts';

/** The sea as ships use it: land, shallow and deep water, and the lanes in between. Made by tools/build-lanes.mjs. */

/** What is in a cell of the chart. */
export const LAND = 0;
/** Not deep enough for a loaded tanker by itself: banks, bays and rivers, where ships keep to a channel. */
export const SHALLOW = 1;
export const WATER = 2;

/** Cells in a degree. One is three sea miles high. */
export const FINE = 20;
export const COLUMNS = 360 * FINE;
export const ROWS = 180 * FINE;
/** The same for the chart of the wide sea. */
export const WIDE = 4;
/** Crossings lie on such parts of a degree, which are also the middles of cells. */
const EXACT = 200;

/** Passages that the owner can avoid. */
export type Pass = 'suez' | 'babelmandeb' | 'panama';
const PASSES: (Pass | null)[] = [null, 'suez', 'babelmandeb', 'panama'];

export interface Raw {
  /** A byte for every cell, in rows from 180° W on, the northernmost first. */
  cells: Uint8Array;
  /** 1 where the sea is deep and land is far, so that a ship can go straight. */
  wide: Uint8Array;
  /** Where lanes meet or bend: longitude and latitude. */
  nodes: LonLat[];
  /** The lanes between them, and the passage that they go through. */
  ways: [from: number, to: number, pass: Pass | null][];
}

export interface Lanes {
  chart: Chart;
  /** The crossings, in degrees. */
  lon: Float64Array;
  lat: Float64Array;
  /** The lanes from crossing i are those from first[i] up to first[i + 1]. */
  first: Uint32Array;
  /** Which crossing a lane leads to, and through which passage. */
  to: Uint32Array;
  pass: (Pass | null)[];
}

export class Chart {
  private readonly rows: Uint32Array;
  private readonly ends: Uint16Array;
  private readonly kinds: Uint8Array;
  private readonly wide: Uint8Array;

  /**
   * @param rows where the stretches of every row begin
   * @param ends the first column behind every stretch
   * @param kinds what is there
   */
  constructor(rows: Uint32Array, ends: Uint16Array, kinds: Uint8Array, wide: Uint8Array) {
    [this.rows, this.ends, this.kinds, this.wide] = [rows, ends, kinds, wide];
  }

  /** What is in a cell. The columns go on across 180°. */
  kind(x: number, y: number): number {
    const column = ((x % COLUMNS) + COLUMNS) % COLUMNS;
    const row = Math.min(ROWS - 1, Math.max(0, y));
    let [low, high] = [this.rows[row], this.rows[row + 1] - 1];
    while (low < high) {
      const middle = (low + high) >> 1;
      if (this.ends[middle] > column) high = middle;
      else low = middle + 1;
    }
    return this.kinds[low];
  }

  at(lon: number, lat: number): number {
    return this.kind(Math.floor((lon + 180) * FINE), Math.floor((90 - lat) * FINE));
  }

  isWide(lon: number, lat: number): boolean {
    const [across, down] = [360 * WIDE, 180 * WIDE];
    const x = ((Math.floor((lon + 180) * WIDE) % across) + across) % across;
    return this.wide[Math.min(down - 1, Math.floor((90 - lat) * WIDE)) * across + x] === 1;
  }
}

/**
 * Goes along a straight line on the chart, through every cell that it touches.
 * @param visit gets the cell and how much of the line lies in it, from 0 to 1, and stops the walk with false
 * @returns false when the walk was stopped
 */
export function walk([lonA, latA]: LonLat, [lonB, latB]: LonLat, visit: (x: number, y: number, share: number) => boolean): boolean {
  const [fromX, fromY] = [(lonA + 180) * FINE, (90 - latA) * FINE];
  const [acrossX, acrossY] = [(lonB - lonA) * FINE, (latA - latB) * FINE];
  const [stepX, stepY] = [Math.sign(acrossX), Math.sign(acrossY)];
  const [perX, perY] = [1 / Math.abs(acrossX), 1 / Math.abs(acrossY)];
  let [x, y] = [Math.floor(fromX), Math.floor(fromY)];
  // At which share of the line it leaves its column, and its row.
  let nextX = stepX ? (stepX > 0 ? x + 1 - fromX : fromX - x) * perX : Infinity;
  let nextY = stepY ? (stepY > 0 ? y + 1 - fromY : fromY - y) * perY : Infinity;
  for (let share = 0; ; ) {
    const next = Math.min(nextX, nextY, 1);
    if (!visit(x, y, next - share)) return false;
    // A line that ends on the edge of a cell does not enter the next one.
    if (next > 1 - 1e-9) return true;
    share = next;
    // Through a corner it touches the cells on both sides.
    const corner = Math.abs(nextX - nextY) < 1e-9;
    if (corner && !(visit(x + stepX, y, 0) && visit(x, y + stepY, 0))) return false;
    if (corner || nextX < nextY) {
      x += stepX;
      nextX += perX;
    }
    if (corner || next === nextY) {
      y += stepY;
      nextY += perY;
    }
  }
}

export function packLanes({ cells, wide, nodes, ways }: Raw): Uint8Array {
  const out: number[] = [];
  const put = (n: number): void => {
    for (; n > 127; n = Math.floor(n / 128)) out.push((n % 128) + 128);
    out.push(n);
  };
  const putSigned = (n: number): void => put(n < 0 ? -2 * n - 1 : 2 * n);

  for (let row = 0; row < ROWS; row++) {
    let [kind, from] = [cells[row * COLUMNS], 0];
    put(kind);
    for (let x = 1; x <= COLUMNS; x++) {
      const next = x < COLUMNS ? cells[row * COLUMNS + x] : -1;
      if (next === kind) continue;
      // One bit is enough for which of the two other kinds comes next.
      put((x - from) * 2 + ((kind + 1) % 3 === next ? 1 : 0));
      [kind, from] = [next, x];
    }
  }
  let [is, long] = [0, 0];
  for (const cell of wide) {
    if (cell !== is) {
      put(long);
      [is, long] = [cell, 0];
    }
    long++;
  }
  put(long);

  put(nodes.length);
  let [x, y] = [0, 0];
  for (const [lon, lat] of nodes) {
    const [nextX, nextY] = [Math.round(lon * EXACT), Math.round(lat * EXACT)];
    putSigned(nextX - x);
    putSigned(nextY - y);
    [x, y] = [nextX, nextY];
  }
  put(ways.length);
  let last = 0;
  for (const [a, b, pass] of ways.map(([a, b, pass]) => [Math.min(a, b), Math.max(a, b), PASSES.indexOf(pass)]).sort((p, q) => p[0] - q[0] || p[1] - q[1])) {
    put(a - last);
    put((b - a) * PASSES.length + pass);
    last = a;
  }
  return Uint8Array.from(out);
}

export function readLanes(bytes: Uint8Array): Lanes {
  let at = 0;
  const get = (): number => {
    let n = 0;
    for (let scale = 1; ; scale *= 128) {
      if (at >= bytes.length) throw new Error('the sea lanes are not complete');
      const byte = bytes[at++];
      n += (byte & 127) * scale;
      if (byte < 128) return n;
    }
  };
  const getSigned = (): number => {
    const n = get();
    return n % 2 ? -(n + 1) / 2 : n / 2;
  };

  const rows = new Uint32Array(ROWS + 1);
  const ends: number[] = [];
  const kinds: number[] = [];
  for (let row = 0; row < ROWS; row++) {
    rows[row] = ends.length;
    for (let kind = get(), end = 0; end < COLUMNS; ) {
      const n = get();
      end += n >> 1;
      ends.push(end);
      kinds.push(kind);
      kind = (kind + (n % 2 ? 1 : 2)) % 3;
    }
  }
  rows[ROWS] = ends.length;
  const wide = new Uint8Array(360 * WIDE * 180 * WIDE);
  for (let i = 0, is = 0; i < wide.length; is = 1 - is) {
    const long = get();
    if (is) wide.fill(1, i, i + long);
    i += long;
  }

  const count = get();
  const [lon, lat] = [new Float64Array(count), new Float64Array(count)];
  for (let i = 0, x = 0, y = 0; i < count; i++) {
    x += getSigned();
    y += getSigned();
    [lon[i], lat[i]] = [x / EXACT, y / EXACT];
  }
  const ways: [number, number, number][] = [];
  const first = new Uint32Array(count + 1);
  for (let left = get(), a = 0; left; left--) {
    a += get();
    const n = get();
    const b = a + Math.floor(n / PASSES.length);
    ways.push([a, b, n % PASSES.length]);
    first[a + 1]++;
    first[b + 1]++;
  }
  for (let i = 0; i < count; i++) first[i + 1] += first[i];
  const next = first.slice();
  const to = new Uint32Array(ways.length * 2);
  const pass: (Pass | null)[] = new Array<Pass | null>(to.length).fill(null);
  for (const [a, b, n] of ways) {
    pass[next[a]] = pass[next[b]] = PASSES[n];
    to[next[a]++] = b;
    to[next[b]++] = a;
  }
  return { chart: new Chart(rows, Uint16Array.from(ends), Uint8Array.from(kinds), wide), lon, lat, first, to, pass };
}
