import type { Vec3 } from '../astro/sun';
import { clamp, mix, type Hull } from './hull';
import { KIND, paint, Parts, type Look } from './parts';

export { KIND } from './parts';

/** The colours to choose from. Under the waterline every hull is red. */
export const HULL_PAINTS = { navy: '#1d2f45', black: '#1b1d1f', red: '#84261f', green: '#1d4a3b', grey: '#6d777c', blue: '#1c5288' } as const;
export type HullPaint = keyof typeof HULL_PAINTS;

/** A light that shows from one angle to another, in degrees from the bow. */
export interface Lamp {
  at: Vec3;
  color: Vec3;
  from: number;
  to: number;
}

/** Metres: x to starboard, y up from the keel, z towards the stern. The middle of the ship is at 0. */
export interface Model {
  points: Float32Array;
  /** Three parts of the direction, then how rough it is, all from -127 to 127. */
  normals: Int8Array;
  colours: Uint8Array;
  /** See KIND, then what belongs to it, then two times 0. */
  kinds: Uint8Array;
  index: Uint32Array;
  /** Rails and ropes. Each point has the way of its line, and how far to which side of it it lies. */
  wires: { points: Float32Array; ways: Float32Array; colours: Uint8Array; index: Uint32Array };
  lamps: Lamp[];
  /** What the two radars turn around. */
  scanners: [Vec3, Vec3];
  /** Where the officer on watch stands. */
  eye: Vec3;
}

const WHITE = paint('#e9e7df');
const DECK = paint('#8a3f30', 0.8);
const GREY = paint('#9aa09f');
const STEEL = paint('#6d7474');
const DARK = paint('#22282b');
const PIPE = paint('#c9c6bb', 0.5);
const RED = paint('#a83224');
const YELLOW = paint('#d9a21b');
const ORANGE = paint('#e8590f', 0.35);
const GEAR = paint('#7f8a86');
const TIER = 2.8;

/** Everything that the builders of the parts need to know. */
class Yard {
  readonly parts: Parts;
  readonly half: number;
  readonly deck: number;
  /** Fittings grow with the ship, but slower. */
  readonly f: number;
  /** Metres from the stern to the front of the house. */
  readonly aft: number;
  /** Where the raised deck at the bow begins, and how high it lies. */
  readonly bowFrom: number;
  readonly bowDeck: number;
  readonly tiers: number;
  /** Height of the bridge deck. */
  readonly bridge: number;
  readonly house: { half: number; front: number; back: number };

  constructor(readonly hull: Hull, readonly paint: Look) {
    const { length, beam, depth } = hull;
    this.half = beam / 2;
    this.deck = depth;
    this.f = Math.sqrt(beam / 32.2);
    const long = (length / 183) ** (2 / 3);
    this.aft = 36.6 * long;
    this.bowFrom = 1 - (15 * long) / length;
    this.bowDeck = hull.top - 1.15;
    this.tiers = clamp(Math.round(5 * (length / 183) ** 0.4), 3, 7);
    this.bridge = depth + 0.1 + this.tiers * TIER;
    this.house = { half: 0.392 * beam, front: this.behind(1), back: this.behind(0.64) };
    this.parts = new Parts(2.6 * Math.max(1, this.f));
  }

  /** From a share of the length, counted from the stern. */
  z(share: number): number {
    return this.hull.length * (0.5 - share);
  }

  /** From a share of the part behind the front of the house. */
  behind(share: number): number {
    return this.hull.length / 2 - share * this.aft;
  }

  share(z: number): number {
    return 0.5 - z / this.hull.length;
  }

  /** Half the width of the main deck, and of the raised one at the bow. */
  edge(share: number, height = this.deck): number {
    return this.hull.half(share, height);
  }
}

/** One side of the hull between some heights, from share a to share b at each height. */
function shell(yard: Yard, heights: number[], count: number, along: (i: number, height: number) => number): void {
  const { hull, parts, paint: look } = yard;
  for (const side of [1, -1]) {
    const at = (i: number, y: number): Vec3 => {
      const share = along(clamp(i, 0, count), y);
      return [side * hull.half(share, y), y, yard.z(share)];
    };
    parts.sheet(heights.map((y) => Array.from({ length: count + 1 }, (_, i) => {
      const [a, b, c, d] = [at(i - 0.02, y), at(i + 0.02, y), at(i, Math.max(0, y - 0.02)), at(i, Math.min(hull.top, y + 0.02))];
      const [along_, up] = [b.map((v, k) => v - a[k]), d.map((v, k) => v - c[k])];
      let n: Vec3 = [along_[1] * up[2] - along_[2] * up[1], along_[2] * up[0] - along_[0] * up[2], along_[0] * up[1] - along_[1] * up[0]];
      const l = Math.hypot(...n);
      n = l < 1e-9 ? [0, 0, -1] : (n.map((v) => v / l) as Vec3);
      if (n[0] * side < -1e-6) n = n.map((v) => -v) as Vec3;
      return { p: at(i, y), n };
    })), { ...look, kind: KIND.hull, rough: 0.42 }, side < 0);
  }
}

