import type { ShipNow } from '../ship/estimate';
import type { Place } from '../ship/rhumb';
import type { Catalogue } from './catalogue';
import { covers, type Box } from './grid';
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
export interface Sailing extends Place {
  speedKn: number | null;
  course: number | null;
  /** Where its route takes it: its place now and after every 6 hours. Longitudes go on across 180°. Missing without a route. */
  way?: Place[];
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Between two places of the way, and how many there are for a week. */
const EVERY = 6 * HOUR;
const WEEK = (7 * DAY) / EVERY;
/** So many of them after the present one make a day. */
export const NEXT_DAY = DAY / EVERY;
/** Forecast files are made of blocks of 8 by 8 degrees. The box takes whole ones. */
const BLOCK = 8;
/** Degrees that stay in the box behind the ship, or beside it: more than a day's sailing. */
const BEHIND = 8;
/** Degrees that must be left between the ship and the edge of what is saved. */
const ROOM = 2;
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

/** The ship and where it will be. @param at what is known about it at any time */
export function sailing(at: (ms: number) => ShipNow | null, now: number): Sailing | null {
  const ship = at(now);
  if (!ship) return null;
  const { lon, lat, speedKn, course } = ship;
  if (ship.toGo === undefined) return { lon, lat, speedKn, course };
  const way = Array.from({ length: WEEK + 1 }, (_, i) => at(now + i * EVERY)!).map(({ lon, lat }) => ({ lon, lat }));
  return { lon, lat, speedKn, course, way };
}

/** The place lies in the box with some room around it. */
export const isInside = (box: Box, { lon, lat }: Place): boolean => [-ROOM, ROOM].every((d) => covers(box, lon + d, lat + d));

/** Where a row of blocks can begin that holds the ship with enough room on both sides. */
function starts(ship: number, blocks: number, edge: number, [least, most]: [number, number]): number[] {
  const first = Math.ceil((Math.min(most, ship + BEHIND) - edge) / BLOCK) - blocks;
  const last = Math.floor((Math.max(least, ship - BEHIND) - edge) / BLOCK);
  return Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => edge + (first + i) * BLOCK).filter((start) => start >= least);
}

/** The box out of so many blocks that holds the most of a way, as far from its edges as can be. */
function boxAlong(way: Place[], blocks: number): Box {
  const [ship] = way;
  let best = { box: null as Box | null, held: 0, spare: 0 };
  for (let wide = 2; wide <= blocks / 2; wide++) {
    const high = Math.floor(blocks / wide);
    // A wider one of the same height costs no more than was promised.
    if (Math.floor(blocks / high) > wide) continue;
    for (const west of starts(ship.lon, wide, -180, [-Infinity, Infinity])) {
      for (const south of starts(ship.lat, high, -90, [-90, 90])) {
        const box = { west, south, east: west + wide * BLOCK, north: Math.min(90, south + high * BLOCK) };
        const out = way.findIndex((place) => !isInside(box, place));
        const held = out < 0 ? way.length : out;
        const spare = Math.min(...way.slice(0, held).flatMap(({ lon, lat }) => [lon - west, box.east - lon, lat - south, box.north - lat]));
        if (held > best.held || (held === best.held && spare > best.spare)) best = { box, held, spare };
      }
    }
  }
  return best.box!;
}

/** The forecast to save around a ship: along its route, or with more of it on the side the ship goes to. */
export function planFor({ lon, lat, speedKn, course, way }: Sailing, level: Level, catalogue: Catalogue, now: number): SavePlan {
  const { degrees, days, limit, rest } = LEVELS[level];
  const far = course === null ? 0 : ((speedKn ?? 0) * 24 * days) / 60;
  const angle = (course ?? 0) * RAD;
  const west = edge(lon, (far * Math.sin(angle)) / Math.max(0.2, Math.cos(lat * RAD)), degrees, -180);
  const south = Math.max(-90, Math.min(edge(lat, far * Math.cos(angle), degrees, -90), 90 - degrees + BLOCK / 2));
  const box = way ? boxAlong(way.slice(0, 1 + (days * DAY) / EVERY), (degrees / BLOCK) ** 2) : { west, south, east: west + degrees, north: Math.min(90, south + degrees) };
  const turn = Math.floor((box.west + 180) / 360) * 360;

  const stepsOf = (layers: LayerId[]): SavePlan['steps'] =>
    layers
      .flatMap((layer) => catalogue.steps(layer).map((time) => ({ layer, time })))
      .filter(({ time }) => time <= now + days * DAY)
      .sort((a, b) => a.time - b.time);
  const must = stepsOf(MUST);
  return { box: { ...box, west: box.west - turn, east: box.east - turn }, steps: [...must, ...stepsOf(rest)], first: must.length, limit };
}
