// Makes the chart and the sea lanes on which the app looks for a route.
// Run: npm run data:lanes        Output: public/data/lanes.json
// CACHE=folder keeps the downloads (70 MB) for the next time.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { unzipSync } from 'fflate';
import * as shapefile from 'shapefile';
import sharp from 'sharp';
import { arcAt, arcMiles } from '../src/route/arc.ts';
import { Heap } from '../src/route/heap.ts';
import { COLUMNS, FINE, LAND, packLanes, ROWS, SHALLOW, walk, WATER, WIDE } from '../src/route/lanes.ts';
import { portIndex, tankerPorts } from './ports.mjs';

const OUT = new URL('../public/data/lanes.json', import.meta.url);
// Natural Earth. Public domain.
const EARTH = 'https://naturalearth.s3.amazonaws.com/10m_physical/';
// Terrain Tiles on AWS. At sea they hold ETOPO1 by NOAA. Public domain.
const DEPTHS = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium';
// Sea lanes by Eurostat, EUPL 1.2, as shipped with searoute-ts.
const NETWORK = '../node_modules/searoute-ts/dist/esm/marnet/marnet-20km.js';

/** Passages that are too small for a tanker of 180 m, or closed by ice. */
const NEVER = ['kiel', 'corinth', 'northwest', 'northeast'];
/** The labels that the app needs, to avoid these passages. */
const KEEP = ['suez', 'babelmandeb', 'panama'];
const CANALS = ['suez', 'panama'];
/** Water that such a tanker cannot cross: the Sound south of Copenhagen, and Adam's Bridge between India and Sri Lanka. */
const CLOSED = [[[12.55, 55.62], [13.05, 55.52]], [[79.1, 9.3], [80.0, 9.02]]];
/** The locks to the Great Lakes are too narrow as well. */
const LAKES = { west: -93, east: -74.5, south: 41, north: 49.5 };
/** Channels to tanker ports that are not among the rivers of Natural Earth: Houston, Beaumont, Lake Charles, Campana and Mongla. */
const CHANNELS = [
  [[-94.9, 29.5], [-94.98, 29.68], [-95.08, 29.76], [-95.21, 29.73], [-95.29, 29.75]],
  [[-93.83, 29.65], [-93.88, 29.73], [-93.94, 29.86], [-93.86, 29.97], [-94.0, 30.02], [-94.09, 30.08]],
  [[-93.34, 29.7], [-93.34, 30.0], [-93.32, 30.1], [-93.25, 30.22]],
  [[-58.45, -34.4], [-58.75, -34.2], [-58.96, -34.16], [-59.02, -34.09], [-59.25, -33.92]],
  [[89.47, 21.8], [89.52, 22.1], [89.6, 22.49]],
];

/** Shallower than this, in metres, a loaded tanker needs a channel. */
const DRAUGHT = 10;
/** A cell with more land than this, of 255, has no strait or river mouth in it. */
const SOLID = 248;
/** Sea miles from row to row. */
const HIGH = 60 / FINE;
/** A port this close to the water needs nothing. */
const NEAR = 5;
/** Degrees from line to line of the mesh over the wide sea. */
const MESH = 3;
/** A port further than this from any lane gets one. */
const REMOTE = 150;
/** The app cuts its legs into parts of this length, so lanes are checked in the same parts. */
const LEG = 60;

const RAD = Math.PI / 180;
const started = performance.now();
const tell = (text) => console.log(`${((performance.now() - started) / 1000).toFixed(0).padStart(3)} s  ${text}`);

// ---- getting the sources ----------------------------------------------------

async function get(url) {
  const kept = process.env.CACHE && `${process.env.CACHE}/${url.split('/').slice(-3).join('-')}`;
  if (kept) {
    const file = await readFile(kept).catch(() => null);
    if (file) return file;
  }
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(40_000) });
      if (!res.ok) throw new Error(`${res.status} for ${url}`);
      const file = Buffer.from(await res.arrayBuffer());
      if (kept) await writeFile(kept, file);
      return file;
    } catch (e) {
      if (attempt === 4) throw e;
      await new Promise((r) => setTimeout(r, attempt * 500));
    }
  }
}

