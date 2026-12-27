// Makes the star chart for the Sky page: the shapes and names of the constellations,
// the names of bright stars, and a picture of the Milky Way.
// Run: npm run data:sky        Output: public/data/sky/
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import sharp from 'sharp';

// d3-celestial by Olaf Frohn, BSD licence. The stars come from the Hipparcos catalogue,
// the outlines of the Milky Way from the Milky Way Outline Catalogs of Jose R. Vieira.
const DATA = new URL('../node_modules/d3-celestial/data/', import.meta.url);
const OUT = new URL('../public/data/sky/', import.meta.url);
const RAD = Math.PI / 180;

const read = async (name) => JSON.parse(await readFile(new URL(name, DATA), 'utf8'));
const ra = (lon) => +(((lon % 360) + 360) % 360).toFixed(3);
const dec = (lat) => +lat.toFixed(3);

// ---- constellations and names ---------------------------------------------

/** The 57 selected stars of the Nautical Almanac, as it writes them. */
const NAVIGATION = "Acamar Achernar Acrux Adhara Aldebaran Alioth Alkaid Al_Na'ir Alnilam Alphard Alphecca Alpheratz Altair Ankaa Antares Arcturus Atria Avior Bellatrix Betelgeuse Canopus Capella Deneb Denebola Diphda Dubhe Elnath Eltanin Enif Fomalhaut Gacrux Gienah Hadar Hamal Kaus_Australis Kochab Markab Menkar Menkent Miaplacidus Mirfak Nunki Peacock Pollux Procyon Rasalhague Regulus Rigel Rigil_Kentaurus Sabik Schedar Shaula Sirius Spica Suhail Vega Zubenelgenubi".split(' ').map((s) => s.replace('_', ' '));
/** Where the catalogue has another name, or one name for two stars. */
const HIPPARCOS = { "Al Na'ir": '109268', Markab: '113963', Menkar: '14135', Schedar: '3179', Zubenelgenubi: '72622' };
/** Fainter stars get no name on the chart, unless navigators use them. */
const NAMED = 2.5;
/** How well known: 1 is for the shapes that everybody looks for, 3 for faint ones. The catalogue knows no sailors. */
const RANKS = { Cru: 1, Lyr: 1, UMi: 1, Crv: 2, Del: 2, Gru: 2, Lep: 2, Ser: 2, Cam: 3, CVn: 3, Mon: 3 };
/** Names that no star map has. */
const ODD = ['Men', 'Navi', 'Regor'];

async function chart() {
  const [names, shapes, stars, starNames] = await Promise.all(['constellations.json', 'constellations.lines.json', 'stars.6.json', 'starnames.json'].map(read));
  const constellations = new Map();
  for (const { id, properties, geometry } of names.features) {
    const at = [ra(geometry.coordinates[0]), dec(geometry.coordinates[1])];
    // The Serpent has two parts. Its name goes to the head.
    if (!constellations.has(id)) constellations.set(id, { id, name: { Ser: 'Serpens', CrA: 'Corona Australis' }[id] ?? properties.name, rank: RANKS[id] ?? Number(properties.rank), at, lines: [] });
  }
  for (const { id, geometry } of shapes.features) for (const line of geometry.coordinates) constellations.get(id).lines.push(line.flatMap(([x, y]) => [ra(x), dec(y)]));

  const seen = new Map(stars.features.map(({ id, properties, geometry }) => [String(id), [ra(geometry.coordinates[0]), dec(geometry.coordinates[1]), properties.mag]]));
  const listed = NAVIGATION.map((name) => {
    const hip = HIPPARCOS[name] ?? Object.keys(starNames).find((key) => starNames[key].name === name);
    if (!seen.has(hip)) throw new Error(`no star called ${name}`);
    return [hip, name];
  });
  const byNumber = new Map(listed);
  const named = Object.entries(starNames).filter(([hip, { name }]) => name && !ODD.includes(name) && !byNumber.has(hip) && seen.get(hip)?.[2] <= NAMED).map(([hip, { name }]) => [hip, name]);
  const list = [...listed, ...named].map(([hip, name]) => [name, ...seen.get(hip), byNumber.has(hip) ? 1 : 0, starNames[hip].c]).sort((a, b) => a[3] - b[3]);
  const file = JSON.stringify({ constellations: [...constellations.values()], stars: list });
  await writeFile(new URL('chart.json', OUT), file);
  console.log(`chart.json: ${constellations.size} constellations, ${list.length} named stars, ${(file.length / 1000).toFixed(0)} KB`);
}

// ---- Milky Way ------------------------------------------------------------

const [WIDTH, HEIGHT] = [2048, 1024];
/** How much each of the five outlines adds, from the faintest to the brightest. */
const LEVELS = [0.16, 0.2, 0.22, 0.22, 0.2];
/** Directions of the middle and of the north pole of our galaxy. */
const towards = (r, d) => [Math.sin(r * RAD) * Math.cos(d * RAD), Math.sin(d * RAD), Math.cos(r * RAD) * Math.cos(d * RAD)];
const [MIDDLE, POLE] = [towards(266.4, -28.94), towards(192.86, 27.13)];