function hullOfIt(yard: Yard): void {
  const { hull, parts, deck, bowFrom, paint: look } = yard;
  const steps = [0, 0.02, 0.05, 0.095, 0.137, 0.18, 0.237, 0.295, 0.358, 0.42, 0.484, 0.547, 0.6, 0.647, 0.705, 0.78, 0.853, 0.926, 1].map((v) => v * deck);
  // Closer together towards the ends, where the hull is round.
  shell(yard, steps, 110, (i, y) => {
    const [stern, bow] = hull.ends(y);
    const s = i / 110;
    return mix(stern, bow, s < 0.5 ? 0.5 * (2 * s) ** 1.35 : 1 - 0.5 * (2 - 2 * s) ** 1.6);
  });
  shell(yard, [0, 0.25, 0.5, 0.72, 0.87, 1].map((v) => mix(deck, hull.top, v)), 34, (i, y) => mix(bowFrom, hull.ends(y)[1], 1 - (1 - i / 34) ** 1.7));

  const stern = [0, 0.2, 0.41, 0.484, 0.553, 0.61, 0.647, 0.705, 0.79, 0.895, 1].map((v) => v * deck);
  for (let i = 1; i < stern.length; i++) {
    const at = (side: number, y: number): Vec3 => [side * hull.half(hull.ends(y)[0], y), y, yard.z(hull.ends(y)[0])];
    parts.plate(at(-1, stern[i - 1]), at(1, stern[i - 1]), at(1, stern[i]), at(-1, stern[i]), { ...look, kind: KIND.hull, rough: 0.42 });
  }
  // The rudder, which looks out of the water when the ship is empty.
  parts.box([-0.35, 0.03 * deck, yard.z(0.036)], [0.35, 0.5 * deck, yard.z(0.012)], { ...look, kind: KIND.hull, rough: 0.5 });
  // The flat top of the bulwark at the bow.
  for (const side of [1, -1]) {
    const rows = Array.from({ length: 25 }, (_, i) => {
      const share = mix(bowFrom, 0.9995, 1 - (1 - i / 24) ** 1.7);
      const w = hull.half(share, hull.top);
      return [w, Math.max(0, w - 0.28)].map((x): { p: Vec3; n: Vec3 } => ({ p: [side * x, hull.top, yard.z(share)], n: [0, 1, 0] }));
    });
    parts.sheet(rows, look, side < 0);
  }
}

/** A deck from side to side, a little higher in the middle so that water runs off. It ends just inside the plates. */
function floor(yard: Yard, height: number, from: number, to: number, [long, across]: [number, number], camber: number, gap: number): void {
  const rows = Array.from({ length: long + 1 }, (_, i) => {
    const share = mix(from, to, i / long);
    const w = Math.max(0, yard.edge(Math.min(share, yard.hull.ends(height)[1] - 0.0004), height) - gap);
    return Array.from({ length: across + 1 }, (_, j): { p: Vec3; n: Vec3 } => {
      const s = (j / across) * 2 - 1;
      return { p: [s * w, height + camber * (1 - s * s), yard.z(share)], n: [0, 1, 0] };
    });
  });
  yard.parts.sheet(rows, DECK);
}

function decks(yard: Yard): void {
  const { hull, parts, deck, bowDeck, bowFrom, z } = yard;
  floor(yard, deck, 0.0005, bowFrom + 0.002, [150, 26], 0.35, 0.06);
  floor(yard, bowDeck, bowFrom, hull.ends(bowDeck)[1] - 0.5 / hull.length, [22, 14], 0.15, 0.25);
  const front = yard.z(bowFrom);
  const [low, high] = [yard.edge(bowFrom), yard.edge(bowFrom, bowDeck)];
  parts.plate([-low, deck, front], [low, deck, front], [high, bowDeck, front], [-high, bowDeck, front], WHITE, 1.6);
  for (const x of [-0.43 * yard.half, 0.43 * yard.half]) parts.box([x - 0.45, deck + 0.4, front + 0.01], [x + 0.45, deck + 2.3, front + 0.08], STEEL);

  for (const side of [1, -1]) {
    // A low edge that keeps spilled cargo on board, and the rails, open at the manifold.
    const strip = Array.from({ length: 90 }, (_, i) => {
      const share = mix(0.004, bowFrom, i / 89), w = yard.edge(share);
      return [0, 0.24].map((up): { p: Vec3; n: Vec3 } => ({ p: [side * (w - 0.08), deck + up, z.call(yard, share)], n: [side, 0, 0] }));
    });
    parts.sheet(strip, STEEL, side < 0);
    const rail = (from: number, to: number, count: number): void => parts.rail(Array.from({ length: count + 1 }, (_, i): Vec3 => {
      const share = mix(from, to, i / count);
      return [side * (yard.edge(share) - 0.35), deck + 0.05, yard.z(share)];
    }), WHITE);
    rail(0.006, 0.13, 8);
    rail(0.13, 0.47, 6);
    rail(0.53, bowFrom - 0.003, 9);
  }
  const w = yard.edge(0.004) - 0.1;
  parts.rail([[-w, deck, yard.z(0.004)], [w, deck, yard.z(0.004)]], WHITE);
}

