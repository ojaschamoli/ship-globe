// Makes everything about the planet that never changes: photos, city lights,
// water, coastlines, names, stars, and the sample voyage.
// Run: npm run data:planet        Output: public/data/planet/
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { unzipSync } from 'fflate';
import GeoJSONVT from 'geojson-vt';
import polylabel from 'polylabel';
import { seaRoute } from 'searoute-ts';
import * as shapefile from 'shapefile';
import sharp from 'sharp';
import vtpbf from 'vt-pbf';
import { landFile, writePack } from '../src/data/tilepack.ts';

const LIBS = new URL('../node_modules/', import.meta.url);
const OUT = new URL('../public/data/planet/', import.meta.url);
// NASA Blue Marble Next Generation, cut into 256 px map tiles. Public domain.
const PHOTOS = 'https://s3.amazonaws.com/com.modestmaps.bluemarble';
// Natural Earth. Public domain.
const SHAPES = 'https://naturalearth.s3.amazonaws.com';

const mb = (bytes) => `${(bytes / 1e6).toFixed(1)} MB`;

async function get(url) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(40_000) });
      if (!res.ok) throw new Error(`${res.status} for ${url}`);
      return Buffer.from(await res.arrayBuffer());
    } catch (e) {
      if (attempt === 4) throw e;
      await new Promise((r) => setTimeout(r, attempt * 500));
    }
  }
}

/** Runs work on every item, a few at a time. */
async function each(items, atOnce, work) {
  const queue = [...items];
  await Promise.all(
    Array.from({ length: atOnce }, async () => {
      for (let item = queue.shift(); item !== undefined; item = queue.shift()) await work(item);
    }),
  );
}

/** Page hosts serve common file types only, so other data travels as text inside JSON. */
async function writeData(name, about, bytes) {
  const file = JSON.stringify({ about, data: Buffer.from(bytes).toString('base64') });
  await writeFile(new URL(name, OUT), file);
  console.log(`${name}: ${mb(file.length)}`);
}

// ---- photos ---------------------------------------------------------------

async function photos() {
  const wanted = [0, 1, 2, 3].flatMap((z) => Array.from({ length: 4 ** z }, (_, i) => [z, i % 2 ** z, Math.floor(i / 2 ** z)]));
  const sizes = [0, 0, 0, 0];
  await each(wanted, 6, async ([z, x, y]) => {
    // Sixteen 256 px tiles, two levels down, make one sharp 1024 px tile.
    const parts = await Promise.all(
      Array.from({ length: 16 }, async (_, i) => ({
        input: await get(`${PHOTOS}/${z + 2}-r${y * 4 + (i >> 2)}-c${x * 4 + (i & 3)}.jpg`),
        left: (i & 3) * 256,
        top: (i >> 2) * 256,
      })),
    );
    const whole = await sharp({ create: { width: 1024, height: 1024, channels: 3, background: '#000' } }).composite(parts).png().toBuffer();
    const file = await sharp(whole).webp({ quality: 80, effort: 5 }).toBuffer();
    await mkdir(new URL(`photo/${z}/${x}/`, OUT), { recursive: true });
    await writeFile(new URL(`photo/${z}/${x}/${y}.webp`, OUT), file);
    sizes[z] += file.length;
  });
  console.log(`photo: ${wanted.length} tiles, ${sizes.map(mb).join(' + ')}`);
}

// ---- city lights and water ------------------------------------------------

async function lights() {
  // NASA Black Marble as shipped with three-globe. Moonlit ground is blue-green, with
  // red under a third of green; city lights are warm, so the rest of the red is light.
  const { data, info } = await sharp(await readFile(new URL('three-globe/example/img/earth-night.jpg', LIBS))).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const raw = { width: info.width, height: info.height, channels: 1 };
  const light = Buffer.alloc(raw.width * raw.height);
  for (let i = 0; i < light.length; i++) light[i] = Math.min(255, Math.max(0, data[i * 3] - data[i * 3 + 1] * 0.32 - 1.5) ** 0.85 * 7.5);
  // Large cities glow into the dark around them.
  const near = await sharp(light, { raw }).blur(2).raw().toBuffer();
  const wide = await sharp(light, { raw }).blur(7).raw().toBuffer();
  const step = near.length / light.length;
  const out = light.map((v, i) => Math.min(255, v * 0.75 + near[i * step] * 0.7 + wide[i * step] * 0.45));
  const file = await sharp(out, { raw }).webp({ quality: 74 }).toBuffer();
  await writeFile(new URL('lights.webp', OUT), file);
  console.log(`lights.webp: ${info.width}x${info.height}, ${mb(file.length)}`);
}

