import { between, sail, type Place } from '../../src/ship/rhumb';
import type { Point } from '../../src/ship/track';

const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const T0 = Date.UTC(2027, 0, 3, 6);

/** Writes the track of a ship: every step goes on where the last one has ended, with a position every 5 minutes. */
export class Trip {
  readonly points: Point[] = [];
  private place: Place;

  constructor(
    lon: number,
    lat: number,
    public now = T0,
  ) {
    this.place = { lon, lat };
  }

  sail(course: number, kn: number, hours: number, every = 5): this {
    for (let passed = every; passed <= hours * 60 + 1e-6; passed += every) {
      this.place = sail(this.place, course, (kn * every) / 60);
      this.save(every, kn < 1 ? 0 : kn, kn < 1 ? null : course);
    }
    return this;
  }

  /** Straight to a place. */
  to(lon: number, lat: number, kn: number, every = 5): this {
    const { miles, course } = between(this.place, { lon, lat });
    this.sail(course, kn, miles / kn, every);
    [this.place.lat, this.points.at(-1)!.lat] = [lat, lat];
    return this;
  }

  /** At anchor the ship swings by so many miles to both sides. */
  lie(hours: number, swing = 0.02): this {
    const middle = this.place;
    for (let i = 1; i <= hours * 12; i++) {
      this.place = sail(middle, 90, swing * Math.sin(i / 3));
      this.save(5, 0, null);
    }
    this.place = middle;
    return this;
  }

  /** Nobody hears from the ship. It goes on, or stays. */
  unseen(hours: number, course = 0, kn = 0): this {
    this.place = sail(this.place, course, kn * hours);
    this.now += hours * HOUR;
    return this;
  }

  private save(minutes: number, speedKn: number, course: number | null): void {
    this.now += minutes * MINUTE;
    const lon = ((((this.place.lon + 180) % 360) + 360) % 360) - 180;
    this.points.push({ time: this.now, lon, lat: this.place.lat, speedKn, course });
  }
}

/** Finds the port within 10 km of a place. */
export const portsAt =
  (ports: Record<string, [number, number]>) =>
  (place: Place): string | null =>
    Object.entries(ports).find(([, [lon, lat]]) => between(place, { lon, lat }).miles * 1.852 <= 10)?.[0] ?? null;
