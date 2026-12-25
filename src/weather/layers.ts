import type { LayerId } from './sources';

/** The layers that colour the map. Pressure is drawn as lines on top of any of them, the deck belongs to the planet and the sky to Ship view. */
export type ColorLayerId = Exclude<LayerId, 'pressure' | 'deck' | 'sky'>;

/** Lines that move over the colours. */
export interface Lines {
  /** The layer they follow. */
  of: ColorLayerId;
  kind: 'streak' | 'crest';
  /** Screen pixels a second for every metre a second. */
  pace: number;
}

export interface LayerLook {
  /** On the button. */
  label: string;
  /** Next to the colour key. */
  title: string;
  unit: string;
  /** Stored value times this gives the shown unit. */
  toUnit: number;
  /** Shown value and its colour, with an optional last pair of digits for opacity. */
  ramp: [number, string][];
  ticks: number[];
  /** Above 1, small values get more room on the scale. */
  power: 1 | 2;
  lines?: Lines;
  /** Where dark land lies: over the colours of the sea, under see-through rain and clouds, or nowhere. */
  land: 'over' | 'under' | 'none';
}

const KNOTS = 1.943844;

const WIND_LINES: Lines = { of: 'wind', kind: 'streak', pace: 5.2 };

const WIND_RAMP: [number, string][] = [
  [0, '#2b4c86'], [4, '#2f6cb0'], [9, '#2a8fa6'], [14, '#349c5b'], [19, '#84b03e'], [24, '#d9bd3c'], [29, '#e59334'], [34, '#d54b36'], [41, '#b32c5a'], [48, '#8c3298'], [56, '#7741b8'], [68, '#c6a8ee'],
];
const WAVE_RAMP: [number, string][] = [
  [0, '#24507a'], [1, '#2a80a4'], [2, '#2c9d86'], [3, '#5aae52'], [4, '#c4bb3f'], [5.5, '#e08a36'], [7, '#cf463d'], [9, '#a3307a'], [12, '#7040a8'], [15, '#bfa3e6'],
];

export const LAYERS: Record<ColorLayerId, LayerLook> = {
  wind: { label: 'Wind', title: 'Wind', unit: 'kn', toUnit: KNOTS, power: 1, lines: WIND_LINES, land: 'none', ramp: WIND_RAMP, ticks: [0, 10, 20, 30, 40, 50, 60] },
  gusts: { label: 'Gusts', title: 'Wind gusts', unit: 'kn', toUnit: KNOTS, power: 1, lines: WIND_LINES, land: 'none', ramp: WIND_RAMP, ticks: [0, 10, 20, 30, 40, 50, 60] },
  waves: { label: 'Waves', title: 'Waves', unit: 'm', toUnit: 1, power: 2, lines: { of: 'waves', kind: 'crest', pace: 1.9 }, land: 'over', ramp: WAVE_RAMP, ticks: [0, 1, 2, 4, 6, 9, 12] },
  swell: { label: 'Swell', title: 'Swell', unit: 'm', toUnit: 1, power: 2, lines: { of: 'swell', kind: 'crest', pace: 1.9 }, land: 'over', ramp: WAVE_RAMP, ticks: [0, 1, 2, 4, 6, 9, 12] },
  currents: {
    label: 'Currents', title: 'Currents', unit: 'kn', toUnit: KNOTS, power: 2, lines: { of: 'currents', kind: 'streak', pace: 46 }, land: 'over',
    ramp: [[0, '#1f4468'], [0.5, '#27709a'], [1, '#2a9a92'], [1.5, '#57ab59'], [2, '#cbbd42'], [3, '#dd8135'], [4, '#c73f41'], [5.5, '#8d3394']],
    ticks: [0, 0.5, 1, 2, 3, 4, 5],
  },
  rain: {
    label: 'Rain', title: 'Rain', unit: 'mm/h', toUnit: 1, power: 2, land: 'under',
    ramp: [[0, '#2a6fae00'], [0.06, '#2f7fbe40'], [0.25, '#2f93c8b8'], [0.7, '#2fa877e6'], [1.6, '#9dbb40f0'], [3.5, '#e2b53a'], [7, '#dc5f33'], [14, '#ae2c74'], [30, '#7436aa']],
    ticks: [0, 0.5, 2, 5, 10, 20, 30],
  },
  clouds: {
    label: 'Clouds', title: 'Cloud cover', unit: '%', toUnit: 1, power: 1, land: 'under',
    ramp: [[0, '#5b7c9000'], [25, '#6d8b9d66'], [50, '#8ba3b1b0'], [75, '#b4c5cedc'], [100, '#e6edf0f4']],
    ticks: [0, 25, 50, 75, 100],
  },
  air: {
    label: 'Air', title: 'Air temperature', unit: '°C', toUnit: 1, power: 1, lines: WIND_LINES, land: 'none',
    ramp: [[-30, '#9c8bd0'], [-20, '#6a55b0'], [-10, '#3f52a8'], [0, '#2f6cb0'], [6, '#2a8fa6'], [12, '#349c5b'], [18, '#84b03e'], [24, '#d9bd3c'], [28, '#e59334'], [33, '#d54b36'], [39, '#b32c5a'], [46, '#8c3298']],
    ticks: [-20, -10, 0, 10, 20, 30, 40],
  },
  sea: {
    label: 'Sea', title: 'Sea temperature', unit: '°C', toUnit: 1, power: 1, land: 'over',
    ramp: [[-2, '#3f3f8f'], [2, '#2f5fa8'], [8, '#2a86a8'], [14, '#2f9d86'], [19, '#63ab4f'], [23, '#c4b93f'], [26, '#dfa038'], [29, '#d96a35'], [32, '#bf3347'], [35, '#8c2f7a']],
    ticks: [0, 5, 10, 15, 20, 25, 30],
  },
};

