import { json2satrec, sgp4, type SatRec } from 'satellite.js';
import { skyRotation, sunDirection, type Vec3 } from '../astro/sun';
import type { Sat } from './list';

/** The planet of the map: every length here is a part of its radius. */
export const EARTH_KM = 6371;
/** At the equator, with the air that no sunlight gets through. */
const SHADE = 6390 / EARTH_KM;
/** The pull of the Earth, in its radii and seconds. */
export const PULL = 398_600.4418 / EARTH_KM ** 3;
const RAD = Math.PI / 180;
const MINUTE = 60_000;
/** The Earth turns so far under the stars in a second. */
export const TURNING = 7.292_115_9e-5;
/** Numbers of a satellite in the list of states: where it is, and how far it goes in a second. */
export const STATE = 6;

/**
 * Turns a direction among the stars into the axes of the planet, or back with the opposite angle.
 * Both have the north pole at y. The stars have the point where spring begins at z, and the planet has 0 E there.
 */
export function turned([x, y, z]: Vec3, by: number): Vec3 {
  const [s, c] = [Math.sin(by), Math.cos(by)];
  return [x * c - z * s, y, x * s + z * c];
}

/** Towards the sun, among the stars. */
export const sunOf = (ms: number): Vec3 => turned(sunDirection(ms), -skyRotation(ms));

/** All satellites of the list, among the stars. */
export class Orbits {
  private readonly records: SatRec[];
  private readonly epochs: number[];

  constructor(readonly sats: readonly Sat[]) {
    this.records = sats.map(({ omm }) => json2satrec(omm));
    this.epochs = sats.map(({ epoch }) => epoch);
  }

  /** Where they all are and how fast they go. Not a number for one that has come down. */
  states(ms: number): Float32Array {
    const states = new Float32Array(this.records.length * STATE);
    for (let i = 0; i < this.records.length; i++) this.write(i, ms, states, i * STATE);
    return states;
  }

  /** One time around, as a line of places. */
  around(i: number, ms: number, steps = 180): Float32Array {
    const line = new Float32Array((steps + 1) * 3);
    const state = new Float32Array(STATE);
    const minutes = 1440 / Number(this.sats[i].omm.MEAN_MOTION);
    for (let k = 0; k <= steps; k++) {
      this.write(i, ms + ((k / steps) * minutes) * MINUTE, state, 0);
      line.set(state.subarray(0, 3), k * 3);
    }
    return line;
  }

  private write(i: number, ms: number, to: Float32Array, at: number): void {
    const result = sgp4(this.records[i], (ms - this.epochs[i]) / MINUTE);
    if (!result) return void to.fill(NaN, at, at + STATE);
    const { position: p, velocity: v } = result;
    // From x to the point of spring and z to the north pole.
    to[at] = p.y / EARTH_KM;
    to[at + 1] = p.z / EARTH_KM;
    to[at + 2] = p.x / EARTH_KM;
    to[at + 3] = v.y / EARTH_KM;
    to[at + 4] = v.z / EARTH_KM;
    to[at + 5] = v.x / EARTH_KM;
  }
}

/** Where a satellite is some seconds after its state was worked out. Right for circles, and these are nearly circles. */
export function moved(states: ArrayLike<number>, i: number, seconds: number): Vec3 {
  const at = i * STATE;
  const [x, y, z] = [states[at], states[at + 1], states[at + 2]];
  const rate = Math.sqrt(PULL / (x * x + y * y + z * z) ** 1.5);
  const [c, s] = [Math.cos(rate * seconds), Math.sin(rate * seconds) / rate];
  return [x * c + states[at + 3] * s, y * c + states[at + 4] * s, z * c + states[at + 5] * s];
}

/** Somebody on the sea, among the stars. */
export interface Eye {
  at: Vec3;
  up: Vec3;
  north: Vec3;
  east: Vec3;
}

/** The Earth is a little flat. */
const FLAT = 0.00669438;
const EQUATOR = 6378.137 / EARTH_KM;

/** @param turn how far the Earth has turned under the stars, for those who know it already */
export function eyeAt(lon: number, lat: number, ms: number, turn = skyRotation(ms)): Eye {
  const angle = lon * RAD + turn;
  const [sinLat, cosLat] = [Math.sin(lat * RAD), Math.cos(lat * RAD)];
  const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
  const n = EQUATOR / Math.sqrt(1 - FLAT * sinLat * sinLat);
  return {
    at: [n * cosLat * sin, n * (1 - FLAT) * sinLat, n * cosLat * cos],
    up: [cosLat * sin, sinLat, cosLat * cos],
    north: [-sinLat * sin, cosLat, -sinLat * cos],
    east: [cos, 0, -sin],
  };
}

/** Where something stands in the sky, and how far away it is. */
export interface Sighting {
  /** Degrees round from north, and up from the horizon. */
  azimuth: number;
  altitude: number;
  /** In km. */
  range: number;
}

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export function lookAt({ at, up, north, east }: Eye, place: Vec3): Sighting {
  const way: Vec3 = [place[0] - at[0], place[1] - at[1], place[2] - at[2]];
  const range = Math.hypot(...way);
  return {
    azimuth: (Math.atan2(dot(way, east), dot(way, north)) / RAD + 360) % 360,
    altitude: Math.asin(dot(way, up) / range) / RAD,
    range: range * EARTH_KM,
  };
}

/** How high something is above the sea, in km. @param place in the axes of the planet, or among the stars */
export function heightKm(place: Vec3): number {
  const far = Math.hypot(...place);
  const up = place[1] / far;
  return (far - EQUATOR * (1 - (FLAT / 2) * up * up)) * EARTH_KM;
}

/** How many satellites are above somebody's horizon. @param eye among the stars, like the satellites */
export function countAbove(states: Float32Array, seconds: number, { at, up }: Pick<Eye, 'at' | 'up'>): number {
  const level = dot(at, up);
  let count = 0;
  for (let i = 0; i < states.length / STATE; i++) if (dot(moved(states, i, seconds), up) > level) count++;
  return count;
}

/** Whether the sun shines on a satellite. */
export function sunlit(place: Vec3, sun: Vec3): boolean {
  const along = dot(place, sun);
  return along > 0 || dot(place, place) - along * along > SHADE * SHADE;
}
