/** Rows run from south to north, columns from west to east. */
export interface Grid {
  width: number;
  height: number;
  lat0: number;
  latStep: number;
  lon0: number;
  lonStep: number;
}

/** A part of the world in degrees. East is always more than west, so it may pass 180. */
export interface Box {
  west: number;
  south: number;
  east: number;
  north: number;
}

/** Forecast files are made of square blocks this many degrees wide. Reading a part of one costs all of it. */
const BLOCK = 8;
/** How much more than the view is loaded on each side, so that small moves need nothing new. */
const MARGIN = 0.35;
const LEAST_MARGIN = 3;
/** Wider than this, the whole way round is loaded, with coarser cells. */
const WIDEST = 160;
const FINE = 0.25;
const COARSE = 0.5;
/** No layer has wider cells than this, in degrees. */
const WIDEST_CELL = 1;

/** Does the last column meet the first? A window of the world has edges instead. */
export const goesRound = (g: Grid): boolean => g.width * g.lonStep > 359.9;
export const isWide = (box: Box): boolean => box.east - box.west >= 360;

/** Moves an edge out to the end of its block. */
const outwards = (from: number, to: number, edge: number): [number, number] => [Math.floor((from - edge) / BLOCK) * BLOCK + edge, Math.ceil((to - edge) / BLOCK) * BLOCK + edge];

/**
 * The box to load for a view. It stays the same for as long as it serves.
 * @param least degrees around the view that a layer needs at any rate
 */
export function wantedBox(view: Box, had?: Box, least = LEAST_MARGIN): Box {
  const besides = Math.max(least, (view.east - view.west) * MARGIN);
  const above = Math.max(least, (view.north - view.south) * MARGIN);
  let [west, east] = outwards(view.west - besides, view.east + besides, -180);
  let [south, north] = outwards(view.south - above, view.north + above, -90);
  south = Math.max(-90, south);
  north = Math.min(90, north);
  // A view with a pole in it goes all the way round by itself. A pole that is only near just ends the box.
  if (east - west > WIDEST) [west, east] = [-180, 180];
  const wide = east - west === 360;
  if (had && contains(had, view) && (!isWide(had) || wide)) return had;
  const turn = Math.floor((west + 180) / 360) * 360;
  return { west: west - turn, south, east: east - turn, north };
}

/** Is the view inside, with its last cells? Between the last column and the edge there is nothing to blend with. */
function contains(box: Box, view: Box): boolean {
  if (view.south < box.south || view.north > (box.north === 90 ? 90 : box.north - COARSE)) return false;
  return isWide(box) || [-360, 0, 360].some((turn) => view.west + turn >= box.west && view.east + turn <= box.east - COARSE);
}

/** Is a place well inside a box, with cells to blend with on every side? */
export function covers(box: Box, lon: number, lat: number): boolean {
  if (lat < box.south || (box.north < 90 && lat > box.north - WIDEST_CELL)) return false;
  return isWide(box) || [-360, 0, 360].some((turn) => lon + turn >= box.west && lon + turn <= box.east - WIDEST_CELL);
}

/** The cells for a box. @param finest the forecast's own cells, or the smallest that make sense for a layer */
export function gridFor(box: Box, finest: number): Grid {
  const step = Math.max(finest, isWide(box) ? COARSE : FINE);
  const pole = box.north === 90 ? 1 : 0;
  return { width: Math.ceil((box.east - box.west) / step), height: Math.ceil((box.north - box.south) / step) + pole, lat0: box.south, latStep: step, lon0: box.west, lonStep: step };
}

/** Rows and columns of a forecast file. x1 may pass the last column, and then goes on from the first. */
export interface Cells {
  y0: number;
  y1: number;
  x0: number;
  x1: number;
}