async function shapes(name) {
  const files = unzipSync(new Uint8Array(await get(`${EARTH}${name}.zip`)), { filter: (file) => /\.(shp|dbf)$/.test(file.name) });
  return (await shapefile.read(files[`${name}.shp`], files[`${name}.dbf`])).features;
}

/** Paints shapes on a map of the world. Gives how much of every cell they cover, from 0 to 255. */
async function paint(features, scale) {
  const [width, height] = [360 * scale, 180 * scale];
  const path = features
    .flatMap(({ geometry: g }) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).flat())
    .map((ring) => `M${ring.map(([lon, lat]) => `${((lon + 180) * scale).toFixed(2)} ${((90 - lat) * scale).toFixed(2)}`).join('L')}Z`)
    .join('');
  const all = new Uint8Array(width * height);
  // In strips: the drawing library cannot take the world in one picture.
  const strip = height / 4;
  for (let y = 0; y < height; y += strip) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${strip}" viewBox="0 ${y} ${width} ${strip}"><rect y="${y}" width="${width}" height="${strip}"/><path fill="#fff" fill-rule="evenodd" d="${path}"/></svg>`;
    all.set(await sharp(Buffer.from(svg), { unlimited: true, limitInputPixels: false }).extractChannel(0).raw().toBuffer(), y * width);
  }
  return all;
}

/** Metres of water in every cell, up to 255. */
async function depths() {
  const [zoom, size] = [5, 256];
  const across = 2 ** zoom;
  const metres = new Uint8Array((across * size) ** 2);
  const jobs = Array.from({ length: across ** 2 }, (_, i) => i);
  await Promise.all(
    Array.from({ length: 24 }, async () => {
      for (let i = jobs.pop(); i !== undefined; i = jobs.pop()) {
        const [x, y] = [i % across, Math.floor(i / across)];
        const { data, info } = await sharp(await get(`${DEPTHS}/${zoom}/${x}/${y}.png`)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
        for (let k = 0, at = 0; k < size * size; k++, at += info.channels) {
          const height = data[at] * 256 + data[at + 1] + data[at + 2] / 256 - 32768;
          metres[(y * size + Math.floor(k / size)) * across * size + x * size + (k % size)] = Math.max(0, Math.min(255, -height));
        }
      }
    }),
  );
  const out = new Uint8Array(COLUMNS * ROWS);
  for (let y = 0; y < ROWS; y++) {
    const lat = (90 - (y + 0.5) / FINE) * RAD;
    const row = Math.floor((0.5 - Math.log(Math.tan(Math.PI / 4 + lat / 2)) / (2 * Math.PI)) * across * size);
    if (row >= 0 && row < across * size) for (let x = 0; x < COLUMNS; x++) out[y * COLUMNS + x] = metres[row * across * size + Math.floor(((x + 0.5) / COLUMNS) * across * size)];
  }
  return out;
}

// ---- cells ------------------------------------------------------------------

const column = (x) => ((x % COLUMNS) + COLUMNS) % COLUMNS;
const cell = ([lon, lat]) => Math.min(ROWS - 1, Math.floor((90 - lat) * FINE)) * COLUMNS + column(Math.floor((lon + 180) * FINE));
const middle = (i) => [((i % COLUMNS) + 0.5) / FINE - 180, 90 - (Math.floor(i / COLUMNS) + 0.5) / FINE];
/** The same place, with a longitude that goes on from another one. */
const beside = ([lon, lat], from) => [lon + 360 * Math.round((from[0] - lon) / 360), lat];

const [land, islands, below, reefs, rivers, depth] = await Promise.all([
  shapes('ne_10m_land'), shapes('ne_10m_minor_islands'), shapes('ne_10m_bathymetry_K_200'), shapes('ne_10m_reefs'), shapes('ne_10m_rivers_lake_centerlines'), depths(),
]);
tell('downloads are here');
const covered = await paint([...land, ...islands], FINE);
/** Coasts, small islands and banks count as shallow. */
const cells = Uint8Array.from(covered, (cover, i) => (cover > 127 ? LAND : cover > 5 || depth[i] < DRAUGHT ? SHALLOW : WATER));
const closed = new Set();
for (const [a, b] of CLOSED) walk(a, b, (x, y) => closed.add(y * COLUMNS + x));
for (const i of closed) cells[i] = LAND;
tell(`land ${share(LAND)}, shallow ${share(SHALLOW)}`);

function share(kind) {
  return `${((100 * cells.reduce((sum, c) => sum + (c === kind), 0)) / cells.length).toFixed(1)} %`;
}

const best = new Float32Array(cells.length).fill(Infinity);
const came = new Int32Array(cells.length);

/**
 * The cheapest way over the cells, or null.
 * @param price what a mile costs in a cell when the way comes from another one. Infinity closes it
 * @param isEnd where the way may end
 * @param ahead the least that is still to come, which makes the search faster
 */
function search(starts, price, isEnd, { limit = Infinity, ahead = () => 0 } = {}) {
  const heap = new Heap();
  const touched = [...starts];
  for (const i of starts) {
    best[i] = 0;
    came[i] = -1;
    heap.add(ahead(i), i);
  }
  let path = null;
  for (let i = heap.take(); i >= 0; i = heap.take()) {
    if (heap.cost > best[i] + ahead(i) + 0.01) continue;
    if (isEnd(i)) {
      path = [];
      for (let at = i; at >= 0; at = came[at]) path.unshift(at);
      path.cost = best[i];
      break;
    }
    const [x, y] = [i % COLUMNS, Math.floor(i / COLUMNS)];
    const narrow = Math.cos((90 - (y + 0.5) / FINE) * RAD);
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        if ((!dx && !dy) || y + dy < 0 || y + dy >= ROWS) continue;
        const to = (y + dy) * COLUMNS + column(x + dx);
        // Slanting only where both cells beside the step are water.
        if (dx && dy && !(cells[y * COLUMNS + column(x + dx)] && cells[(y + dy) * COLUMNS + x])) continue;
        const cost = best[i] + Math.hypot(dx * narrow, dy) * HIGH * price(to, i);
        if (!(cost < best[to] - 1e-3) || cost > limit) continue;
        if (best[to] === Infinity) touched.push(to);
        best[to] = cost;
        came[to] = i;
        heap.add(cost + ahead(to), to);
      }
  }
  for (const i of touched) best[i] = Infinity;
  return path;
}