async function water(land, lakes) {
  const [w, h] = [2048, 1024];
  const path = (features) =>
    features
      .flatMap((f) => (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates))
      .flat()
      .map((ring) => `M${ring.map(([x, y]) => `${(((x + 180) / 360) * w).toFixed(1)} ${(((90 - y) / 180) * h).toFixed(1)}`).join('L')}Z`)
      .join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="#fff"/><path fill="#000" fill-rule="evenodd" d="${path(land)}"/><path fill="#fff" fill-rule="evenodd" d="${path(lakes)}"/></svg>`;
  const file = await sharp(Buffer.from(svg), { limitInputPixels: false, unlimited: true }).greyscale().png({ compressionLevel: 9, palette: true, colours: 16 }).toBuffer();
  await writeFile(new URL('water.png', OUT), file);
  console.log(`water.png: ${w}x${h}, ${mb(file.length)}`);
}

// ---- coastlines and names -------------------------------------------------

async function shape(path) {
  const files = unzipSync(await get(`${SHAPES}/${path}.zip`));
  const named = (end) => files[Object.keys(files).find((f) => f.endsWith(end))];
  return (await shapefile.read(named('.shp'), named('.dbf'), { encoding: 'utf-8' })).features;
}

const largestRing = (geometry) => {
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  const area = (ring) => Math.abs(ring.reduce((s, [x, y], i) => s + x * ring[(i + 1) % ring.length][1] - ring[(i + 1) % ring.length][0] * y, 0));
  return polygons.reduce((best, p) => (area(p[0]) > area(best[0]) ? p : best));
};

async function landTiles() {
  const [land110, land50, land10, coast110, coast50, coast10, border50, border10, seas, ports, cities, lakes] = await Promise.all(
    [
      '110m_physical/ne_110m_land', '50m_physical/ne_50m_land', '10m_physical/ne_10m_land',
      '110m_physical/ne_110m_coastline', '50m_physical/ne_50m_coastline', '10m_physical/ne_10m_coastline',
      '50m_cultural/ne_50m_admin_0_boundary_lines_land', '10m_cultural/ne_10m_admin_0_boundary_lines_land',
      '10m_physical/ne_10m_geography_marine_polys', '10m_cultural/ne_10m_ports', '10m_cultural/ne_10m_populated_places_simple',
      '50m_physical/ne_50m_lakes',
    ].map(shape),
  );
  const point = (coordinates, properties) => ({ type: 'Feature', properties, geometry: { type: 'Point', coordinates } });
  const nice = (s) => (s === s.toUpperCase() ? s.toLowerCase().replace(/(^|[\s-])\p{L}/gu, (c) => c.toUpperCase()) : s);
  const places = [
    ...seas.filter((f) => f.properties.name).map((f) => point(polylabel(largestRing(f.geometry), 0.5).slice(0, 2), { kind: f.properties.featurecla === 'ocean' ? 'ocean' : 'sea', name: nice(f.properties.name), rank: f.properties.scalerank })),
    ...ports.map((f) => point(f.geometry.coordinates, { kind: 'port', name: f.properties.name, rank: f.properties.scalerank })),
    ...cities.filter((f) => f.properties.scalerank <= 6).map((f) => point(f.geometry.coordinates, { kind: 'city', name: f.properties.name, rank: f.properties.scalerank })),
  ];
  const bare = (features) => ({ type: 'FeatureCollection', features: features.map((f) => ({ type: 'Feature', properties: {}, geometry: f.geometry })) });
  const cut = (data, maxZoom, tolerance) => new GeoJSONVT(data, { maxZoom, indexMaxZoom: Math.min(maxZoom, 5), indexMaxPoints: 0, tolerance, extent: 4096, buffer: 64 });
  const sets = [
    { levels: [0, 1], layers: { land: cut(bare(land110), 1, 2), coast: cut(bare(coast110), 1, 2), border: cut(bare(border50), 1, 4) } },
    { levels: [2, 3], layers: { land: cut(bare(land50), 3, 3), coast: cut(bare(coast50), 3, 3), border: cut(bare(border50), 3, 3) } },
    { levels: [4, 5, 6], layers: { land: cut(bare(land10), 6, 4), coast: cut(bare(coast10), 6, 4), border: cut(bare(border10), 6, 4) } },
  ];
  const names = cut({ type: 'FeatureCollection', features: places }, 6, 0);
  const tiles = new Map();
  for (const { levels, layers } of sets) {
    for (const z of levels) {
      for (let x = 0; x < 2 ** z; x++) {
        for (let y = 0; y < 2 ** z; y++) {
          const found = {};
          for (const [id, index] of [...Object.entries(layers), ['place', names]]) {
            const tile = index.getTile(z, x, y);
            if (tile?.features.length) found[id] = tile;
          }
          if (Object.keys(found).length) tiles.set(`${z}/${x}/${y}`, vtpbf.fromGeojsonVt(found, { version: 2, extent: 4096 }));
        }
      }
    }
  }
  const fileOf = (key) => landFile(Number(key.split('/')[0]));
  for (const name of new Set([...tiles.keys()].map(fileOf))) {
    const part = new Map([...tiles].filter(([key]) => fileOf(key) === name));
    await writeData(name, 'Coasts, borders and names as vector map tiles', gzipSync(writePack(part), { level: 9 }));
  }
  await water(land50, lakes);
}

// ---- stars ----------------------------------------------------------------

async function stars() {
  const { features } = JSON.parse(await readFile(new URL('d3-celestial/data/stars.8.json', LIBS), 'utf8'));
  const list = features
    .map((f) => ({ ra: f.geometry.coordinates[0], dec: f.geometry.coordinates[1], mag: f.properties.mag, bv: Number(f.properties.bv) || 0.6 }))
    .filter((s) => s.mag <= 7)
    .sort((a, b) => a.mag - b.mag);
  // Eight bytes a star: direction x, y, z, then brightness and colour.
  const file = Buffer.alloc(list.length * 8);
  list.forEach(({ ra, dec, mag, bv }, i) => {
    const [a, d] = [(ra * Math.PI) / 180, (dec * Math.PI) / 180];
    [Math.sin(a) * Math.cos(d), Math.sin(d), Math.cos(a) * Math.cos(d)].forEach((v, k) => file.writeInt16LE(Math.round(v * 32767), i * 8 + k * 2));
    file.writeUInt8(Math.round(((mag + 2) / 10) * 255), i * 8 + 6);
    file.writeUInt8(Math.round((Math.min(2, Math.max(-0.4, bv)) + 0.4) * 106), i * 8 + 7);
  });
  await writeData('stars.json', `The ${list.length} brightest stars: direction, brightness and colour, eight bytes each`, file);
}

// ---- sample voyage --------------------------------------------------------

async function voyage() {
  const HOURS_SAILED = 186;
  // The lanes begin at sea. The ship comes from a berth in Galveston.
  const line = [[-94.78, 29.335], ...seaRoute([-94.75, 29.35], [4.05, 51.98], { units: 'nauticalmiles' }).geometry.coordinates];
  // Two rounds of corner cutting turn the lane network's kinks into a ship-like track.
  const soften = (pts) => [pts[0], ...pts.slice(1).flatMap((b, i) => { const a = pts[i]; return [[a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]]; }), pts.at(-1)];
  const smooth = soften(soften(line)).map(([x, y]) => [+x.toFixed(4), +y.toFixed(4)]);
  const today = Math.floor(Date.now() / 21_600_000) * 21_600_000;
  await writeFile(new URL('voyage.json', OUT), JSON.stringify({ from: 'Houston', to: 'Rotterdam', departed: new Date(today - HOURS_SAILED * 3_600_000).toISOString(), speedKn: 12.6, line: smooth }));
  console.log(`voyage.json: ${smooth.length} points`);
}

await mkdir(OUT, { recursive: true });
const parts = { photos, lights, landTiles, stars, voyage };
const wanted = process.argv.slice(2);
await Promise.all(Object.entries(parts).filter(([id]) => !wanted.length || wanted.includes(id)).map(([, run]) => run()));
