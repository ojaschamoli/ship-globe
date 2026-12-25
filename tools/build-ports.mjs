// Makes the app's map of land and water around the ports that take tankers, in cells of about
// 40 metres, so that the app can tell a taxi from a ship.
// Run: npm run data:ports        Output: android/app/src/main/assets/water.bin
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { deflateRawSync, gunzipSync } from 'node:zlib';
import { unzipSync } from 'fflate';
import { fromUrl } from 'geotiff';
import * as shapefile from 'shapefile';
import sharp from 'sharp';

const OUT = new URL('../android/app/src/main/assets/water.bin', import.meta.url);
// ESA WorldCover 2021, from Sentinel satellites. CC BY 4.0.
const COVER = 'https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_';
// Natural Earth. Public domain.
const COASTS = 'https://naturalearth.s3.amazonaws.com/10m_physical/ne_10m_land.zip';
// World Port Index, packed by seaport-data-js. CC BY 4.0.
const PORTS = new URL('../node_modules/seaport-data-js/esm/ports.data.js', import.meta.url);
const TANKER_PORTS = new URL('tanker-ports.txt', import.meta.url);

/** Cells in a degree: every fourth of the source's. */
const FINE = 3000;
/** Cells along a side of a tile, a tenth of a degree. */
const SIDE = FINE / 10;
/** Around a port, so that berths, anchorages and the first roads ashore are on the map. */
const AROUND_KM = 12;
/** Water of fewer cells is a pond, and no place for a ship. Land of fewer cells is a buoy, or a ship at its berth. */
const POND = 60;
const SPECK = 12;
const WATER = 80;
/** In place of a tile that would say nothing else. */
const ALL_LAND = -1;
const ALL_WATER = -2;

/** Open sea begins this far from land, in degrees of latitude. The coasts of Natural Earth can be a mile off. */
const OPEN = 0.05;

/** Runs work on every item, a few at a time. */
async function each(items, atOnce, work) {
  const queue = [...items];
  await Promise.all(Array.from({ length: atOnce }, async () => {
    for (let item = queue.shift(); item !== undefined; item = queue.shift()) await work(item);
  }));
}

async function patiently(work) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await work();
    } catch (error) {
      if (attempt === 5) throw error;
      await new Promise((go) => setTimeout(go, attempt * 700));
    }
  }
}

async function ports() {
  const [, packed] = /gzip = "([^"]+)"/.exec(await readFile(PORTS, 'utf8'));
  const list = JSON.parse(gunzipSync(Buffer.from(packed, 'base64')).toString())
    .filter((p) => ['Small', 'Medium', 'Large'].includes(p.harbor_size) || p.oil_terminal_depth_m || p.facility_oil_terminal || p.facility_liquid_bulk);
  const lines = (await readFile(TANKER_PORTS, 'utf8')).trim().split('\n').filter((line) => !line.startsWith('#'));
  return [...list, ...lines.map((line) => line.split(',').map(Number)).map(([, latitude, longitude]) => ({ latitude, longitude }))];
}

/** The tiles around the ports, by the three-degree file they are in. */
function wanted(places) {
  const files = new Map();
  for (const { latitude: lat, longitude: lon } of places) {
    const north = AROUND_KM / 111.2;
    const east = north / Math.cos((lat * Math.PI) / 180);
    for (let row = Math.floor((lat - north) * 10); row <= (lat + north) * 10; row++) {
      for (let column = Math.floor((lon - east) * 10); column <= (lon + east) * 10; column++) {
        const x = ((column + 5400) % 3600) - 1800;
        const file = `${Math.floor(row / 30) * 3},${Math.floor(x / 30) * 3}`;
        if (!files.has(file)) files.set(file, new Set());
        files.get(file).add(`${row},${x}`);
      }
    }
  }
  return files;
}

const two = (n, digits) => String(Math.abs(n)).padStart(digits, '0');
const nameOf = (lat, lon) => `${COVER}${lat < 0 ? 'S' : 'N'}${two(lat, 2)}${lon < 0 ? 'W' : 'E'}${two(lon, 3)}_Map.tif`;

