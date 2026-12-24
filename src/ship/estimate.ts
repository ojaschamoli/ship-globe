import type { Fix, Status } from '../native/position';

/** The ship at one moment, and how far that can be trusted. */
export interface ShipNow {
  /** May run past 180. */
  lon: number;
  lat: number;
  /** Where the bow points, in degrees from north. Null when nobody knows. */
  course: number | null;
  speedKn: number;
  sure: 'gps' | 'typed' | 'estimated' | 'last-known';
  /** Time of the position that this is based on. */
  since: number;
  /** The ship may be this far off, in sea miles. */
  radiusNm: number;
  /** Sea miles that the estimate has moved it on from there. */
  miles: number;
}

/** A position read from a display on the ship. */
export interface TypedPlace {
  lat: number;
  lon: number;
  speedKn?: number;
  course?: number;
}

const RAD = Math.PI / 180;
const HOUR = 3_600_000;
const FRESH = 2 * 60_000;
/** Hours after which an estimate says nothing any more. */
const LONGEST = 24;
const METRES = 1852;
/** A ship on a river comes to the sea within this many miles, or the estimate stops. */
const RIVER = 30;

/**
 * The ship at a moment: by its last position, or moved on from there at the last course and speed.
 * @param now the real time
 * @param at the moment shown on the map
 * @param room the most sea miles it can go before it meets land
 */
export function shipAt({ ship, heading }: Status, now: number, at: number, room = Infinity): ShipNow | null {
  if (!ship) return null;
  const speedKn = ship.speedKn ?? 0;
  const hours = Math.max(0, at - ship.time) / HOUR;
  const miles = Math.min(room, Math.min(hours, LONGEST) * speedKn);
  const { lon, lat } = sail(ship, miles);
  const fresh = now - ship.time < FRESH && at - now < FRESH;
  return {
    lon,
    lat,
    course: ship.course ?? heading,
    speedKn,
    sure: fresh ? ship.source : hours > LONGEST ? 'last-known' : 'estimated',
    since: ship.time,
    // Once the estimate has stopped, the ship itself may well have sailed on.
    radiusNm: ship.accuracy / METRES + hours * (0.5 + 0.12 * speedKn) + Math.max(0, hours - LONGEST) * speedKn,
    miles,
  };
}

/** Sea miles until a ship on this course meets land, up to the longest estimate. */
export function seaAhead(fix: Fix, sea: (lon: number, lat: number) => boolean): number {
  let reached = false;
  for (let miles = 0; miles <= (fix.speedKn ?? 0) * LONGEST; miles++) {
    const { lon, lat } = sail(fix, miles);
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
    const { lon, lat } = sail(fix, miles);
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

/** Distance from the equator on a chart, where a steady course is a straight line. */
const chart = (lat: number): number => Math.log(Math.tan(Math.PI / 4 + (Math.min(89.9, Math.max(-89.9, lat)) * RAD) / 2));

/** How much a degree of longitude shrinks on the way between two latitudes. */
const shrink = (from: number, to: number): number => (Math.abs(to - from) > 1e-7 ? ((to - from) * RAD) / (chart(to) - chart(from)) : Math.cos(from * RAD));

/** The place some sea miles further on a steady course. */
function sail({ lon, lat, course }: Fix, miles: number): { lon: number; lat: number } {
  if (course === null || miles <= 0) return { lon, lat };
  const to = Math.min(89.9, Math.max(-89.9, lat + (miles * Math.cos(course * RAD)) / 60));
  return { lat: to, lon: lon + (miles * Math.sin(course * RAD)) / 60 / shrink(lat, to) };
}

/** Sea miles and steady course from one place to another. */
export function between(a: { lon: number; lat: number }, b: { lon: number; lat: number }): { miles: number; course: number } {
  const north = b.lat - a.lat;
  const east = ((((b.lon - a.lon + 180) % 360) + 360) % 360) - 180;
  const narrow = east * shrink(a.lat, b.lat);
  return { miles: Math.hypot(north, narrow) * 60, course: (Math.atan2(narrow, north) / RAD + 360) % 360 };
}
