import type { Box } from '../weather/grid';
import { planetZoom, VIEWS, weatherAmount, zoomFor, type Journey } from './journey';

export interface View {
  lon: number;
  lat: number;
  /** The map's own zoom. */
  zoom: number;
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
