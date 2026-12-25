import { Catalogue, runsOf, type Run, type Runs, type StepFile } from './catalogue';
import { gridFor, nativeGrid, windowOf, type Box, type Grid } from './grid';
import { Changed, OmFile, type Way, type Window } from './om-file';
import type { SavePlan } from './plan';
import { Refused, type Server } from './server';
import { shape, type Fields } from './shape';
import { EVERY, MODELS, recipeOf, type LayerId, type ModelId, type Opinion } from './sources';
import type { Vault } from './vault';

const HOUR = 3_600_000;
const PATIENCE = 1800;
/** Bytes of opened files kept in memory. */
const MEMORY = 48_000_000;
/** Steps saved side by side. Each needs several answers one after the other. */
const LANES = 4;
/** Requests for the values of one step. For the screen few and large ones, because every new connection takes a while. */
const FAST = 4;
/** Ahead of time, more of them read less of what lies in between: a third of the data. */
const FRUGAL = 12;
/** Cells of the lines of pressure, in degrees. Smaller ones only make the lines nervous. */
const PRESSURE_CELL = 1;

/** The weather to show: one layer at one of its steps, for a part of the world. */
export interface Ask {
  layer: LayerId;
  opinion: Opinion;
  time: number;
  box: Box;
  /** Not on the screen yet: lets everything else go first. */
  later?: boolean;
}

export interface Frame extends Fields {
  time: number;
  grid: Grid;
  /** Whose forecast it is, and when that began. */
  model: ModelId;
  run: number;
  /** From the device, because the server did not answer. It may be older than others, or have holes. */
  saved: boolean;
}

/** Everything of a frame that takes memory. */
export const fieldsOf = ({ value, u, v, period, mid, high, own }: Fields): (Float32Array | Uint8Array)[] => [value, u, v, period, mid, high, own].filter((f) => f !== undefined);

export interface Saved {
  at: number;
  /** What it cost. */
  bytes: number;
  /** False when the connection was lost on the way, or when there was nothing. The save before stays then. */
  complete: boolean;
  /** What matters most is there until this time, and the rest until the other. */
  until: number;
  restUntil: number;
  box: Box;
}

interface Lists {
  runs: Runs;
  /** Forecasts no longer in use, of which something is still on the device. */
  older: Runs;
}

/** Makes layers out of the public forecast files, or out of what the device has kept of them. */
export class WeatherSource {
  /** Which file has which step. */
  catalogue = new Catalogue({}, 0);
  private lists?: Lists;
  /** Opened files, the last used at the end. */
  private readonly files = new Map<string, OmFile>();

  /**
   * @param patience milliseconds before a saved forecast is shown in place of one that is on its way
   * @param runs hears whenever there are other forecasts than before
   */
  constructor(
    private readonly server: Server,
    private readonly vault: Vault,
    private readonly now: () => number,
    private readonly options: { patience?: number; runs?: (runs: Runs) => void } = {},
  ) {}

  get runs(): Runs {
    return this.lists?.runs ?? {};
  }

  /** Looks for new forecasts. The first time, those of the last visit are there at once. False when the server did not answer. */
  async refresh(): Promise<boolean> {
    const { runs: tell } = this.options;
    if (!this.lists) {
      const known = await this.vault.note<Lists>('lists');
      this.use(known ?? { runs: {}, older: {} });
      if (known) tell?.(this.runs);
    }
    let news = false;
    const answered = await Promise.all(
      (Object.keys(MODELS) as ModelId[]).map(async (model) => {
        const fresh = await runsOf(model, (path) => this.server.list(path), this.now()).catch(() => null);
        const { runs, older } = this.lists!;
        const had = runs[model] ?? [];
        if (!fresh) return false;
        if (same(fresh, had)) return true;
        const gone = [...had, ...(older[model] ?? [])].filter((run) => !fresh.some((f) => f.at === run.at));
        this.use({ runs: { ...runs, [model]: fresh }, older: { ...older, [model]: gone } });
        news = true;
        tell?.(this.runs);
        return true;
      }),
    );
    if (news) await this.remember();
    return answered.includes(true);
  }

  /**
   * The weather for one step. Fails when neither the server nor the device has any.
   * @param early gets a saved forecast if the server takes long. The one that is returned comes after it.
   */
  async frame(ask: Ask, { early, signal }: { early?: (frame: Frame) => void; signal?: AbortSignal } = {}): Promise<Frame> {
    let over = false;
    const hurry = async (): Promise<void> => {
      const frame = await this.kept(ask);
      if (frame && !over) early!(frame);
    };
    const timer = early && setTimeout(() => void hurry(), this.server.lost ? 0 : (this.options.patience ?? PATIENCE));
    try {
      const file = this.catalogue.file(ask.layer, ask.opinion, ask.time);
      if (!file) throw new Error('no forecast has this time');
      return await this.fresh(file, ask, signal);
    } catch (error) {
      signal?.throwIfAborted();
      const frame = await this.kept(ask);
      if (!frame) throw error;
      return frame;
    } finally {
      over = true;
      clearTimeout(timer);
    }
  }