/** Tanks and their fittings: beams over the deck, pipes, hatches, vents, foam monitors and the walkway. */
function cargo(yard: Yard): void {
  const { parts, deck, f, half } = yard;
  const from = yard.share(yard.house.front) + 0.035, to = yard.bowFrom - 0.013;
  for (let i = 0; i <= 13; i++) {
    const share = mix(from, to, i / 13), w = yard.edge(share) - 0.15 * half, z = yard.z(share);
    parts.box([-w, deck + 0.1, z - 0.14], [w, deck + 0.95, z + 0.14], DECK, { size: 3.2 * f });
  }

  const [back, front] = [yard.house.front - 4 * f, yard.z(yard.bowFrom) + 6.5 * f];
  const pipes = [[-4.4, 0.32], [-3.5, 0.32], [-2.6, 0.32], [-1.7, 0.32], [-0.8, 0.26], [0, 0.26], [0.7, 0.2], [1.3, 0.2], [1.9, 0.16], [2.4, 0.13], [2.8, 0.13]];
  pipes.forEach(([x, r], i) => {
    const y = deck + 1.75 + r * f;
    parts.tube([x * f, y, back], [x * f, y, front + (i % 4) * 8 * f], r * f, i < 6 ? PIPE : i < 8 ? RED : GREY);
  });
  const walk = [4 * f, 4 * f + 1.5];
  for (let z = back - 1.5; z > front; z -= 6.2 * f) {
    parts.box([-5 * f, deck + 1.52, z - 0.13], [3.3 * f, deck + 1.72, z + 0.13], STEEL, { size: 9 });
    for (const x of [-4.9, -1.2, 3.1]) parts.box([x * f - 0.12, deck + 0.2, z - 0.12], [x * f + 0.12, deck + 1.55, z + 0.12], STEEL, { size: 9 });
    for (const x of [walk[0] + 0.1, walk[1] - 0.1]) parts.box([x - 0.08, deck + 0.2, z - 1.1], [x + 0.08, deck + 2.1, z - 0.94], STEEL, { size: 9 });
  }
  const ends = [yard.house.front - 0.3, yard.z(yard.bowFrom)];
  parts.box([walk[0], deck + 2.1, ends[1]], [walk[1], deck + 2.2, ends[0]], STEEL, { size: 4 * f, bottom: true });
  for (const x of walk) parts.rail([[x, deck + 2.2, ends[0]], [x, deck + 2.2, ends[1]]], YELLOW, { every: 2.2 });

  for (let k = 0; k < 7; k++) for (const side of [1, -1]) {
    const share = mix(from, to, (k + 0.5) / 7), w = yard.edge(share), z = yard.z(share);
    const hatch = side * w * 0.56, vent = side * w * 0.42;
    parts.tube([hatch, deck, z - 3 * f], [hatch, deck + 1, z - 3 * f], 0.75, GREY, { sides: 14, caps: true });
    parts.tube([hatch, deck + 1, z - 3 * f], [hatch, deck + 1.12, z - 3 * f], 0.85, STEEL, { sides: 14, caps: true });
    parts.tube([vent, deck, z + f], [vent, deck + 3.1, z + f], 0.16, PIPE);
    parts.tube([vent, deck + 3.1, z + f], [vent, deck + 3.9, z + f], 0.34, RED, { sides: 10, caps: true });
    for (const [x, off] of [[0.75, 2.5], [0.75, -6], [0.36, 5], [0.8, 6.5]]) parts.tube([side * w * x, deck, z + off * f], [side * w * x, deck + 0.7, z + off * f], 0.28, GREY, { sides: 10, caps: true });
    parts.tube([side * w * 0.33, deck + 1.2, z + 4.4 * f], [side * w * 0.72, deck + 0.9, z + 4.4 * f], 0.17 * f, PIPE, { sides: 6 });
  }

  for (let k = 0; k < 6; k++) {
    const z = mix(back - 2 * f, front, k / 5), x = walk[1] + 1.1, y = deck + 3;
    parts.box([x, y, z - 0.9], [x + 1.8, y + 0.1, z + 0.9], STEEL, { size: 9, bottom: true });
    for (const a of [0.1, 1.7]) for (const b of [-0.8, 0.8]) parts.box([x + a - 0.07, deck + 0.2, z + b - 0.07], [x + a + 0.07, y, z + b + 0.07], STEEL, { size: 9 });
    parts.tube([x + 0.9, y + 0.1, z], [x + 0.9, y + 1, z], 0.14, RED);
    parts.tube([x + 0.9, y + 1, z], [x + 2.3, y + 1.5, z], 0.11, RED, { caps: true });
    parts.rail([[x, y + 0.1, z - 0.9], [x + 1.8, y + 0.1, z - 0.9], [x + 1.8, y + 0.1, z + 0.9], [x, y + 0.1, z + 0.9]], WHITE, { height: 1 });
  }
}

/** Where the hoses are connected, on both sides, and the cranes that lift them. */
function manifold(yard: Yard): void {
  const { parts, deck, f, half } = yard;
  for (const side of [1, -1]) {
    const end = side * (half - 3.9 * f);
    for (let i = 0; i < 9; i++) {
      const z = (i - 4) * 1.55 * f, r = (i === 0 || i === 8 ? 0.16 : 0.26) * f, valve = end - side * 2 * f;
      parts.tube([0, deck + 2.55, z], [end, deck + 2, z], r, PIPE);
      parts.tube([end - side * 0.05, deck + 2, z], [end + side * 0.12, deck + 2, z], r + 0.16, STEEL, { sides: 12, caps: true });
      parts.tube([valve - side * 0.15, deck + 2.05, z], [valve + side * 0.15, deck + 2.04, z], r + 0.18, i % 2 ? YELLOW : RED, { sides: 10, caps: true });
      parts.tube([valve, deck + 2, z], [valve, deck + 3, z], 0.05, STEEL, { sides: 5 });
      parts.tube([valve, deck + 3, z], [valve, deck + 3.06, z], 0.3, RED, { sides: 10, caps: true });
      parts.box([end - side * 0.7 - 0.12, deck + 0.6, z - 0.12], [end - side * 0.7 + 0.12, deck + 1.8, z + 0.12], STEEL, { size: 9 });
    }
    // The tray under it.
    parts.box([side * (half - 6.5 * f), deck + 0.3, -7.6 * f], [side * (half - 1.7 * f), deck + 0.75, 7.6 * f], STEEL, { size: 3 * f });
  }

  // Large tankers have a crane on each side.
  for (const side of half > 20 ? [1, -1] : [-1]) {
    const x = side * 0.472 * half, z = 8.2 * f, tall = 9.2 * f, arm = 22 * f, y = deck + tall + 1.1 * f, end = z - arm;
    parts.tube([x, deck, z], [x, deck + tall, z], 1.15 * f, WHITE, { sides: 16, end: 0.95 * f });
    parts.box([x - 1.5 * f, deck + tall, z - 1.6 * f], [x + 1.5 * f, deck + tall + 2.4 * f, z + 1.6 * f], WHITE);
    parts.box([x + 1.5 * f, deck + tall + 0.1, z - 2.3 * f], [x + 2.6 * f, deck + tall + 2.1 * f, z - 0.7 * f], GREY);
    parts.box([x - 0.55 * f, y - 0.6 * f, z - arm * 0.55], [x + 0.55 * f, y + 0.6 * f, z], YELLOW, { size: 4 * f, bottom: true });
    parts.box([x - 0.36 * f, y - 0.38 * f, end], [x + 0.36 * f, y + 0.38 * f, z - arm * 0.55], YELLOW, { size: 4 * f, bottom: true });
    parts.tube([x, deck + tall + 2.4 * f, z + 0.8 * f], [x, y + 0.5 * f, z - arm * 0.34], 0.16 * f, STEEL, { sides: 6 });
    parts.line([x, y - 0.3 * f, end + 0.3], [x, y - 3.2 * f, end + 0.3], 0.03, DARK);
    parts.box([x - 0.2, y - 3.7 * f, end + 0.1], [x + 0.2, y - 3.1 * f, end + 0.5], YELLOW, { size: 9 });
    // What the arm rests on at sea.
    for (const dx of [-0.75, 0.75]) parts.box([x + dx * f - 0.12, deck + 0.2, end + 2.1 * f], [x + dx * f + 0.12, y - 0.4 * f, end + 2.35 * f], STEEL, { size: 4 });
    parts.box([x - 0.9 * f, y - 0.6 * f, end + 2 * f], [x + 0.9 * f, y - 0.38 * f, end + 2.45 * f], STEEL, { size: 9, bottom: true });
  }
}

