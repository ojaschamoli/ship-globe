import type { Vec3 } from '../astro/sun';

const RAD = Math.PI / 180;

/** Which way one looks, in degrees. */
export interface Aim {
  /** Round from north. */
  azimuth: number;
  /** Up from the horizon. */
  altitude: number;
  /** How far the device is turned with the clock. */
  roll: number;
}

/** The sides of the view, in the axes of the sky: x to the east, y up, z to the south. One looks away from back. */
export interface Basis {
  right: Vec3;
  up: Vec3;
  back: Vec3;
}

export interface Size {
  width: number;
  height: number;
}

export const dot = (a: ArrayLike<number>, b: ArrayLike<number>): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const mixed = (a: Vec3, b: Vec3, ofA: number, ofB: number): Vec3 => [a[0] * ofA + b[0] * ofB, a[1] * ofA + b[1] * ofB, a[2] * ofA + b[2] * ofB];
const round = (degrees: number): number => ((degrees % 360) + 360) % 360;

export function basisOf({ azimuth, altitude, roll }: Aim): Basis {
  const [a, h, r] = [azimuth * RAD, altitude * RAD, roll * RAD];
  const back: Vec3 = [-Math.sin(a) * Math.cos(h), -Math.sin(h), Math.cos(a) * Math.cos(h)];
  const level: Vec3 = [Math.cos(a), 0, Math.sin(a)];
  const upright = cross(back, level);
  return { right: mixed(level, upright, Math.cos(r), -Math.sin(r)), up: mixed(level, upright, Math.sin(r), Math.cos(r)), back };
}

export function aimOf({ right, up, back }: Basis): Aim {
  const altitude = Math.asin(Math.max(-1, Math.min(1, -back[1]))) / RAD;
  // Straight up or down, the top of the screen says which way one looks.
  if (Math.abs(back[1]) > 0.999_99) return { azimuth: round(Math.atan2(back[1] * up[0], -back[1] * up[2]) / RAD), altitude, roll: 0 };
  return { azimuth: round(Math.atan2(-back[0], back[2]) / RAD), altitude, roll: Math.atan2(-right[1], up[1]) / RAD };
}

/**
 * Pixels between the middle and a point 45° beside it.
 * @param fov degrees over the longer side of the view
 */
export const focalOf = (fov: number, { width, height }: Size): number => Math.max(width, height) / 2 / Math.tan((fov * RAD) / 2);

/** Close to 90° beside the middle, a place runs away to infinity. */
const EDGE = 0.05;

/** Where something in the sky is on the screen, in pixels from its top left. Null when it is behind the viewer. */
export function project({ right, up, back }: Basis, focal: number, { width, height }: Size, to: ArrayLike<number>): { x: number; y: number } | null {
  const ahead = -dot(to, back);
  if (ahead < EDGE) return null;
  return { x: width / 2 + (focal * dot(to, right)) / ahead, y: height / 2 - (focal * dot(to, up)) / ahead };
}

/** Near the point overhead the sky would spin under a finger. */
const SPIN = 0.3;
const LOWEST = -30;

/** The aim after a finger has pulled the sky along, by pixels to the right and down. */
export function drag({ azimuth, altitude }: Aim, dx: number, dy: number, focal: number): Aim {
  return {
    azimuth: round(azimuth - dx / focal / RAD / Math.max(SPIN, Math.cos(altitude * RAD))),
    altitude: Math.min(90, Math.max(LOWEST, altitude + dy / focal / RAD)),
    roll: 0,
  };
}
