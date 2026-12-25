import type { Catalogue } from './catalogue';
import type { Box } from './grid';
import type { LayerId } from './sources';

/** What to save for the time without internet. */
export interface SavePlan {
  box: Box;
  /** In the order of saving: what matters most, then the rest, each from now on. */
  steps: { layer: LayerId; time: number }[];
  /** How many of the steps matter most. */
  first: number;
  /** Nothing more is started after this many bytes. */
  limit: number;
}

export type Level = 'normal' | 'low';

/** A ship under way. */
export interface Sailing {
  lon: number;
  lat: number;
  speedKn: number | null;
  course: number | null;
}

const DAY = 24 * 3_600_000;
/** Forecast files are made of blocks of 8 by 8 degrees. The box takes whole ones. */
const BLOCK = 8;
/** Degrees that stay in the box behind the ship, or beside it: more than a day's sailing. */
const BEHIND = 8;
/** What a sailor needs first. If time or data run out, the rest is what is missing. */
export const MUST: LayerId[] = ['wind', 'waves', 'swell', 'rain', 'pressure'];
/** The limits leave room for the few steps that are still on their way when they are reached. */
const LEVELS: Record<Level, { degrees: number; days: number; limit: number; rest: LayerId[] }> = {
  normal: { degrees: 48, days: 7, limit: 24_000_000, rest: ['currents', 'gusts', 'clouds', 'air', 'sea'] },
  low: { degrees: 32, days: 5, limit: 9_500_000, rest: ['currents'] },
};
const RAD = Math.PI / 180;

/** The first edge of a side of the box, in whole blocks. @param way degrees the ship goes along this side until the end */
function edge(ship: number, way: number, degrees: number, start: number): number {
  const most = degrees / 2 - BEHIND;
  const wanted = ship + Math.min(most, Math.max(-most, way / 2)) - degrees / 2;
  const from = Math.round((wanted - start) / BLOCK) * BLOCK + start;
  if (ship - from < BEHIND) return from - BLOCK;
  return from + degrees - ship < BEHIND ? from + BLOCK : from;
}

/** The forecast to save around a ship, with more of it on the side the ship goes to. */
export function planFor({ lon, lat, speedKn, course }: Sailing, level: Level, catalogue: Catalogue, now: number): SavePlan {
  const { degrees, days, limit, rest } = LEVELS[level];
  const far = course === null ? 0 : ((speedKn ?? 0) * 24 * days) / 60;
  const angle = (course ?? 0) * RAD;
  const west = edge(lon, (far * Math.sin(angle)) / Math.max(0.2, Math.cos(lat * RAD)), degrees, -180);
  const south = Math.max(-90, Math.min(edge(lat, far * Math.cos(angle), degrees, -90), 90 - degrees + BLOCK / 2));
  const turn = Math.floor((west + 180) / 360) * 360;
  const box: Box = { west: west - turn, south, east: west - turn + degrees, north: Math.min(90, south + degrees) };

  const stepsOf = (layers: LayerId[]): SavePlan['steps'] =>
    layers
      .flatMap((layer) => catalogue.steps(layer).map((time) => ({ layer, time })))
      .filter(({ time }) => time <= now + days * DAY)
      .sort((a, b) => a.time - b.time);
  const must = stepsOf(MUST);
  return { box, steps: [...must, ...stepsOf(rest)], first: must.length, limit };
}
