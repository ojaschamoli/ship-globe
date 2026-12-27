import { Body, Equator, Horizon, Observer } from 'astronomy-engine';
import { expect, test } from 'vitest';
import { sunAltitude } from '../../src/astro/sun';
import { afterRed, screenFor, screenNow, type LightChoice, type Screen } from '../../src/ui/light';
import { colorAt, LAYERS, rampColors, type ColorLayerId } from '../../src/weather/layers';

test('the screen follows the sun: day, night, and red when it is dark', () => {
  expect([10, -6, -20].map(screenFor)).toEqual(['day', 'night', 'red']);
  expect([0.1, -0.1, -11.9, -12.1].map(screenFor)).toEqual(['day', 'night', 'night', 'red']);
});

test('a locked screen stays, whatever the sun does', () => {
  for (const chosen of ['day', 'night', 'red'] as Screen[]) for (const altitude of [70, -6, -60]) expect(screenNow(chosen, altitude)).toBe(chosen);
  expect(screenNow('auto', 70)).toBe('day');
  expect(screenNow('auto', -60)).toBe('red');
});

test('one button turns the screen red, and back to what fits the sun', () => {
  const after = (chosen: LightChoice, altitude: number) => afterRed(chosen, altitude);
  expect(after('auto', 40)).toBe('red');
  expect(after('night', -40)).toBe('red');
  expect(after('red', 40)).toBe('auto');
  // By itself the screen would stay red now.
  expect(after('red', -40)).toBe('night');
  expect(after('auto', -40)).toBe('night');
});

test('knows how high the sun stands over a ship', () => {
  for (const [iso, lon, lat] of [['2026-12-24T03:11:00Z', 65.2, 18.7], ['2026-12-24T20:00:00Z', -53.9, 42], ['2026-06-21T23:30:00Z', 18.9, 69.6], ['2026-09-23T05:50:00Z', 103.8, -1.3], ['2026-03-01T18:00:00Z', -179.9, -51.7]] as const) {
    const [date, there] = [new Date(iso), new Observer(lat, lon, 0)];
    const { ra, dec } = Equator(Body.Sun, date, there, true, true);
    expect(sunAltitude(date.getTime(), lon, lat), iso).toBeCloseTo(Horizon(date, there, ra, dec).altitude, 1);
  }
});

test('in red all weather is red, and more of it is brighter', () => {
  for (const id of Object.keys(LAYERS) as ColorLayerId[]) {
    const [red, normal] = [rampColors(id, true), rampColors(id)];
    for (let i = 0; i < 1024; i += 4) {
      expect([red[i + 1], red[i + 2]], id).toEqual([0, 0]);
      // Little rain stays see-through.
      expect(red[i + 3]).toBe(normal[i + 3]);
      if (i) expect(red[i]).toBeGreaterThanOrEqual(red[i - 4]);
    }
    expect(red[1020] - red[0], id).toBeGreaterThan(120);
  }
  expect([...rampColors('wind').slice(0, 3)]).toEqual(colorAt('wind', 0).slice(0, 3));
});
