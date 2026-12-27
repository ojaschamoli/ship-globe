import { describe, expect, test } from 'vitest';
import { towards } from '../../src/ship3d/heavens';
import { planetsAt } from '../../src/sky/bodies';
import { dot } from '../../src/sky/look';

const at = (iso: string) => Date.parse(iso);
const planet = (iso: string, lon: number, lat: number, name: string) => planetsAt(at(iso), lon, lat).find((p) => p.name === name)!;

describe('the planets that the naked eye can see', () => {
  test('are five', () => {
    expect(planetsAt(at('2026-12-24T20:00:00Z'), 0, 0).map(({ name }) => name)).toEqual(['Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn']);
  });

  test('Jupiter and Saturn stood side by side after sunset on 21 December 2020', () => {
    const [jupiter, saturn] = ['Jupiter', 'Saturn'].map((name) => planet('2020-12-21T18:00:00Z', 0, 40, name).seen);
    expect(Math.acos(dot(towards(jupiter), towards(saturn)))).toBeLessThan(0.0025);
    expect(jupiter.altitude).toBeGreaterThan(5);
    expect(jupiter.azimuth).toBeGreaterThan(200);
  });

  test('Mars stood opposite the sun, high and bright, at midnight on 16 January 2025', () => {
    const { seen, magnitude } = planet('2025-01-16T00:15:00Z', 0, 50, 'Mars');
    expect(Math.abs(seen.azimuth - 180)).toBeLessThan(12);
    expect(seen.altitude).toBeGreaterThan(60);
    expect(magnitude).toBeLessThan(-1);
  });

  test('Venus outshines all the others', () => {
    const planets = planetsAt(at('2026-08-15T19:00:00Z'), 0, 40);
    expect([...planets].sort((a, b) => a.magnitude - b.magnitude)[0].name).toBe('Venus');
  });
});
