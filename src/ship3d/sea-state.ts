import type { Waves } from '../weather/conditions';

const G = 9.81;
const TAU = 2 * Math.PI;
const MS = 0.514444;

/** The sea as the forecast has it. Directions are where wind and waves come from. */
export interface SeaState {
  windKn: number;
  windFrom: number;
  /** All waves together. */
  waves: Waves;
  /** The part of them that comes from far away. */
  swell: Waves | null;
}

/** What is drawn when there is no forecast. */
export const CALM: SeaState = { windKn: 4, windFrom: 0, waves: { metres: 0.15, seconds: 3 }, swell: null };

/** Waves of one origin. */
export interface WaveSystem {
  /** Significant height in metres: the mean of the highest third, from trough to crest. */
  height: number;
  /** Seconds between the strongest waves. */
  period: number;
  /** Degrees from north. */
  towards: number;
  /** How far the strongest waves stand out: the gamma of the JONSWAP measurements. */
  peak: number;
  /** How closely the strongest waves keep to their direction. */
  spread: number;
  /** Raised by the wind of this moment: its short waves run more and more across. */
  windy: boolean;
}

export interface Surface {
  height: number;
  /** How much more energy the waves need for their height, because without wind the short ones are missing. */
  gain: number;
  /** Mean square slope of all waves up to a wave number, see slopeStep. */
  slopes: Float32Array;
  /** Mean square slope with the smallest ripples as well. */
  roughness: number;
  /** Part of the sea that is white. */
  foam: number;
}

/** Four steps for every doubling of the wave number, from the longest swell to ripples of 12 cm. */
export const SLOPE_STEPS = 56;
export const FIRST_K = 0.004;
export const slopeStep = (k: number): number => 4 * Math.log2(k / FIRST_K);

/** Splits the sea of a forecast into what the wind raises now and what has come from elsewhere. */
export function systemsOf({ windKn, windFrom, waves, swell }: SeaState): WaveSystem[] {
  const u = windKn * MS;
  const far = swell?.metres ?? 0;
  // Two forecasts: one may have more swell than the other has waves.
  const rest = Math.sqrt(Math.max(0, Math.max(waves.metres, far) ** 2 - far ** 2));
  // A wind that blows for days raises no more than this. It also ripples a sea that the forecast calls flat.
  const own = Math.max(Math.min(rest, 0.027 * u * u), Math.min(0.12, 0.03 * u));
  const old = Math.sqrt(Math.max(0, rest ** 2 - own ** 2));
  const away = (from = windFrom): number => (from + 180) % 360;
  return [
    { height: own, period: Math.max(1.6, 4.4 * Math.sqrt(own)), towards: away(), peak: 2.2, spread: 11, windy: true },
    { height: old, period: waves.seconds ?? 5.5 * Math.sqrt(old), towards: away(waves.from), peak: 3.3, spread: 12, windy: false },
    { height: far, period: swell?.seconds ?? 6 * Math.sqrt(far), towards: away(swell?.from ?? waves.from), peak: 5, spread: 32, windy: false },
  ].filter((system) => system.height > 0.02);
}

/** Energy against frequency, both as parts of the strongest wave's. */
function shape(x: number, peak: number): number {
  const width = x <= 1 ? 0.07 : 0.09;
  return x ** -5 * Math.exp(-1.25 * x ** -4) * peak ** Math.exp(-((x - 1) ** 2) / (2 * width * width));
}

const sums = new Map<number, number>();

/** The factor before the shape that gives a system its height. */
export function scaleOf({ height, period, peak }: WaveSystem): number {
  let sum = sums.get(peak);
  if (sum === undefined) {
    const step = 0.01;
    sum = 9 ** -4 / 4;
    for (let x = 0.45 + step / 2; x < 9; x += step) sum += shape(x, peak) * step;
    sums.set(peak, sum);
  }
  return ((height / 4) ** 2 / sum) * (TAU / period) ** 4;
}

/** How much of the short waves there is. Without wind the sea is like glass, also on a swell. */
export const rippling = (windKn: number): number => Math.min(1.35, Math.max(0, (windKn * MS - 0.8) / 6.5));

/** From waves of 10 metres on, the wind of the moment counts more and more. */
export function shortness(k: number, ripples: number): number {
  const f = Math.min(1, Math.max(0, Math.log(k / 0.6) / Math.log(8)));
  return 1 + (ripples - 1) * f * f * (3 - 2 * f);
}

/** What the systems and the wind make of the surface together. */
export function measure(systems: readonly WaveSystem[], windKn: number): Surface {
  const u = windKn * MS;
  const ripples = rippling(windKn);
  const slopes = new Float32Array(SLOPE_STEPS);
  const FINE = 8;
  let sum = 0;
  let energy = 0;
  for (let i = 0; i < SLOPE_STEPS * FINE; i++) {
    const k = FIRST_K * 2 ** ((i + 0.5) / FINE / 4);
    const w = Math.sqrt(G * k);
    const dw = (w * Math.LN2) / (8 * FINE);
    for (const system of systems) {
      const own = TAU / system.period;
      if (w <= 0.45 * own) continue;
      const e = scaleOf(system) * own ** -5 * shape(w / own, system.peak) * dw * shortness(k, ripples);
      energy += e;
      sum += k * k * e;
    }
    if (i % FINE === FINE - 1) slopes[(i - FINE + 1) / FINE] = sum;
  }
  const height = Math.hypot(...systems.map((system) => system.height));
  const gain = energy > 0 ? (height / 4) ** 2 / energy : 1;
  sum *= gain;
  return {
    height,
    gain,
    slopes: slopes.map((v) => v * gain),
    // Cox and Munk measured it in the glitter of the sun. A dead calm still has a breath of ripples.
    roughness: Math.max(sum, 0.003 * Math.min(1, u / 2) + 0.00512 * u),
    // Below about 7 knots no wave breaks.
    foam: Math.min(0.5, 3.84e-6 * u ** 3.41) * Math.min(1, Math.max(0, (windKn - 7) / 4)),
  };
}
