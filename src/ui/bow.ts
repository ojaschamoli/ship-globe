export interface OffBow {
  /** Whole degrees between the bow and where it comes from, 0 to 180. */
  angle: number;
  /** Empty when it comes from right ahead or right astern. */
  side: 'port' | 'starboard' | '';
  text: string;
}

/** Closer to the bow, the beam or the stern than this, nobody would tell the difference. */
const NEARLY = 7.5;
/** No forecast knows the direction better. */
const STEP = 5;

const SIDES = ['ahead', 'stbd bow', 'stbd beam', 'stbd quarter', 'astern', 'port quarter', 'port beam', 'port bow'];

/** The same in two words, where there is little room. */
export const sideOf = (from: number, course: number): string => SIDES[Math.round((((from - course) % 360) + 360) / 45) % 8];

/**
 * Where wind or waves come from, as seen from the bridge.
 * @param from degrees from north
 * @param course of the ship, degrees from north
 */
export function offBow(from: number, course: number): OffBow {
  const off = ((((from - course) % 360) + 540) % 360) - 180;
  const away = Math.abs(off);
  const angle = Math.round(away);
  if (away < NEARLY) return { angle, side: '', text: 'dead ahead' };
  if (away > 180 - NEARLY) return { angle, side: '', text: 'dead astern' };
  const side = off < 0 ? 'port' : 'starboard';
  if (Math.abs(away - 90) < NEARLY) return { angle, side, text: `on the ${side} beam` };
  const about = Math.round(away / STEP) * STEP;
  return { angle, side, text: away < 90 ? `${about}° off ${side} bow` : `${about}° from the bow, ${side} side` };
}