/** Winches, bollards, anchors and the mast at the bow. */
function bowAndMooring(yard: Yard): void {
  const { parts, deck, bowDeck, bowFrom, f, half, hull } = yard;
  const bow = (part: number): number => mix(bowFrom, 1, part);
  const winch = (x: number, y: number, z: number): void => {
    parts.box([x - 2.1 * f, y, z - 0.9 * f], [x + 2.1 * f, y + 0.35, z + 0.9 * f], STEEL);
    parts.tube([x - 1.9 * f, y + 1.1 * f, z], [x + 1.9 * f, y + 1.1 * f, z], 0.55 * f, GEAR, { sides: 14, caps: true });
    for (const d of [-1.9, -0.4, 1.1, 1.9]) parts.tube([x + (d - 0.05) * f, y + 1.1 * f, z], [x + (d + 0.05) * f, y + 1.1 * f, z], 0.95 * f, STEEL, { sides: 16, caps: true });
    parts.box([x + 1.95 * f, y + 0.3, z - 0.6 * f], [x + 2.7 * f, y + 1.6 * f, z + 0.6 * f], GEAR);
  };
  const bollard = (x: number, y: number, z: number): void => {
    for (const d of [-0.55, 0.55]) parts.tube([x, y, z + d * f], [x, y + 0.75 * f, z + d * f], 0.27 * f, DARK, { sides: 10, caps: true });
  };
  for (const side of [1, -1]) {
    winch(side * 0.26 * half, bowDeck + 0.1, yard.z(bow(0.41)));
    winch(side * 0.47 * half, deck + 0.25, yard.behind(0.225));
    for (const share of [0.3, 0.8]) winch(side * 0.56 * half, deck + 0.25, yard.z(share));
    for (const part of [0.2, 0.57]) bollard(side * (yard.edge(bow(part), bowDeck) - 1.4 * f), bowDeck + 0.05, yard.z(bow(part)));
    for (const share of [0.02, 0.075, 0.27, 0.36, 0.62, 0.72, 0.86]) bollard(side * (yard.edge(share) - 1.5 * f), deck + 0.05, yard.z(share));
    // The chain from the winch into its pipe, and the anchor at the end of it, tight against the hull.
    parts.tube([side * 0.15 * half, bowDeck + 0.6, yard.z(bow(0.49))], [side * 0.18 * half, bowDeck + 0.15, yard.z(bow(0.78))], 0.16 * f, DARK, { sides: 6 });
    const share = bow(0.52), y = deck - 0.9 * f, w = hull.half(share, y), next = hull.half(share + 0.01, y);
    const turn = Math.atan2(w - next, 0.01 * hull.length) * side;
    parts.within({ at: [side * w, y, yard.z(share)], turn }, () => {
      parts.tube([side * 0.1, 0.9 * f, 0], [side * 0.32, -1.1 * f, 0], 0.17 * f, DARK, { sides: 6 });
      parts.box([side * 0.05, -1.5 * f, -0.95 * f], [side * 0.5, -1.05 * f, 0.95 * f], DARK, { size: 9, bottom: true });
      for (const d of [-0.8, 0.8]) parts.box([side * 0.12, -1.1 * f, (d - 0.16) * f], [side * 0.42, 0.25 * f, (d + 0.16) * f], DARK, { size: 9 });
    });
  }

  const z = yard.z(bow(0.32)), tall = 11.5 * f, [y0, look] = [bowDeck, WHITE];
  parts.tube([0, y0, z], [0, y0 + tall, z], 0.42 * f, look, { sides: 12, end: 0.2 * f });
  parts.tube([0, y0, z + 2.6 * f], [0, y0 + 0.62 * tall, z + 0.1], 0.14 * f, look, { sides: 6 });
  parts.box([-1.3, y0 + 0.64 * tall, z - 0.5], [1.3, y0 + 0.64 * tall + 0.1, z + 0.5], look, { bottom: true });
  parts.rail([[-1.3, y0 + 0.64 * tall + 0.1, z - 0.5], [1.3, y0 + 0.64 * tall + 0.1, z - 0.5], [1.3, y0 + 0.64 * tall + 0.1, z + 0.5], [-1.3, y0 + 0.64 * tall + 0.1, z + 0.5], [-1.3, y0 + 0.64 * tall + 0.1, z - 0.5]], look, { height: 0.9 });
  parts.box([-0.3, y0 + tall - 0.2, z - 0.4], [0.3, y0 + tall + 0.4, z + 0.1], look);
}

