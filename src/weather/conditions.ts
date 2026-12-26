import { nearestCell, sampleGrid } from './grid';
import { beaufort } from './layers';
import type { LayerId } from './sources';
import type { Frame, NearSource, PairSource } from './store';

const KNOTS = 1.943844;
const HOUR = 3_600_000;
const DEG = 180 / Math.PI;

export interface Waves {
  metres: number;
  /** Degrees from north. Missing, like the seconds, where there is no swell: an eighth of the oceans at any time. */
  from?: number;
  /** Seconds between crests. */
  seconds?: number;
}

/** The weather at one place and time. undefined: still loading, or not asked for. null: none here, as for waves on land. */
export interface Conditions {
  wind?: { knots: number; from: number; force: number } | null;
  /** Knots. */
  gusts?: number | null;
  waves?: Waves | null;
  swell?: Waves | null;
  currents?: { knots: number; towards: number } | null;
  /** Millimetres an hour. */
  rain?: number | null;
  /** Percent of the sky. */
  clouds?: number | null;
  /** Hectopascals. */
  pressure?: number | null;
  /** Degrees Celsius, like the sea. */
  air?: number | null;
  sea?: number | null;
}

type Field = 'value' | 'u' | 'v' | 'period' | 'mid' | 'high';

/** Reads the fields of layers at one place and time. undefined: still loading. null: none here. */
export function fieldsAt(source: PairSource, lon: number, lat: number, ms: number): (id: LayerId, field: Field) => number | null | undefined {
  return (id, field) => {
    if (ms > source.last(id) + HOUR) return null;
    const pair = source.pair(id, ms);
    if (!pair?.exact) return undefined;
    // The colours of the sea go on over the land a little. The numbers do not.
    const { grid, own } = pair.a;
    if (own && !own[nearestCell(grid, lon, lat)]) return null;
    const [a, b] = [pair.a, pair.b].map((frame: Frame) => sampleGrid(frame.grid, frame[field]!, lon, lat));
    // Swell that comes or goes between the two times has its period at one of them only.
    const value = field === 'period' && Number.isNaN(a) ? b : field === 'period' && Number.isNaN(b) ? a : a * (1 - pair.mix) + b * pair.mix;
    return Number.isNaN(value) ? null : value;
  };
}

const ALL: readonly (keyof Conditions)[] = ['wind', 'gusts', 'waves', 'swell', 'currents', 'rain', 'clouds', 'pressure', 'air', 'sea'];

/** @param wanted anything else is not even asked for */
export function conditionsAt(source: PairSource, lon: number, lat: number, ms: number, wanted: readonly (keyof Conditions)[] = ALL): Conditions {
  const read = fieldsAt(source, lon, lat, ms);
  /** Where a layer is going to, in degrees from north. Blending east and north avoids the jump at 360. */
  const heading = (id: LayerId): number => (Math.atan2(read(id, 'u') ?? 0, read(id, 'v') ?? 0) * DEG + 360) % 360;
  const waves = (id: 'waves' | 'swell') => (metres: number): Waves => {
    const seconds = read(id, 'period');
    return seconds == null ? { metres } : { metres, from: (heading(id) + 180) % 360, seconds };
  };
  const same = (value: number): number => value;
  const ways: { [id in keyof Conditions]-?: (value: number) => Conditions[id] } = {
    wind: (speed) => ({ knots: speed * KNOTS, from: (heading('wind') + 180) % 360, force: beaufort(speed * KNOTS) }),
    // Gusts and wind come from two forecasts. Where these disagree, a gust would be weaker than its own wind.
    gusts: (speed) => Math.max(speed, read('wind', 'value') ?? 0) * KNOTS,
    waves: waves('waves'),
    swell: waves('swell'),
    currents: (speed) => ({ knots: speed * KNOTS, towards: heading('currents') }),
    rain: same,
    clouds: same,
    pressure: same,
    air: same,
    sea: same,
  };
  return Object.fromEntries(
    wanted.map((id) => {
      const value = read(id, 'value');
      return [id, value == null ? value : ways[id](value)];
    }),
  );
}

/** The same, where what cannot be had at the moment is as good as none. */
export function knownAt(source: NearSource, lon: number, lat: number, ms: number, wanted: readonly (keyof Conditions)[]): Conditions {
  const here = conditionsAt(source, lon, lat, ms, wanted);
  for (const id of wanted) if (here[id] === undefined && source.failing(id, ms)) here[id] = null;
  return here;
}

const POINTS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];

export function compass(degrees: number): string {
  return POINTS[(Math.round(degrees / 22.5) + 160) % 16];
}
