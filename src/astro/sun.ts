import { Body, GeoVector, RotateVector, Rotation_EQJ_EQD, SiderealTime } from 'astronomy-engine';

/** Planet axes, the same as the map's: x through 90 E, y through the north pole, z through 0 E. */
export type Vec3 = [number, number, number];

const HOUR_ANGLE = Math.PI / 12;

/** The place where the sun is overhead, as a direction from the middle of the Earth. */
export function sunDirection(ms: number): Vec3 {
  return overhead(Body.Sun, ms);
}

/** The place where the moon is overhead. */
export function moonDirection(ms: number): Vec3 {
  return overhead(Body.Moon, ms);
}

/** How far the Earth has turned under the stars, in radians. */
export function skyRotation(ms: number): number {
  return SiderealTime(new Date(ms)) * HOUR_ANGLE;
}

function overhead(body: Body, ms: number): Vec3 {
  const date = new Date(ms);
  const ofDate = RotateVector(Rotation_EQJ_EQD(date), GeoVector(body, date, true));
  const length = ofDate.Length();
  const lon = Math.atan2(ofDate.y, ofDate.x) - skyRotation(ms);
  const sinLat = ofDate.z / length;
  const cosLat = Math.sqrt(1 - sinLat * sinLat);
  return [Math.sin(lon) * cosLat, sinLat, Math.cos(lon) * cosLat];
}
