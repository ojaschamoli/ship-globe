import type { Vec3 } from '../astro/sun';

/** What a point of the ship is made of. The shader of paint.ts treats each kind in its own way. */
export const KIND = { paint: 0, glass: 1, hull: 2, scanner: 3 } as const;

/** How a part looks. */
export interface Look {
  /** Red, green and blue from 0 to 255. */
  color: readonly number[];
  kind?: number;
  /** From a mirror at 0 to chalk at 1. */
  rough?: number;
  /** Of glass: how bright it is at night, from 0 to 255. Of a radar: which one. */
  extra?: number;
}

export const paint = (hex: string, rough = 0.55): Look => ({ color: [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)), rough });

const plus = (a: Vec3, b: Vec3, f = 1): Vec3 => [a[0] + b[0] * f, a[1] + b[1] * f, a[2] + b[2] * f];
const minus = (a: Vec3, b: Vec3): Vec3 => plus(a, b, -1);
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const between = (a: Vec3, b: Vec3, t: number): Vec3 => plus(a, minus(b, a), t);
const unit = (a: Vec3): Vec3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

interface Frame {
  at: Vec3;
  /** The end towards z goes down, in radians. */
  lean?: number;
  /** Round the upright axis, in radians. */
  turn?: number;
}

/** Collects the points and triangles of a model that is made in code. Metres. */
export class Parts {
  readonly points: number[] = [];
  readonly normals: number[] = [];
  readonly colours: number[] = [];
  readonly kinds: number[] = [];
  readonly index: number[] = [];
  /** Lines too thin for triangles of their own size: they never get thinner than a pixel, but fade. */
  readonly wires = { points: [] as number[], ways: [] as number[], colours: [] as number[], index: [] as number[] };
  private frame: Frame | null = null;

  /** @param grain how large the pieces of a flat plate may be: soft shadows live on its points */
  constructor(private readonly grain: number) {}

  /** Everything drawn meanwhile stands in a frame of its own. */
  within(frame: Frame, draw: () => void): void {
    this.frame = frame;
    draw();
    this.frame = null;
  }

  point(p: Vec3, n: Vec3, { color, kind = KIND.paint, rough = 0.55, extra = 0 }: Look): number {
    const [q, m] = [this.place(p, true), this.place(n, false)];
    this.points.push(...q);
    this.normals.push(...m.map((v) => Math.round(v * 127)), Math.round(rough * 127));
    this.colours.push(color[0], color[1], color[2], 255);
    this.kinds.push(kind, extra, 0, 0);
    return this.points.length / 3 - 1;
  }