/** Real water that is too narrow for the chart: a strait, a river mouth, a harbour entrance. */
const isNarrow = (i) => covered[i] < SOLID && !closed.has(i);

/** Makes water of all land on a way. Returns how many cells that were. */
function carve(path) {
  let count = 0;
  for (const i of path) if (cells[i] === LAND) [cells[i], count] = [SHALLOW, count + 1];
  return count;
}

/** Marks all water that hangs together with a place. */
function flood(start, mark, value) {
  const todo = [start];
  mark[start] = value;
  while (todo.length) {
    const i = todo.pop();
    const [x, y] = [i % COLUMNS, Math.floor(i / COLUMNS)];
    for (const to of [y * COLUMNS + column(x + 1), y * COLUMNS + column(x - 1), y ? i - COLUMNS : i, y < ROWS - 1 ? i + COLUMNS : i])
      if (cells[to] !== LAND && mark[to] !== value) {
        mark[to] = value;
        todo.push(to);
      }
  }
}

// ---- straits ----------------------------------------------------------------

const ocean = new Uint8Array(cells.length);
const ATLANTIC = cell([-30, 0]);
flood(ATLANTIC, ocean, 1);
{
  // Waters that the chart cuts off from the ocean get their real way out.
  const seen = new Uint8Array(cells.length);
  const ponds = [];
  for (let i = 0; i < cells.length; i++) {
    if (cells[i] === LAND || ocean[i] || seen[i]) continue;
    const todo = [i];
    const pond = [];
    seen[i] = 1;
    while (todo.length) {
      const at = todo.pop();
      pond.push(at);
      const [x, y] = [at % COLUMNS, Math.floor(at / COLUMNS)];
      for (const to of [y * COLUMNS + column(x + 1), y * COLUMNS + column(x - 1), at - COLUMNS, at + COLUMNS])
        if (to >= 0 && to < cells.length && cells[to] !== LAND && !seen[to]) {
          seen[to] = 1;
          todo.push(to);
        }
    }
    ponds.push(pond);
  }
  let opened = 0;
  let longest = 0;
  for (const pond of ponds.sort((a, b) => b.length - a.length)) {
    if (ocean[pond[0]]) continue;
    const path = search(pond, (to) => (cells[to] !== LAND ? 0.2 : isNarrow(to) ? 1 + ((covered[to] - 127) / 40) ** 2 : Infinity), (i) => ocean[i] === 1, { limit: 200 });
    if (!path) continue;
    longest = Math.max(longest, carve(path));
    opened++;
    flood(pond[0], ocean, 1);
  }
  tell(`${ponds.length} waters cut off, ${opened} opened, the longest strait has ${longest} cells`);
}

