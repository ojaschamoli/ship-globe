import { Catalogue, DAYS, type Runs } from './catalogue';
import { covers, isWide, wantedBox, type Box } from './grid';
import type { Wait } from './live';
import { fieldsOf, type Ask, type Frame } from './source';
import { recipeOf, RECIPES, type LayerId, type Opinion } from './sources';

export type { Frame } from './source';

const HOUR = 3_600_000;
/** The slider begins at one of these, and ends at one of the others. */
const FIRST = 3 * HOUR;
const LAST = 6 * HOUR;
const WORLD: Box = { west: -180, south: -90, east: 180, north: 90 };
/** Highs and lows are only marked where the air around them is known, so the lines of pressure reach further, in degrees. */
const PRESSURE_MARGIN = 8;
/** Steps asked for ahead of time while playing. */
const AHEAD = 4;
/** Milliseconds a step must be on the screen before it is asked for: the slider passes many on its way. */
const PAUSE = 80;
/** After this long without being needed, a step is no longer waited for. */
const GIVE_UP = 1000;
/** The time between two pictures counts as this long at the most: the screen was off, or the device is slow. */
const GAP = 100;
/** Before a step that failed is asked for again. */
const RETRIES = [3000, 8000, 20_000];
/** Before asking whether the server has something better than the saved forecast. */
const SAVED_AGAIN = 20_000;

/** The weather around one moment. Both frames have the same cells. */
export interface Pair {
  a: Frame;
  b: Frame;
  /** 0 shows a, 1 shows b. */
  mix: number;
  /** False while something closer to what was asked for is on its way: another time, place or source. */
  exact: boolean;
  /** How far the moment that is shown lies from the one that was asked for, in milliseconds. */
  off: number;
}

/** Where numbers for a place are read from. */
export interface PairSource {
  pair(layer: LayerId, ms: number): Pair | null;
  /** The last moment there is a forecast for. Infinity while nobody knows. */
  last(layer: LayerId): number;
}

/** The weather at one place while time runs. */
export interface NearSource extends PairSource {
  /** Playing: asks for the steps that come next. */
  ahead(layer: LayerId, ms: number): void;
  /** True when there is nothing for this moment, and the last try to get it has failed. */
  failing(layer: LayerId, ms: number): boolean;
}

/** One step of a layer for one window. */
interface Slot {
  what: Omit<Ask, 'later'>;
  frame?: Frame;
  /** There while it is on its way. */
  stop?: AbortController;
  /** Since when it has been needed without a break, and when last, in time spent looking. */
  since: number;
  needed: number;
  /** Tries in a row without an answer. */
  fails: number;
  /** Not to be asked for before this moment. */
  again: number;
}

/** Keeps the weather for what is on the screen, and asks for what is missing. */
export class WeatherStore {
  /** Whose forecast is wanted, for the layers that have two. */
  opinion: Opinion = 'first';
  /** The server does not answer. */
  lost = false;

  private runs: Runs = {};
  private catalogue = new Catalogue({}, 0);
  /** The first step of the slider when the catalogue was made. */
  private from = 0;
  private readonly steps = new Map<string, number[]>();
  private window = WORLD;
  private around = WORLD;
  private readonly slots = new Map<string, Slot>();
  /** The last weather of each layer that was right when it was shown. */
  private readonly shown = new Map<LayerId, Pair>();
  /** Milliseconds spent looking at the weather, and when that was counted last. */
  private looked = 0;
  private lookedAt = 0;
  private tidied = 0;

  /**
   * @param source gets one step
   * @param clock milliseconds that never jump
   * @param memory bytes of weather to keep
   */
  constructor(
    private readonly source: (ask: Ask, wait: Wait) => Promise<Frame>,
    private readonly clock: () => number = () => performance.now(),
    private readonly memory = 90_000_000,
  ) {}

  /** Hears which forecasts there are now. What is here of older ones stays until the new one has come. */
  setRuns(runs: Runs, now: number): void {
    this.runs = runs;
    this.catalogue = new Catalogue(runs, now);
    this.from = Math.floor(now / FIRST);
    this.steps.clear();
  }

  /** The server answers again: whatever failed is asked for at once. */
  answered(): void {
    for (const slot of this.slots.values()) slot.again = 0;
  }

  /** First and last moment of the time slider. */
  range(now: number): [number, number] {
    if (Math.floor(now / FIRST) !== this.from) this.setRuns(this.runs, now);
    const last = this.stepsOf('wind', false).at(-1);
    return [this.from * FIRST, last ?? Math.ceil((now + DAYS * 24 * HOUR) / LAST) * LAST];
  }

  /** Chooses the window that is loaded around what the screen shows. */
  look(view: Box): void {
    this.window = wantedBox(view, this.window);
    this.around = wantedBox(view, this.around, PRESSURE_MARGIN);
  }

