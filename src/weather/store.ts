import type { Band } from '../data/pack';
import type { Grid } from './grid';
import { LocalReader, type Reader } from './reader';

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

const RETRY_AFTER = 3000;
const GIVE_UP_AFTER = 30_000;
/** The two on screen, the next one for playing, and one to go back to. */
const KEEP_FRAMES = 4;

interface FileState {
  /** Settles when the reader has the file. */
  download?: Promise<void>;
  failedAt?: number;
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
  /** Steps on their way, so none is asked for twice. */
  private readonly making = new Set<string>();

  static async open(base: string, fetcher: typeof fetch = (...a) => fetch(...a), clock: () => number = () => performance.now(), reader: Reader = new LocalReader()): Promise<WeatherStore> {
    const res = await fetcher(`${base}manifest.json`);
    if (!res.ok) throw new Error(`the weather list did not load (${res.status})`);
    return new WeatherStore(base, (await res.json()) as Manifest, fetcher, clock, reader);
  }

  private constructor(
    private readonly base: string,
    manifest: Manifest,
    private readonly fetcher: typeof fetch,
    private readonly clock: () => number,
    private readonly reader: Reader,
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
    const { step, mix, time } = this.place(layer, ms);
    const a = this.frame(layer, step);
    const b = this.frame(layer, step + 1);
    if (a && b) {
      const pair: Pair = { a, b, mix, exact: true };
      this.lastGood.set(layer, pair);
      return pair;
    }
    const old = this.lastGood.get(layer) ?? this.nearest(layer, time);
    return old ? { ...old, exact: false } : null;
  }

  /** Downloads what will be needed at a time. */
  prefetch(layer: LayerId, ms: number): void {
    const { step } = this.place(layer, ms);
    const name = this.fileOf(layer, step);
    if (!this.resting(name)) this.download(name).catch(() => {});
  }

  /** Makes the frames around a time, so that pair() has them at once. */
  prepare(layer: LayerId, ms: number): void {
    const { step } = this.place(layer, ms);
    this.frame(layer, step);
    this.frame(layer, step + 1);
  }

  private place(layer: LayerId, ms: number): { step: number; mix: number; time: number } {
    const times = this.times[layer];
    const time = Math.min(times[times.length - 1], Math.max(times[0], ms));
    const step = Math.min(times.length - 2, Math.floor((time - times[0]) / (times[1] - times[0])));
    return { step, mix: (time - times[step]) / (times[step + 1] - times[step]), time };
  }

  /** The frame closest to a time, for a layer that has not been shown yet. */
  private nearest(layer: LayerId, ms: number): Pair | undefined {
    const [frame] = [...(this.frames.get(layer)?.values() ?? [])].sort((x, y) => Math.abs(x.time - ms) - Math.abs(y.time - ms));
    return frame && { a: frame, b: frame, mix: 0, exact: false };
  }

  private frame(layer: LayerId, step: number): Frame | undefined {
    const known = this.frames.get(layer);
    const frame = known?.get(step);
    if (!known || !frame) return void this.make(layer, step);
    // Put it last, so the first is always the one not used for longest.
    known.delete(step);
    known.set(step, frame);
    return frame;
  }

  private async make(layer: LayerId, step: number): Promise<void> {
    const key = `${layer} ${step}`;
    const name = this.fileOf(layer, step);
    if (this.making.has(key) || this.resting(name)) return;
    this.making.add(key);
    try {
      await this.download(name);
      const { width, height, bands, perFile } = this.layers[layer];
      const fields = await this.reader.frame(name, { layer, width, height, bands }, step % perFile);
      const known = this.frames.get(layer) ?? new Map<number, Frame>();
      this.frames.set(layer, known.set(step, { time: this.times[layer][step], ...fields }));
      if (known.size > KEEP_FRAMES) known.delete(known.keys().next().value!);
    } catch {
      this.failed(name);
    }
    this.making.delete(key);
    for (const tell of this.listeners) tell();
  }

  private fileOf(layer: LayerId, step: number): string {
    const { files, perFile } = this.layers[layer];
    return files[Math.floor(step / perFile)];
  }

  private file(name: string): FileState {
    const state = this.files.get(name) ?? {};
    this.files.set(name, state);
    return state;
  }

  /** A file that has just failed gets a moment before the next try. */
  private resting(name: string): boolean {
    const { failedAt } = this.file(name);
    return failedAt !== undefined && this.clock() - failedAt < RETRY_AFTER;
  }

  private failed(name: string): void {
    const file = this.file(name);
    file.download = undefined;
    file.failedAt = this.clock();
    this.failing = true;
  }

  private download(name: string): Promise<void> {
    const file = this.file(name);
    return (file.download ??= this.fetch(name).then(
      () => {
        file.failedAt = undefined;
        this.failing = false;
      },
      (error) => {
        this.failed(name);
        throw error;
      },
    ));
  }

  private async fetch(name: string): Promise<void> {
    const res = await this.fetcher(this.base + name, { signal: AbortSignal.timeout(GIVE_UP_AFTER) });
    if (!res.ok) throw new Error(`${res.status} for ${name}`);
    this.reader.add(name, await res.arrayBuffer());
  }
}