type Facing = 'fore' | 'aft' | 'starboard' | 'port';

/** A window just before a wall. */
function pane({ parts }: Yard, facing: Facing, [x, y, z]: Vec3, wide: number, tall: number, lit: number): void {
  const [w, q] = [wide / 2, 0.03];
  const look: Look = { color: [40, 48, 56], kind: KIND.glass, rough: 0.06, extra: lit };
  if (facing === 'fore') parts.plate([x + w, y, z - q], [x - w, y, z - q], [x - w, y + tall, z - q], [x + w, y + tall, z - q], look, 9);
  if (facing === 'aft') parts.plate([x - w, y, z + q], [x + w, y, z + q], [x + w, y + tall, z + q], [x - w, y + tall, z + q], look, 9);
  if (facing === 'starboard') parts.plate([x + q, y, z + w], [x + q, y, z - w], [x + q, y + tall, z - w], [x + q, y + tall, z + w], look, 9);
  if (facing === 'port') parts.plate([x - q, y, z - w], [x - q, y, z + w], [x - q, y + tall, z + w], [x - q, y + tall, z - w], look, 9);
}

/** Letters as strokes, for the only words on the ship that every tanker carries. */
const LETTERS: Record<string, [number, number][][]> = {
  N: [[[0, 0], [0, 1], [1, 0], [1, 1]]],
  O: [[[0.25, 0], [0.75, 0], [1, 0.25], [1, 0.75], [0.75, 1], [0.25, 1], [0, 0.75], [0, 0.25], [0.25, 0]]],
  S: [[[1, 0.82], [0.75, 1], [0.25, 1], [0, 0.8], [0, 0.65], [0.25, 0.52], [0.75, 0.48], [1, 0.35], [1, 0.2], [0.75, 0], [0.25, 0], [0, 0.18]]],
  M: [[[0, 0], [0, 1], [0.5, 0.35], [1, 1], [1, 0]]],
  K: [[[0, 0], [0, 1]], [[1, 1], [0, 0.42]], [[0.35, 0.62], [1, 0]]],
  I: [[[0.5, 0], [0.5, 1]]],
  G: [[[1, 0.8], [0.75, 1], [0.25, 1], [0, 0.75], [0, 0.25], [0.25, 0], [0.75, 0], [1, 0.25], [1, 0.5], [0.6, 0.5]]],
};

function words({ parts }: Yard, text: string, [middle, y, z]: Vec3, tall: number, look: Look): void {
  const wide = 0.62 * tall, step = 0.92 * tall, thick = 0.085 * tall;
  [...text].forEach((letter, i) => {
    const left = (i - (text.length - 1) / 2) * step - wide / 2;
    for (const line of LETTERS[letter] ?? []) for (let k = 1; k < line.length; k++) {
      const [[a, b], [c, d]] = [line[k - 1], line[k]].map(([u, v]) => [left + u * wide, y + v * tall]);
      const l = Math.hypot(c - a, d - b), [du, dv] = [((c - a) / l) * thick, ((d - b) / l) * thick];
      // Someone ahead of the ship reads it: their right is the port side.
      const at = (u: number, v: number): Vec3 => [middle - u, v, z - 0.03];
      parts.plate(at(a - du / 2 + dv, b - dv / 2 - du), at(c + du / 2 + dv, d + dv / 2 - du), at(c + du / 2 - dv, d + dv / 2 + du), at(a - du / 2 - dv, b - dv / 2 + du), look, 9);
    }
  });
}

/** Where the crew lives: decks with windows, outside stairs and rails. */
function house(yard: Yard): void {
  const { parts, deck, tiers, half } = yard;
  const { half: w, front, back } = yard.house;
  let seed = 1;
  const chance = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const lamp = (): number => (chance() < 0.42 ? Math.round(110 + 145 * chance()) : 0);
  const over = Math.min(1.5, half - w - 0.2);
  for (let k = 0; k < tiers; k++) {
    const y = deck + 0.1 + k * TIER;
    parts.box([-w, y, front], [w, y + TIER, back], WHITE, { size: Math.min(1.8, yard.f * 1.9) });
    if (k > 0) {
      parts.box([-w - over, y - 0.12, front], [w + over, y, back + 2.2], WHITE, { size: 3, bottom: true });
      parts.box([-w - 0.25, y - 0.1, front - 0.22], [w + 0.25, y + 0.05, front], WHITE, { size: 3, bottom: true });
      parts.rail([[-w - over, y, front], [-w - over, y, back + 2.2], [w + over, y, back + 2.2], [w + over, y, front]], WHITE);
    }
    const fore = Math.max(3, Math.round((2 * w - 2.6) / 2.3)), aside = Math.max(2, Math.floor((back - front - 1.2) / 2.35)), aft = Math.max(3, Math.round((2 * w - 4) / 4));
    for (let i = 0; i <= fore; i++) if (k > 0 || Math.abs(i - fore / 2) > 1) pane(yard, 'fore', [mix(-w + 1.3, w - 1.3, i / fore), y + 1.05, front], 0.62, 0.85, 0);
    for (let i = 0; i < aside; i++) for (const facing of ['starboard', 'port'] as const) pane(yard, facing, [facing === 'starboard' ? w : -w, y + 1.05, front + 1.5 + i * 2.35], 0.62, 0.85, lamp());
    for (let i = 0; i <= aft; i++) pane(yard, 'aft', [mix(-w + 2, w - 2, i / aft), y + 1.05, back], 0.62, 0.85, lamp());
    for (const side of [1, -1]) parts.box([side * w - 0.04, y + 0.05, back - 1.5], [side * w + 0.04, y + 2.05, back - 0.7], paint('#7b8587'), { size: 9 });
    if (k < tiers - 1) stairs(yard, (k % 2 ? 1 : -1) * (w - 3), y, back + 0.8);
  }
  words(yard, 'NO SMOKING', [0, deck + 0.1 + (tiers - 2) * TIER + 2.15, front - 0.22], 1.35, RED);
}

