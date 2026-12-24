// Fetches the newest long forecast and writes it as small files the page can read.
// Run: npm run data:weather        Output: public/data/weather/
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { OmDataType, OmFileReader } from '@openmeteo/file-reader';
import sharp from 'sharp';
import { planesOf } from '../src/data/pack.ts';

const HOST = 'https://openmeteo.s3.amazonaws.com';
const DONE = new URL('../public/data/weather/', import.meta.url);
/** Takes the place of the last forecast only when it is complete. */
const OUT = new URL('../node_modules/.weather/', import.meta.url);
const HOUR = 3_600_000;
const DAYS = 10;
const PER_FILE = 4;

/** factor: how many source cells make one of ours. every: hours between steps. */
const LAYERS = {
  wind: { model: 'ecmwf_ifs025', vars: ['wind_u_component_10m', 'wind_v_component_10m'], factor: 2 },
  clouds: { model: 'ecmwf_ifs025', vars: ['cloud_cover', 'cloud_cover_low', 'cloud_cover_mid', 'cloud_cover_high'], factor: 2 },
  rain: { model: 'ecmwf_ifs025', vars: ['precipitation'], factor: 2 },
  pressure: { model: 'ecmwf_ifs025', vars: ['pressure_msl'], factor: 4 },
  waves: { model: 'ecmwf_wam025', vars: ['wave_height', 'wave_direction', 'wave_period'], factor: 2, sea: true },
  swell: { model: 'ncep_gfswave025', vars: ['swell_wave_height', 'swell_wave_direction', 'swell_wave_period', 'wave_height'], factor: 2, sea: true },
  currents: { model: 'meteofrance_currents', vars: ['ocean_u_current', 'ocean_v_current'], factor: 3, sea: true, every: 24 },
};
const SOURCES = {
  ecmwf_ifs025: 'ECMWF (European model)',
  ecmwf_wam025: 'ECMWF (European wave model)',
  ncep_gfswave025: 'NOAA GFS (American wave model)',
  meteofrance_currents: 'Météo-France (Mercator ocean currents)',
};

// ---- fetching -------------------------------------------------------------

let running = 0;
const waiting = [];
async function limited(work) {
  if (running >= 16) await new Promise((go) => waiting.push(go));
  running++;
  try {
    return await work();
  } finally {
    running--;
    waiting.shift()?.();
  }
}

async function get(url, headers = {}) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await limited(() => fetch(url, { headers, signal: AbortSignal.timeout(40_000) }).then(async (r) => ({ ok: r.ok, status: r.status, size: r.headers, body: new Uint8Array(await r.arrayBuffer()) })));
      if (res.ok) return res;
      if (res.status === 404 || attempt === 4) throw new Error(`${res.status} for ${url}`);
    } catch (e) {
      if (attempt === 4 || String(e).includes('404')) throw e;
    }
    await new Promise((r) => setTimeout(r, attempt * 800));
  }
}

/** Reads parts of a remote file in blocks and keeps them, so nearby reads cost nothing. */
class RemoteFile {
  constructor(url, block = 1 << 18) {
    this.url = url;
    this.block = block;
    this.blocks = new Map();
  }
  async count() {
    this.size ??= get(this.url, { Range: 'bytes=0-0' }).then((r) => Number(r.size.get('content-range').split('/')[1]));
    return this.size;
  }
  part(i) {
    if (!this.blocks.has(i)) {
      const from = i * this.block;
      this.blocks.set(i, get(this.url, { Range: `bytes=${from}-${from + this.block - 1}` }).then((r) => r.body));
    }
    return this.blocks.get(i);
  }
  async getBytes(offset, size) {
    const first = Math.floor(offset / this.block);
    const last = Math.floor((offset + size - 1) / this.block);
    const parts = await Promise.all(Array.from({ length: last - first + 1 }, (_, k) => this.part(first + k)));
    const out = new Uint8Array(size);
    parts.forEach((p, k) => {
      const start = (first + k) * this.block - offset;
      const from = Math.max(0, -start);
      out.set(p.subarray(from, Math.min(p.length, size - start)), Math.max(0, start));
    });
    return out;
  }
  async close() {
    this.blocks.clear();
  }
}

const stamp = (t) => new Date(t).toISOString();
const fileName = (t) => stamp(t).slice(0, 16).replace(':', '');

