import { between, eastward, type Place, sail } from '../ship/rhumb';
import type { LonLat } from './arc.ts';

/** Two parts of a way that both pass this close to the ship are equally likely: it is on the first one. */
const SAME = 5;

/** A line over the sea, from one place to another. */
export class Way {
  /** Its longitudes go on across 180°. */
  readonly line: LonLat[] = [];
  /** Its whole length. */
  readonly miles: number;
  /** The miles up to every point, and the course from it. */
  private readonly sum: number[] = [0];
  private readonly courses: number[] = [];

  constructor(line: LonLat[]) {
    let miles = 0;
    line.forEach(([lon, lat], i) => {
      const last = this.line.at(-1);
      if (last) {
        const leg = between({ lon: last[0], lat: last[1] }, { lon, lat });
        // The same place twice has no course.
        if (leg.miles < 1e-6 && (i < line.length - 1 || this.courses.length)) return;
        miles += leg.miles;
        this.sum.push(miles);
        this.courses.push(leg.course);
      }
      this.line.push([last ? lon + 360 * Math.round((last[0] - lon) / 360) : lon, lat]);
    });
    this.miles = miles;
  }

  /** Every point with the miles up to it, as the map draws it. */
  get points(): [lon: number, lat: number, miles: number][] {
    return this.line.map(([lon, lat], i) => [lon, lat, this.sum[i]]);
  }

  /** Where the ship is after some miles, and how it heads. */
  at(miles: number): Place & { course: number } {
    let [low, high] = [0, this.courses.length - 1];
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if (this.sum[middle] <= miles) low = middle;
      else high = middle - 1;
    }
    const course = this.courses[low];
    const [lon, lat] = this.line[low];
    return { ...sail({ lon, lat }, course, Math.min(this.miles, Math.max(0, miles)) - this.sum[low]), course };
  }

  /**
   * The part of the way that is next to a place.
   * @param after the ship has already sailed this far
   * @returns how far along that is, and how far off the place is
   */
  nearest({ lon, lat }: Place, after = 0): { miles: number; off: number } {
    const narrow = Math.cos((lat * Math.PI) / 180);
    const spots = this.courses.flatMap((_, i) => {
      if (this.sum[i + 1] < after) return [];
      const [[lonA, latA], [lonB, latB]] = [this.line[i], this.line[i + 1]];
      const x = eastward(lon, lonA) * narrow * 60;
      const y = (latA - lat) * 60;
      const [dx, dy] = [(lonB - lonA) * narrow * 60, (latB - latA) * 60];
      const long = this.sum[i + 1] - this.sum[i];
      const from = long ? Math.max(0, (after - this.sum[i]) / long) : 0;
      const share = Math.min(1, Math.max(from, dx || dy ? -(x * dx + y * dy) / (dx * dx + dy * dy) : 0));
      return [{ miles: this.sum[i] + share * long, off: Math.hypot(x + share * dx, y + share * dy) }];
    });
    const limit = Math.min(...spots.map((s) => s.off)) + SAME;
    let best = spots[spots.findIndex((s) => s.off <= limit)];
    for (let i = spots.indexOf(best); i < spots.length && spots[i].off <= limit; i++) if (spots[i].off < best.off) best = spots[i];
    return best;
  }

  /** The way that is left for a ship at a place: from there back to this way, a little ahead, and on to its end. */
  from(place: Place, after = 0): Way {
    const { miles, off } = this.nearest(place, after);
    const join = miles + 2 * off;
    const rest = this.line.filter((_, i) => i === this.line.length - 1 || this.sum[i] > join);
    const { lon, lat } = this.at(join);
    return new Way([[place.lon, place.lat], ...(join < this.miles && off > 0 ? [[lon, lat] as LonLat] : []), ...rest]);
  }
}
