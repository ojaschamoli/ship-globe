import type { Fix, Status } from '../native/position';
import { between, sail } from './rhumb';

/** The ship at one moment, and how far that can be trusted. */
export interface ShipNow {
  /** May run past 180. */
  lon: number;
  lat: number;
  /** Where the bow points, in degrees from north. Null when nobody knows. */
  course: number | null;
  speedKn: number;
  /** Lying: where its owner left it. Recorded and unsaved are about the past: where it was, or that nobody saved it. */
  sure: 'gps' | 'typed' | 'lying' | 'estimated' | 'last-known' | 'recorded' | 'unsaved';
  /** Time of the position that this is based on. */
  since: number;
  /** The ship may be this far off, in sea miles. */
  radiusNm: number;
  /** Sea miles from there, or from where the line on the map begins to count. */
  miles: number;
}

/** Somebody or something saw the ship there. Anything else is a guess, and the map has to show it as one. */
export const isKnown = ({ sure }: Pick<ShipNow, 'sure'>): boolean => sure === 'gps' || sure === 'typed' || sure === 'lying' || sure === 'recorded';

/** The owner is somewhere else, so the ship waits where they left it. */
const waits = ({ mode, me }: Status): boolean => mode === 'ashore' || me !== null;

/** The last position of the ship, and how it moves on from there. */
export function lastFix(status: Status): Fix | null {
  return status.ship && waits(status) ? { ...status.ship, speedKn: 0, course: null } : status.ship;
}

/** A position read from a display on the ship. */
export interface TypedPlace {
  lat: number;
  lon: number;
  speedKn?: number;
  course?: number;
}

const HOUR = 3_600_000;
const FRESH = 2 * 60_000;
/** Hours after which an estimate says nothing any more. */
const LONGEST = 24;
const METRES = 1852;
/** A ship on a river comes to the sea within this many miles, or the estimate stops. */
const RIVER = 30;

/** The ship some miles further on. Without a course it stays where it is. */
const go = (ship: Fix, miles: number): { lon: number; lat: number } => (ship.course === null || miles <= 0 ? ship : sail(ship, ship.course, miles));

/**
 * The ship at a moment: by its last position, or moved on from there at the last course and speed.
 * @param now the real time
 * @param at the moment shown on the map
 * @param room the most sea miles it can go before it meets land
 */
export function shipAt(status: Status, now: number, at: number, room = Infinity): ShipNow | null {
  const ship = lastFix(status);
  if (!ship) return null;
  const speedKn = ship.speedKn ?? 0;
  const hours = Math.max(0, at - ship.time) / HOUR;
  const miles = Math.min(room, Math.min(hours, LONGEST) * speedKn);
  const { lon, lat } = go(ship, miles);
  const place = { lon, lat, course: ship.course ?? status.heading, speedKn, since: ship.time, miles };
  if (waits(status)) return { ...place, sure: 'lying', radiusNm: ship.accuracy / METRES };
  const fresh = now - ship.time < FRESH && at - now < FRESH;
  return {
    ...place,
    sure: fresh ? ship.source : hours > LONGEST ? 'last-known' : 'estimated',
    // Once the estimate has stopped, the ship itself may well have sailed on.
    radiusNm: ship.accuracy / METRES + hours * (0.5 + 0.12 * speedKn) + Math.max(0, hours - LONGEST) * speedKn,
  };
}

/** Sea miles until a ship on this course meets land, up to the longest estimate. */
export function seaAhead(fix: Fix, sea: (lon: number, lat: number) => boolean): number {
  let reached = false;
  for (let miles = 0; miles <= (fix.speedKn ?? 0) * LONGEST; miles++) {
    const { lon, lat } = go(fix, miles);
    if (sea(lon, lat)) reached = true;
    else if (reached) return miles - 1;
    else if (miles >= RIVER) return miles;
  }
  return Infinity;
}

/** The line ahead of the ship, as far as the estimate goes: longitude, latitude and sea miles from the ship. */
export function wayAhead(fix: Fix, room: number): [number, number, number][] {
  const whole = fix.course === null ? 0 : Math.min(room, (fix.speedKn ?? 0) * LONGEST);
  if (whole <= 0) return [];
  // Points close enough together for a line that follows the planet.
  const parts = Math.ceil(whole / 30);
  return Array.from({ length: parts + 1 }, (_, i) => {
    const miles = (whole * i) / parts;
    const { lon, lat } = go(fix, miles);
    return [lon, lat, miles];
  });
}

/** The position the owner typed, with the ship's speed and course as far as they can be known. */
export function typedFix({ lat, lon, speedKn, course }: TypedPlace, last: Fix | null, now: number): Fix {
  const typed = { time: now, lat, lon, accuracy: 200, source: 'typed' as const };
  const hours = last ? (now - last.time) / HOUR : Infinity;
  let known: { speedKn: number | null; course: number | null } = { speedKn: null, course: null };
  if (last && hours < 0.5) known = { speedKn: last.speedKn, course: last.course };
  else if (last && hours <= LONGEST) {
    const way = between(last, typed);
    const speed = way.miles / hours;
    if (speed < 1) known = { speedKn: 0, course: null };
    else if (speed <= 30) known = { speedKn: speed, course: way.course };
  }
  if (speedKn !== undefined) known = speedKn < 1 ? { speedKn: 0, course: null } : { speedKn, course: course ?? known.course };
  return { ...typed, ...known };
}