function stairs({ parts }: Yard, x: number, y: number, z: number): void {
  for (const d of [0, 0.8]) {
    parts.line([x - 1.6, y, z + d], [x + 1.6, y + TIER, z + d], 0.07, STEEL);
    parts.line([x - 1.6, y + 1, z + d], [x + 1.6, y + TIER + 1, z + d], 0.025, WHITE);
  }
  for (let i = 0; i <= 12; i++) parts.line([x - 1.6 + (3.2 * i) / 12, y + (TIER * i) / 12, z], [x - 1.6 + (3.2 * i) / 12, y + (TIER * i) / 12, z + 0.8], 0.05, STEEL);
}

/** The bridge with its wings, and above it the mast with radars, aerials and domes. */
function bridge(yard: Yard): { scanners: [Vec3, Vec3]; eye: Vec3; mast: Vec3; wing: Vec3 } {
  const { parts, bridge: y, half, f } = yard;
  const { front, back } = yard.house;
  const wing = half - 0.2, w = clamp(0.298 * yard.hull.beam, 4.2, 12), [z0, z1] = [front + 0.4, front + Math.min(7.6, 0.72 * (back - front))];
  const inner = Math.min(yard.house.half + 0.6, wing);
  parts.box([-wing, y - 0.18, front - 1], [wing, y, front + 5.2], WHITE, { size: 2.4, bottom: true });
  parts.box([-inner, y - 0.12, front + 5.2], [inner, y, back + 1.5], WHITE, { size: 3, bottom: true });

  const [low, high, roof, lean] = [y + 1.05, y + 2.25, y + 2.95, 0.45];
  parts.box([-w, y, z0], [w, low, z1], WHITE, { size: 2 });
  parts.box([-w - 0.3, high + 0.1, z0 - lean - 0.15], [w + 0.3, roof, z1 + 0.3], WHITE, { size: 2, bottom: true });
  parts.box([-w + 0.1, low, z0 + 0.12], [w - 0.1, high + 0.12, z1 - 0.1], DARK, { size: 4 });
  const glass: Look = { color: [30, 38, 44], kind: KIND.glass, rough: 0.05 };
  const panes = Math.round((2 * w) / 1.48);
  for (let i = 0; i < panes; i++) {
    const [a, b] = [-w + (i * 2 * w) / panes + 0.09, -w + ((i + 1) * 2 * w) / panes - 0.09];
    parts.plate([b, low, z0 - 0.02], [a, low, z0 - 0.02], [a, high + 0.1, z0 - lean], [b, high + 0.1, z0 - lean], glass, 9);
    parts.plate([a, low, z0 - 0.01], [a - 0.18, low, z0 - 0.01], [a - 0.18, high + 0.1, z0 - lean + 0.01], [a, high + 0.1, z0 - lean + 0.01], WHITE, 9);
  }
  const aside = Math.max(2, Math.round((z1 - z0) / 1.42));
  for (let i = 0; i < aside; i++) {
    const [a, b] = [mix(z0, z1, i / aside) + 0.08, mix(z0, z1, (i + 1) / aside) - 0.08], x = w + 0.02;
    parts.plate([x, low, b], [x, low, a], [x, high + 0.1, a], [x, high + 0.1, b], glass, 9);
    parts.plate([-x, low, a], [-x, low, b], [-x, high + 0.1, b], [-x, high + 0.1, a], glass, 9);
  }

  for (const side of [1, -1]) {
    parts.box([side * w, y, front - 1], [side * wing, y + 1.15, front - 0.88], WHITE, { size: 2 });
    parts.box([side * wing - 0.06, y, front - 1], [side * wing + 0.06, y + 1.15, front + 2.4], WHITE, { size: 2 });
    parts.rail([[side * wing, y, front + 2.4], [side * wing, y, front + 5.2], [side * inner, y, front + 5.2]], WHITE);
    parts.box([side * (wing - 1) - 0.35, y, front - 0.6], [side * (wing - 1) + 0.35, y + 1.2, front - 0.1], GREY, { size: 9 });
    if (wing - inner > 1) parts.tube([side * (wing - 0.6), y - 0.2, front + 1], [side * (yard.house.half + 0.1), y - 3.4, front + 1], 0.12, WHITE, { sides: 6 });
  }

  const k = clamp(f, 0.8, 1.15), z = z0 + Math.min(3.6, 0.5 * (z1 - z0));
  parts.rail([[-w, roof, z0 - 0.2], [w, roof, z0 - 0.2], [w, roof, z1], [-w, roof, z1], [-w, roof, z0 - 0.2]], WHITE);
  parts.box([-0.75 * k, roof, z - 0.7 * k], [0.75 * k, roof + 5.2 * k, z + 0.7 * k], WHITE, { size: 2 });
  parts.box([-2.6 * k, roof + 2.9 * k, z - 1.5 * k], [2.6 * k, roof + 3.05 * k, z + 0.6 * k], WHITE, { bottom: true });
  parts.box([-1.6 * k, roof + 5.2 * k, z - 1.2 * k], [1.6 * k, roof + 5.35 * k, z + 0.8 * k], WHITE, { bottom: true });
  parts.tube([0, roof + 5.3 * k, z], [0, roof + 9.6 * k, z], 0.24, WHITE, { sides: 10, end: 0.12 });
  parts.line([-2.4 * k, roof + 7.6 * k, z], [2.4 * k, roof + 7.6 * k, z], 0.07, WHITE);
  const scanners = ([[-1.8 * k, roof + 3.05 * k, 1.9], [0, roof + 5.35 * k, 1.3]] as const).map(([x, at, r], i): Vec3 => {
    const c: Vec3 = [x, at, z - k];
    parts.tube(c, [x, at + 0.5, c[2]], 0.28, GREY, { sides: 10, caps: true });
    parts.box([x - r, at + 0.55, c[2] - 0.16], [x + r, at + 0.85, c[2] + 0.16], { ...WHITE, kind: KIND.scanner, extra: i }, { bottom: true });
    return c;
  }) as [Vec3, Vec3];
  const depth = z1 - z0;
  for (const [x, at, r] of [[0.65, 0.37, 0.95], [-0.67, 0.6, 0.72], [0.8, 0.76, 0.42]]) {
    parts.tube([x * w, roof, z0 + at * depth], [x * w, roof + 1.4 * k, z0 + at * depth], 0.2, WHITE);
    parts.ball([x * w, roof + (1.4 + r) * k, z0 + at * depth], r * k, { ...WHITE, rough: 0.35 }, 18);
  }
  // A flat dish for the internet, turned a little to the sky.
  parts.within({ at: [-0.84 * w, roof + 1.3, z0 + 0.25 * depth], lean: -0.14 }, () => parts.box([-0.3, 0, -0.26], [0.3, 0.05, 0.26], { ...WHITE, rough: 0.3 }, { bottom: true }));
  parts.line([-0.84 * w, roof, z0 + 0.25 * depth], [-0.84 * w, roof + 1.3, z0 + 0.25 * depth], 0.05, GREY);
  for (const x of [-0.93, -0.72, 0.48, 0.93]) parts.line([x * w, roof, z0 + 1.2], [x * w, roof + 5.5 * k, z0 + 1.2], 0.022, DARK);
  for (const side of [1, -1]) {
    parts.tube([side * 0.54 * w, roof, z0 + 0.3], [side * 0.54 * w, roof + 0.9, z0 + 0.3], 0.06, STEEL, { sides: 6 });
    parts.tube([side * 0.54 * w, roof + 1.15, z0 + 0.55], [side * 0.54 * w, roof + 1.15, z0 + 0.05], 0.27, STEEL, { sides: 12, caps: true });
  }
  return { scanners, eye: [0, y + 1.75, z0 + 0.6], mast: [0, roof + 9.4 * k, z], wing: [wing + 0.02, y + 0.8, front - 0.4] };
}