  /** Puts a forecast on the device, to be there without a connection. What is there already costs nothing. */
  async save({ box, steps, first, limit }: SavePlan, { tell, signal }: { tell?: (share: number) => void; signal?: AbortSignal } = {}): Promise<Saved> {
    const paths = new Set<string>();
    const done = new Set<number>();
    let bytes = 0;
    let lost = false;
    let next = 0;
    let finished = 0;
    const lane = async (): Promise<void> => {
      while (next < steps.length && !lost && bytes < limit) {
        const step = next++;
        const { layer, time } = steps[step];
        const file = this.catalogue.file(layer, 'first', time);
        try {
          if (file) {
            const { model, vars } = recipeOf(layer, 'first');
            await this.twice(file, (om) => om.save(vars, windowIn(box, model).window, { signal, spent: (n) => (bytes += n) }));
            paths.add(file.path);
            done.add(step);
          }
        } catch (error) {
          // A file that is not there leaves a gap. Anything else goes wrong for all of them.
          if (!(error instanceof Refused)) lost = true;
        }
        tell?.(++finished / steps.length);
      }
    };
    await Promise.all(Array.from({ length: LANES }, lane));

    /** The last time that is there with everything before it. */
    const reach = (from: number, to: number): number => {
      const range = steps.slice(from, to).map(({ time }, i) => ({ time, here: done.has(from + i) }));
      const gap = Math.min(...range.filter((s) => !s.here).map((s) => s.time));
      return Math.max(0, ...range.filter((s) => s.here && s.time < gap).map((s) => s.time));
    };
    const until = reach(0, first);
    const saved: Saved = { at: this.now(), bytes, complete: !lost && until > 0, until, restUntil: reach(first, steps.length), box };
    if (saved.complete) {
      await this.vault.keep([...paths]);
      await this.vault.setNote('saved', saved);
    }
    return saved;
  }

  /** From the server, as far as it is not on the device. */
  private async fresh(file: StepFile, ask: Ask, signal?: AbortSignal): Promise<Frame> {
    const { model, vars } = recipeOf(ask.layer, ask.opinion);
    const at = windowIn(ask.box, model);
    const way: Way = { later: ask.later, signal, most: ask.later ? FRUGAL : FAST };
    const raw = await this.twice(file, (om) => om.read(vars, at.window, way));
    return { ...this.made(ask, raw, at.grid(), file.hours), time: ask.time, model, run: file.run, saved: false };
  }

  /** The best the device has: the step itself, or the mean of the steps on both sides of it. */
  private async kept(ask: Ask): Promise<Frame | null> {
    const files = (await this.vault.files()).map((f) => placeOf(f.path)).filter((f) => f !== null);
    // The second opinion is not saved. The first one is better than none.
    const models = new Set([recipeOf(ask.layer, ask.opinion).model, recipeOf(ask.layer, 'first').model]);
    for (const model of models) {
      const mine = files.filter((f) => f.model === model).sort((a, b) => b.run - a.run);
      const at = (time: number): Promise<Frame | null> => this.fullest({ ...ask, time }, model, mine.filter((f) => f.time === time));
      const exact = await at(ask.time);
      if (exact) return exact;
      const times = [...new Set(mine.map((f) => f.time))].sort((a, b) => a - b);
      const longest = EVERY[ask.layer][1] * HOUR;
      const first = async (from: number[]): Promise<Frame | null> => {
        for (const time of from) {
          const frame = await at(time);
          if (frame) return frame;
        }
        return null;
      };
      const before = await first(times.filter((t) => t < ask.time && t > ask.time - longest).reverse());
      const after = before && (await first(times.filter((t) => t > ask.time && t <= before.time + longest)));
      if (after) return { ...before, ...between(before, after, (ask.time - before.time) / (after.time - before.time)), time: ask.time, run: Math.min(before.run, after.run) };
    }
    return null;
  }

