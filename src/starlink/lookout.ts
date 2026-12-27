import type { Fleet } from './fleet';
import type { Chances } from './fleet-work';
import type { Track } from './passes';
import type { Supply } from './supply';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
/** The satellites are placed anew after so long. In between, they go on by themselves. */
const PLACED = 5 * MINUTE;
/** What can be seen is worked out again after so long, or when the owner will be somewhere else. */
const WORKED_OUT = 30 * MINUTE;
/** In degrees. A satellite then stands about 3° away from where the list has it. */
const ELSEWHERE = 0.3;
/** The way of the ship: a place every so often, as far ahead as the next chance is looked for. */
const STEP = 30 * MINUTE;
const AHEAD = 120 * HOUR;

interface Place {
  lon: number;
  lat: number;
}

/** Where the owner will be. Null while nobody knows. */
export function trackFrom(at: (ms: number) => Place | null, from: number): Track | null {
  const track: Track = { from, step: STEP, lon: [], lat: [] };
  for (let ms = from; ms <= from + AHEAD; ms += STEP) {
    const place = at(ms);
    if (!place) return null;
    track.lon.push(place.lon);
    track.lat.push(place.lat);
  }
  return track;
}

/** Whether the owner will be somewhere else in the next day than a track says. */
function elsewhere({ from, step, lon, lat }: Track, at: (ms: number) => Place | null): boolean {
  for (let hours = 0; hours <= 24; hours += 6) {
    const k = (hours * HOUR) / step;
    const place = at(from + hours * HOUR);
    if (!place) return true;
    const east = ((((place.lon - lon[k]) % 360) + 540) % 360) - 180;
    if (Math.hypot(east * Math.cos((lat[k] * Math.PI) / 180), place.lat - lat[k]) > ELSEWHERE) return true;
  }
  return false;
}

/** Keeps up to date where the satellites are and which of them can be seen. */
export class Lookout {
  private placed: { at: number; values: Float32Array } | null = null;
  private seen: Chances | null = null;
  private track: Track | null = null;
  /** The list that the fleet has, by its time. */
  private loaded: number | null = null;
  private loading: Promise<void> | null = null;
  private looking: Promise<boolean> | null = null;
  private placing: Promise<void> | null = null;

  /**
   * @param at where the owner is or will be. Null while nobody knows
   * @param now the right time
   */
  constructor(
    private readonly fleet: Pick<Fleet, 'load' | 'states' | 'passes'>,
    private readonly supply: Pick<Supply, 'list'>,
    private readonly at: (ms: number) => Place | null,
    private readonly now: () => number,
  ) {}

  /** Whether the numbers of the satellites are those of the newest list. */
  get current(): boolean {
    return this.loaded !== null && this.loaded === this.supply.list?.at;
  }

  /** What can be seen in the next 24 hours. Null until it is worked out. */
  get chances(): Chances | null {
    return this.current ? this.seen : null;
  }

  /** Where all satellites were a few minutes ago, and how they move. */
  get states(): { at: number; values: Float32Array } | null {
    return this.current ? this.placed : null;
  }

  /** Works out what can be seen, if it is time for that. True when there is something new. */
  look(): Promise<boolean> {
    return (this.looking ??= this.work().finally(() => (this.looking = null)));
  }

  /** Works out where the satellites are, if it is time for that. */
  place(): Promise<void> {
    return (this.placing ??= this.put().finally(() => (this.placing = null)));
  }

  private async work(): Promise<boolean> {
    if (!(await this.load())) return false;
    const { track, seen } = this;
    const now = this.now();
    if (seen && track && Math.abs(now - track.from) < WORKED_OUT && !elsewhere(track, this.at)) return false;
    const next = trackFrom(this.at, now);
    if (!next) {
      this.seen = null;
      return false;
    }
    const { loaded } = this;
    const found = await this.fleet.passes(next, now);
    if (loaded !== this.loaded) return false;
    this.seen = found;
    this.track = next;
    return true;
  }

  private async put(): Promise<void> {
    if (!(await this.load())) return;
    const at = this.now();
    if (this.placed && Math.abs(at - this.placed.at) < PLACED) return;
    const { loaded } = this;
    const values = await this.fleet.states(at);
    if (loaded === this.loaded) this.placed = { at, values };
  }

  /** Gives the fleet the newest list. False without one. */
  private async load(): Promise<boolean> {
    if (this.loading) await this.loading;
    const { list } = this.supply;
    if (!list) return false;
    if (this.loaded !== list.at) {
      this.loading = this.fleet.load(list.text).then(() => {
        this.loaded = list.at;
        this.seen = this.placed = null;
      });
      await this.loading.finally(() => (this.loading = null));
    }
    return true;
  }
}
