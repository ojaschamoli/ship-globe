/** The shape of a tanker's hull at any size. */
export interface Hull {
  length: number;
  beam: number;
  /** Metres from the keel to the deck, and to the top of the bow. */
  depth: number;
  top: number;
  /** Metres under water, with cargo and without. */
  draught: { laden: number; ballast: number };
  /**
   * Half the width in metres. 0 outside.
   * @param share of the length, from the stern
   * @param height metres above the keel
   */
  half(share: number, height: number): number;
  /** Where the hull begins and ends at this height, as shares of the length. */
  ends(height: number): [stern: number, bow: number];
}

export const clamp = (v: number, a = 0, b = 1): number => Math.min(b, Math.max(a, v));
export const mix = (a: number, b: number, t: number): number => a * (1 - t) + b * t;
const ease = (a: number, b: number, v: number): number => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Runs softly through its points. */
function curve(points: [number, number][]): (v: number) => number {
  return (v) => {
    let i = 1;
    while (i < points.length - 1 && v > points[i][0]) i++;
    const [[a, from], [b, to]] = [points[i - 1], points[i]];
    return mix(from, to, ease(a, b, v));
  };
}

/** How deep tankers of a length are built. */
const DEPTH = [[60, 5.5], [100, 8.8], [144, 13.3], [183, 19], [228, 20.6], [250, 21.2], [274, 23.6], [333, 30], [380, 34]];

function depthOf(length: number): number {
  let i = 1;
  while (i < DEPTH.length - 1 && length > DEPTH[i][0]) i++;
  const [[a, from], [b, to]] = [DEPTH[i - 1], DEPTH[i]];
  return mix(from, to, clamp((length - a) / (b - a)));
}

// The lines are drawn for a depth of 19 m, with the top of the bow at 23.
const DECK = 19;
const TOP = 23;
const BOW = curve([[0, 0.945], [9, 0.955], [12, 0.957], [15.5, 0.966], [DECK, 0.981], [TOP, 1]]);
const STERN = curve([[0, 0.05], [8, 0.045], [10.5, 0.02], [12.3, 0], [TOP, 0]]);
/** The bulb under water at the bow: its middle and its size, as shares and in metres. */
const BULB = { at: 0.95, long: 0.034, height: 5.2, tall: 4.1, wide: 0.09 };

export function hullOf({ length, beam }: { length: number; beam: number }): Hull {
  const depth = depthOf(length);
  const top = depth + 1.15 + 2.8 * clamp(depth / DECK, 0.85, 1.25);
  const drawn = (height: number): number => (height <= depth ? (height / depth) * DECK : DECK + ((height - depth) / (top - depth)) * (TOP - DECK));

  const ends = (height: number): [number, number] => {
    const y = clamp(drawn(height), 0, TOP);
    const h = 1 - ((y - BULB.height) / BULB.tall) ** 2;
    return [STERN(y), Math.max(BOW(y), h > 0 ? BULB.at + BULB.long * Math.sqrt(h) : 0)];
  };

  const half = (share: number, height: number): number => {
    const [stern, bow] = ends(height);
    if (share < stern || share > bow) return 0;
    const y = clamp(drawn(height), 0, TOP);
    const entrance = clamp((BOW(y) - share) / mix(0.2, 0.13, ease(8, 21, y)));
    const run = clamp((share - stern) / mix(0.33, 0.12, ease(5, DECK, y)));
    const transom = mix(0.03, 0.74, ease(9.5, 18, y));
    const fore = (1 - (1 - entrance) ** 2.1) ** mix(0.86, 0.56, ease(6, 20, y));
    const aft = transom + (1 - transom) * (1 - (1 - run) ** 2.2) ** 0.9;
    const bilge = y < 3.2 ? 1 - 0.16 * ((3.2 - y) / 3.2) ** 2.4 : 1;
    const l = (share - BULB.at) / BULB.long, h = (y - BULB.height) / BULB.tall;
    const round = share > 0.9 ? 1 - (l > 0 ? l * l : 0) - h * h : 0;
    return Math.max((beam / 2) * fore * aft * bilge, round > 0 ? BULB.wide * beam * Math.sqrt(round) : 0);
  };

  return { length, beam, depth, top, draught: { laden: 0.67 * depth, ballast: 0.37 * depth }, half, ends };
}