/** Newest finished run that reaches the last time we want. */
async function newestRun(model, lastTime) {
  for (let t = Math.floor(Date.now() / (6 * HOUR)) * 6 * HOUR, tries = 0; tries < 12; t -= 6 * HOUR, tries++) {
    const day = stamp(t).slice(0, 10).replaceAll('-', '/');
    const base = `${HOST}/data_spatial/${model}/${day}/${stamp(t).slice(11, 13)}00Z/`;
    try {
      const meta = JSON.parse(new TextDecoder().decode((await get(`${base}meta.json`)).body));
      const last = Date.parse(meta.valid_times.at(-1));
      if (meta.completed && last >= lastTime) return { base, run: t };
    } catch {
      /* not published yet: try the one before */
    }
  }
  throw new Error(`no finished run of ${model}`);
}

// ---- shaping --------------------------------------------------------------

/** Weighted mean of the source cells around each of ours. Empty cells are left out. */
function shrink(src, sw, sh, factor) {
  const width = sw / factor;
  const height = (sh - 1) / factor + 1;
  const out = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sum = 0;
      let weight = 0;
      for (let dy = 1 - factor; dy < factor; dy++) {
        const row = y * factor + dy;
        if (row < 0 || row >= sh) continue;
        const wy = factor - Math.abs(dy);
        for (let dx = 1 - factor; dx < factor; dx++) {
          const v = src[row * sw + ((x * factor + dx + sw) % sw)];
          if (Number.isNaN(v)) continue;
          const w = wy * (factor - Math.abs(dx));
          sum += v * w;
          weight += w;
        }
      }
      out[y * width + x] = weight ? sum / weight : NaN;
    }
  }
  return { field: out, width, height };
}

/** Carries sea values a little way inland, so colours reach the coast without gaps. */
function growSea(field, width, height, passes = 2) {
  let now = field;
  for (let p = 0; p < passes; p++) {
    const next = now.slice();
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (!Number.isNaN(now[y * width + x])) continue;
        let sum = 0;
        let n = 0;
        for (let dy = -1; dy <= 1; dy++) {
          if (y + dy < 0 || y + dy >= height) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const v = now[(y + dy) * width + ((x + dx + width) % width)];
            if (!Number.isNaN(v)) (sum += v), n++;
          }
        }
        if (n) next[y * width + x] = sum / n;
      }
    }
    now = next;
  }
  return now;
}

const RAD = Math.PI / 180;

/** Turns the raw fields of one time into the bands we store. */
function shape(id, raw, sw, sh, layer, leadHours) {
  const small = (field) => {
    const s = shrink(field, sw, sh, layer.factor);
    return layer.sea ? growSea(s.field, s.width, s.height) : s.field;
  };
  if (id === 'waves' || id === 'swell') {
    // Both models write a wave height of exactly 0 for lakes and sea ice: no data there.
    const [all, from, period, waves = all] = raw;
    const height = all.map((h, i) => (waves[i] > 0 ? h : NaN));
    // A place without swell has no direction or period to add to the average.
    const real = (field) => field.map((v, i) => (height[i] > 0 ? v : NaN));
    // Directions are averaged as arrows, so 350 and 10 give 0 and not 180.
    const e = small(real(from.map((d) => Math.sin(d * RAD))));
    const n = small(real(from.map((d) => Math.cos(d * RAD))));
    return [small(height), e.map((x, i) => (Math.atan2(x, n[i]) / RAD + 360) % 360), small(real(period)).map((s) => Math.min(s, 22))];
  }
  if (id === 'clouds') {
    const [total, low, mid, high] = raw.map(small);
    // How solid the cloud looks from above: thin high cloud hides little.
    const seen = total.map((_, i) => 100 * (1 - (1 - 0.009 * low[i]) * (1 - 0.0075 * mid[i]) * (1 - 0.0035 * high[i])));
    return [total, seen];
  }
  if (id === 'rain') {
    // The file holds millimetres since the step before: 3 hours at first, 6 after day six.
    const hours = leadHours <= 144 ? 3 : 6;
    return [small(raw[0]).map((mm) => Math.max(0, mm / hours))];
  }
  if (id === 'pressure') {
    const hPa = small(raw[0]);
    return [hPa.map(Math.floor), hPa.map((p) => p - Math.floor(p))];
  }
  return raw.map(small);
}