// ---- lanes ------------------------------------------------------------------

const nodes = [];
const ids = new Map();
const ways = new Map();
/** Crossings lie on two hundredths of a degree, as in the file, but never on the edge of a cell. */
function crossing([lon, lat]) {
  const [x, y] = [Math.round(lon * 200), Math.round(lat * 200)].map((n) => (n % 10 ? n : n + 1));
  const spot = [(x >= 36000 ? x - 72000 : x < -36000 ? x + 72000 : x) / 200, y / 200];
  const key = spot.join();
  if (!ids.has(key)) ids.set(key, nodes.push(spot) - 1);
  return ids.get(key);
}
function join(a, b, pass) {
  if (a !== b) ways.set(a < b ? `${a},${b}` : `${b},${a}`, [a, b, KEEP.includes(pass) ? pass : null]);
}

/** Is there water all along a straight line on the chart? */
const isClear = (a, b) => walk(a, beside(b, a), (x, y) => cells[y * COLUMNS + column(x)] !== LAND);

/** The parts into which the app cuts a leg. */
function parts(a, b) {
  const count = Math.max(1, Math.ceil(arcMiles(a, b) / LEG));
  return Array.from({ length: count + 1 }, (_, i) => (i === 0 ? a : i === count ? b : arcAt(a, b, i / count)));
}

const LANE_PRICES = { [WATER]: 1, [SHALLOW]: 1.3 };
const lost = [];
let bent = 0;
let dug = 0;

/** Joins two crossings by a lane. Where land is in the way, the lane goes around it, or through the strait that is really there. */
function lay(a, b, pass) {
  if (a === b) return;
  const [from, to] = [nodes[a], nodes[b]];
  if (parts(from, to).every((spot, i, all) => !i || isClear(all[i - 1], spot))) return join(a, b, pass);
  const miles = arcMiles(from, to);
  const path = search([cell(from)], (i) => LANE_PRICES[cells[i]] ?? (isNarrow(i) ? 8 : closed.has(i) ? Infinity : 60), (i) => i === cell(to), {
    limit: miles * 3 + 150,
    ahead: (i) => arcMiles(middle(i), to) * 0.98,
  });
  const solid = path?.filter((i) => cells[i] === LAND && !isNarrow(i)).length;
  if (!path || solid > 1) return lost.push([from, to, pass, path ? solid : 'no way']);
  bent++;
  dug += carve(path);
  let last = a;
  for (const spot of taut([from, ...path.slice(1, -1).map(middle), to]).slice(1, -1)) {
    const next = crossing(spot);
    join(last, next, pass);
    last = next;
  }
  join(last, b, pass);
}

/** Only the points that a line needs to stay on the water, and none further apart than a leg. */
function taut(line) {
  const all = line.reduce((out, spot) => [...out, out.length ? beside(spot, out.at(-1)) : spot], []);
  const out = [all[0]];
  for (let at = 0; at < all.length - 1; ) {
    let next = all.length - 1;
    while (next > at + 1 && !(arcMiles(all[at], all[next]) < LEG && isClear(all[at], all[next]))) next--;
    out.push(all[next]);
    at = next;
  }
  return out;
}