/** An outline as a path. One that goes around the whole sky is closed over the north pole. */
function path(ring) {
  const line = [[ring[0][0], ring[0][1]]];
  for (const [lon, lat] of [...ring.slice(1), ring[0]]) {
    const before = line.at(-1)[0];
    line.push([before + ((((lon - before) % 360) + 540) % 360) - 180, lat]);
  }
  const around = Math.abs(line.at(-1)[0] - line[0][0]) > 180;
  if (around) line.push([line.at(-1)[0], 91], [line[0][0], 91]);
  return [-720, -360, 0, 360, 720].map((by) => `M${line.map(([x, y]) => `${(((x + by) / 360) * WIDTH).toFixed(1)},${(((90 - y) / 180) * HEIGHT).toFixed(1)}`).join('L')}Z`).join('');
}

/** Noise without a seam, from 0 to 1: made in space and read on the ball of the sky. */
function noise(x, y, z) {
  const lattice = (i, j, k) => {
    let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 2147483647);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  };
  const [i, j, k] = [x, y, z].map(Math.floor);
  const [u, v, w] = [x - i, y - j, z - k].map((t) => t * t * (3 - 2 * t));
  const mix = (a, b, t) => a + (b - a) * t;
  const row = (dj, dk) => mix(lattice(i, j + dj, k + dk), lattice(i + 1, j + dj, k + dk), u);
  return mix(mix(row(0, 0), row(1, 0), v), mix(row(0, 1), row(1, 1), v), w);
}
function cloudy(d, scale, octaves) {
  let [sum, size, all] = [0, 1, 0];
  for (let o = 0; o < octaves; o++) {
    sum += size * noise(...d.map((v) => v * scale * 2 ** o + o * 17.3));
    all += size;
    size *= 0.55;
  }
  return sum / all;
}
/** Small galaxies beside ours, which shine like loose pieces of the Milky Way: where they are, how wide in degrees, how bright. */
const GALAXIES = [[80, -69, 2.3, 0.5], [13.2, -72.8, 1.1, 0.42], [10.7, 41.3, 0.4, 0.4]];

const step = (from, to, v) => {
  const t = Math.min(1, Math.max(0, (v - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

async function milkyWay() {
  const { features } = await read('mw.json');
  const layers = await Promise.all(features.map(async ({ geometry }) => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}"><rect width="100%" height="100%"/><path fill="#fff" fill-rule="evenodd" d="${geometry.coordinates.flat().map(path).join('')}"/></svg>`;
    // Three side by side, so that the blur goes on across the seam.
    const flat = await sharp(Buffer.from(svg), { unlimited: true }).greyscale().raw().toBuffer();
    const wide = await sharp(flat, { raw: { width: WIDTH, height: HEIGHT, channels: 1 } }).extend({ left: 64, right: 64, extendWith: 'repeat' }).raw().toBuffer({ resolveWithObject: true });
    const soft = await sharp(wide.data, { raw: wide.info }).blur(9).extract({ left: 64, top: 0, width: WIDTH, height: HEIGHT }).greyscale().raw().toBuffer();
    return soft;
  }));
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const picture = Buffer.alloc(WIDTH * HEIGHT * 3);
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const at = y * WIDTH + x;
      const d = towards(((x + 0.5) / WIDTH) * 360, 90 - ((y + 0.5) / HEIGHT) * 180);
      const beside = GALAXIES.reduce((sum, [r, dc, wide, bright]) => {
        const apart = Math.acos(Math.min(1, dot(d, towards(r, dc)))) / RAD / wide;
        return sum + bright * Math.exp(-apart * apart);
      }, 0);
      const level = beside + layers.reduce((sum, layer, k) => sum + (layer[at] / 255) * LEVELS[k], 0);
      if (level < 0.002) continue;
      const near = 0.5 + 0.5 * dot(d, MIDDLE);
      const off = Math.abs(Math.asin(dot(d, POLE)) / RAD);
      // Clouds of stars, and before them dark lanes of dust close to the middle line.
      const stars = 0.45 + 1.1 * cloudy(d, 9, 5);
      const dust = step(0.5, 0.68, cloudy(d.map((v) => v + 5), 7, 5)) * Math.exp(-((off / 7) ** 2)) * (0.45 + 0.4 * near);
      const light = level ** 1.25 * stars * (1 - dust);
      const warm = step(0.45, 1, near) * (0.5 + 0.5 * level) + 0.35 * dust;
      const tint = [0.8 + 0.2 * warm, 0.87 - 0.02 * warm, 1 - 0.3 * warm];
      for (let c = 0; c < 3; c++) picture[at * 3 + c] = Math.min(255, Math.round(255 * light * tint[c] * 1.15));
    }
  }
  const { size } = await sharp(picture, { raw: { width: WIDTH, height: HEIGHT, channels: 3 } }).webp({ quality: 82 }).toFile(new URL('milky.webp', OUT).pathname);
  console.log(`milky.webp: ${(size / 1000).toFixed(0)} KB`);
}

await mkdir(OUT, { recursive: true });
await Promise.all([chart(), milkyWay()]);
