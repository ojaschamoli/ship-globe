import { Body, GeoVector, RotateVector, Rotation_EQJ_EQD, SiderealTime } from 'astronomy-engine';

/** Planet axes, the same as the map's: x through 90 E, y through the north pole, z through 0 E. */
export type Vec3 = [number, number, number];

const HOUR_ANGLE = Math.PI / 12;
const RAD = Math.PI / 180;

/** How far the Earth has turned under the stars, in radians. */
export function skyRotation(ms: number): number {
  return SiderealTime(new Date(ms)) * HOUR_ANGLE;
}

/** The place where the sun is overhead, as a direction from the middle of the Earth. */
export function sunDirection(ms: number): Vec3 {
  const date = new Date(ms);
  const ofDate = RotateVector(Rotation_EQJ_EQD(date), GeoVector(Body.Sun, date, true));
  const length = ofDate.Length();
  const lon = Math.atan2(ofDate.y, ofDate.x) - skyRotation(ms);
  const sinLat = ofDate.z / length;
  const cosLat = Math.sqrt(1 - sinLat * sinLat);
  return [Math.sin(lon) * cosLat, sinLat, Math.cos(lon) * cosLat];
}

/** Degrees that the sun is east of a place at ten in the morning. */
const MORNING = 30;

/** The sky of that day, turned around the poles until it is morning at a longitude. */
export function morningSky(ms: number, lon: number): { sun: Vec3; turn: number } {
  const [x, y, z] = sunDirection(ms);
  const cosLat = Math.hypot(x, z);
  const to = (lon + MORNING) * RAD;
  return { sun: [Math.sin(to) * cosLat, y, Math.cos(to) * cosLat], turn: skyRotation(ms) + Math.atan2(x, z) - to };
}

/** How high the middle of the sun stands over the horizon of a place, in degrees. */
export function sunAltitude(ms: number, lon: number, lat: number): number {
  const [x, y, z] = sunDirection(ms);
  return Math.asin((x * Math.sin(lon * RAD) + z * Math.cos(lon * RAD)) * Math.cos(lat * RAD) + y * Math.sin(lat * RAD)) / RAD;
}
