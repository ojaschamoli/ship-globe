import { eastward } from '../ship/rhumb';
import type { Box } from '../weather/grid';
import { CLOSEST, CLOSEST_ZOOM, FURTHEST_ZOOM, planetZoom, VIEWS, weatherAmount, zoomFor, type Journey } from './journey';

export interface View {
  lon: number;
  lat: number;
  /** The map's own zoom. */
  zoom: number;
}

/** The part of the map between the panels, in pixels from its top. */
export interface Strip {
  top: number;
  bottom: number;
}

/** The panel below covers more of the map than the one above. */
const HIGHER = 0.03;

/** How far below the middle of the map a place belongs, in pixels. @param free what an open card leaves of the map */
export function aimBelow(height: number, free: Strip | null): number {
  const usual = -HIGHER * height;
  return free ? Math.max(usual, (free.top + free.bottom) / 2 - height / 2) : usual;
}

/** Is this point well on the map, clear of the panels? */
export function isClear({ x, y }: { x: number; y: number }, width: number, height: number, free: Strip | null): boolean {
  /** The ship itself takes some room. */
  const edge = 20;
  const top = free ? free.top + edge : height * 0.2;
  const bottom = free ? free.bottom - edge : height * 0.8;
  return x > width * 0.1 && x < width * 0.8 && y > top && y < bottom;
}

const TILE = 512;
/** The map draws as if seen from this many screen heights away. */
const AWAY = 1.5;
/** Points looked at along each edge of the screen. */
const POINTS = 8;
const RAD = Math.PI / 180;

/** The part of the world that is on a screen of this size. */
export function viewBox({ lon, lat, zoom }: View, width: number, height: number): Box {
  const radius = (TILE * 2 ** planetZoom(zoom, lat)) / (2 * Math.PI);
  const far = AWAY * height;
  const eye = radius + far;
  const horizon = Math.acos(radius / eye);

  /** Angle on the ground between the middle of the screen and a point this far from it. */
  const ground = (away: number): number => {
    const ray = Math.hypot(away, far);
    const along = (eye * far) / ray;
    const miss = eye * eye - along * along;
    if (miss >= radius * radius) return horizon;
    const reach = along - Math.sqrt(radius * radius - miss);
    return Math.atan2((reach * away) / ray, eye - (reach * far) / ray);
  };

  const box = { west: lon, south: lat, east: lon, north: lat };
  const [sin, cos] = [Math.sin(lat * RAD), Math.cos(lat * RAD)];
  const add = (x: number, y: number): void => {
    const angle = ground(Math.hypot(x, y));
    const bearing = Math.atan2(x, y);
    const up = sin * Math.cos(angle) + cos * Math.sin(angle) * Math.cos(bearing);
    const across = Math.atan2(Math.sin(bearing) * Math.sin(angle) * cos, Math.cos(angle) - sin * up) / RAD;
    const at = Math.asin(Math.min(1, Math.max(-1, up))) / RAD;
    box.west = Math.min(box.west, lon + across);
    box.east = Math.max(box.east, lon + across);
    box.south = Math.min(box.south, at);
    box.north = Math.max(box.north, at);
  };
  for (let i = 0; i <= POINTS; i++) {
    const share = i / POINTS - 0.5;
    for (const side of [-0.5, 0.5]) {
      add(share * width, side * height);
      add(side * width, share * height);
    }
  }

  // North is always up, so a pole in sight lies above or below the middle.
  const half = ground(height / 2) / RAD;
  const round = { west: lon - 180, east: lon + 180 };
  if (lat + half >= 90) return { ...box, ...round, north: 90 };
  if (lat - half <= -90) return { ...box, ...round, south: -90 };
  return box;
}

/**
 * The closest view to this one that the map can show.
 * The map engine has a rule of its own, but on the flat map that one pulls every flight to the planet towards the equator.
 */
