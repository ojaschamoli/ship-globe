/** Steady courses: the lines a ship sails, and straight lines on a chart. */

export interface Place {
  lon: number;
  lat: number;
}

const RAD = Math.PI / 180;

/** Distance from the equator on a chart, where a steady course is a straight line. */
const chart = (lat: number): number => Math.log(Math.tan(Math.PI / 4 + (Math.min(89.9, Math.max(-89.9, lat)) * RAD) / 2));

/** How much a degree of longitude shrinks on the way between two latitudes. */
const shrink = (from: number, to: number): number => (Math.abs(to - from) > 1e-7 ? ((to - from) * RAD) / (chart(to) - chart(from)) : Math.cos(from * RAD));

/** The place some sea miles further on a steady course. Longitudes may run past 180. */
export function sail({ lon, lat }: Place, course: number, miles: number): Place {
  const to = Math.min(89.9, Math.max(-89.9, lat + (miles * Math.cos(course * RAD)) / 60));
  return { lat: to, lon: lon + (miles * Math.sin(course * RAD)) / 60 / shrink(lat, to) };
}

/** Degrees of longitude from one to another, the short way round. */
export const eastward = (from: number, to: number): number => ((((to - from + 180) % 360) + 360) % 360) - 180;

/** Sea miles and steady course from one place to another. */
export function between(a: Place, b: Place): { miles: number; course: number } {
  const north = b.lat - a.lat;
  const narrow = eastward(a.lon, b.lon) * shrink(a.lat, b.lat);
  return { miles: Math.hypot(north, narrow) * 60, course: (Math.atan2(narrow, north) / RAD + 360) % 360 };
}
