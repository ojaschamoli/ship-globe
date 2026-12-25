import { goesRound, type Grid } from './grid';
import type { LayerId } from './sources';

/** What the map shows of one layer at one time. */
export interface Fields {
  /** What gets coloured: speed (m/s), height (m), rain (mm/h), cover (%), pressure (hPa), temperature (°C). */
  value: Float32Array;
  /** Metres a second towards the east and the north: where it is going. */
  u?: Float32Array;
  v?: Float32Array;
  /** Waves and swell: seconds between crests. */
  period?: Float32Array;
  /** The sky over the ship: cover (%) by clouds of middle height and by high ones. The value is that of the low ones. */
  mid?: Float32Array;
  high?: Float32Array;
  /** Layers of the sea: 1 where the forecast itself has a value. The colours go on a little further. */
  own?: Uint8Array;
}

/** Waves in deep water travel 1.56 metres a second for every second of period. */
const WAVE_SPEED = 1.56;
const LONGEST_PERIOD = 22;
/** How far the colours of the sea are carried inland, in degrees, so that they reach every coast without a gap. */
const INLAND = 1;
const RAD = Math.PI / 180;

/** For each new cell the old cells around it and how much each counts, along one side of the grid. */
interface Blend {
  /** Old cells for every new one. */
  each: number;
  cell: Int32Array;
  weight: Float32Array;
}

/** Weights fall evenly to nothing at a distance of one cell, the old or the new, whichever is larger. */
function blend(to: { count: number; start: number; step: number }, from: { count: number; start: number; step: number }, round: boolean): Blend {
  const reach = Math.max(to.step, from.step) / from.step;
  const each = Math.floor(2 * reach - 1e-6) + 1;
  const cell = new Int32Array(to.count * each);
  const weight = new Float32Array(to.count * each);
  for (let i = 0; i < to.count; i++) {
    const place = (to.start + i * to.step - from.start) / from.step;
    const first = Math.ceil(place - reach + 1e-6);
    for (let k = 0; k < each; k++) {
      const c = first + k;
      const w = 1 - Math.abs(c - place) / reach;
      const inside = c >= 0 && c < from.count;
      if (w < 1e-5 || (!inside && !round)) continue;
      cell[i * each + k] = inside ? c : (c + from.count) % from.count;
      weight[i * each + k] = w;
    }
  }
  return { each, cell, weight };
}

/** Puts a field on other cells. Each gets the mean of the old ones around it; empty ones are left out. */
export function resample(src: Float32Array, from: Grid, to: Grid): Float32Array {
  const same = from.width === to.width && from.height === to.height && Math.abs(from.lat0 - to.lat0) < 1e-6 && Math.abs(from.latStep - to.latStep) < 1e-9 && Math.abs(from.lonStep - to.lonStep) < 1e-9;
  if (same) return src;
  const across = blend({ count: to.width, start: to.lon0, step: to.lonStep }, { count: from.width, start: from.lon0, step: from.lonStep }, goesRound(from));
  const up = blend({ count: to.height, start: to.lat0, step: to.latStep }, { count: from.height, start: from.lat0, step: from.latStep }, false);

  // First along the rows, then along the columns: a small part of the work of doing both at once.
  const sums = new Float32Array(from.height * to.width);
  const counts = new Float32Array(from.height * to.width);
  for (let y = 0; y < from.height; y++) {
    const row = y * from.width;
    for (let x = 0; x < to.width; x++) {
      let sum = 0;
      let count = 0;
      for (let k = x * across.each; k < (x + 1) * across.each; k++) {
        const w = across.weight[k];
        const v = src[row + across.cell[k]];
        if (w === 0 || v !== v) continue;
        sum += w * v;
        count += w;
      }
      sums[y * to.width + x] = sum;
      counts[y * to.width + x] = count;
    }
  }
  const out = new Float32Array(to.width * to.height);
  for (let y = 0; y < to.height; y++) {
    for (let x = 0; x < to.width; x++) {
      let sum = 0;
      let count = 0;
      for (let k = y * up.each; k < (y + 1) * up.each; k++) {
        const w = up.weight[k];
        const i = up.cell[k] * to.width + x;
        sum += w * sums[i];
        count += w * counts[i];
      }
      out[y * to.width + x] = count > 0 ? sum / count : NaN;
    }
  }
  return out;
}