  /** The weather to draw, or the closest there is, or null at the very start. */
  pair(layer: LayerId, ms: number): Pair | null {
    this.tidy();
    const box = layer === 'deck' ? WORLD : layer === 'pressure' ? this.around : this.window;
    const place = this.place(layer, ms, isWide(box));
    if (place) {
      const { times, mix, off } = place;
      const [a, b] = times.map((time) => this.want(this.slot(layer, time, box)));
      if (a && b && a.grid.width === b.grid.width && a.grid.height === b.grid.height) {
        const pair: Pair = { a, b, mix, exact: true, off };
        this.shown.set(layer, pair);
        return pair;
      }
    }
    const old = this.shown.get(layer);
    if (old) {
      const { a, b } = old;
      const time = Math.min(b.time, Math.max(a.time, ms));
      return { a, b, mix: b.time > a.time ? (time - a.time) / (b.time - a.time) : 0, exact: false, off: Math.abs(time - ms) };
    }
    // The small windows around places would be patches on the map.
    const [any] = [...this.slots.values()].filter((s) => s.frame && s.what.layer === layer && s.what.box.east - s.what.box.west > PLACE).map((s) => s.frame!).sort((x, y) => Math.abs(x.time - ms) - Math.abs(y.time - ms));
    return any ? { a: any, b: any, mix: 0, exact: false, off: Math.abs(any.time - ms) } : null;
  }

  /** The weather at one place, from the map or from a small window of its own. @param asking false reads only what is here already */
  near(lon: number, lat: number, asking = true): NearSource {
    const around = boxAround(lon, lat);
    return {
      last: (layer) => this.last(layer),
      pair: (layer, ms) => {
        this.tidy();
        const place = this.place(layer, ms, false);
        if (!place) return null;
        const [a, b] = place.times.map((time) => this.at(layer, time, lon, lat, asking));
        return a && b ? { a, b, mix: place.mix, exact: true, off: place.off } : null;
      },
      ahead: (layer, ms) => {
        for (const time of this.after(layer, ms, false)) this.at(layer, time, lon, lat, true, true);
      },
      failing: (layer, ms) => {
        const place = this.place(layer, ms, false);
        // Without any forecast there are no steps either.
        if (!place) return this.lost;
        return place.times.some((time) => !this.at(layer, time, lon, lat, false) && this.slot(layer, time, around).fails > 0);
      },
    };
  }

  /** Playing: asks for the steps that come next. */
  ahead(layer: LayerId, ms: number): void {
    const box = layer === 'deck' ? WORLD : layer === 'pressure' ? this.around : this.window;
    for (const time of this.after(layer, ms, isWide(box))) this.want(this.slot(layer, time, box), true);
  }

  /** The steps that follow the two around a moment. */
  private after(layer: LayerId, ms: number, wide: boolean): number[] {
    const steps = this.stepsOf(layer, wide);
    const next = steps.findIndex((time) => time > ms);
    return next < 0 ? [] : steps.slice(next + 1, next + 1 + AHEAD);
  }

  /** True when the last try for something that is needed now has failed. */
  failing(layer: LayerId, ms: number): boolean {
    const box = layer === 'deck' ? WORLD : layer === 'pressure' ? this.around : this.window;
    return !!this.place(layer, ms, isWide(box))?.times.some((time) => ((slot) => !slot.frame && slot.fails > 0)(this.slot(layer, time, box)));
  }

  /** The last moment a layer has a forecast for. */
  last(layer: LayerId): number {
    const runs = this.runs[recipeOf(layer, this.opinion).model];
    if (!runs) return Infinity;
    return this.stepsOf(layer, false).at(-1) ?? Math.max(...runs.flatMap((run) => run.times.at(-1)!));
  }

  /** The two steps around a moment, and where between them it lies. A moment that has a step of its own needs no other. */
  private place(layer: LayerId, ms: number, wide: boolean): { times: [number, number]; mix: number; off: number } | null {
    const steps = this.stepsOf(layer, wide);
    if (!steps.length) return null;
    const time = Math.min(steps[steps.length - 1], Math.max(steps[0], ms));
    const next = steps.findIndex((step) => step >= time);
    const b = steps[next];
    const a = b === time ? b : steps[next - 1];
    return { times: [a, b], mix: b > a ? (time - a) / (b - a) : 0, off: Math.abs(time - ms) };
  }

  private stepsOf(layer: LayerId, wide: boolean): number[] {
    const key = `${layer} ${this.opinion} ${wide}`;
    const steps = this.steps.get(key) ?? this.catalogue.steps(layer, this.opinion, wide);
    this.steps.set(key, steps);
    return steps;
  }

