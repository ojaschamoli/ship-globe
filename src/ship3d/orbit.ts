import type { Vec3 } from '../astro/sun';
import { clamp, mix } from './hull';
import type { ShipSize } from './look';

/** Where the camera is and what it looks at, in metres: to starboard, up from still water, and ahead of the ship's middle. */
export interface Stand {
  eye: Vec3;
  at: Vec3;
}

const DEG = Math.PI / 180;
const STEEPEST = 80 * DEG;
/** Metres between the ship and the camera at the least: a share of the length, or this. */
const NEAREST = { share: 0.11, metres: 10 };
/** How far the owner can go, compared with where the ship just fills the picture. */
const FURTHEST = 2.2;
/** Past that, the picture follows the fingers less and less. Beyond this much more, the owner wants to leave. */
const GIVE = 0.35;
/** So much of the way from the middle of the picture to its edge belongs to the ship at first. */
const FILLS = 0.84;
/** Seconds that the camera glides on after a finger lifts. */
const GLIDE = 0.35;
/** Shares of the length: how high the ship is, and what has to be in the picture. */
const MAST = 0.27;
const OUTLINE: Vec3[] = [[-1, 0.05, -0.5], [1, 0.05, -0.5], [-1, 0.05, 0.42], [1, 0.05, 0.42], [0, 0.06, 0.5], [0, 0.24, -0.4]];

/** The camera around the ship: one finger walks it around and up and down, two fingers bring it closer. */
export class Orbit {
  /** Height of the waves in metres. The camera stays above them. */
  sea = 0;
  /** Clockwise from the bow, and up from the water. */
  private around = 0;
  private rise = 0;
  /** Metres between the ship and the camera, as the fingers want it. */
  private reach = 0;
  private furthest = 0;
  private aspect = 1;
  private tangent = 1;
  /** What the finger has done since the last picture, and how fast that was. */
  private readonly moved = { around: 0, rise: 0 };
  private readonly pace = { around: 0, rise: 0 };
  private held = false;

  constructor(private readonly ship: ShipSize) {}

  /** The picture has a new shape. The ship fills as much of it as before. @param fov from top to bottom, in degrees */
  fit(aspect: number, fov: number): void {
    const before = this.reach && this.needed(this.around, this.rise);
    this.aspect = aspect;
    this.tangent = Math.tan((fov / 2) * DEG);
    this.furthest = FURTHEST * this.needed(...this.first);
    if (before) this.reach = clamp((this.reach * this.needed(this.around, this.rise)) / before, this.nearest, this.furthest);
  }

  /** The first look: at the bow, from this side. */
  start(side: 'port' | 'starboard'): void {
    const [around, rise] = this.first;
    this.around = side === 'port' ? -around : around;
    this.rise = rise;
    this.reach = this.needed(around, rise);
    this.pace.around = this.pace.rise = this.moved.around = this.moved.rise = 0;
    this.held = false;
  }

  /** One finger has moved, in shares of the shorter side of the screen: to the right, and down. */
  drag(right: number, down: number): void {
    // Close to the ship the same way of the finger is a shorter walk.
    const far = clamp(this.air / (0.8 * this.ship.length));
    const around = right * mix(55, 160, far) * DEG;
    const rise = down * mix(55, 100, far) * DEG;
    this.turn(around, rise);
    this.moved.around += around;
    this.moved.rise += rise;
    this.held = true;
  }

  /** Two fingers have moved apart by this factor. True when they are so close that the owner wants to leave. */
  pinch(scale: number): boolean {
    // What is in the middle of the picture grows as much as the fingers have moved.
    const away = this.away(this.reach) / scale;
    let [near, far] = [this.nearest, 3 * this.furthest];
    for (let i = 0; i < 40; i++) {
      const middle = (near + far) / 2;
      if (this.away(middle) < away) near = middle;
      else far = middle;
    }
    this.reach = near;
    this.held = true;
    return this.reach > (1 + GIVE) * this.furthest;
  }

  /** No finger is on the screen any more. */
  release(): void {
    this.held = false;
  }