/** Carries the values at a coast on into the empty cells beside them, one cell in every pass. */
export function growSea(field: Float32Array, { width, height, ...g }: Grid, passes: number): Float32Array {
  const round = goesRound({ width, height, ...g });
  let now = field;
  for (let pass = 0; pass < passes; pass++) {
    const next = now.slice();
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (now[y * width + x] === now[y * width + x]) continue;
        let sum = 0;
        let count = 0;
        for (let yy = Math.max(0, y - 1); yy <= Math.min(height - 1, y + 1); yy++) {
          for (let xx = x - 1; xx <= x + 1; xx++) {
            if (!round && (xx < 0 || xx >= width)) continue;
            const v = now[yy * width + ((xx + width) % width)];
            if (v !== v) continue;
            sum += v;
            count++;
          }
        }
        if (count) next[y * width + x] = sum / count;
      }
    }
    now = next;
  }
  return now;
}

/**
 * Makes a layer out of the variables of a forecast file, in the order of its recipe.
 * @param hours since the step before, for rain
 */
export function shape(layer: LayerId, raw: Float32Array[], from: Grid, to: Grid, hours: number): Fields {
  const fit = (field: Float32Array): Float32Array => resample(field, from, to);
  const inland = (field: Float32Array): Float32Array => growSea(field, to, Math.max(1, Math.round(INLAND / to.latStep)));
  const ofSea = (field: Float32Array): Uint8Array => Uint8Array.from(field, (v) => (v === v ? 1 : 0));

  switch (layer) {
    case 'wind': {
      const [u, v] = raw.map(fit);
      return { value: speed(u, v), u, v };
    }
    case 'currents': {
      const own = raw.map(fit);
      const [u, v] = own.map(inland);
      return { value: speed(u, v), u, v, own: ofSea(own[0]) };
    }
    case 'waves':
    case 'swell': {
      const [heights, directions, periods, all = heights] = raw;
      // Both models write a wave height of exactly 0 for land, lakes and sea ice: no data there.
      const height = heights.map((h, i) => (all[i] > 0 ? h : NaN));
      // A place without swell has no direction or period to add to a mean.
      const real = (field: (i: number) => number): Float32Array => inland(fit(height.map((h, i) => (h > 0 ? field(i) : NaN))));
      // Directions are averaged as arrows, so 350 and 10 give 0 and not 180.
      const east = real((i) => Math.sin(directions[i] * RAD));
      const north = real((i) => Math.cos(directions[i] * RAD));
      const period = real((i) => periods[i]);
      const own = fit(height);
      const value = inland(own);
      const u = new Float32Array(value.length);
      const v = new Float32Array(value.length);
      for (let i = 0; i < value.length; i++) {
        const long = Math.hypot(east[i], north[i]);
        if (!(value[i] > 0 && long > 0)) {
          // No swell stands still. Without data, the direction has none either.
          u[i] = v[i] = value[i] * 0;
          period[i] = NaN;
          continue;
        }
        period[i] = Math.min(period[i], LONGEST_PERIOD);
        // Forecasts say where waves come from.
        const pace = (-WAVE_SPEED * period[i]) / long;
        u[i] = east[i] * pace;
        v[i] = north[i] * pace;
      }
      return { value, u, v, period, own: ofSea(own) };
    }
    case 'sea': {
      const own = fit(raw[0]);
      return { value: inland(own), own: ofSea(own) };
    }
    case 'rain':
      // The file holds millimetres since the step before. Packing makes a few of them less than none.
      return { value: fit(raw[0]).map((mm) => Math.max(0, mm / hours)) };
    case 'deck': {
      const [low, mid, high] = raw.map(fit);
      // How solid the clouds look from above: thin high ones hide little.
      return { value: low.map((_, i) => 100 * (1 - (1 - 0.009 * low[i]) * (1 - 0.0075 * mid[i]) * (1 - 0.0035 * high[i]))) };
    }
    case 'sky': {
      const [value, mid, high] = raw.map(fit);
      return { value, mid, high };
    }
    default:
      return { value: fit(raw[0]) };
  }
}

const speed = (u: Float32Array, v: Float32Array): Float32Array => u.map((east, i) => Math.sqrt(east * east + v[i] * v[i]));
