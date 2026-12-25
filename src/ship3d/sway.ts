import { clamp, type Hull } from './hull';

/** One way of moving, like a weight on a spring. */
interface Spring {
  /** Turns a second, in radians, and how quickly it comes to rest. */
  pace: number;
  damping: number;
  speed: number;
  aim: number;
}

const G = 9.81;
const ALONG = 9;

/**
 * How the ship answers to the sea. Water higher along the hull lifts it, more of it at one end or
 * side tilts it. Short waves cancel out along the hull, as they do for a real ship.
 */
export class Sway {
  /** Metres. */
  heave = 0;
  /** Radians: bow up, and starboard side up. */
  pitch = 0;
  roll = 0;
  /** Where it needs to know the height of the water: metres to starboard and ahead. */
  readonly points: readonly (readonly [number, number])[];
  private readonly springs: Record<'heave' | 'pitch' | 'roll', Spring>;

  constructor(hull: Hull, draught: number) {
    const { length, beam } = hull;
    this.points = Array.from({ length: ALONG * 3 }, (_, i) => {
      const share = 0.04 + (0.9 * Math.floor(i / 3)) / (ALONG - 1);
      return [((i % 3) - 1) * 0.8 * hull.half(share, draught), (share - 0.5) * length] as const;
    });
    // The water that moves with the hull counts as about as much again. The empty ship lies stiffer.
    const bob = Math.sqrt(G / (1.7 * draught));
    const metacentre = beam * (0.08 + 0.3 * clamp(0.67 - draught / hull.depth));
    const spring = (pace: number, damping: number): Spring => ({ pace, damping, speed: 0, aim: 0 });
    this.springs = { heave: spring(bob, 0.4), pitch: spring(bob * 1.08, 0.4), roll: spring((2 * Math.PI * Math.sqrt(metacentre)) / (0.8 * beam), 0.09) };
  }

  /** @param heights of the water at the points */
  feel(heights: ArrayLike<number>): void {
    let [sum, ahead, aheads, aside, asides] = [0, 0, 0, 0, 0];
    const middle = this.points.reduce((s, [, y]) => s + y, 0) / this.points.length;
    this.points.forEach(([x, y], i) => {
      sum += heights[i];
      ahead += (y - middle) * heights[i];
      aheads += (y - middle) ** 2;
      aside += x * heights[i];
      asides += x * x;
    });
    const { heave, pitch, roll } = this.springs;
    // At the middle of the ship, wherever the middle of the points is.
    heave.aim = sum / this.points.length - (ahead / aheads) * middle;
    pitch.aim = Math.atan(ahead / aheads);
    roll.aim = Math.atan(aside / asides);
  }

  /** Lies at once as the water holds it, for the first picture. */
  settle(): void {
    for (const way of ['heave', 'pitch', 'roll'] as const) this[way] = this.springs[way].aim;
  }

  step(seconds: number): void {
    // After a pause the ship goes on from where it was, as if no time had passed.
    let left = Math.min(seconds, 0.25);
    while (left > 1e-6) {
      const dt = Math.min(left, 1 / 40);
      left -= dt;
      this.heave = this.move(this.springs.heave, this.heave, 15, dt);
      this.pitch = this.move(this.springs.pitch, this.pitch, 0.14, dt);
      this.roll = this.move(this.springs.roll, this.roll, 0.43, dt);
    }
  }

  private move(spring: Spring, at: number, most: number, dt: number): number {
    const { pace, damping, aim } = spring;
    spring.speed += (pace * pace * (aim - at) - 2 * damping * pace * spring.speed) * dt;
    const next = at + spring.speed * dt;
    if (Math.abs(next) <= most) return next;
    spring.speed = 0;
    return Math.sign(next) * most;
  }
}
