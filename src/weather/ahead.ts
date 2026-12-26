import { likelyArrival, STILL } from '../route/arrival';
import type { ShipNow } from '../ship/estimate';
import type { ShipWatch } from '../ship/watch';
import { conditionsAt, type Conditions } from './conditions';
import type { NearSource } from './store';

const HOUR = 3_600_000;
const EVERY = 6 * HOUR;

/** The ship at one time of the table. */
export interface Row {
  ms: number;
  place: ShipNow;
}

export interface Table {
  rows: Row[];
  /** After the last one the ship is in its port, there is no forecast, or nobody knows where it goes. */
  end: 'port' | 'forecast' | 'unknown';
}

/** The ship at 00, 06, 12 and 18 UTC, from now on, and when it arrives. @param last end of the forecast */
export function rowsAhead([, last]: [number, number], watch: Pick<ShipWatch, 'now' | 'at' | 'arrival'>): Table {
  const rows: Row[] = [];
  const now = watch.now();
  const arrival = watch.arrival ?? Infinity;
  const shown = likelyArrival(arrival, now);
  /** False when nobody knows where the ship is then. @param at when it is there, if the table shows another time */
  const add = (ms: number, at = ms): boolean => {
    const place = watch.at(at);
    if (!place || (place.sure === 'last-known' && place.speedKn >= STILL)) return false;
    rows.push({ ms, place });
    return true;
  };
  for (let ms = Math.ceil(now / EVERY) * EVERY; ms <= last && ms < shown; ms += EVERY) if (!add(ms)) return { rows, end: 'unknown' };
  if (shown > last) return { rows, end: 'forecast' };
  return { rows, end: add(shown, arrival) ? 'port' : 'unknown' };
}

/** What a gale is made of. Weather half as bad is worth a warning. */
const GALE = { metres: 4, knots: 34 };
const BAD = 0.5;

/** The row with the worst weather, by waves or by wind. Null when it stays below 2 m and 17 knots, as far as anybody knows. */
export function worst(rows: readonly Pick<Conditions, 'waves' | 'wind'>[]): number | null {
  // As exact as the table shows them, so that both say the same.
  const scores = rows.map(({ waves, wind }) => Math.max(Number((waves?.metres ?? 0).toFixed(1)) / GALE.metres, Math.round(wind?.knots ?? 0) / GALE.knots));
  const most = Math.max(...scores);
  return most >= BAD ? scores.indexOf(most) : null;
}

/** What the table shows of the weather. */
export const IN_TABLE = ['wind', 'gusts', 'waves', 'swell'] as const;
/** So many rows are waited for at the same time. */
const AT_ONCE = 6;

export interface Reading {
  weather: Conditions;
  /** Something is still on its way. What is missing otherwise cannot be had. */
  loading: boolean;
  /** When the oldest forecast in it began. */
  run: number;
}

/** Reads the weather of the rows, one after the other. */
export class RowReader {
  readonly readings: Reading[];
  /** Rows that cannot become any better. */
  private readonly settled = new Set<number>();
  private lost = false;

  /** @param near the forecast around a place */
  constructor(
    readonly rows: Row[],
    private readonly near: (lon: number, lat: number) => NearSource,
  ) {
    this.readings = rows.map(() => ({ weather: {}, loading: true, run: Infinity }));
  }

  /**
   * Reads what is here, and asks for what comes next. What is not asked for again within a second is no longer waited for.
   * @param lost the server does not answer
   * @returns true when there is something new
   */
  read(lost: boolean): boolean {
    if (lost !== this.lost) this.settled.clear();
    this.lost = lost;
    let news = false;
    let waiting = 0;
    for (const [i, { ms, place: { lon, lat } }] of this.rows.entries()) {
      if (waiting === AT_ONCE) break;
      if (this.settled.has(i)) continue;
      const source = this.near(lon, lat);
      const weather = conditionsAt(source, lon, lat, ms, IN_TABLE);
      const open = IN_TABLE.filter((id) => weather[id] === undefined);
      const frames = IN_TABLE.filter((id) => weather[id] != null).flatMap((id) => source.pair(id, ms) ?? []).flatMap(({ a, b }) => [a, b]);
      const reading = { weather, loading: open.some((id) => !source.failing(id, ms)), run: Math.min(...frames.map((f) => f.run)) };
      news ||= !same(reading, this.readings[i]);
      this.readings[i] = reading;
      if (reading.loading) waiting++;
      else if (!open.length && (lost || !frames.some((f) => f.saved))) this.settled.add(i);
    }
    return news;
  }

  /** So many rows are as complete as they can be for now. */
  get done(): number {
    return this.readings.filter((r) => !r.loading).length;
  }

  get oldest(): number {
    return Math.min(...this.readings.map((r) => r.run));
  }
}

const same = (a: Reading, b: Reading): boolean => a.loading === b.loading && a.run === b.run && IN_TABLE.every((id) => (a.weather[id] === undefined) === (b.weather[id] === undefined));