/** The engine casing with the funnel, in the colour of the hull and without a sign on it. */
function funnel(yard: Yard): void {
  const { parts, deck, f, paint: look } = yard;
  const w = 0.19 * yard.hull.beam, low = deck + Math.min(9.4, (yard.tiers - 1.6) * TIER), top = yard.bridge + 0.4;
  const [a, b] = [yard.behind(0.56), yard.behind(0.29)];
  parts.box([-w, deck, a], [w, low, b], WHITE, { size: 2 * f });
  parts.rail([[-w, low, a], [w, low, a], [w, low, b], [-w, low, b], [-w, low, a]], WHITE);
  const [x, front, back] = [0.52 * w, yard.behind(0.525), yard.behind(0.34)];
  parts.box([-x, low, front], [x, top + 2.2, back], look, { size: 2 });
  parts.box([-x - 0.06, top - 2.6, front - 0.06], [x + 0.06, top - 0.2, back + 0.06], WHITE, { size: 2 });
  parts.box([-x - 0.1, top + 2.2, front - 0.1], [x + 0.1, top + 2.9, back + 0.1], DARK, { size: 2 });
  for (const [px, at, r] of [[-0.34, 0.35, 0.5], [0.31, 0.3, 0.36], [0.06, 0.62, 0.36], [-0.47, 0.75, 0.26], [0.47, 0.72, 0.26]]) {
    const z = mix(front, back, at);
    parts.tube([px * x * 2, top + 2.4, z], [px * x * 2, top + 4.3, z + 0.35], r * Math.min(1, f), DARK, { sides: 12 });
  }
  for (const side of [1, -1]) for (let i = 0; i < 6; i++) parts.box([side * w - 0.05, low - 4.4 + i * 0.35, a + 1.5 * f], [side * w + 0.05, low - 4.2 + i * 0.35, a + 4.5 * f], STEEL, { size: 9 });
}

/** Ribs of a closed boat, from its lower end to the upper one. */
function ribs(long: number, wide: number, low: number, high: number): Vec3[][] {
  return Array.from({ length: 15 }, (_, i) => {
    const u = i / 7 - 1, full = Math.max(0.02, 1 - Math.abs(u) ** 2.8) ** 0.5;
    return Array.from({ length: 16 }, (_, s): Vec3 => {
      const g = (s / 16) * 2 * Math.PI, [c, d] = [Math.cos(g), Math.sin(g)];
      return [Math.sign(c) * Math.abs(c) ** 0.75 * wide * full, (d > 0 ? high : low) * Math.abs(d) ** 0.85 * full * Math.sign(d), (-u * long) / 2];
    });
  });
}