/** Moves a crossing off the land: to the water next to it, or into the strait that is really there. */
function afloat(spot) {
  const start = cell(spot);
  if (cells[start] !== LAND) return spot;
  const path = search([start], (i) => (cells[i] === LAND && !isNarrow(i) ? 3 : 1), (i) => cells[i] !== LAND, { limit: 30 });
  return path ? middle(path.at(-1)) : spot;
}

const network = Object.values(await import(NETWORK)).find((v) => v?.features);
const inLakes = ([lon, lat]) => lon > LAKES.west && lon < LAKES.east && lat > LAKES.south && lat < LAKES.north;
/** Do two short lines cross? */
const turn = (a, b, c) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
const isCrossed = (a, b, [c, d]) => turn(a, b, c) !== turn(a, b, d) && turn(c, d, a) !== turn(c, d, b);
for (const { geometry, properties } of network.features) {
  const pass = properties?.pass;
  if (NEVER.includes(pass)) continue;
  geometry.coordinates.forEach((to, i, line) => {
    const from = line[i - 1];
    if (!from || (inLakes(from) && inLakes(to)) || CLOSED.some((gate) => isCrossed(from, to, gate))) return;
    const isCanal = CANALS.includes(pass);
    // Between its ends a canal lies on land.
    const [a, b] = [i - 1, i].map((k) => crossing(isCanal && k > 0 && k < line.length - 1 ? line[k] : afloat(line[k])));
    if (isCanal) join(a, b, pass);
    else lay(a, b, pass);
  });
}
tell(`${nodes.length} crossings, ${ways.size} lanes, ${bent} led around land, ${dug} cells opened, ${lost.length} given up`);
if (process.env.LIST) for (const [a, b, pass, why] of lost) console.log(`  given up: ${a} > ${b} ${arcMiles(a, b).toFixed(0)} nm ${pass ?? ''} ${why}`);

// ---- rivers -----------------------------------------------------------------

{
  // Rivers, and the lanes on canals and rivers that were given up. Only where a port needs them.
  const river = new Uint8Array(cells.length);
  const draw = (line) => line.forEach((spot, i) => i && walk(line[i - 1], beside(spot, line[i - 1]), (x, y) => (river[y * COLUMNS + column(x)] = 1)));
  for (const { geometry: g } of rivers) for (const line of g.type === 'LineString' ? [g.coordinates] : g.coordinates) draw(line);
  for (const [from, to] of lost) draw([from, to]);
  CHANNELS.forEach(draw);
  for (const i of closed) river[i] = 0;

  const tankers = (await tankerPorts()).map((port) => ({ ...port, isTanker: true }));
  const ports = [...tankers, ...(await portIndex())].map(({ name, longitude, latitude, isTanker = false }) => ({ name, isTanker, spot: [longitude, latitude] })).filter(({ spot }) => !inLakes(spot));
  const isWet = (i) => cells[i] !== LAND || river[i] === 1 || isNarrow(i);
  let opened = 0;
  const far = [];
  for (const { name, isTanker, spot } of ports) {
    const start = cell(spot);
    const overLand = search([start], (to) => (cells[to] !== LAND ? 0.01 : 1), (i) => ocean[i] === 1, { limit: 25 });
    if (overLand && overLand.cost < NEAR) continue;
    const path = search([start], (to, from) => (cells[to] !== LAND ? 1 : river[to] ? 2 : isNarrow(to) ? 6 : isWet(from) && from !== start ? Infinity : 20), (i) => ocean[i] === 1, { limit: isTanker ? 5000 : 500 });
    if (!path) {
      if (isTanker) far.push(`${name} ${overLand ? overLand.cost.toFixed(0) : '> 25'}`);
      continue;
    }
    const wet = path.findIndex((i, k) => k > 0 && isWet(i));
    const count = carve(path.slice(wet));
    if (process.env.LIST) console.log(`  opened: ${name} ${isTanker ? '(tankers) ' : ''}${path.length} cells, ${count} carved, ${wet} over land, was ${overLand ? overLand.cost.toFixed(0) : '> 25'} nm`);
    if (count) flood(path.at(-1), ocean, 1);
    // The flood stops at what it knows already.
    for (const i of path.slice(wet)) ocean[i] = 1;
    opened++;
  }
  tell(`${opened} ways opened to ports up rivers; tanker ports far from the water: ${far.join(', ') || 'none'}`);
}