const parse = (hex: string): number[] => [1, 3, 5, 7].map((i) => (hex.length > i ? parseInt(hex.slice(i, i + 2), 16) : 255));

/** The stored values at both ends of the scale. */
function endsOf(id: ColorLayerId): [low: number, high: number] {
  const { ramp, toUnit } = LAYERS[id];
  return [ramp[0][0] / toUnit, ramp[ramp.length - 1][0] / toUnit];
}

/** Tells where a stored value sits on the scale, from 0 to 1. */
export function placeOn(id: ColorLayerId): (stored: number) => number {
  const [low, high] = endsOf(id);
  const { power } = LAYERS[id];
  return (stored) => {
    const share = Math.min(1, Math.max(0, (stored - low) / (high - low)));
    return power === 1 ? share : Math.sqrt(share);
  };
}

/** Red, green, blue and opacity (0 to 255) for a stored value. */
export function colorAt(id: ColorLayerId, stored: number): number[] {
  const { ramp, toUnit } = LAYERS[id];
  const shown = stored * toUnit;
  const next = ramp.findIndex(([v]) => v > shown);
  if (next < 0) return parse(ramp[ramp.length - 1][1]);
  if (next === 0) return parse(ramp[0][1]);
  const [low, from] = ramp[next - 1];
  const [high, to] = ramp[next];
  const t = (shown - low) / (high - low);
  const [a, b] = [parse(from), parse(to)];
  return a.map((v, i) => v + (b[i] - v) * t);
}

/** On the red screen the one scale of all layers goes from this red to that. */
const RED = [20, 150];

/**
 * The whole scale as 256 colours, for the graphics chip.
 * @param red for the red screen
 */
export function rampColors(id: ColorLayerId, red = false): Uint8Array {
  const [low, high] = endsOf(id);
  const { power } = LAYERS[id];
  const out = new Uint8Array(256 * 4);
  for (let i = 0; i < 256; i++) {
    const color = colorAt(id, low + (i / 255) ** power * (high - low));
    if (red) color.splice(0, 3, RED[0] + (i / 255) * (RED[1] - RED[0]), 0, 0);
    out.set(color.map(Math.round), i * 4);
  }
  return out;
}

const BEAUFORT = [1, 4, 7, 11, 17, 22, 28, 34, 41, 48, 56, 64];

export function beaufort(knots: number): number {
  const force = BEAUFORT.findIndex((limit) => knots < limit);
  return force < 0 ? 12 : force;
}
