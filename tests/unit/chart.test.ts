import { existsSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, test } from 'vitest';
import { bestMonths, type Chart, readChart } from '../../src/sky/chart';
import { STORIES } from '../../src/sky/stories';

const FILE = 'public/data/sky/chart.json';
const RAD = Math.PI / 180;

/** Right ascension and declination of a direction, in degrees. */
const angles = ([x, y, z]: number[]) => [((Math.atan2(x, z) / RAD) + 360) % 360, Math.asin(y) / RAD];
const apart = (a: number[], b: number[]) => Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])) / RAD;

describe.skipIf(!existsSync(FILE) && !process.env.REQUIRE_DATA)('the star chart', () => {
  let chart: Chart;
  beforeAll(() => (chart = readChart(JSON.parse(readFileSync(FILE, 'utf8')))));

  test('has all 88 constellations, each with its shape, two names and a story', () => {
    expect(chart.constellations.map(({ id }) => id).sort()).toEqual(Object.keys(STORIES).sort());
    expect(chart.constellations).toHaveLength(88);
    for (const { id, name, english, story, at, lines } of chart.constellations) {
      expect(name, id).toMatch(/^[A-ZÀ-Ý][\p{L} ]+$/u);
      expect(english, id).toMatch(/^[A-Z]/);
      expect(story.length, id).toBeGreaterThan(40);
      expect(story.length, id).toBeLessThan(260);
      expect(lines.length, id).toBeGreaterThan(0);
      expect(lines.every((line) => line.length > 1), id).toBe(true);
      expect(Math.min(...lines.flat().map((p) => apart(p, at))), id).toBeLessThan(25);
    }
  });

  test('knows the 57 stars that navigators use, and where they stand', () => {
    const nav = chart.stars.filter((s) => s.nav);
    expect(nav).toHaveLength(57);
    // From the Nautical Almanac: 360° less the sidereal hour angle, and the declination.
    const known: Record<string, [number, number]> = { Sirius: [101.3, -16.7], Vega: [279.2, 38.8], Canopus: [96, -52.7], "Al Na'ir": [332.1, -47], Markab: [346.2, 15.2], Menkar: [45.6, 4.1], Schedar: [10.1, 56.5], Zubenelgenubi: [222.7, -16] };
    for (const [name, [ra, dec]] of Object.entries(known)) {
      const [r, d] = angles(nav.find((s) => s.name === name)!.at);
      expect(Math.abs(r - ra), name).toBeLessThan(0.4);
      expect(Math.abs(d - dec), name).toBeLessThan(0.2);
    }
    expect(chart.stars.find((s) => s.name === 'Polaris')).toMatchObject({ nav: false });
  });

  test('draws Orion around its belt, and the Southern Cross near the pole', () => {
    const shape = (id: string) => chart.constellations.find((c) => c.id === id)!;
    const alnilam = chart.stars.find((s) => s.name === 'Alnilam')!.at;
    expect(Math.min(...shape('Ori').lines.flat().map((p) => apart(p, alnilam)))).toBeLessThan(0.3);
    expect(shape('Cru').lines.flat().every(([, y]) => y < -0.8)).toBe(true);
  });
});

describe('the best months for a constellation', () => {
  test('are those in which it stands highest in the evening', () => {
    expect(bestMonths(84, 5, 30)).toBe('Best in the evenings of January and February.');
    // Star maps have the Scorpion highest at nine in the middle of July, and the Southern Cross in the middle of May.
    expect(bestMonths(249, -38, 10)).toBe('Best in the evenings of June and July.');
    expect(bestMonths(355, 16, 0)).toBe('Best in the evenings of October and November.');
  });

  test('fall away where it never comes up, or stays in the haze', () => {
    expect(bestMonths(320, -80, 40)).toBe('Never up at your latitude.');
    expect(bestMonths(187, -60, 25)).toBe('Too low to see well at your latitude.');
    expect(bestMonths(230, 75, -40)).toBe('Never up at your latitude.');
  });

  test('do not matter near the pole, where it never sets', () => {
    expect(bestMonths(165, 56, 60)).toBe('Up every night at your latitude, highest in the evenings of April and May.');
    expect(bestMonths(187, -60, -50)).toBe('Up every night at your latitude, highest in the evenings of April and May.');
  });

  test('need no latitude', () => {
    expect(bestMonths(84, 5, null)).toBe('Best in the evenings of January and February.');
  });
});
