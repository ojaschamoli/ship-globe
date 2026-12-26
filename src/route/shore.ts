import type { LonLat } from './arc.ts';
import { Heap } from './heap.ts';
import { FINE, LAND, ROWS, SHALLOW, walk } from './lanes.ts';

/** How far the ways reach to the north and south, in cells: 210 sea miles. */
const REACH = 70;
const WIDEST = 400;
/** Sea miles from one row of cells to the next. */
const HIGH = 60 / FINE;

/** What a mile costs. A berth may lie a little inland on the chart, but from there a ship goes to the nearest water. */
const ON_LAND = 60;
const ON_SHALLOWS = 3;
const NEAR_LAND = 1.5;
/** A place further than this from the water is not a berth. */
const INLAND = 25 * ON_LAND;

/** To the cells around and to some further on, so that ways can take sixteen directions. With the two cells that a slanting step passes between. */
const STEPS = [
  [1, 0], [0, 1], [-1, 0], [0, -1],
  [1, 1], [1, -1], [-1, 1], [-1, -1],
  [2, 1], [1, 2], [-2, 1], [-1, 2], [2, -1], [1, -2], [-2, -1], [-1, -2],
].map(([dx, dy]) => {
  const long = Math.abs(dx) + Math.abs(dy) === 3;
  if (Math.abs(dx) === 2) return { dx, dy, long, beside: [[dx / 2, 0], [dx / 2, dy]] };
  if (Math.abs(dy) === 2) return { dx, dy, long, beside: [[0, dy / 2], [dx, dy / 2]] };
  return { dx, dy, long, beside: dx && dy ? [[dx, 0], [0, dy]] : [[0, 0], [0, 0]] };
});

/** The cheapest ways over the chart from one place to the sea around it. */
export class Shore {
  readonly start: LonLat;
  private readonly left: number;
  private readonly top: number;
  private readonly columns: number;
  private readonly rows: number;
  /** What is in every cell, what a mile there costs, what the way to it costs, and the cell that this way comes from. */
  private readonly kind: Uint8Array;
  private readonly price: Float32Array;
  private readonly best: Float64Array;
  private readonly came: Int32Array;

  constructor(chart: { kind(x: number, y: number): number }, start: LonLat, reach = REACH) {
    this.start = start;
    const [lon, lat] = start;
    const across = Math.min(WIDEST, Math.round(reach / Math.max(0.1, Math.cos((lat * Math.PI) / 180))));
    const [x0, y0] = [Math.floor((lon + 180) * FINE), Math.min(ROWS - 1, Math.floor((90 - lat) * FINE))];
    this.left = x0 - across;
    this.top = Math.max(0, y0 - reach);
    this.columns = 2 * across + 1;
    this.rows = Math.min(ROWS, y0 + reach + 1) - this.top;
    this.kind = new Uint8Array(this.columns * this.rows);
    for (let y = 0, i = 0; y < this.rows; y++) for (let x = 0; x < this.columns; x++, i++) this.kind[i] = chart.kind(this.left + x, this.top + y);
    this.price = Float32Array.from(this.kind, (kind, i) => (kind === LAND ? ON_LAND : kind === SHALLOW ? ON_SHALLOWS : this.nearLand(i) ? NEAR_LAND : 1));
    this.best = new Float64Array(this.kind.length).fill(Infinity);
    this.came = new Int32Array(this.kind.length).fill(-1);
    this.search((y0 - this.top) * this.columns + across);
  }

  /** What it costs to get there: sea miles, more where it is shallow or near land. Infinity when there is no way. */
  cost(place: LonLat): number {
    const i = this.cell(place);
    return i < 0 ? Infinity : this.best[i];
  }

  /** The way from the start to a place, with only the points that it needs. Empty when there is none. */
  way(place: LonLat): LonLat[] {
    if (this.cost(place) === Infinity) return [];
    const cells: number[] = [];
    for (let i = this.cell(place); i >= 0; i = this.came[i]) cells.push(i);
    cells.reverse();
    // The search went from middle to middle. Both places lie anywhere in their cells.
    const line = [this.start, ...cells.map((i) => this.middle(i)), [place[0] + 360 * Math.round((this.start[0] - place[0]) / 360), place[1]] as LonLat];
    cells.unshift(cells[0]);
    cells.push(cells.at(-1)!);
    const last = line.length - 1;
    const out = [this.start];
    // A berth inland goes straight to the water.
    let at = Math.max(0, cells.findIndex((i) => this.kind[i] !== LAND));
    if (at) out.push(line[at]);
    while (at < last) {
      let next = last;
      while (next > at + 1 && !this.isStraight(line, cells, at, next)) next--;
      out.push(line[next]);
      at = next;
    }
    return out;
  }

