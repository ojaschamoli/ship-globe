import { gunzip, restore, valuesOf, type Band } from '../data/pack';
import type { Grid } from './grid';

export type LayerId = 'wind' | 'waves' | 'swell' | 'currents' | 'rain' | 'clouds' | 'pressure';

/** The weather of one moment over the whole world. */
export interface Frame {
  time: number;
  /** What gets coloured: speed (m/s), height (m), rain (mm/h), cover (%), pressure (hPa). */
  value: Float32Array;
  /** Metres a second towards the east and the north: where it is going. */
  u?: Float32Array;
  v?: Float32Array;
  /** Waves and swell: seconds between crests. */
  period?: Float32Array;
  /** Clouds: how solid they look from space, in %. */
  seen?: Float32Array;
}

export interface Pair {
  a: Frame;
  b: Frame;
  /** 0 shows a, 1 shows b. */
  mix: number;
  /** False while the weather for the asked time is still on its way. */
  exact: boolean;
}

export interface LayerInfo extends Grid {
  source: string;
  run: string;
  bands: Band[];
  times: string[];
  perFile: number;
  files: string[];
}

interface Manifest {
  made: string;
  layers: Record<LayerId, LayerInfo>;
}

export type Unpack = (zipped: ArrayBuffer, width: number, height: number) => Promise<Uint8Array>;

const unpackHere: Unpack = async (zipped, width, height) => restore(await gunzip(zipped), width, height);

const RETRY_AFTER = 3000;
const GIVE_UP_AFTER = 30_000;
/** Unpacked files kept in memory (2 to 3 MB each). The zipped ones are all kept. */
const KEEP_OPEN = 10;
const KEEP_FRAMES = 3;
/** Waves in deep water travel 1.56 metres a second for every second of period. */
const WAVE_SPEED = 1.56;

interface FileState {
  zipped?: ArrayBuffer;
  plain?: Uint8Array;
  busy?: boolean;
  failedAt?: number;
  usedAt: number;
}

export class WeatherStore {
  readonly made: number;
  readonly layers: Record<LayerId, LayerInfo>;
  /** True after a download failed and until one succeeds again. */
  failing = false;

  private readonly times: Record<string, number[]> = {};
  private readonly files = new Map<string, FileState>();
  private readonly frames = new Map<LayerId, Map<number, Frame>>();
  private readonly lastGood = new Map<LayerId, Pair>();
  private readonly listeners = new Set<() => void>();
  private uses = 0;

  static async open(base: string, fetcher: typeof fetch = (...a) => fetch(...a), clock: () => number = () => performance.now(), unpack: Unpack = unpackHere): Promise<WeatherStore> {
    const res = await fetcher(`${base}manifest.json`);
    if (!res.ok) throw new Error(`the weather list did not load (${res.status})`);
    return new WeatherStore(base, (await res.json()) as Manifest, fetcher, clock, unpack);
  }

  private constructor(
    private readonly base: string,
    manifest: Manifest,
    private readonly fetcher: typeof fetch,
    private readonly clock: () => number,
    private readonly unpack: Unpack,
  ) {
    this.made = Date.parse(manifest.made);
    this.layers = manifest.layers;
    for (const [id, layer] of Object.entries(manifest.layers)) this.times[id] = layer.times.map((t) => Date.parse(t));
  }

  onChange(listener: () => void): void {
    this.listeners.add(listener);
  }

  range(layer: LayerId): [number, number] {
    const t = this.times[layer];
    return [t[0], t[t.length - 1]];
  }

  /** Holds a time inside the forecast. Wind sets the limits of the time slider. */
  clampTime(ms: number): number {
    const [first, last] = this.range('wind');
    return Math.min(last, Math.max(first, ms));
  }

  /** How long ago the forecast was calculated. */
  ageHours(now: number): number {
    return (now - Date.parse(this.layers.wind.run)) / 3_600_000;
  }

  /** The two frames around a time, or the last ones that worked, or null at the very start. */
  pair(layer: LayerId, ms: number): Pair | null {
    const times = this.times[layer];
    const last = times.length - 1;
    const t = Math.min(times[last], Math.max(times[0], ms));
    const i = Math.min(last - 1, Math.floor((t - times[0]) / (times[1] - times[0])));
    const a = this.frame(layer, i);
    const b = this.frame(layer, i + 1);
    if (a && b) {
      const pair: Pair = { a, b, mix: (t - times[i]) / (times[i + 1] - times[i]), exact: true };
      this.lastGood.set(layer, pair);
      return pair;
    }
    const old = this.lastGood.get(layer) ?? this.nearestOpen(layer, t);
    return old ? { ...old, exact: false } : null;
  }

