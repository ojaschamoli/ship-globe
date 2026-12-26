/** The shortest ways over the planet, which look bent on a chart. */

/** Longitude and latitude in degrees. */
export type LonLat = [lon: number, lat: number];

const RAD = Math.PI / 180;

/** The angle between two places as seen from the middle of the Earth. */
function angle([lonA, latA]: LonLat, [lonB, latB]: LonLat): number {
  const [north, east] = [Math.sin(((latB - latA) * RAD) / 2), Math.sin(((lonB - lonA) * RAD) / 2)];
  const h = north * north + Math.cos(latA * RAD) * Math.cos(latB * RAD) * east * east;
  return 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
}

/** Sea miles from one place to another. */
export const arcMiles = (a: LonLat, b: LonLat): number => (angle(a, b) / RAD) * 60;

/** The place at some share of the way, from 0 to 1. */
export function arcAt(a: LonLat, b: LonLat, share: number): LonLat {
  const whole = angle(a, b);
  if (whole < 1e-9) return a;
  const [p, q] = [Math.sin((1 - share) * whole) / Math.sin(whole), Math.sin(share * whole) / Math.sin(whole)];
  const [ca, cb] = [p * Math.cos(a[1] * RAD), q * Math.cos(b[1] * RAD)];
  const x = ca * Math.cos(a[0] * RAD) + cb * Math.cos(b[0] * RAD);
  const y = ca * Math.sin(a[0] * RAD) + cb * Math.sin(b[0] * RAD);
  const z = p * Math.sin(a[1] * RAD) + q * Math.sin(b[1] * RAD);
  return [Math.atan2(y, x) / RAD, Math.atan2(z, Math.hypot(x, y)) / RAD];
}
