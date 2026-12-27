import type { Vec3 } from '../astro/sun';
import { STORIES } from './stories';

const RAD = Math.PI / 180;

export interface Constellation {
  id: string;
  /** As astronomers and star maps call it. */
  name: string;
  english: string;
  story: string;
  /** From 1, which everybody can find, to 3, which is faint. */
  rank: number;
  /** Where its name goes. */
  at: Vec3;
  /** Its shape: from star to star. */
  lines: Vec3[][];
}

export interface NamedStar {
  name: string;
  at: Vec3;
  /** The smaller, the brighter. */
  magnitude: number;
  /** One of the 57 stars of the Nautical Almanac. */
  nav: boolean;
  /** Its constellation, by the short name. */
  of: string;
}

/** Directions have the axes of the star file: x through a right ascension of 90°, y through the north pole, z through 0. */
export interface Chart {
  constellations: Constellation[];
  stars: NamedStar[];
}

/** The file that tools/build-sky.mjs writes. Right ascensions and declinations in degrees. */
export interface ChartFile {
  constellations: { id: string; name: string; rank: number; at: [number, number]; lines: number[][] }[];
  stars: [name: string, ra: number, dec: number, magnitude: number, nav: 0 | 1, of: string][];
}

export const direction = (ra: number, dec: number): Vec3 => [Math.sin(ra * RAD) * Math.cos(dec * RAD), Math.sin(dec * RAD), Math.cos(ra * RAD) * Math.cos(dec * RAD)];

export function readChart({ constellations, stars }: ChartFile): Chart {
  return {
    constellations: constellations.map(({ id, name, rank, at, lines }) => {
      const [english, story] = STORIES[id];
      const shape = lines.map((line) => Array.from({ length: line.length / 2 }, (_, i) => direction(line[i * 2], line[i * 2 + 1])));
      return { id, name, rank, english, story, at: direction(...at), lines: shape };
    }),
    stars: stars.map(([name, ra, dec, magnitude, nav, of]) => ({ name, at: direction(ra, dec), magnitude, nav: nav === 1, of })),
  };
}

/** In the evening means nine o'clock by the sun, which then stands so many degrees west of the meridian. */
const EVENING = 135;
/** The sun crosses the equator at a right ascension of 0. */
const MARCH = Date.UTC(2027, 2, 20);
const YEAR = 365.24 * 86_400_000;
/** Lower than this, in degrees, haze swallows most stars. */
const HAZE = 8;

/**
 * When a constellation stands highest in the evening.
 * @param ra of its middle, in degrees. @param dec likewise
 * @param lat of the owner, or null when nobody knows
 */
export function bestMonths(ra: number, dec: number, lat: number | null): string {
  const top = lat === null ? 90 : 90 - Math.abs(lat - dec);
  if (top < 0) return 'Never up at your latitude.';
  if (top < HAZE) return 'Too low to see well at your latitude.';
  const highest = MARCH + ((((ra - EVENING) % 360) + 360) / 360) * YEAR;
  const [first, second] = [-15, 15].map((days) => new Date(highest + days * 86_400_000).toLocaleString('en', { month: 'long', timeZone: 'UTC' }));
  const when = `in the evenings of ${first} and ${second}.`;
  const lowest = lat === null ? -90 : Math.abs(lat + dec) - 90;
  return lowest > HAZE ? `Up every night at your latitude, highest ${when}` : `Best ${when}`;
}
