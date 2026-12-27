import type { Vec3 } from '../astro/sun';
import { type Eye, lookAt, moved, STATE, sunlit } from './orbit';
import { DUSK, FAINT, HIGH } from './passes';

/** A satellite that shines in the sunlight now. */
export interface Glint {
  /** Its number in the list. */
  i: number;
  azimuth: number;
  altitude: number;
  magnitude: number;
}

const RAD = Math.PI / 180;

const known = new WeakMap<readonly object[], Float32Array>();
/** The magnitudes of a list of satellites, worked out once for each list. */
export function brightnessOf(sats: readonly { magnitude: number }[]): Float32Array {
  const bright = known.get(sats) ?? Float32Array.from(sats, ({ magnitude }) => magnitude);
  known.set(sats, bright);
  return bright;
}

/**
 * The satellites that somebody can see at this moment, with binoculars at least.
 * @param states where they were a few minutes ago, and how they move
 * @param bright their magnitudes from 1,000 km
 * @param seconds since then
 * @param eye the owner, among the stars like the satellites
 * @param sun its direction from the Earth, likewise
 * @param among only these, by their numbers
 */
export function glints(states: Float32Array, bright: ArrayLike<number>, seconds: number, eye: Eye, sun: Vec3, among?: number[]): Glint[] {
  const { up } = eye;
  if (Math.asin(sun[0] * up[0] + sun[1] * up[1] + sun[2] * up[2]) / RAD > DUSK) return [];
  const found: Glint[] = [];
  const count = among?.length ?? states.length / STATE;
  for (let k = 0; k < count; k++) {
    const i = among ? among[k] : k;
    const at = i * STATE;
    // Most are far below the horizon, and need no more than this.
    if (!(states[at] * up[0] + states[at + 1] * up[1] + states[at + 2] * up[2] > 0.8)) continue;
    const place = moved(states, i, seconds);
    const { azimuth, altitude, range } = lookAt(eye, place);
    if (altitude < HIGH || !sunlit(place, sun)) continue;
    const magnitude = bright[i] + 5 * Math.log10(range / 1000);
    if (magnitude < FAINT) found.push({ i, azimuth, altitude, magnitude });
  }
  return found;
}
