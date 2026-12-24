import type { Grid } from './grid';

export interface Centre {
  lon: number;
  lat: number;
  hPa: number;
  high: boolean;
}

/** How far a centre must be from any stronger one, in degrees along the ground. */
const APART = 7;
/** How much a centre must differ from the air around it. */
const STANDS_OUT = 3;

/** The highs and lows a forecaster would mark on the chart. */
export function highsAndLows(g: Grid, field: Float32Array): Centre[] {
  const found: Centre[] = [];
  const reach = Math.round(APART / g.latStep);
  for (let y = reach; y < g.height - reach; y++) {
    const lat = g.lat0 + y * g.latStep;
    if (Math.abs(lat) > 80) continue;
    const wide = Math.min(g.width / 4, Math.round(APART / g.lonStep / Math.cos((lat * Math.PI) / 180)));
    for (let x = 0; x < g.width; x++) {
      const here = field[y * g.width + x];
      const at = (dx: number, dy: number): number => field[(y + dy) * g.width + ((x + dx + g.width) % g.width)];
      const high = here > at(1, 0) || (here === at(1, 0) && here > at(0, 1));
      const beaten = (v: number): boolean => (high ? v > here : v < here);
      // Most places fail on a close neighbour, before the wide search.
      if (beaten(at(-1, 0)) || beaten(at(1, 0)) || beaten(at(0, -1)) || beaten(at(0, 1))) continue;
      let best = true;
      let rim = 0;
      let count = 0;
      for (let dy = -reach; dy <= reach && best; dy++) {
        const span = Math.round(wide * Math.sqrt(1 - (dy / reach) ** 2));
        for (let dx = -span; dx <= span; dx++) {
          const v = at(dx, dy);
          if (beaten(v) || (v === here && (dy < 0 || (dy === 0 && dx < 0)))) {
            best = false;
            break;
          }
          if (Math.abs(dx) === span) {
            rim += v;
            count++;
          }
        }
      }
      if (best && Math.abs(rim / count - here) > STANDS_OUT) found.push({ lon: g.lon0 + x * g.lonStep, lat, hPa: here, high });
    }
  }
  return found;
}