  /** One step out of the files that have it: the one with the fewest holes, or else the newest. */
  private async fullest(ask: Ask, model: ModelId, files: Place[]): Promise<Frame | null> {
    let best: { raw: Float32Array[]; grid: Grid; file: Place; holes: number } | null = null;
    const vars = Object.values({ a: recipeOf(ask.layer, ask.opinion), b: recipeOf(ask.layer, 'first') }).find((r) => r.model === model)!.vars;
    for (const file of files) {
      if (best?.holes === 0) break;
      if (ask.layer === 'rain' && !this.hoursOf(file)) continue;
      const at = windowIn(ask.box, model);
      // Opened afresh, because the scheduled saver writes into the same store.
      const raw = await new OmFile(file.path, MODELS[model].tail, this.server, this.vault).recall(vars, at.window);
      if (!raw) continue;
      const holes = raw[0].reduce((sum, v) => sum + (v === v ? 0 : 1), 0);
      if (!best || holes < best.holes) best = { raw, grid: at.grid(), file, holes };
    }
    return best && { ...this.made(ask, best.raw, best.grid, this.hoursOf(best.file)), time: ask.time, model, run: best.file.run, saved: true };
  }

  /** Hours that a step stands for, also in an older run. */
  private hoursOf({ model, run, time }: Place): number {
    const { runs, older } = this.lists ?? { runs: {}, older: {} };
    const times = [...(runs[model] ?? []), ...(older[model] ?? [])].find((r) => r.at === run)?.times ?? [];
    const step = times.indexOf(time);
    return step > 0 ? (time - times[step - 1]) / HOUR : 0;
  }

  private made({ layer, box }: Ask, raw: Float32Array[], from: Grid, hours: number): Fields & { grid: Grid } {
    const grid = gridFor(box, Math.max(from.lonStep, layer === 'pressure' ? PRESSURE_CELL : 0));
    return { grid, ...shape(layer, raw, from, grid, hours) };
  }

  /** Works on a file, and once more if it was replaced on the server in between. */
  private async twice<T>(file: StepFile, work: (om: OmFile) => Promise<T>): Promise<T> {
    const om = this.open(file);
    try {
      return await work(om);
    } catch (error) {
      if (!(error instanceof Changed)) throw error;
      return work(om);
    }
  }

  private open({ path, model }: StepFile): OmFile {
    const file = this.files.get(path) ?? new OmFile(path, MODELS[model].tail, this.server, this.vault);
    this.files.delete(path);
    let size = file.size;
    for (const [name, other] of [...this.files].reverse()) if ((size += other.size) > MEMORY) this.files.delete(name);
    this.files.set(path, file);
    return file;
  }

  private use(lists: Lists): void {
    this.lists = lists;
    this.catalogue = new Catalogue(lists.runs, this.now());
  }

  /** Writes down the lists for the next start, without the forecasts of which nothing is left. */
  private async remember(): Promise<void> {
    const here = new Set((await this.vault.files()).map((f) => placeOf(f.path)).map((f) => f && `${f.model} ${f.run}`));
    const { runs, older } = this.lists!;
    const left = Object.entries(older).map(([model, list]) => [model, list.filter((run) => here.has(`${model} ${run.at}`))]);
    this.lists = { runs, older: Object.fromEntries(left) };
    await this.vault.setNote('lists', this.lists);
  }
}

const same = (a: Run[], b: Run[]): boolean => a.length === b.length && a.every((run, i) => run.at === b[i].at && run.times.length === b[i].times.length);

/** The cells of a box in the files of a model. Where they lie is known once a file is open. */
function windowIn(box: Box, model: ModelId): { window: Window; grid: () => Grid } {
  let grid: Grid;
  return {
    window: (height, width) => {
      const found = windowOf(nativeGrid(MODELS[model].cells, height, width), box);
      grid = found.grid;
      return found.cells;
    },
    grid: () => grid,
  };
}

interface Place {
  path: string;
  model: ModelId;
  run: number;
  time: number;
}

/** What a file is, by its name. */
function placeOf(path: string): Place | null {
  const [, model, y, m, d, h, day, hour, minute] = /^(\w+)\/(\d+)\/(\d+)\/(\d+)\/(\d\d)00Z\/([\d-]+)T(\d\d)(\d\d)\.om$/.exec(path) ?? [];
  if (!(model in MODELS)) return null;
  return { path, model: model as ModelId, run: Date.parse(`${y}-${m}-${d}T${h}:00:00Z`), time: Date.parse(`${day}T${hour}:${minute}:00Z`) };
}

function between(a: Fields, b: Fields, mix: number): Fields {
  const both = (x: Float32Array, y: Float32Array): Float32Array => x.map((v, i) => v * (1 - mix) + y[i] * mix);
  return {
    value: both(a.value, b.value),
    u: a.u && both(a.u, b.u!),
    v: a.v && both(a.v, b.v!),
    mid: a.mid && both(a.mid, b.mid!),
    high: a.high && both(a.high, b.high!),
    // Swell that comes or goes has its period in one of the two only.
    period: a.period?.map((s, i) => (s !== s ? b.period![i] : b.period![i] !== b.period![i] ? s : s * (1 - mix) + b.period![i] * mix)),
    own: a.own?.map((yes, i) => yes & b.own![i]),
  };
}
