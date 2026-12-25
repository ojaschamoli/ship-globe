import { describe, expect, test } from 'vitest';
import { measure, systemsOf, type SeaState } from '../../src/ship3d/sea-state';

const sea = (change: Partial<SeaState>): SeaState => ({ windKn: 18, windFrom: 250, waves: { metres: 2, from: 250, seconds: 6 }, swell: null, ...change });
const height = (s: SeaState) => measure(systemsOf(s), s.windKn).height;

describe('the waves of a forecast', () => {
  test('are together as high as it says', () => {
    const rough = sea({ windKn: 45, waves: { metres: 8, from: 250, seconds: 11 }, swell: { metres: 3, from: 300, seconds: 14 } });
    expect(height(rough)).toBeCloseTo(8, 1);
    expect(systemsOf(rough)).toHaveLength(2);
  });

  test('are swell alone where another forecast has more swell than waves', () => {
    const [swell, ...rest] = systemsOf(sea({ windKn: 0, waves: { metres: 1.2, from: 0, seconds: 9 }, swell: { metres: 1.5, from: 330, seconds: 12 } }));
    expect(swell).toMatchObject({ height: 1.5, period: 12, towards: 150, windy: false });
    expect(rest).toEqual([]);
  });

  test('run with the wind and are steep when it raises them now', () => {
    const [own] = systemsOf(sea({}));
    expect(own).toMatchObject({ towards: 70, windy: true });
    expect(own.period).toBeGreaterThan(5);
    expect(own.period).toBeLessThan(7);
  });

  test('come from elsewhere when the wind is too weak for them', () => {
    const systems = systemsOf(sea({ windKn: 5, windFrom: 90, waves: { metres: 3, from: 200, seconds: 10 } }));
    const old = systems.find((s) => !s.windy)!;
    expect(old).toMatchObject({ period: 10, towards: 20 });
    expect(old.height).toBeGreaterThan(2.9);
    expect(systems.find((s) => s.windy)!.height).toBeLessThan(0.3);
  });

  test('of an unknown direction come with the wind', () => {
    expect(systemsOf(sea({ windKn: 3, waves: { metres: 1 } })).every((s) => s.towards === 70)).toBe(true);
  });

  test('no wind and no waves leave the sea flat', () => {
    const calm = sea({ windKn: 0, waves: { metres: 0 }, swell: { metres: 0 } });
    expect(systemsOf(calm)).toEqual([]);
    expect(measure([], 0)).toMatchObject({ height: 0, foam: 0 });
  });

  test('keep their height when the wind is too weak for ripples', () => {
    const old = systemsOf(sea({ windKn: 0, waves: { metres: 0.3, from: 0, seconds: 2 } }));
    // The short waves are missing, so the others are drawn a little higher.
    expect(measure(old, 0).gain).toBeGreaterThan(1.2);
    expect(measure(old, 0).gain).toBeLessThan(2.5);
    expect(measure(systemsOf(sea({ windKn: 45, waves: { metres: 8 } })), 45).gain).toBeCloseTo(1, 1);
  });

  test('a breeze always makes ripples', () => {
    expect(height(sea({ windKn: 8, waves: { metres: 0 } }))).toBeGreaterThan(0.05);
  });
});

describe('what the wind does to the surface', () => {
  // Monahan and O'Muircheartaigh, 1980: 3.84e-6 times the wind in m/s to the power 3.41.
  test.each([[12, 0.002, 0.001], [18, 0.008, 0.003], [45, 0.17, 0.05]])('at %i knots white water covers about %f', (windKn, part, most) => {
    expect(Math.abs(measure(systemsOf(sea({ windKn })), windKn).foam - part)).toBeLessThan(most);
  });

  // Cox and Munk, 1954: the mean square slope is 0.003 + 0.00512 times the wind in m/s.
  test('its slopes are as steep as sunlight on the sea has shown', () => {
    const { slopes, roughness } = measure(systemsOf(sea({ windKn: 20 })), 20);
    expect(roughness).toBeCloseTo(0.0557, 3);
    expect([...slopes].every((v, i) => i === 0 || v >= slopes[i - 1])).toBe(true);
    expect(slopes.at(-1)).toBeGreaterThan(0.015);
    expect(slopes.at(-1)).toBeLessThanOrEqual(roughness);
  });
});