function bandsFor(id, frames) {
  const top = (b) => frames.reduce((m, f) => f[b].reduce((n, v) => (v > n ? v : n), m), 0);
  const both = () => {
    const limit = Math.ceil(frames.reduce((m, f) => f.reduce((n, band) => band.reduce((k, v) => (Math.abs(v) > k ? Math.abs(v) : k), n), m), 0) * 10) / 10;
    return [{ min: -limit, max: limit }, { min: -limit, max: limit }];
  };
  const upTo = (b, extra = {}) => ({ min: 0, max: Math.ceil(top(b) * 10) / 10, ...extra });
  if (id === 'waves' || id === 'swell') return [upTo(0, { power: 1.5 }), { min: 0, max: 360, wrap: true, levels: 120 }, upTo(2, { levels: 90 })];
  if (id === 'clouds') return [{ min: 0, max: 100, levels: 40 }, { min: 0, max: 100, levels: 40 }];
  if (id === 'rain') return [upTo(0, { power: 2 })];
  if (id === 'pressure') return [{ min: 880, max: 1134 }, { min: 0, max: 1 }];
  return both();
}

// ---- one layer ------------------------------------------------------------

async function build(id, firstTime) {
  const layer = LAYERS[id];
  const every = (layer.every ?? 6) * HOUR;
  // Currents end after about nine days, so accept a run that gets that far.
  const wanted = id === 'currents' ? 8 * 24 * HOUR : DAYS * 24 * HOUR;
  const { base, run } = await newestRun(layer.model, firstTime + wanted);
  const times = Array.from({ length: wanted / every + 1 }, (_, i) => firstTime + i * every);
  let dims;
  const frames = await Promise.all(
    times.map(async (t) => {
      const file = new RemoteFile(`${base}${fileName(t)}.om`, layer.model === 'ecmwf_ifs025' ? 1 << 18 : 1 << 22);
      const reader = await OmFileReader.create(file);
      const raw = await Promise.all(
        layer.vars.map(async (name) => {
          const child = await reader.getChildByName(name);
          if (!child) throw new Error(`${name} is missing from ${file.url}`);
          dims = child.getDimensions();
          return child.read({ type: OmDataType.FloatArray, ranges: dims.map((n) => ({ start: 0, end: n })) });
        }),
      );
      const [sh, sw] = dims;
      const shaped = shape(id, raw, sw, sh, layer, (t - run) / HOUR);
      await file.close();
      return shaped;
    }),
  );
  const [sh, sw] = dims;
  const width = sw / layer.factor;
  const height = (sh - 1) / layer.factor + 1;
  const bands = bandsFor(id, frames);
  const files = [];
  let bytes = 0;
  await Promise.all(
    Array.from({ length: Math.ceil(times.length / PER_FILE) }, async (_, n) => {
      const maps = planesOf(frames.slice(n * PER_FILE, (n + 1) * PER_FILE), bands);
      const packed = await sharp(maps, { raw: { width, height: maps.length / width, channels: 1 }, limitInputPixels: false }).toColourspace('b-w').png({ compressionLevel: 9, adaptiveFiltering: true }).toBuffer();
      files[n] = `${id}-${String(n).padStart(2, '0')}.png`;
      bytes += packed.length;
      await writeFile(new URL(files[n], OUT), packed);
    }),
  );
  console.log(`${id.padEnd(9)} ${times.length} steps ${width}x${height} run ${stamp(run).slice(0, 13)}Z ${(bytes / 1e6).toFixed(1)} MB  ${JSON.stringify(bands)}`);
  // The currents grid starts at 80 south; the others at the pole.
  const latStep = 180 / (sw / 2) * layer.factor;
  return {
    source: SOURCES[layer.model],
    run: stamp(run),
    width,
    height,
    lat0: 90 - latStep * (height - 1),
    latStep,
    lon0: -180,
    lonStep: 360 / width,
    bands,
    times: times.map(stamp),
    perFile: PER_FILE,
    files,
  };
}

await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
const firstTime = Math.floor(Date.now() / (6 * HOUR)) * 6 * HOUR;
const ids = Object.keys(LAYERS);
const built = await Promise.all(ids.map((id) => build(id, id === 'currents' ? Math.floor(firstTime / (24 * HOUR)) * 24 * HOUR : firstTime)));
await writeFile(new URL('manifest.json', OUT), JSON.stringify({ made: stamp(Date.now()), layers: Object.fromEntries(ids.map((id, i) => [id, built[i]])) }));
await rm(DONE, { recursive: true, force: true });
await rename(OUT, DONE);
console.log('done');
