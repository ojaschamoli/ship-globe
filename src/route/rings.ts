import type { Place } from '../ship/rhumb';
import type { LonLat } from './arc.ts';
import type { Way } from './way';

/** Something to take hold of for moving the route. */
export interface Ring {
  place: Place;
  /** On a point that the owner has moved. Otherwise it is on the way between two of them. */
  moved: boolean;
  /** The number of the moved point, or the one that a new point would get here. */
  at: number;
}

/** Where a place is on the screen, or null when it cannot be seen there. */
export type See = (place: Place) => { x: number; y: number } | null;

/** Every stretch is looked at in so many places. */
const LOOKS = 60;
/** Pixels of a stretch in sight. On a shorter one a ring would lie too close to its neighbours. */
const ROOM = 110;

/**
 * A ring on every moved point, and one on every stretch in sight.
 * @param sailed miles of the way that lie behind the ship
 */
export function ringsOn(way: Way, via: LonLat[], see: See, sailed = 0): Ring[] {
  const moved = via.map(([lon, lat], at): Ring => ({ place: { lon, lat }, moved: true, at }));
  const between: Ring[] = [];
  let from = sailed;
  for (let at = 0; at <= via.length; at++) {
    const to = at < via.length ? way.nearest(moved[at].place, from).miles : way.miles;
    const place = middleInSight(way, from, to, see);
    if (place) between.push({ place, moved: false, at });
    from = to;
  }
  return [...moved, ...between];
}

/** The middle of the longest part of a stretch that can be seen, if there is room for a ring. */
function middleInSight(way: Way, from: number, to: number, see: See): Place | null {
  let [longest, middle]: [number, Place | null] = [ROOM, null];
  let run: { place: Place; pixels: number }[] = [];
  let last: { x: number; y: number } | null = null;
  for (let i = 0; i <= LOOKS + 1; i++) {
    const place = way.at(from + ((to - from) * Math.min(i, LOOKS)) / LOOKS);
    const spot = i > LOOKS ? null : see(place);
    if (spot) {
      run.push({ place, pixels: last ? run.at(-1)!.pixels + Math.hypot(spot.x - last.x, spot.y - last.y) : 0 });
    } else if (run.length) {
      const { pixels } = run.at(-1)!;
      if (pixels > longest) [longest, middle] = [pixels, run.find((part) => part.pixels >= pixels / 2)!.place];
      run = [];
    }
    last = spot;
  }
  return middle && { lon: middle.lon, lat: middle.lat };
}

/** The moved points after a ring was let go at another place. */
export const putRing = (via: LonLat[], { moved, at }: Ring, place: LonLat): LonLat[] => [...via.slice(0, at), place, ...via.slice(at + (moved ? 1 : 0))];

/** The moved points without this one. Null for a ring that is not on one. */
export const takeRing = (via: LonLat[], { moved, at }: Ring): LonLat[] | null => (moved ? via.filter((_, i) => i !== at) : null);