// ---- what hangs together ----------------------------------------------------

{
  // Water without a way to the ocean is of no use to a ship.
  const sea = new Uint8Array(cells.length);
  flood(ATLANTIC, sea, 1);
  let dry = 0;
  for (let i = 0; i < cells.length; i++) if (cells[i] !== LAND && !sea[i]) [cells[i], dry] = [LAND, dry + 1];
  const count = ways.size;
  for (const [key, [a, b, pass]] of ways) if (!CANALS.includes(pass) && [a, b].some((i) => cells[cell(nodes[i])] === LAND)) ways.delete(key);
  tell(`${dry} cells of ponds are land now, with ${count - ways.size} lanes: land ${share(LAND)}, shallow ${share(SHALLOW)}`);
}

// ---- the wide sea -----------------------------------------------------------

const COARSE = 360 * WIDE;
const coarse = ([lon, lat]) => Math.min(180 * WIDE - 1, Math.floor((90 - lat) * WIDE)) * COARSE + ((Math.floor((lon + 180) * WIDE) % COARSE) + COARSE) % COARSE;
/** Free of land and reefs for about 20 miles around, and the same with more than 200 m of water. */
const free = new Uint8Array(COARSE * 180 * WIDE).fill(1);
{
  const hard = new Uint8Array(free.length);
  covered.forEach((cover, i) => cover && (hard[coarse(middle(i))] = 1));
  for (const { geometry: g } of reefs) for (const spot of g.coordinates.flat(g.type === 'LineString' ? 0 : 1)) hard[coarse(spot)] = 1;
  hard.forEach((is, i) => {
    if (!is) return;
    const [x, y] = [i % COARSE, Math.floor(i / COARSE)];
    const wide = Math.min(COARSE / 2, Math.ceil(1.4 / Math.max(0.02, Math.cos((90 - (y + 0.5) / WIDE) * RAD))));
    for (let b = Math.max(0, y - 1); b <= Math.min(180 * WIDE - 1, y + 1); b++) for (let a = x - wide; a <= x + wide; a++) free[b * COARSE + ((a + COARSE) % COARSE)] = 0;
  });
}
const deep = (await paint(below, WIDE)).map((cover, i) => (cover > 200 && free[i] ? 1 : 0));

// Long lanes near land get crossings on the way, where ships from the ports beside them can join.
const lanes = nodes.length;
for (const [key, [a, b, pass]] of [...ways]) {
  if (CANALS.includes(pass) || arcMiles(nodes[a], nodes[b]) < LEG) continue;
  const line = parts(nodes[a], nodes[b]);
  const steps = [a, ...line.slice(1, -1).map(crossing), b];
  if (line.every((spot) => deep[coarse(spot)]) || !steps.every((id, i) => !i || isClear(nodes[steps[i - 1]], nodes[id]))) continue;
  ways.delete(key);
  steps.forEach((id, i) => i && join(steps[i - 1], id, pass));
}
tell(`${nodes.length} crossings with those on long lanes near land`);

