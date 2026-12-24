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