/** One three-degree file as cells, with only the wanted blocks filled in. Null where there is nothing but sea. */
async function cover(lat, lon, tiles) {
  const name = nameOf(lat, lon);
  const there = await patiently(() => fetch(name, { method: 'HEAD', signal: AbortSignal.timeout(20_000) }));
  if (there.status === 404 || there.status === 403) return null;
  const image = await patiently(async () => (await fromUrl(name, { allowFullFile: false })).getImage(2));
  const [width, size] = [image.getWidth(), image.getTileWidth()];
  if (width !== 3 * FINE) throw new Error(`${name} has ${width} columns`);
  const cells = new Uint8Array(width * width);
  const blocks = new Set();
  for (const [row, column] of tiles) {
    const [y, x] = [(lat * 10 + 29 - row) * SIDE, (column - lon * 10) * SIDE];
    for (const by of [y, y + SIDE - 1]) for (const bx of [x, x + SIDE - 1]) blocks.add(`${Math.floor(bx / size)},${Math.floor(by / size)}`);
  }
  await each(blocks, 6, async (block) => {
    const [bx, by] = block.split(',').map(Number);
    const [left, top] = [bx * size, by * size];
    const [right, bottom] = [left, top].map((edge) => Math.min(width, edge + size));
    const [part] = await patiently(() => image.readRasters({ window: [left, top, right, bottom] }));
    for (let y = 0; y < bottom - top; y++) cells.set(part.subarray(y * (right - left), (y + 1) * (right - left)), (top + y) * width + left);
  });
  return cells;
}

/** 1 where there is water, row by row from north to south. */
function waterIn(cells, row, column, lat, lon) {
  const tile = new Uint8Array(SIDE * SIDE);
  const [y0, x0] = [(lat * 10 + 29 - row) * SIDE, (column - lon * 10) * SIDE];
  for (let i = 0; i < tile.length; i++) {
    const kind = cells[(y0 + Math.floor(i / SIDE)) * 3 * FINE + x0 + (i % SIDE)];
    // Far from land the source has no data.
    tile[i] = kind === WATER || kind === 0 ? 1 : 0;
  }
  drop(tile, 0, SPECK);
  drop(tile, 1, POND);
  return tile;
}

/** Turns patches of one kind that are smaller than this into the other kind. */
function drop(tile, kind, least) {
  const seen = new Uint8Array(tile.length);
  const patch = new Int32Array(tile.length);
  for (let start = 0; start < tile.length; start++) {
    if (tile[start] !== kind || seen[start]) continue;
    let size = 0;
    // What reaches the edge may go on in the next tile.
    let edge = false;
    const take = (at) => {
      if (tile[at] !== kind || seen[at]) return;
      seen[at] = 1;
      patch[size++] = at;
    };
    take(start);
    for (let next = 0; next < size; next++) {
      const at = patch[next];
      const x = at % SIDE;
      if (x === 0 || x === SIDE - 1 || at < SIDE || at >= tile.length - SIDE) edge = true;
      if (x > 0) take(at - 1);
      if (x < SIDE - 1) take(at + 1);
      if (at >= SIDE) take(at - SIDE);
      if (at < tile.length - SIDE) take(at + SIDE);
    }
    if (!edge && size < least) for (let i = 0; i < size; i++) tile[patch[i]] = 1 - kind;
  }
}

/** A bit for each cell that differs from the one north of it. Coasts are lines, so nearly all bits are 0. */
function pack(tile) {
  const bits = Buffer.alloc(Math.ceil(tile.length / 8));
  for (let i = 0; i < tile.length; i++) if (tile[i] !== (tile[i - SIDE] ?? 0)) bits[i >> 3] |= 1 << (i & 7);
  return deflateRawSync(bits, { level: 9 });
}

