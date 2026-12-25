import type { Waves } from '../weather/conditions';
import { mix } from './hull';
import type { SeaState } from './sea-state';

/** How much of the sky is covered at three heights, 0 to 1. */
export interface Clouds {
  low: number;
  mid: number;
  high: number;
}

/** What there is to see at one time and place. */
export interface Moment {
  ms: number;
  lon: number;
  lat: number;
  course: number;
  speedKn: number;
  sea: SeaState;
  clouds: Clouds;
  /** Millimetres an hour. */
  rain: number;
}

/** From one direction to another the short way, in degrees. */
const turn = (a: number, b: number, share: number): number => (a + ((((b - a) % 360) + 540) % 360) - 180) * share + a * (1 - share);

/** A step from what is drawn to what should be, so that nothing jumps when a forecast arrives. @param share 1 is all the way */
export function nearer(from: Moment, to: Moment, share: number): Moment {
  if (share >= 1) return to;
  const between = (a: number, b: number): number => mix(a, b, share);
  const way = (a: number | undefined, b: number | undefined): number | undefined => (a === undefined || b === undefined ? b : turn(a, b, share));
  const waves = (a: Waves, b: Waves): Waves => ({ metres: between(a.metres, b.metres), from: way(a.from, b.from), seconds: a.seconds === undefined || b.seconds === undefined ? b.seconds : between(a.seconds, b.seconds) });
  // A swell that comes or goes keeps its direction and its length.
  const [old, next] = [from.sea.swell, to.sea.swell];
  const swell = old || next ? waves(old ?? { ...next!, metres: 0 }, next ?? { ...old!, metres: 0 }) : null;
  return {
    ...to,
    course: turn(from.course, to.course, share),
    speedKn: between(from.speedKn, to.speedKn),
    sea: { windKn: between(from.sea.windKn, to.sea.windKn), windFrom: turn(from.sea.windFrom, to.sea.windFrom, share), waves: waves(from.sea.waves, to.sea.waves), swell },
    clouds: { low: between(from.clouds.low, to.clouds.low), mid: between(from.clouds.mid, to.clouds.mid), high: between(from.clouds.high, to.clouds.high) },
    rain: between(from.rain, to.rain),
  };
}