  /** A flat plate with four corners, seen from the side where they run against the clock. */
  plate(a: Vec3, b: Vec3, c: Vec3, d: Vec3, look: Look, size = this.grain): void {
    const [nu, nv] = [[a, b], [a, d]].map(([p, q]) => Math.min(60, Math.max(1, Math.ceil(Math.hypot(...minus(q, p)) / size))));
    const n = unit(cross(minus(b, a), minus(d, a)));
    const at: number[] = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) at.push(this.point(between(between(a, b, i / nu), between(d, c, i / nu), j / nv), n, look));
    this.net(at, nu + 1);
  }

  /** From one corner to the opposite one. Without a bottom unless one can look at it from below. */
  box([x0, y0, z0]: Vec3, [x1, y1, z1]: Vec3, look: Look, { bottom = false, size = this.grain } = {}): void {
    if (x0 > x1) [x0, x1] = [x1, x0];
    if (z0 > z1) [z0, z1] = [z1, z0];
    const at = (x: number, y: number, z: number): Vec3 => [x, y, z];
    this.plate(at(x0, y0, z1), at(x1, y0, z1), at(x1, y1, z1), at(x0, y1, z1), look, size);
    this.plate(at(x1, y0, z0), at(x0, y0, z0), at(x0, y1, z0), at(x1, y1, z0), look, size);
    this.plate(at(x1, y0, z1), at(x1, y0, z0), at(x1, y1, z0), at(x1, y1, z1), look, size);
    this.plate(at(x0, y0, z0), at(x0, y0, z1), at(x0, y1, z1), at(x0, y1, z0), look, size);
    this.plate(at(x0, y1, z1), at(x1, y1, z1), at(x1, y1, z0), at(x0, y1, z0), look, size);
    if (bottom) this.plate(at(x0, y0, z0), at(x1, y0, z0), at(x1, y0, z1), at(x0, y0, z1), look, size);
  }

  /** @param end its radius at the other end */
  tube(a: Vec3, b: Vec3, radius: number, look: Look, { sides = 8, end = radius, caps = false } = {}): void {
    const long = minus(b, a), way = unit(long);
    const u = unit(cross(way, Math.abs(way[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), v = cross(way, u);
    const out = (s: number): Vec3 => {
      const g = (s / sides) * 2 * Math.PI;
      return plus(plus([0, 0, 0], u, Math.cos(g)), v, Math.sin(g));
    };
    const pieces = Math.max(1, Math.ceil(Math.hypot(...long) / 9));
    const rings: number[][] = [];
    for (let k = 0; k <= pieces; k++) rings.push(Array.from({ length: sides }, (_, s) => this.point(plus(plus(a, long, k / pieces), out(s), radius + ((end - radius) * k) / pieces), out(s), look)));
    for (let k = 0; k < pieces; k++) for (let s = 0; s < sides; s++) {
      const h = (s + 1) % sides;
      this.index.push(rings[k][s], rings[k][h], rings[k + 1][h], rings[k][s], rings[k + 1][h], rings[k + 1][s]);
    }
    if (caps) for (const [c, r, n] of [[a, radius, plus([0, 0, 0], way, -1)], [b, end, way]] as [Vec3, number, Vec3][]) {
      const middle = this.point(c, n, look);
      const ring = Array.from({ length: sides }, (_, s) => this.point(plus(c, out(s), r), n, look));
      ring.forEach((p, s) => this.index.push(middle, ...(n === way ? [p, ring[(s + 1) % sides]] : [ring[(s + 1) % sides], p])));
    }
  }

  ball(c: Vec3, radius: number, look: Look, sides = 14): void {
    const rows = sides / 2;
    const at: number[] = [];
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= sides; i++) {
      const [a, g] = [(j / rows) * Math.PI, (i / sides) * 2 * Math.PI];
      const n: Vec3 = [Math.sin(a) * Math.cos(g), Math.cos(a), Math.sin(a) * Math.sin(g)];
      at.push(this.point(plus(c, n, radius), n, look));
    }
    this.net(at, sides + 1, true);
  }

  /** A round body from rings of as many points each, like a boat from its ribs. */
  loft(rings: Vec3[][], look: Look): void {
    const [long, around] = [rings.length, rings[0].length];
    const at: number[] = [];
    for (let k = 0; k < long; k++) for (let s = 0; s <= around; s++) {
      const p = rings[k][s % around];
      const along = minus(rings[Math.min(long - 1, k + 1)][s % around], rings[Math.max(0, k - 1)][s % around]);
      const side = minus(rings[k][(s + 1) % around], rings[k][(s + around - 1) % around]);
      const n = cross(side, along);
      at.push(this.point(p, Math.hypot(...n) > 1e-6 ? unit(n) : [0, 0, k === 0 ? -1 : 1], look));
    }
    this.net(at, around + 1);
  }

  /** A curved sheet from points in rows, with their own normals. */
  sheet(rows: { p: Vec3; n: Vec3 }[][], look: Look, back = false): void {
    this.net(rows.flat().map(({ p, n }) => this.point(p, n, look)), rows[0].length, back);
  }

  line(a: Vec3, b: Vec3, radius: number, { color }: Look): void {
    const { points, ways, colours, index } = this.wires;
    const first = points.length / 3;
    const [p, q] = [this.place(a, true), this.place(b, true)];
    const way = unit(minus(q, p));
    for (const [c, side] of [[p, -1], [p, 1], [q, 1], [q, -1]] as [Vec3, number][]) {
      points.push(...c);
      ways.push(...way, side * radius);
      colours.push(color[0], color[1], color[2], 255);
    }
    index.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }

  /** As high as rails are for people, whatever the size of the ship. */
  rail(path: Vec3[], look: Look, { height = 1.05, every = 1.6 } = {}): void {
    for (let k = 0; k < path.length - 1; k++) {
      const [a, b] = [path[k], path[k + 1]];
      const posts = Math.max(1, Math.round(Math.hypot(...minus(b, a)) / every));
      for (let i = 0; i < posts + (k === path.length - 2 ? 1 : 0); i++) {
        const foot = between(a, b, i / posts);
        this.line(foot, plus(foot, [0, height, 0]), 0.03, look);
      }
      for (const [f, r] of [[1, 0.028], [0.66, 0.014], [0.33, 0.014]]) this.line(plus(a, [0, height * f, 0]), plus(b, [0, height * f, 0]), r, look);
    }
  }

  /** Triangles between rows of points. */
  private net(at: number[], width: number, back = false): void {
    for (let o = 0; o + width < at.length; o++) {
      if (o % width === width - 1) continue;
      const [a, b, c, d] = [at[o], at[o + 1], at[o + width + 1], at[o + width]];
      this.index.push(...(back ? [a, c, b, a, d, c] : [a, b, c, a, c, d]));
    }
  }

  private place([x, y, z]: Vec3, moves: boolean): Vec3 {
    if (!this.frame) return [x, y, z];
    const { at, lean = 0, turn = 0 } = this.frame;
    [y, z] = [y * Math.cos(lean) - z * Math.sin(lean), y * Math.sin(lean) + z * Math.cos(lean)];
    [x, z] = [x * Math.cos(turn) + z * Math.sin(turn), -x * Math.sin(turn) + z * Math.cos(turn)];
    return moves ? [x + at[0], y + at[1], z + at[2]] : [x, y, z];
  }
}