/** The whole world in cells of a tenth of a degree, from north to south: 1 where there is only open sea. */
async function openSea() {
  const files = unzipSync(new Uint8Array(await (await patiently(() => fetch(COASTS))).arrayBuffer()));
  const { features } = await shapefile.read(files['ne_10m_land.shp'], files['ne_10m_land.dbf']);
  const rings = features.flatMap(({ geometry: { type, coordinates } }) => (type === 'Polygon' ? [coordinates] : coordinates)).flat();
  const path = rings.map((ring) => `M${ring.map(([lon, lat]) => `${((lon + 180) * 20).toFixed(1)} ${((90 - lat) * 20).toFixed(1)}`).join('L')}Z`).join('');
  // A stroke makes sure that no island is too small to be drawn.
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="7200" height="3600"><rect width="100%" height="100%"/><path fill="#fff" stroke="#fff" fill-rule="evenodd" d="${path}"/></svg>`;
  const { data, info } = await sharp(Buffer.from(svg), { limitInputPixels: false, unlimited: true }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const sea = Buffer.alloc((3600 * 1800) / 8);
  let open = 0;
  // How much land there is west of each column, for the rows that are close enough.
  const near = Math.ceil(OPEN * 20);
  const west = Array.from({ length: 3600 }, (_, y) => {
    const sums = new Uint16Array(7201);
    for (let x = 0; x < 7200; x++) sums[x + 1] = sums[x] + (data[(y * 7200 + x) * info.channels] > 0 ? 1 : 0);
    return sums;
  });
  for (let row = 0; row < 1800; row++) {
    const aside = Math.min(3600, Math.ceil(near / Math.max(0.01, Math.cos(((Math.abs(90 - (row + 0.5) / 10)) * Math.PI) / 180))));
    for (let column = 0; column < 3600; column++) {
      let land = 0;
      for (let y = Math.max(0, row * 2 - near); y < Math.min(3600, row * 2 + 2 + near); y++) {
        const [from, to] = [column * 2 - aside, column * 2 + 2 + aside];
        const between = (a, b) => (b > a ? west[y][b] - west[y][a] : 0);
        land += between(Math.max(0, from), Math.min(7200, to)) + between(Math.max(0, from + 7200), 7200) + between(0, Math.min(7200, to - 7200));
      }
      if (land) continue;
      const at = row * 3600 + column;
      sea[at >> 3] |= 1 << (at & 7);
      open++;
    }
  }
  console.log(`open sea: ${((open / 3600 / 1800) * 100).toFixed(0)}% of the cells`);
  return deflateRawSync(sea, { level: 9 });
}

const all = await ports();
const files = wanted(all);
const found = new Map();
await each(files, 16, async ([file, tiles]) => {
  const [lat, lon] = file.split(',').map(Number);
  const list = [...tiles].map((t) => t.split(',').map(Number));
  const cells = await cover(lat, lon, list);
  for (const [row, column] of list) {
    const tile = cells && waterIn(cells, row, column, lat, lon);
    const wet = tile ? tile.reduce((n, v) => n + v, 0) : SIDE * SIDE;
    found.set((row + 900) * 3600 + column + 1800, wet === 0 ? ALL_LAND : wet === SIDE * SIDE ? ALL_WATER : pack(tile));
  }
  if (found.size % 5000 < list.length) console.log(`${found.size} tiles`);
});

// The number of tiles, then where each one is on the globe and in this file, then the open sea, then the tiles.
const tiles = [...found].sort(([a], [b]) => a - b);
const sea = await openSea();
const index = Buffer.alloc(4 + tiles.length * 8);
index.writeInt32BE(tiles.length);
let at = index.length + sea.length;
tiles.forEach(([key, tile], i) => {
  index.writeInt32BE(key, 4 + i * 8);
  index.writeInt32BE(typeof tile === 'number' ? tile : at, 8 + i * 8);
  if (typeof tile !== 'number') at += tile.length;
});
await mkdir(new URL('./', OUT), { recursive: true });
await writeFile(OUT, Buffer.concat([index, sea, ...tiles.flatMap(([, tile]) => (typeof tile === 'number' ? [] : [tile]))]));
console.log(`water.bin: ${all.length} ports, ${tiles.length} tiles, ${(at / 1e6).toFixed(1)} MB`);