  /** @param seconds since the last picture */
  tick(seconds: number): void {
    const { moved, pace } = this;
    if (this.held) {
      const share = 1 - Math.exp(-seconds / 0.05);
      for (const way of ['around', 'rise'] as const) {
        pace[way] += (moved[way] / Math.max(seconds, 1e-3) - pace[way]) * share;
        moved[way] = 0;
      }
      return;
    }
    const left = Math.exp(-seconds / GLIDE);
    this.turn(pace.around * GLIDE * (1 - left), pace.rise * GLIDE * (1 - left));
    pace.around *= left;
    pace.rise *= left;
    if (this.reach > this.furthest) this.reach = mix(this.furthest, this.reach, Math.exp(-seconds / 0.12));
  }

  get stand(): Stand {
    return this.standAt(this.around, this.rise, this.air);
  }

  /** What the camera needs to look at the bow from starboard: around, and up. */
  private get first(): [number, number] {
    const upright = clamp((1.5 - this.aspect) / 0.9);
    return [mix(54, 38, upright) * DEG, mix(8, 10, upright) * DEG];
  }

  private get nearest(): number {
    return Math.max(NEAREST.metres, NEAREST.share * this.ship.length);
  }

  /** Metres between the ship and the camera. */
  private get air(): number {
    const over = this.reach / this.furthest - 1;
    return over > 0 ? this.furthest * (1 + GIVE * (1 - Math.exp(-over / GIVE))) : this.reach;
  }

  private turn(around: number, rise: number): void {
    this.around += around;
    this.rise = clamp(this.rise + rise, 0, STEEPEST);
  }

  private standAt(around: number, rise: number, air: number): Stand {
    const { length, beam } = this.ship;
    const [x, y, z] = [Math.cos(rise) * Math.sin(around), Math.sin(rise), Math.cos(rise) * Math.cos(around)];
    // Fuller than an egg, so that the corners of the ship stay inside, and still without an edge.
    const full = (x ** 4 + y ** 4 + z ** 4) ** -0.25;
    // The height depends on the rise alone: whoever walks around stays on one level.
    const up = (Math.cos(rise) ** 4 + y ** 4) ** -0.25;
    // From far away the whole ship is in the middle, and close by the part that is next to the camera.
    const near = 1 / (1 + (air / (0.5 * length)) ** 2);
    return {
      eye: [full * (beam / 2 + air) * x, 2 + this.sea + up * (MAST * length + air) * y, full * (length / 2 + air) * z],
      at: [0, 0.08 * length, ((length - beam) / 2) * z * near],
    };
  }

  /** Metres from the camera to what it looks at. */
  private away(air: number): number {
    const { eye, at } = this.standAt(this.around, this.rise, air);
    return Math.hypot(eye[0] - at[0], eye[1] - at[1], eye[2] - at[2]);
  }

  /** The least distance from which the whole ship fits into the picture. */
  private needed(around: number, rise: number): number {
    const { length, beam } = this.ship;
    let [near, far] = [this.nearest, 60 * length];
    for (let i = 0; i < 40; i++) {
      const middle = Math.sqrt(near * far);
      const stand = this.standAt(around, rise, middle);
      if (OUTLINE.every(([x, y, z]) => this.edge(stand, [(x * beam) / 2, y * length, z * length]) < FILLS)) far = middle;
      else near = middle;
    }
    return far;
  }

  /** How far from the middle of the picture a place is. The edge is at 1. */
  private edge({ eye, at }: Stand, place: Vec3): number {
    const [fx, fy, fz] = eye.map((v, i) => at[i] - v);
    const [px, py, pz] = eye.map((v, i) => place[i] - v);
    const flat = Math.hypot(fx, fz);
    const whole = Math.hypot(flat, fy);
    const ahead = (px * fx + py * fy + pz * fz) / whole;
    if (ahead <= 0) return Infinity;
    const aside = (px * fz - pz * fx) / flat;
    const above = (py * flat * flat - (px * fx + pz * fz) * fy) / (flat * whole);
    return Math.max(Math.abs(aside) / this.aspect, Math.abs(above)) / (ahead * this.tangent);
  }
}