export function nearestView({ lon, lat, zoom }: View, height: number, { flatEnd }: Journey): View {
  // The flat map ends at the edge of the screen. On the planet its end can be in the middle.
  const beyond = zoom < flatEnd ? 0 : height / 2 / (TILE * 2 ** zoom);
  const most = Math.atan(Math.sinh(Math.PI * (1 - 2 * beyond))) / RAD;
  const near = Math.min(most, Math.max(-most, lat));
  return { lon, lat: near, zoom: Math.min(CLOSEST_ZOOM, Math.max(zoomFor(FURTHEST_ZOOM, near), zoom)) };
}

/** The middle of some places, and how far the furthest one is from there, in degrees. */
export function around(places: [lon: number, lat: number][]): { lon: number; lat: number; radius: number } {
  const spots = places.map(([lon, lat]) => [Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD)]);
  let middle = spots[0];
  let furthest = 1;
  // Goes towards the furthest place again and again, in ever smaller steps.
  for (let i = 1; i <= 200; i++) {
    const near = spots.map((spot) => spot[0] * middle[0] + spot[1] * middle[1] + spot[2] * middle[2]);
    furthest = Math.min(...near);
    const far = spots[near.indexOf(furthest)];
    const next = middle.map((v, k) => v + (far[k] - v) / (i + 1));
    const long = Math.hypot(...next) || 1;
    middle = next.map((v) => v / long);
  }
  return { lon: Math.atan2(middle[1], middle[0]) / RAD, lat: Math.asin(middle[2]) / RAD, radius: Math.acos(Math.min(1, Math.max(-1, furthest))) / RAD };
}

/** A route fills this share of the shorter side of the screen. */
const FILLED = 0.62;
/** Between these two the planet turns into the weather map. Neither is good to look at there. */
const [LAST_PLANET, FIRST_MAP] = [1.2, 2.3];

/** How much closer than the whole planet the map shows everything within so many degrees of the middle. */
export function sizeFor(radius: number): number {
  const size = Math.log2((FILLED * 180) / Math.PI / Math.max(radius, 0.01));
  return size < FIRST_MAP ? Math.min(LAST_PLANET, Math.max(0, size)) : Math.min(CLOSEST, size);
}

/** On a long voyage, a replay shows the planet a little larger than the screen. */
const REPLAY = 0.5;

/** How much closer than the whole planet the replay of such a voyage is. @param radius degrees from its middle to its furthest place */
export const replaySize = (radius: number): number => Math.max(REPLAY, sizeFor(radius));

/** The map gets this many times closer to the ship, in powers of e, in each second. */
const EAGER = 6;
/** Closer to a pole, the map would spin. */
const HIGHEST = 80;

/** Where the middle of the map is after so many seconds of gliding to a place. Longitudes may run past 180. */
export function glide(from: { lon: number; lat: number }, to: { lon: number; lat: number }, seconds: number): { lon: number; lat: number } {
  const share = 1 - Math.exp(-EAGER * seconds);
  const lat = Math.min(HIGHEST, Math.max(-HIGHEST, to.lat));
  return { lon: from.lon + eastward(from.lon, to.lon) * share, lat: from.lat + (lat - from.lat) * share };
}

/** The view zooms while it changes by more than this... */
const STEP = 0.1;
/** ...in this many milliseconds. */
const STEADY = 250;

/** Decides which view to have weather for, so that it is there when the owner arrives, and nothing is loaded for views that only pass by. */
export class Outlook {
  private zoom = NaN;
  private since = -Infinity;

  /**
   * @param here what the screen shows
   * @param bound where the map is flying to
   * @param ship where the ship is, if anybody knows
   * @returns null to leave everything as it is
   */
  next(here: View, bound: View | null, ship: { lon: number; lat: number } | null, journey: Journey, now: number): View | null {
    if (Math.abs(here.zoom - this.zoom) > STEP) this.since = now;
    if (!(Math.abs(here.zoom - this.zoom) <= STEP)) this.zoom = here.zoom;
    const view = bound ?? here;
    if (weatherAmount(planetZoom(view.zoom, view.lat), journey) > 0) return bound || now - this.since >= STEADY ? view : null;
    // The planet needs no weather but its clouds. Whoever comes closer mostly goes to the ship.
    return ship && { lon: ship.lon, lat: ship.lat, zoom: zoomFor(journey.fit + VIEWS[1], ship.lat) };
  }
}
