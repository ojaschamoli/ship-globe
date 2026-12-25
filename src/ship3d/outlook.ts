import { conditionsAt, fieldsAt, type Conditions } from '../weather/conditions';
import type { LayerId } from '../weather/sources';
import type { NearSource } from '../weather/store';
import type { Clouds } from './moment';
import type { SeaState } from './sea-state';

const WANTED = ['wind', 'waves', 'swell', 'rain'] as const;
const LAYERS: LayerId[] = [...WANTED, 'sky'];
const KNOT = 0.514444;
/** Metres of water that the wind has to raise waves where no model has any: a port, a river, a bay. */
const SHELTERED = 5000;
const G = 9.81;
/** How the clouds of a sky share its cover, when only that is known: at sea most of them are low. */
const SHARES = { low: 0.6, mid: 0.25, high: 0.15 };

/** The forecast that Ship view draws. While something is still loading, it keeps what was there before. */
export class Outlook {
  /** Null when there is no forecast for this time. */
  sea: SeaState | null = null;
  clouds: Clouds = { low: 0, mid: 0, high: 0 };
  /** Millimetres an hour. */
  rain = 0;
  /** What the owner has to know about it. Empty when the sea is as the forecast says. */
  note = '';
  /** Playing waits for the sea. */
  waits = true;

  /** @param place null when nobody knows where the ship is */
  read(source: NearSource, place: { lon: number; lat: number } | null, ms: number): void {
    if (!place) {
      this.sea = null;
      this.rain = 0;
      this.waits = false;
      this.note = "The ship's position is not known";
      return;
    }
    const { lon, lat } = place;
    const here = conditionsAt(source, lon, lat, ms, WANTED);
    // What cannot be had is as good as none.
    for (const id of WANTED) if (here[id] === undefined && source.failing(id, ms)) here[id] = null;
    this.readSky(source, lon, lat, ms);
    if (here.rain !== undefined) this.rain = here.rain ?? 0;

    const { wind, waves, swell } = here;
    this.waits = wind === undefined || (!!wind && (waves === undefined || swell === undefined));
    if (this.waits) {
      this.note = 'Loading the forecast';
    } else if (!wind) {
      this.sea = null;
      this.note = 'No forecast for this time';
    } else {
      const { knots: windKn, from: windFrom } = wind;
      this.sea = { windKn, windFrom, waves: waves ?? sheltered(wind), swell: (waves && swell) || null };
      this.note = waves ? '' : 'No wave forecast';
    }
  }

  /** Playing: asks for what comes next. */
  ahead(source: NearSource, ms: number): void {
    for (const id of LAYERS) source.ahead(id, ms);
  }

  private readSky(source: NearSource, lon: number, lat: number, ms: number): void {
    const read = fieldsAt(source, lon, lat, ms);
    const low = read('sky', 'value');
    if (low != null) {
      this.clouds = { low: low / 100, mid: (read('sky', 'mid') ?? 0) / 100, high: (read('sky', 'high') ?? 0) / 100 };
    } else if (low === null || source.failing('sky', ms)) {
      // The device keeps only how much of the sky is covered in all.
      const all = read('clouds', 'value');
      const part = (share: number): number => 1 - (1 - Math.min(1, all! / 100)) ** share;
      if (all != null) this.clouds = { low: part(SHARES.low), mid: part(SHARES.mid), high: part(SHARES.high) };
    }
  }
}

/** The waves that a wind raises on a short stretch of water. From the JONSWAP measurements. */
function sheltered({ knots, from }: NonNullable<Conditions['wind']>): SeaState['waves'] {
  const u = Math.max(0.5, knots * KNOT);
  return { metres: 0.0016 * u * Math.sqrt(SHELTERED / G), from, seconds: Math.max(1, 0.286 * ((G * SHELTERED) / (u * u)) ** (1 / 3) * (u / G)) };
}
