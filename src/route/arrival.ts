import { between } from '../ship/rhumb';
import type { Point } from '../ship/track';

const HOUR = 3_600_000;
/** The average counts so far back, and needs at least so much. */
const DAY = 24 * HOUR;
const LEAST = HOUR;
/** Knots. A ship at anchor swings a little. */
export const STILL = 1;

/** Where the speed for the arrival time comes from. */
export interface Speed {
  kn: number;
  from: 'set' | 'average' | 'now';
}

/** The average speed of the last day, or since the ship last lay still. Null without an hour of track. */
export function averageSpeed(track: Point[], now: number): number | null {
  let miles = 0;
  let first = track.length - 1;
  while (first > 0 && track[first - 1].time >= now - DAY) {
    const [a, b] = [track[first - 1], track[first]];
    const leg = between(a, b).miles;
    if ((leg * HOUR) / (b.time - a.time) < STILL) break;
    miles += leg;
    first--;
  }
  const time = first < 0 ? 0 : track.at(-1)!.time - track[first].time;
  return time < LEAST ? null : (miles * HOUR) / time;
}

/**
 * The speed that the arrival time counts with.
 * @param set by the owner, if they did
 * @param present the ship's speed at this moment
 */
export function speedAhead(set: number | null, average: number | null, present: number): Speed {
  if (set !== null) return { kn: set, from: 'set' };
  return average === null ? { kn: present, from: 'now' } : { kn: average, from: 'average' };
}

/** When the ship arrives, or null while it lies still. */
export const arrivalAt = (miles: number, kn: number, now: number): number | null => (kn < STILL ? null : now + (miles / kn) * HOUR);
