import type { ShipWatch } from './watch';

/** Knots. A slower ship is not under way. */
export const UNDER_WAY = 1;

export interface Owner {
  lon: number;
  lat: number;
  /** Where the bow points, or null when they are not on a ship under way. */
  course: number | null;
}

/** Where the owner is or will be: with the ship, or where GPS has seen them last. Null while nobody knows. */
export function ownerAt(watch: Pick<ShipWatch, 'status' | 'at'>, ms: number): Owner | null {
  const { mode, me } = watch.status;
  if (me) return { lon: me.lon, lat: me.lat, course: null };
  const ship = mode === 'left' ? null : watch.at(ms);
  return ship && { lon: ship.lon, lat: ship.lat, course: ship.speedKn >= UNDER_WAY ? ship.course : null };
}
