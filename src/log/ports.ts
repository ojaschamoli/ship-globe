import { between, type Place } from '../ship/rhumb';
import type { Places } from '../ui/find';

/** Sea miles: 10 km. */
const NEAR = 10 / 1.852;

/** Finds the name of the port within 10 km of a place. A very small one only counts where there is no other. */
export function portFinder({ ports, main }: Pick<Places, 'ports' | 'main'>): (place: Place) => string | null {
  const lists = [ports.slice(0, main), ports.slice(main)];
  return (place) => {
    for (const list of lists) {
      let best: { name: string; miles: number } | null = null;
      for (const [name, , lon, lat] of list) {
        if (Math.abs(lat - place.lat) * 60 > NEAR) continue;
        const { miles } = between(place, { lon, lat });
        if (miles <= (best?.miles ?? NEAR)) best = { name, miles };
      }
      if (best) return best.name;
    }
    return null;
  };
}
