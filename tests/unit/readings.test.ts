import { expect, test } from 'vitest';
import { ON_CARD, readings, WHEN_OPEN } from '../../src/ui/readings';
import type { Conditions } from '../../src/weather/conditions';
import { LAYERS, type ColorLayerId } from '../../src/weather/layers';

const calm = { knots: 27.6, from: 247, force: 7 };
const ALL: Conditions = {
  wind: calm, gusts: 38.2, waves: { metres: 4.23, from: 250, seconds: 9.4 }, swell: { metres: 2, from: 290, seconds: 12.6 }, currents: { knots: 0.84, towards: 65 },
  rain: 0.42, clouds: 85.4, pressure: 1011.6, air: 11.4, sea: 13.27,
};

test('writes the weather the way a sailor says it', () => {
  const all = readings(ALL);
  const written = (ids: readonly (keyof typeof all)[]) => ids.map((id) => (({ label, value, unit, more }) => [label, value, unit, more].join('|'))(all[id]));
  expect(written(ON_CARD)).toEqual(['Wind|28|kn|WSW, force 7', 'Waves|4.2|m|WSW, 9 s', 'Swell|2.0|m|WNW, 13 s', 'Current|0.8|kn|to ENE', 'Rain|0.4|mm/h|85% cloud', 'Pressure|1012|hPa|']);
  expect(written(WHEN_OPEN)).toEqual(['Gusts|38|kn|', 'Air|11|°C|', 'Sea|13|°C|']);
});

test('writes frost with a real minus sign and never "-0"', () => {
  expect([-4.4, -0.3, 0.2].map((air) => readings({ air }).air.value)).toEqual(['−4', '0', '0']);
});

test('every layer has a value for the flag on the map, and its own', () => {
  const { clouds, rain } = readings(ALL);
  expect([clouds.value, clouds.unit]).toEqual(['85', '%']);
  expect(rain.value).toBe('0.4');
  // Clouds are here and the rain is still on its way, and the other way round.
  expect(readings({ clouds: 85.4 }).clouds.value).toBe('85');
  expect(readings({ rain: 0.42 }).clouds.value).toBe('…');
  for (const id of Object.keys(LAYERS) as ColorLayerId[]) expect(readings(ALL)[id].value).not.toBe('…');
});

test('arrows show where wind and water are going', () => {
  const { wind, currents } = readings({ wind: calm, currents: { knots: 1, towards: 65 } });
  expect(wind.towards).toBeCloseTo(67);
  expect(currents.towards).toBe(65);
});

test('shows dots while loading and a dash where there is nothing', () => {
  const { wind, waves } = readings({ waves: null });
  expect([wind.value, wind.unit, wind.more, wind.towards]).toEqual(['…', '', '', undefined]);
  expect([waves.value, waves.unit, waves.more, waves.towards]).toEqual(['–', '', '', undefined]);
});

test('writes no direction and no arrow for a sea without swell', () => {
  const { swell } = readings({ swell: { metres: 0 } });
  expect([swell.value, swell.unit, swell.more, swell.towards]).toEqual(['0.0', 'm', '', undefined]);
});