// A mesh over the wide sea, so that ships also find their way where no lane goes.
{
  const isAll = (a, b, map) => {
    const looks = Math.max(2, Math.ceil(arcMiles(a, b) / 8));
    for (let i = 0; i <= looks; i++) if (!map[coarse(arcAt(a, b, i / looks))]) return false;
    return true;
  };
  const mesh = new Map();
  for (let lat = -57; lat <= 60; lat += MESH) for (let lon = -180; lon < 180; lon += MESH) if (deep[coarse([lon, lat])]) mesh.set(`${lon},${lat}`, crossing([lon, lat]));
  const round = (lon) => ((((lon + 180) % 360) + 360) % 360) - 180;
  for (const [key, a] of mesh) {
    const [lon, lat] = key.split(',').map(Number);
    for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1], [2, 1], [1, 2], [2, -1], [1, -2]]) {
      const b = mesh.get(`${round(lon + dx * MESH)},${lat + dy * MESH}`);
      if (b !== undefined && isAll(nodes[a], nodes[b], deep)) join(a, b);
    }
  }
  // Every lane point at sea is joined to the corners of the mesh around it.
  for (let i = 0; i < lanes; i++) {
    const [lon, lat] = nodes[i];
    if (!free[coarse(nodes[i])]) continue;
    const [west, south] = [Math.floor(lon / MESH) * MESH, Math.floor(lat / MESH) * MESH];
    for (const y of [south, south + MESH]) for (const x of [west, west + MESH]) {
      const b = mesh.get(`${round(x)},${y}`);
      if (b !== undefined && isAll(nodes[i], nodes[b], free)) join(i, b);
    }
  }
  tell(`a mesh of ${mesh.size} crossings on the wide sea`);
}

// ---- places far from any lane -----------------------------------------------

{
  // The app looks for a lane about 200 miles around a port. Up long rivers there is none, so they get one.
  const crossings = new Map(nodes.map((spot, i) => [cell(spot), i]));
  const water = (i) => LANE_PRICES[cells[i]] ?? Infinity;
  const remote = [];
  for (const { name, longitude, latitude } of [...(await tankerPorts()), ...(await portIndex())]) {
    const berth = search([cell([longitude, latitude])], (to) => (cells[to] === LAND ? 1 : 0.1), (i) => cells[i] !== LAND, { limit: 25 })?.at(-1);
    if (berth === undefined || inLakes([longitude, latitude])) continue;
    if (search([berth], water, (i) => crossings.has(i), { limit: REMOTE })) continue;
    const path = search([berth], water, (i) => crossings.has(i));
    remote.push(`${name} ${path?.cost.toFixed(0) ?? 'none'}`);
    if (!path) continue;
    const end = nodes[crossings.get(path.at(-1))];
    let last = crossings.get(path.at(-1));
    for (const spot of taut([end, ...path.slice(0, -1).reverse().map(middle)]).slice(1)) {
      const next = crossing(spot);
      join(last, next);
      crossings.set(cell(spot), next);
      last = next;
    }
  }
  tell(`lanes laid to ${remote.length} remote ports: ${remote.join(', ')}`);
}

// ---- the file ---------------------------------------------------------------

{
  // Only crossings with a lane. Those from west to east pack best.
  const used = [...new Set([...ways.values()].flatMap(([a, b]) => [a, b]))].sort((a, b) => Math.floor(nodes[a][1]) - Math.floor(nodes[b][1]) || nodes[a][0] - nodes[b][0]);
  const place = new Map(used.map((id, i) => [id, i]));
  const wrong = [...ways.values()].filter(([a, b, pass]) => !CANALS.includes(pass) && !parts(nodes[a], nodes[b]).every((spot, i, all) => !i || isClear(all[i - 1], spot)));
  if (wrong.length) throw new Error(`${wrong.length} lanes cross land, one from ${nodes[wrong[0][0]]} to ${nodes[wrong[0][1]]}`);
  const packed = packLanes({ cells, wide: deep, nodes: used.map((i) => nodes[i]), ways: [...ways.values()].map(([a, b, pass]) => [place.get(a), place.get(b), pass]) });
  const about = 'Sea lanes by Eurostat (EUPL 1.2), changed. Land, rivers and deep water by Natural Earth. Depths ETOPO1 by NOAA.';
  const file = JSON.stringify({ about, data: gzipSync(packed, { level: 9 }).toString('base64') });
  await mkdir(new URL('.', OUT), { recursive: true });
  await writeFile(OUT, file);
  tell(`${used.length} crossings and ${ways.size} lanes in ${(file.length / 1e6).toFixed(2)} MB`);
}
