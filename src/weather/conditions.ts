import { sampleGrid } from './grid';
import { beaufort } from './layers';
import type { Frame, LayerId, WeatherStore } from './store';

const KNOTS = 1.943844;
const HOUR = 3_600_000;
const DEG = 180 / Math.PI;

export interface Sea {
  metres: number;
  /** Degrees from north. */
  from: number;
  /** Seconds between crests. */
  seconds: number;
}

/** The weather at one place and time. undefined: still loading. null: none here, as for waves on land. */
export interface Conditions {
  wind?: { knots: number; from: number; force: number } | null;
  waves?: Sea | null;
  swell?: Sea | null;
  current?: { knots: number; towards: number } | null;
  /** Millimetres an hour. */
  rain?: number | null;
  /** Percent of the sky. */
  clouds?: number | null;
  /** Hectopascals. */
  pressure?: number | null;
}

export function conditionsAt(store: Pick<WeatherStore, 'layers' | 'pair' | 'range'>, lon: number, lat: number, ms: number): Conditions {
  /** One field of a layer at the place, blended between the two forecast times. */
  const read = (id: LayerId, field: 'value' | 'u' | 'v' | 'period'): number | null | undefined => {
    if (ms > store.range(id)[1] + HOUR) return null;
    const pair = store.pair(id, ms);
    if (!pair?.exact) return undefined;
    const at = (frame: Frame): number => sampleGrid(store.layers[id], frame[field]!, lon, lat);
    const value = at(pair.a) * (1 - pair.mix) + at(pair.b) * pair.mix;
    return Number.isNaN(value) ? null : value;
  };
  /** Where a layer is going to, in degrees from north. Blending east and north avoids the jump at 360. */
  const heading = (id: LayerId): number => (Math.atan2(read(id, 'u') ?? 0, read(id, 'v') ?? 0) * DEG + 360) % 360;
  const sea = (id: 'waves' | 'swell'): Sea | null | undefined => {
    const metres = read(id, 'value');
    return metres == null ? metres : { metres, from: (heading(id) + 180) % 360, seconds: read(id, 'period') ?? 0 };
  };

  const wind = read('wind', 'value');
  const current = read('currents', 'value');
  return {
    wind: wind == null ? wind : { knots: wind * KNOTS, from: (heading('wind') + 180) % 360, force: beaufort(wind * KNOTS) },
    waves: sea('waves'),
    swell: sea('swell'),
    current: current == null ? current : { knots: current * KNOTS, towards: heading('currents') },
    rain: read('rain', 'value'),
    clouds: read('clouds', 'value'),
    pressure: read('pressure', 'value'),
  };
}

const POINTS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];

export function compass(degrees: number): string {
  return POINTS[(Math.round(degrees / 22.5) + 160) % 16];
}
