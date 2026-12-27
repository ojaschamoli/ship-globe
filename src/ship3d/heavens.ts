import { Body, Equator, Horizon, Illumination, Observer, Rotation_EQJ_HOR } from 'astronomy-engine';
import type { Vec3 } from '../astro/sun';

const RAD = Math.PI / 180;

/** Where something stands in the sky, in degrees: round from north, and up from the horizon. */
export interface Seen {
  azimuth: number;
  altitude: number;
}

export interface Heavens {
  sun: Seen;
  /** With the part of its face that the sun lights, from 0 to 1. */
  moon: Seen & { lit: number };
  /** Turns the directions of the star file into those of Ship view. Row by row. */
  stars: number[];
}

/** The directions of Ship view: x to the east, y up, z to the south. */
export function towards({ azimuth, altitude }: Seen): Vec3 {
  const [a, h] = [azimuth * RAD, altitude * RAD];
  return [Math.sin(a) * Math.cos(h), Math.sin(h), -Math.cos(a) * Math.cos(h)];
}

/** Where one of the bodies of the solar system stands, bent a little by the air near the horizon. */
export function seen(body: Body, date: Date, eye: Observer): Seen {
  const { ra, dec } = Equator(body, date, eye, true, true);
  const { azimuth, altitude } = Horizon(date, eye, ra, dec, 'normal');
  return { azimuth, altitude };
}

/** Sun, Moon and stars as they are seen from the sea at a place, bent a little by the air near the horizon. */
export function heavensAt(ms: number, lon: number, lat: number): Heavens {
  const date = new Date(ms);
  const eye = new Observer(lat, lon, 0);
  const see = (body: Body): Seen => seen(body, date, eye);
  // From x, y, z of the year 2000 to north, west and up.
  const { rot } = Rotation_EQJ_HOR(date, eye);
  const [north, west, up] = [0, 1, 2].map((to) => [1, 2, 0].map((from) => rot[from][to]));
  return {
    sun: see(Body.Sun),
    moon: { ...see(Body.Moon), lit: Illumination(Body.Moon, date).phase_fraction },
    stars: [...west.map((v) => -v), ...up, ...north.map((v) => -v)],
  };
}
