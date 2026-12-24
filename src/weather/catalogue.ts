import { EVERY, MODELS, recipeOf, type LayerId, type ModelId, type Opinion } from './sources';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** How far the time slider reaches. */
export const DAYS = 10;
/** The first days have steps closer together. */
const CLOSE_DAYS = 3;
/** Every model starts a new run at these hours. */
const RUN_EVERY = 6 * HOUR;
/** How many runs back the last long one is looked for. */
const LOOK_BACK = 3;

/** One finished forecast of a model. */
export interface Run {
  /** The time it starts from. */
  at: number;
  /** The times it has a file for. */
  times: number[];
}

/** The forecasts in use: the newest run of each model, and the last long one if the newest ends early. */
export type Runs = Partial<Record<ModelId, Run[]>>;

export interface StepFile {
  model: ModelId;
  /** Where it is on the server, after the address all have in common. */
  path: string;
  run: number;
  /** Hours since the step before in the same run. Rain is counted over them. */
  hours: number;
}

const folder = (model: ModelId, run: number): string => {
  const text = new Date(run).toISOString();
  return `${model}/${text.slice(0, 10).replaceAll('-', '/')}/${text.slice(11, 13)}00Z`;
};

/** Reads the server's list of one run. Anything else, such as the login page of a WiFi, is refused. */
function runFrom(list: unknown): Run {
  const { completed, reference_time, valid_times } = (list ?? {}) as { completed?: unknown; reference_time?: unknown; valid_times?: unknown };
  const at = Date.parse(String(reference_time));
  const times = Array.isArray(valid_times) ? valid_times.map((t) => Date.parse(String(t))) : [];
  if (completed !== true || Number.isNaN(at) || !times.length || times.some(Number.isNaN)) throw new Error('no forecast list');
  return { at, times };
}

const end = (run: Run): number => run.times[run.times.length - 1];

/** The runs of a model to use now, the newest first. */
export async function runsOf(model: ModelId, get: (path: string) => Promise<unknown>, now: number): Promise<Run[]> {
  const newest = runFrom(await get(`${model}/latest.json`));
  if (!MODELS[model].long || end(newest) >= now + DAYS * DAY) return [newest];
  for (let back = 1; back <= LOOK_BACK; back++) {
    try {
      const older = runFrom(await get(`${folder(model, newest.at - back * RUN_EVERY)}/meta.json`));
      if (end(older) > end(newest)) return [newest, older];
    } catch {
      /* not there, or never finished: one further back may be */
    }
  }
  return [newest];
}

/** Which steps there are, and in which file each one is. */
export class Catalogue {
  constructor(
    readonly runs: Runs,
    private readonly now: number,
  ) {}

  /** The times of a layer, on whole hours of the day. @param wide for the whole planet, where steps are further apart */
  steps(layer: LayerId, opinion: Opinion = 'first', wide = false): number[] {
    const [close, far, planet] = EVERY[layer].map((hours) => hours * HOUR);
    if (wide) return this.between(layer, opinion, planet, planet);
    return this.between(layer, opinion, close, far);
  }

  private between(layer: LayerId, opinion: Opinion, close: number, far: number): number[] {
    const first = Math.floor(this.now / close) * close;
    const last = Math.ceil((this.now + DAYS * DAY) / far) * far;
    const steps: number[] = [];
    for (let time = first; time <= last; time += close) {
      if (time > first + CLOSE_DAYS * DAY && time % far) continue;
      if (this.file(layer, opinion, time)) steps.push(time);
    }
    return steps;
  }

  /** The file of a step, or null if no run has one for that time. */
  file(layer: LayerId, opinion: Opinion, time: number): StepFile | null {
    const { model } = recipeOf(layer, opinion);
    for (const run of this.runs[model] ?? []) {
      const step = run.times.indexOf(time);
      // Rain is what fell since the step before, so the first step has none.
      if (step < 0 || (layer === 'rain' && step === 0)) continue;
      const name = new Date(time).toISOString().slice(0, 16).replace(':', '');
      return { model, path: `${folder(model, run.at)}/${name}.om`, run: run.at, hours: step ? (time - run.times[step - 1]) / HOUR : 0 };
    }
    return null;
  }
}
