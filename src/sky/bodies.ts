import { Body, Illumination, Observer } from 'astronomy-engine';
import { type Seen, seen } from '../ship3d/heavens';

export interface Planet {
  name: string;
  seen: Seen;
  /** The smaller, the brighter. */
  magnitude: number;
  colour: [number, number, number];
}

/** Those that the naked eye can see. */
const PLANETS: [Body, Planet['colour']][] = [
  [Body.Mercury, [0.93, 0.88, 0.82]],
  [Body.Venus, [1, 0.98, 0.9]],
  [Body.Mars, [1, 0.62, 0.4]],
  [Body.Jupiter, [1, 0.93, 0.8]],
  [Body.Saturn, [1, 0.88, 0.64]],
];

export function planetsAt(ms: number, lon: number, lat: number): Planet[] {
  const date = new Date(ms);
  const eye = new Observer(lat, lon, 0);
  return PLANETS.map(([body, colour]) => ({ name: body, seen: seen(body, date, eye), magnitude: Illumination(body, date).mag, colour }));
}