  private slot(layer: LayerId, time: number, box: Box): Slot {
    const opinion = this.opinionOn(layer);
    const key = [layer, opinion, time, box.west, box.south, box.east, box.north].join(' ');
    let slot = this.slots.get(key);
    if (!slot) this.slots.set(key, (slot = { what: { layer, opinion, time, box }, since: 0, needed: -Infinity, fails: 0, again: 0 }));
    return slot;
  }

  private opinionOn(layer: LayerId): Opinion {
    return RECIPES[layer].second ? this.opinion : 'first';
  }

  /** Time spent looking. */
  private looking(): number {
    const now = this.clock();
    this.looked += Math.min(GAP, now - this.lookedAt);
    this.lookedAt = now;
    return this.looked;
  }

  /** What is here of a step. If that is not the best there can be, it is asked for. */
  private want(slot: Slot, later = false): Frame | undefined {
    const now = this.looking();
    if (now - slot.needed > 2 * PAUSE + 100) slot.since = now;
    slot.needed = now;
    if (!slot.stop && this.clock() >= slot.again && (later || now - slot.since >= PAUSE) && !this.isBest(slot)) this.ask(slot, later);
    return slot.frame;
  }

  /** Fresh from the newest forecast that has this step. */
  private isBest({ frame, what: { layer, opinion, time } }: Slot): boolean {
    return !!frame && !frame.saved && frame.run >= (this.catalogue.file(layer, opinion, time)?.run ?? 0);
  }

  private ask(slot: Slot, later: boolean): void {
    const stop = (slot.stop = new AbortController());
    const settled = (): boolean => {
      if (slot.stop === stop) slot.stop = undefined;
      return !stop.signal.aborted;
    };
    const early = (frame: Frame): void => {
      if (!slot.frame) slot.frame = frame;
    };
    this.source({ ...slot.what, later }, { signal: stop.signal, early }).then(
      (frame) => {
        if (!settled()) return;
        const { frame: had } = slot;
        // A saved forecast is no better than what came from the server before.
        if (!had || !frame.saved || had.saved || frame.run > had.run) slot.frame = frame;
        slot.fails = 0;
        slot.again = frame.saved ? this.clock() + SAVED_AGAIN : 0;
      },
      () => {
        if (settled()) slot.again = this.clock() + RETRIES[Math.min(slot.fails++, RETRIES.length - 1)];
      },
    );
  }

  /** One step at a place. The coarse weather of the whole planet does not count. @param later it is not needed yet */
  private at(layer: LayerId, time: number, lon: number, lat: number, asking: boolean, later = false): Frame | undefined {
    const opinion = this.opinionOn(layer);
    let best: Slot | undefined;
    for (const slot of this.slots.values()) {
      const { frame, what } = slot;
      if (!frame || what.layer !== layer || what.time !== time || what.opinion !== opinion || isWide(what.box) || !covers(what.box, lon, lat)) continue;
      if (!best?.frame || frame.run > best.frame.run || (frame.run === best.frame.run && best.frame.saved)) best = slot;
    }
    if (best) best.needed = this.looking();
    if (!asking || (best && this.isBest(best))) return best?.frame;
    return this.want(this.slot(layer, time, boxAround(lon, lat)), later) ?? best?.frame;
  }

  /** Stops what nobody waits for any more, and forgets what was not needed for longest. */
  private tidy(): void {
    const now = this.looking();
    if (now - this.tidied < 250) return;
    this.tidied = now;
    let bytes = 0;
    for (const [key, slot] of this.slots) {
      if (slot.stop && now - slot.needed > GIVE_UP) {
        slot.stop.abort();
        slot.stop = undefined;
      }
      if (!slot.frame && !slot.stop && now - slot.needed > RETRIES[2]) this.slots.delete(key);
      bytes += sizeOf(slot.frame);
    }
    if (bytes <= this.memory) return;
    for (const [key, slot] of [...this.slots].sort((x, y) => x[1].needed - y[1].needed)) {
      if (bytes <= this.memory || now - slot.needed <= GIVE_UP) return;
      bytes -= sizeOf(slot.frame);
      if (!slot.stop) this.slots.delete(key);
    }
  }
}

const sizeOf = (frame?: Frame): number => (frame ? fieldsOf(frame).reduce((sum, f) => sum + f.byteLength, 0) : 0);

/** Degrees from side to side of the window around a place. */
const PLACE = 5;

/** A few degrees around a place, on whole degrees, so that it stays the same while a ship sails through. */
function boxAround(lon: number, lat: number): Box {
  const [x, y] = [Math.floor(lon) - 2, Math.floor(lat)];
  const west = x - Math.floor((x + 180) / 360) * 360;
  return { west, south: Math.max(-90, y - 2), east: west + PLACE, north: Math.min(90, y + 3) };
}
