import { between, type Place } from '../ship/rhumb';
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

/** A ship has arrived when it has rested for so long, this many miles from its port. Its berth is seldom where the map has the port. */
const RESTED = 2 * HOUR;
const NEAR_PORT = 20;
/** While it rests it swings around its anchor, but not further than this. */
const SWING = 0.5;
/** A place on the sea is reached when the ship passes it this close. */
const PASSED = 5;

/**
 * The ship has come to the end of its route, if it has not sailed on since.
 * @param goal a place on the sea has no country
 * @param since the owner chose it then
 */
export function hasArrived(track: Point[], goal: Place & { country: string }, since: number, now: number): boolean {
  const near = goal.country ? NEAR_PORT : PASSED;
  /** The ship was here when the port was chosen. */
  let start: Point | null = null;
  /** It has rested since then. */
  let first: Point | null = null;
  for (const point of track) {
    if (point.time <= since) {
      start = point;
      continue;
    }
    // Most of a voyage is far away, and that is quickly seen.
    if (Math.abs(point.lat - goal.lat) * 60 > near || between(point, goal).miles > near) {
      first = null;
      continue;
    }
    if (!goal.country) return true;
    if (!first || between(first, point).miles > SWING) first = point;
    const still = (point.speedKn ?? 0) < STILL && point === track.at(-1);
    if ((still ? now : point.time) - first.time < RESTED) continue;
    // At the same anchor as before it has not come any closer.
    if (!start || between(start, first).miles > 2 * SWING) return true;
  }
  return false;
}

/** When the ship arrives, or null while it lies still. */
export const arrivalAt = (miles: number, kn: number, now: number): number | null => (kn < STILL ? null : now + (miles / kn) * HOUR);

/** An arrival further ahead than this has no minutes. */
const SOON = 48 * HOUR;

/** The arrival as the app shows it: nobody knows it to the minute when it is still days ahead. */
export const likelyArrival = (arrival: number, now: number): number => (arrival - now > SOON ? Math.round(arrival / HOUR) * HOUR : arrival);