  /** The place on the water where the ways from two places meet best. Null when they are too far from each other. */
  meet(other: Shore): { cost: number; at: LonLat } | null {
    let [cost, at]: [number, LonLat | null] = [Infinity, null];
    for (let i = 0; i < this.best.length; i++) {
      if (this.best[i] >= cost || this.kind[i] === LAND) continue;
      const place = this.middle(i);
      const both = this.best[i] + other.cost(place);
      if (both < cost) [cost, at] = [both, place];
    }
    return at && { cost, at };
  }

  private search(start: number): void {
    const { columns, rows, kind, price, best, came } = this;
    const steps = STEPS.map(({ dx, dy, long, beside: [p, q] }) => ({ dx, dy, long, slant: dx !== 0 && dy !== 0, p: p[1] * columns + p[0], q: q[1] * columns + q[0] }));
    const heap = new Heap();
    best[start] = 0;
    heap.add(0, start);
    for (let i = heap.take(); i >= 0; i = heap.take()) {
      const cost = heap.cost;
      const afloat = kind[i] !== LAND;
      if (cost > best[i] || (!afloat && cost > INLAND)) continue;
      const [x, y] = [i % columns, Math.floor(i / columns)];
      const narrow = this.narrow(y);
      for (const { dx, dy, long, slant, p, q } of steps) {
        if (x + dx < 0 || x + dx >= columns || y + dy < 0 || y + dy >= rows) continue;
        const to = i + dy * columns + dx;
        // A ship that is afloat does not go over land again, nor touch it.
        if (afloat && (kind[to] === LAND || (slant && (kind[i + p] === LAND || kind[i + q] === LAND)))) continue;
        const each = long ? (price[i] + price[to] + price[i + p] + price[i + q]) / 4 : (price[i] + price[to]) / 2;
        const next = cost + Math.hypot(dx * narrow, dy) * HIGH * each;
        if (next >= best[to]) continue;
        best[to] = next;
        came[to] = i;
        heap.add(next, to);
      }
    }
  }

  /** Can the ship go straight between two points of a way: over no land, over shallows only where the way itself does, and for no more than it costs? */
  private isStraight(line: LonLat[], cells: number[], from: number, to: number): boolean {
    const [a, b] = [line[from], line[to]];
    const miles = Math.hypot((b[0] - a[0]) * Math.cos(((a[1] + b[1]) * Math.PI) / 360), b[1] - a[1]) * 60;
    const limit = (this.best[cells[to]] - this.best[cells[from]]) * 1.01 + 2 * HIGH;
    let deep = true;
    for (let k = from; k <= to && deep; k++) deep = this.kind[cells[k]] !== SHALLOW;
    let cost = 0;
    return walk(a, b, (x, y, share) => {
      const i = (y - this.top) * this.columns + x - this.left;
      cost += share * miles * this.price[i];
      return this.kind[i] !== LAND && !(deep && this.kind[i] === SHALLOW) && cost <= limit;
    });
  }

  private nearLand(i: number): boolean {
    const [x, y] = [i % this.columns, Math.floor(i / this.columns)];
    for (let b = Math.max(0, y - 1); b <= Math.min(this.rows - 1, y + 1); b++) for (let a = Math.max(0, x - 1); a <= Math.min(this.columns - 1, x + 1); a++) if (this.kind[b * this.columns + a] === LAND) return true;
    return false;
  }

  /** How much narrower than high the cells of a row are. */
  private narrow(row: number): number {
    return Math.cos(((90 - (this.top + row + 0.5) / FINE) * Math.PI) / 180);
  }

  private middle(i: number): LonLat {
    return [(this.left + (i % this.columns) + 0.5) / FINE - 180, 90 - (this.top + Math.floor(i / this.columns) + 0.5) / FINE];
  }

  /** The cell of a place, or -1 when it is out of reach. */
  private cell([lon, lat]: LonLat): number {
    const around = 360 * FINE;
    const x = (((Math.floor((lon + 180) * FINE) - this.left) % around) + around) % around;
    const y = Math.floor((90 - lat) * FINE) - this.top;
    return x < this.columns && y >= 0 && y < this.rows ? y * this.columns + x : -1;
  }
}