/** Where the cells of a forecast lie: from pole to pole, half a cell off, or a little short of the poles. */
export function nativeGrid(kind: 'poles' | 'centred' | 'short', height: number, width: number): Grid {
  const lonStep = 360 / width;
  const world = { width, height, lon0: -180, lonStep };
  if (kind === 'centred') return { ...world, lon0: -180 + lonStep / 2, lat0: 90 + lonStep / 2 - lonStep * (height - 1), latStep: lonStep };
  const end = kind === 'poles' ? 90 : 89.912125;
  return { ...world, lat0: -end, latStep: (2 * end) / (height - 1) };
}

/** The cells of a forecast that lie inside a box. */
export function windowOf(g: Grid, box: Box): { cells: Cells; grid: Grid } {
  // A hair less than the next whole cell is that cell.
  const first = (edge: number, start: number, step: number): number => Math.ceil((edge - start) / step - 1e-6) + 0;
  const y0 = Math.max(0, first(box.south, g.lat0, g.latStep));
  const y1 = box.north === 90 ? g.height : Math.min(g.height, first(box.north, g.lat0, g.latStep));
  const x0 = first(box.west, g.lon0, g.lonStep);
  const x1 = first(box.east, g.lon0, g.lonStep);
  return { cells: { y0, y1, x0, x1 }, grid: { ...g, width: x1 - x0, height: y1 - y0, lat0: g.lat0 + y0 * g.latStep, lon0: g.lon0 + x0 * g.lonStep } };
}

/** Where a longitude lies among the columns, or NaN when that is outside. */
function columnAt(g: Grid, lon: number): number {
  const turn = 360 / g.lonStep;
  const across = (lon - g.lon0) / g.lonStep;
  const x = across - Math.floor(across / turn) * turn;
  if (goesRound(g)) return x;
  if (x <= g.width - 0.5) return Math.min(x, g.width - 1);
  return x - turn >= -0.5 ? 0 : NaN;
}

/** The cell closest to a place, or -1 when that is outside. */
export function nearestCell(g: Grid, lon: number, lat: number): number {
  const y = Math.round((lat - g.lat0) / g.latStep);
  const x = columnAt(g, lon);
  if (y < 0 || y >= g.height || Number.isNaN(x)) return -1;
  return y * g.width + (Math.round(x) % g.width);
}

/**
 * The value at a place, blended from the four cells around it. Empty cells are
 * left out of the blend, but where the nearest cell is empty the answer is too.
 */
export function sampleGrid(g: Grid, field: Float32Array, lon: number, lat: number): number {
  const rowAt = (lat - g.lat0) / g.latStep;
  if (rowAt < -0.5 || rowAt > g.height - 0.5) return NaN;
  const y = Math.min(g.height - 1, Math.max(0, rowAt));
  const x = columnAt(g, lon);
  if (Number.isNaN(x)) return NaN;

  const y0 = Math.floor(y);
  const x0 = Math.floor(x) % g.width;
  const y1 = Math.min(y0 + 1, g.height - 1);
  const x1 = nextColumn(g, x0);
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

const nextColumn = (g: Grid, x: number): number => (x + 1 < g.width ? x + 1 : goesRound(g) ? 0 : x);

interface Arrows {
  u?: Float32Array;
  v?: Float32Array;
}

/** The direction things move in, blended between two forecast times. Makes no garbage. */
export class VectorField {
  constructor(
    private readonly g: Grid,
    private readonly pair: { a: Arrows; b: Arrows; mix: number },
  ) {}

  /** Writes metres a second towards east and north. False where there is no data or no movement. */
  at(lon: number, lat: number, out: [number, number]): boolean {
    const { g } = this;
    const { a, b, mix } = this.pair;
    const y = (lat - g.lat0) / g.latStep;
    if (y < 0 || y > g.height - 1) return false;
    const x = columnAt(g, lon);
    if (Number.isNaN(x)) return false;
    const x0 = Math.floor(x) % g.width;
    const y0 = Math.min(g.height - 2, Math.floor(y));
    const fx = x - Math.floor(x);
    const fy = y - y0;
    const i00 = y0 * g.width + x0;
    const i01 = y0 * g.width + nextColumn(g, x0);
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
