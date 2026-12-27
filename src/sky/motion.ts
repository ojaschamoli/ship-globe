import type { Vec3 } from '../astro/sun';
import { aimOf, type Basis, cross, dot, mixed } from './look';

const RAD = Math.PI / 180;

/** What the browser tells about how the device is held. */
export interface Held {
  alpha: number | null;
  beta: number | null;
  gamma: number | null;
  /** The compass had a hand in it. */
  absolute: boolean;
}

/**
 * The view of a camera in the back of the device. North is where the sensors have their zero, not the real north.
 * @param screen degrees by which the page has turned against the device
 */
export function sensed(alpha: number, beta: number, gamma: number, screen: number): Basis {
  const [cz, sz, cx, sx, cy, sy] = [alpha, beta, gamma].flatMap((a) => [Math.cos(a * RAD), Math.sin(a * RAD)]);
  // The sides of the device among east, north and up, as the W3C has them. Here they become east, up and south.
  const side = (east: number, north: number, up: number): Vec3 => [east, up, -north];
  const x = side(cz * cy - sz * sx * sy, cy * sz + cz * sx * sy, -cx * sy);
  const y = side(-cx * sz, cz * cx, sx);
  const z = side(cy * sz * sx + cz * sy, sz * sy - cz * cy * sx, cx * cy);
  const [c, s] = [Math.cos(screen * RAD), Math.sin(screen * RAD)];
  return { right: mixed(x, y, c, -s), up: mixed(x, y, s, c), back: z };
}

/** The same view, turned with the clock around the vertical. */
export function turnedBy({ right, up, back }: Basis, degrees: number): Basis {
  const [c, s] = [Math.cos(degrees * RAD), Math.sin(degrees * RAD)];
  const turn = ([x, y, z]: Vec3): Vec3 => [x * c - z * s, y, z * c + x * s];
  return { right: turn(right), up: turn(up), back: turn(back) };
}

/** How far the sensors' north has to be turned, from -180 to 180. Both in degrees from north. */
export const turnFor = (target: number, seen: number): number => ((((target - seen) % 360) + 540) % 360) - 180;

/** A hand is not steadier, and gravity knows the height better than that. */
const NEAR = 8;
/** Whether the device can be pointing at something so high up. */
export const fits = (target: number, altitude: number): boolean => Math.abs(target - altitude) <= NEAR;

/** Milliseconds. Without news for so long, the sensors have stopped. */
const SILENT = 2000;
/** How long the picture takes to come after the device, for a trembling hand and for a real turn. */
const STEADY = 220;
const QUICK = 35;
/** Degrees between the two. */
const TREMBLE = 0.3;
const TURN = 2.5;

/** Follows how the device is held, without the compass: a steel ship bends that. */
export class Motion {
  /** False while only the tilt is known, because the device has no gyroscope. */
  whole = false;
  private goal: Basis | null = null;
  private shown: Basis | null = null;
  private told = 0;
  private drawn = 0;

  /**
   * @param screen degrees by which the page has turned against the device
   * @param at in milliseconds
   */
  tell({ alpha, beta, gamma, absolute }: Held, screen: number, at: number): void {
    if (alpha === null || beta === null || gamma === null) return;
    this.goal = sensed(alpha, beta, gamma, screen);
    this.whole = !absolute;
    this.told = at;
  }

  /** The view now, or null while nobody knows. */
  at(ms: number): Basis | null {
    const { goal, shown } = this;
    if (!goal || ms - this.told > SILENT) return (this.shown = null);
    const past = ms - this.drawn;
    this.drawn = ms;
    if (!shown) return (this.shown = goal);
    const apart = Math.max(...(['right', 'up', 'back'] as const).map((side) => Math.acos(Math.min(1, dot(goal[side], shown[side]))) / RAD));
    const quick = Math.min(1, Math.max(0, (apart - TREMBLE) / (TURN - TREMBLE)));
    const part = 1 - Math.exp(-past / (STEADY + (QUICK - STEADY) * quick));
    return (this.shown = between(shown, goal, part));
  }
}

const unit = (v: Vec3): Vec3 => {
  const long = Math.hypot(...v);
  return [v[0] / long, v[1] / long, v[2] / long];
};

/** Part of the way from one view to another. */
export function between(from: Basis, to: Basis, part: number): Basis {
  // Turned right round, there is no way in between.
  if (dot(from.back, to.back) < -0.9 || dot(from.right, to.right) < -0.9) return to;
  const back = unit(mixed(from.back, to.back, 1 - part, part));
  const right = unit(cross(mixed(from.up, to.up, 1 - part, part), back));
  return { right, up: cross(back, right), back };
}

/** The same tilt, with another direction. */
export const facing = (basis: Basis, azimuth: number): Basis => turnedBy(basis, turnFor(azimuth, aimOf(basis).azimuth));