/** The lifeboat on its slide, ready to fall over the stern, the rescue boat, and small cranes. */
function boats(yard: Yard): void {
  const { parts, deck, f, half } = yard;
  const k = clamp(f, 0.75, 1.1), lean = 0.6;
  const at: Vec3 = [-0.534 * half, deck + 7.2 * k, yard.behind(0.225)];
  const slide = (z: number, y: number): [number, number] => [at[1] + y * Math.cos(lean) - z * Math.sin(lean), at[2] + y * Math.sin(lean) + z * Math.cos(lean)];
  parts.within({ at, lean }, () => {
    parts.loft(ribs(8.4 * k, 1.42 * k, 1.25 * k, 1.35 * k), ORANGE);
    // The seat of the helmsman, with windows all round.
    parts.box([-0.72 * k, 0.9 * k, -3.1 * k], [0.72 * k, 2 * k, -1.7 * k], ORANGE);
    parts.box([-0.76 * k, 1.45 * k, -3.14 * k], [0.76 * k, 1.8 * k, -1.66 * k], DARK, { size: 9 });
    for (const x of [-1.05, 1.05]) parts.box([x * k - 0.13, -1.75 * k, -6 * k], [x * k + 0.13, -1.35 * k, 5.6 * k], STEEL, { size: 4, bottom: true });
    for (let z = -5.6; z < 5.6; z += 1.6) parts.box([-1.05 * k, -1.7 * k, (z - 0.08) * k], [1.05 * k, -1.52 * k, (z + 0.08) * k], STEEL, { size: 9, bottom: true });
  });
  for (const x of [-1.05, 1.05]) for (const z of [-5.4, -1.6, 2.2, 5]) {
    const [y, end] = slide(z * k, -1.7 * k);
    parts.tube([at[0] + x * k, deck, end], [at[0] + x * k, y, end], 0.15, STEEL, { sides: 6 });
  }
  // Where the crew climbs in.
  const [step, z] = slide(-4.6 * k, 0);
  parts.box([at[0] - 2.2 * k, step - 0.4, z - 1.6 * k], [at[0] + 2.2 * k, step - 0.3, z + 0.3], STEEL, { bottom: true });
  parts.rail([[at[0] - 2.2 * k, step - 0.3, z + 0.3], [at[0] - 2.2 * k, step - 0.3, z - 1.6 * k], [at[0] + 2.2 * k, step - 0.3, z - 1.6 * k], [at[0] + 2.2 * k, step - 0.3, z + 0.3]], WHITE);

  const [x, end] = [0.53 * half, yard.behind(0.17)];
  parts.within({ at: [x, deck + 2.5, end] }, () => parts.loft(ribs(4.8 * k, 0.95 * k, 0.7 * k, 0.45 * k), ORANGE));
  parts.box([x - 0.9 * k, deck, end - 1.6 * k], [x + 0.9 * k, deck + 1.8, end + 1.6 * k], STEEL);
  parts.tube([x + 1.5 * k, deck, end], [x + 1.5 * k, deck + 5, end], 0.25, WHITE);
  parts.tube([x + 1.5 * k, deck + 5, end], [x, deck + 5.8, end], 0.2, WHITE);
  parts.line([x, deck + 5.8, end], [x, deck + 3, end], 0.03, DARK);

  for (const side of [1, -1]) {
    const [cx, cz] = [side * 0.7 * half, yard.behind(0.5)];
    parts.tube([cx, deck, cz], [cx, deck + 7.5 * k, cz], 0.45 * k, WHITE, { sides: 12 });
    parts.box([cx - 0.7 * k, deck + 7.5 * k, cz - 0.7 * k], [cx + 0.7 * k, deck + 8.8 * k, cz + 0.7 * k], WHITE);
    parts.box([cx - 0.25 * k, deck + 8 * k, cz], [cx + 0.25 * k, deck + 8.5 * k, cz + 8 * k], YELLOW, { size: 4, bottom: true });
    // Life rafts in their white barrels.
    for (const d of [0, 1.7]) parts.tube([side * (yard.house.half + 0.75), deck + 1, yard.house.back - 2.2 - d - 0.7], [side * (yard.house.half + 0.75), deck + 1, yard.house.back - 2.2 - d + 0.7], 0.36, WHITE, { sides: 12, caps: true });
  }
  parts.tube([0, deck, yard.z(0.004)], [0, deck + 6.2, yard.z(0.0005)], 0.07, WHITE, { sides: 6 });
}

/** Builds the ship out of its parts. */
export function buildTanker(hull: Hull, color: HullPaint): Model {
  const yard = new Yard(hull, paint(HULL_PAINTS[color]));
  hullOfIt(yard);
  decks(yard);
  cargo(yard);
  manifold(yard);
  bowAndMooring(yard);
  house(yard);
  const { scanners, eye, mast, wing } = bridge(yard);
  funnel(yard);
  boats(yard);

  const [white, red, green]: Vec3[] = [[1, 0.94, 0.8], [1, 0.05, 0.03], [0.03, 1, 0.32]];
  const { parts, f } = yard;
  const lamps: Lamp[] = [
    { at: [0, yard.bowDeck + 11.7 * f, yard.z(mix(yard.bowFrom, 1, 0.32)) - 0.5], color: white, from: -112.5, to: 112.5 },
    { at: mast, color: white, from: -112.5, to: 112.5 },
    { at: [-wing[0], wing[1], wing[2]], color: red, from: -112.5, to: 0 },
    { at: wing, color: green, from: 0, to: 112.5 },
    { at: [0, yard.deck + 4.4, hull.length / 2 - 0.05], color: white, from: 112.5, to: 247.5 },
  ];
  const { wires } = parts;
  return {
    points: new Float32Array(parts.points),
    normals: new Int8Array(parts.normals),
    colours: new Uint8Array(parts.colours),
    kinds: new Uint8Array(parts.kinds),
    index: new Uint32Array(parts.index),
    wires: { points: new Float32Array(wires.points), ways: new Float32Array(wires.ways), colours: new Uint8Array(wires.colours), index: new Uint32Array(wires.index) },
    lamps,
    scanners,
    eye,
  };
}
