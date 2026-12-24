import { describe, expect, test } from 'vitest';
import { beaufort, colorAt, LAYERS, rampColors, rampPlace, type ColorLayerId } from '../../src/weather/layers';

const ids = Object.keys(LAYERS) as ColorLayerId[];
const KNOT = 0.514444;

function hue([r, g, b]: number[]): number {
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

describe('weather colours', () => {
  test.each(ids)('%s: the scale rises and its marks fit on it', (id) => {
    const { ramp, ticks } = LAYERS[id];
    ramp.slice(1).forEach(([v], i) => expect(v).toBeGreaterThan(ramp[i][0]));
    for (const t of ticks) {
      expect(t).toBeGreaterThanOrEqual(ramp[0][0]);
      expect(t).toBeLessThanOrEqual(ramp[ramp.length - 1][0]);
    }
  });

  test('wind goes from blue through green, yellow and red to purple', () => {
    const at = (kn: number) => hue(colorAt('wind', kn * KNOT));
    expect(at(4)).toBeGreaterThan(195);
    expect(at(4)).toBeLessThan(230);
    expect(at(14)).toBeGreaterThan(95);
    expect(at(14)).toBeLessThan(165);
    expect(at(24)).toBeGreaterThan(42);
    expect(at(24)).toBeLessThan(62);
    expect((at(34) + 20) % 360).toBeLessThan(35);
    expect(at(55)).toBeGreaterThan(262);
    expect(at(55)).toBeLessThan(300);
  });

  test('the colours on the map are the ones in the key', () => {
    for (const id of ids) {
      const strip = rampColors(id);
      const top = LAYERS[id].ramp[LAYERS[id].ramp.length - 1][0] / LAYERS[id].toUnit;
      for (const share of [0.1, 0.35, 0.8]) {
        const i = Math.round(rampPlace(id, top * share) * 255);
        colorAt(id, top * share).forEach((c, k) => expect(Math.abs(strip[i * 4 + k] - c)).toBeLessThanOrEqual(6));
      }
    }
  });

  test('stays on the last colour above the scale', () => {
    expect(rampPlace('wind', 500)).toBe(1);
    expect(rampPlace('wind', 0)).toBe(0);
  });

  test('turns metres a second into knots', () => {
    expect(10 * LAYERS.wind.toUnit).toBeCloseTo(19.4, 1);
  });

  test('knows the Beaufort scale', () => {
    expect([0.5, 3, 20, 36, 70].map(beaufort)).toEqual([0, 1, 5, 8, 12]);
  });
});
