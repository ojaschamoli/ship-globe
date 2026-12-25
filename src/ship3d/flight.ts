import type { Vec3 } from '../astro/sun';
import { mix } from './hull';
import type { Stand } from './orbit';

/** A camera in the world: metres to the east, up and to the south of the ship, where it heads and how far it looks down. */
export interface Camera {
  eye: Vec3;
  /** Radians, clockwise from north. */
  heading: number;
  down: number;
}

const DEG = Math.PI / 180;

/** The camera around the ship, seen from outside. @param course degrees from north */
export function cameraAt({ eye, at }: Stand, course: number): Camera {
  const [sin, cos] = [Math.sin(course * DEG), Math.cos(course * DEG)];
  const world = ([starboard, up, ahead]: Vec3): Vec3 => [starboard * cos + ahead * sin, up, starboard * sin - ahead * cos];
  const [from, to] = [world(eye), world(at)];
  const [x, y, z] = to.map((v, i) => v - from[i]);
  return { eye: from, heading: Math.atan2(x, -z), down: Math.atan2(-y, Math.hypot(x, z)) };
}

/** What the map shows: a camera high above, for which the ship is as large as its picture there, and in the same place. */
export function above({ width, height, fov, ship }: { width: number; height: number; fov: number; ship: { length: number; x: number; y: number; pixels: number } }): Camera {
  const metres = ship.length / ship.pixels;
  const up = (height * metres) / 2 / Math.tan((fov / 2) * DEG);
  return { eye: [(width / 2 - ship.x) * metres, up, (height / 2 - ship.y) * metres], heading: 0, down: 90 * DEG };
}

/** On the way from one camera to the other. @param share 0 at the first, 1 at the second */
export function fly(from: Camera, to: Camera, share: number): Camera {
  // Both look at some place near the ship. That place, the distance to it and the direction change evenly.
  const [a, b] = [from, to].map(targetOf);
  const turn = Math.atan2(Math.sin(to.heading - from.heading), Math.cos(to.heading - from.heading));
  const heading = from.heading + turn * share;
  const down = mix(from.down, to.down, share);
  const far = Math.exp(mix(Math.log(a.far), Math.log(b.far), share));
  const flat = far * Math.cos(down);
  const [x, y, z] = a.at.map((v, i) => mix(v, b.at[i], share));
  return { eye: [x - Math.sin(heading) * flat, y + far * Math.sin(down), z + Math.cos(heading) * flat], heading, down };
}

/** Where a camera looks: at the middle of the ship's length, or as near to it as it gets. */
function targetOf({ eye, heading, down }: Camera): { at: Vec3; far: number } {
  const way: Vec3 = [Math.sin(heading) * Math.cos(down), -Math.sin(down), -Math.cos(heading) * Math.cos(down)];
  const far = Math.max(1, -way.reduce((sum, v, i) => sum + v * eye[i], 0));
  return { at: eye.map((v, i) => v + way[i] * far) as Vec3, far };
}
