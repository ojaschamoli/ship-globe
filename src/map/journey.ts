/** The zooms at which the planet turns into the weather map, for one screen size. */
export interface Journey {
  /** The whole planet fills most of the screen. */
  fit: number;
  fadeStart: number;
  fadeEnd: number;
  flatStart: number;
  flatEnd: number;
}

const TILE = 512;
/** Planet width against the shorter side of the screen. Perspective then draws it about 15 % smaller. */
const SHARE = 0.98;

export function journeyFor(width: number, height: number): Journey {
  const fit = Math.log2((Math.min(width, height) * SHARE * Math.PI) / TILE);
  return { fit, fadeStart: fit + 1.3, fadeEnd: fit + 2.2, flatStart: fit + 3, flatEnd: fit + 4 };
}

/** 0 shows the planet, 1 the weather map. Takes the zoom from planetZoom(). */
export function weatherAmount(zoom: number, journey: Journey): number {
  const x = Math.min(1, Math.max(0, (zoom - journey.fadeStart) / (journey.fadeEnd - journey.fadeStart)));
  return x * x * (3 - 2 * x);
}

/**
 * The map draws the planet larger when a place away from the equator is in the
 * middle. This is the zoom that would give the same size at the equator.
 */
export function planetZoom(zoom: number, latitude: number): number {
  return zoom - Math.log2(Math.cos((latitude * Math.PI) / 180));
}

/** The opposite: the map's own zoom for a planet size at a latitude. */
export function zoomFor(size: number, latitude: number): number {
  return size + Math.log2(Math.cos((latitude * Math.PI) / 180));
}

/** How much closer than the whole planet each view is: the planet itself, a sea, a coast, a port. After them comes Ship view. */
export const VIEWS = [0, 2.5, 4.3, 6.2];
export const CLOSEST = VIEWS[VIEWS.length - 1];
/** A view this close counts as reached. */
const NEAR = 0.3;
/** Whoever pinches closer than this wants to see the ship itself. */
const DIVE = 7;
/** The map's own limit: a little further than that on the largest tablet. */
export const CLOSEST_ZOOM = 9.8;
/** The planet becomes no smaller than at this zoom. */
export const FURTHEST_ZOOM = -2;

/** The next view closer to a place, or null when the map has none. */
export const viewAfter = (size: number): number | null => VIEWS.find((view) => view > size + NEAR) ?? null;

/** Does pinching this close lead to Ship view? Not in a port: there the map goes on to show the berths. */
export const diving = (size: number, shipInSight: boolean, underWay: boolean): boolean => size > DIVE && shipInSight && underWay;

/** The next view further out, or null when the whole planet is in sight. */
export function viewBefore(size: number): number | null {
  return [...VIEWS].reverse().find((view) => view < size - NEAR) ?? null;
}