  /** The loaded moment closest to a time, for a layer that has not been shown yet. */
  private nearestOpen(layer: LayerId, ms: number): Pair | undefined {
    const { files, perFile } = this.layers[layer];
    const open = this.times[layer]
      .map((time, step) => ({ step, gap: Math.abs(time - ms) }))
      .filter(({ step }) => this.files.get(files[Math.floor(step / perFile)])?.plain)
      .sort((x, y) => x.gap - y.gap)[0];
    const frame = open && this.frame(layer, open.step);
    return frame && { a: frame, b: frame, mix: 0, exact: false };
  }

  /** Starts loading what will be needed at a time, without unpacking it into frames. */
  prefetch(layer: LayerId, ms: number): void {
    const times = this.times[layer];
    if (ms > times[times.length - 1]) return;
    const step = Math.max(0, Math.floor((ms - times[0]) / (times[1] - times[0])));
    this.plain(layer, Math.floor(step / this.layers[layer].perFile));
  }

  private frame(layer: LayerId, step: number): Frame | undefined {
    const known = this.frames.get(layer) ?? new Map<number, Frame>();
    this.frames.set(layer, known);
    let frame = known.get(step);
    if (!frame) {
      const info = this.layers[layer];
      const file = Math.floor(step / info.perFile);
      const plain = this.plain(layer, file);
      if (!plain) return undefined;
      const cells = info.width * info.height;
      const start = (step - file * info.perFile) * info.bands.length * cells;
      const bands = info.bands.map((band, b) => valuesOf(plain.subarray(start + b * cells, start + (b + 1) * cells), band));
      frame = { time: this.times[layer][step], ...fields(layer, bands) };
    }
    // Put it last, so the first is always the one not used for longest.
    known.delete(step);
    known.set(step, frame);
    if (known.size > KEEP_FRAMES) known.delete(known.keys().next().value!);
    return frame;
  }

  private plain(layer: LayerId, file: number): Uint8Array | undefined {
    const info = this.layers[layer];
    const name = info.files[file];
    if (!name) return undefined;
    const state = this.files.get(name) ?? { usedAt: 0 };
    this.files.set(name, state);
    state.usedAt = ++this.uses;
    if (!state.plain && !state.busy && !(state.failedAt !== undefined && this.clock() - state.failedAt < RETRY_AFTER)) void this.load(name, state, info);
    return state.plain;
  }

  private async load(name: string, state: FileState, info: LayerInfo): Promise<void> {
    state.busy = true;
    try {
      if (!state.zipped) {
        const res = await this.fetcher(this.base + name, { signal: AbortSignal.timeout(GIVE_UP_AFTER) });
        if (!res.ok) throw new Error(`${res.status} for ${name}`);
        state.zipped = await res.arrayBuffer();
      }
      state.plain = await this.unpack(state.zipped, info.width, info.height);
      state.failedAt = undefined;
      this.failing = false;
      this.forgetOldest();
    } catch {
      // A file that cannot be opened is fetched again next time.
      state.zipped = undefined;
      state.failedAt = this.clock();
      this.failing = true;
    } finally {
      state.busy = false;
    }
    for (const tell of this.listeners) tell();
  }

  private forgetOldest(): void {
    const open = [...this.files.values()].filter((s) => s.plain).sort((a, b) => a.usedAt - b.usedAt);
    for (const state of open.slice(0, Math.max(0, open.length - KEEP_OPEN))) state.plain = undefined;
  }
}

function fields(layer: LayerId, bands: Float32Array[]): Omit<Frame, 'time'> {
  const cells = bands[0].length;
  switch (layer) {
    case 'wind':
    case 'currents': {
      const [u, v] = bands;
      const value = new Float32Array(cells);
      for (let i = 0; i < cells; i++) value[i] = Math.sqrt(u[i] * u[i] + v[i] * v[i]);
      return { value, u, v };
    }
    case 'waves':
    case 'swell': {
      const [value, from, period] = bands;
      const u = new Float32Array(cells);
      const v = new Float32Array(cells);
      for (let i = 0; i < cells; i++) {
        const speed = value[i] > 0 && period[i] > 0 ? period[i] * WAVE_SPEED : value[i] * 0;
        const towards = ((from[i] + 180) * Math.PI) / 180;
        u[i] = Math.sin(towards) * speed;
        v[i] = Math.cos(towards) * speed;
      }
      return { value, u, v, period };
    }
    case 'clouds':
      return { value: bands[0], seen: bands[1] };
    case 'pressure': {
      const [whole, part] = bands;
      return { value: whole.map((x, i) => x + part[i]) };
    }
    case 'rain':
      return { value: bands[0] };
  }
}
