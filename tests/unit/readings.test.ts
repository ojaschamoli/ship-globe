import { expect, test } from 'vitest';
import { readings } from '../../src/ui/readings';

const calm = { knots: 27.6, from: 247, force: 7 };

test('writes the weather the way a sailor says it', () => {
  const r = readings({ wind: calm, waves: { metres: 4.23, from: 250, seconds: 9.4 }, swell: { metres: 2, from: 290, seconds: 12.6 }, current: { knots: 0.84, towards: 65 }, rain: 0.42, clouds: 85.4, pressure: 1011.6 });
  expect(r.map(({ label, value, unit, more }) => [label, value, unit, more].join('|'))).toEqual([
    'Wind|28|kn|WSW, force 7',
    'Waves|4.2|m|WSW, 9 s',
    'Swell|2.0|m|WNW, 13 s',
    'Current|0.8|kn|to ENE',
    'Rain|0.4|mm/h|85% cloud',
    'Pressure|1012|hPa|',
  ]);
});

test('arrows show where wind and water are going', () => {
  const [wind, , , current] = readings({ wind: calm, current: { knots: 1, towards: 65 } });
  expect(wind.towards).toBeCloseTo(67);
  expect(current.towards).toBe(65);
});

test('shows dots while loading and a dash where there is nothing', () => {
  const [wind, waves] = readings({ waves: null });
  expect([wind.value, wind.unit, wind.more, wind.towards]).toEqual(['…', '', '', undefined]);
  expect([waves.value, waves.unit, waves.more, waves.towards]).toEqual(['–', '', '', undefined]);
});

test('writes no direction and no arrow for a sea without swell', () => {
  const [, , swell] = readings({ swell: { metres: 0 } });
  expect([swell.value, swell.unit, swell.more, swell.towards]).toEqual(['0.0', 'm', '', undefined]);
});
