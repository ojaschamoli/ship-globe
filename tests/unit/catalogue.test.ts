import { describe, expect, test } from 'vitest';
import { Catalogue, runsOf, type Run } from '../../src/weather/catalogue';
import type { ModelId } from '../../src/weather/sources';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const at = (text: string) => Date.parse(`2026-12-${text}:00Z`);
const NOW = at('24T19:06');

/** The list of a run as the server writes it. @param days how far it reaches, 3-hourly for six days and 6-hourly after */
function list(run: number, days: number, changes = {}) {
  const times: string[] = [];
  for (let h = 0; h <= days * 24; h += h < 144 ? 3 : 6) times.push(`${new Date(run + h * HOUR).toISOString().slice(0, 16)}Z`);
  return { completed: true, last_modified_time: 'x', reference_time: new Date(run).toISOString(), valid_times: times, variables: ['wind_u_component_10m'], ...changes };
}

/** A server that has some lists and answers 404 for the rest. */
function server(files: Record<string, unknown>) {
  const asked: string[] = [];
  return {
    asked,
    get: async (path: string) => {
      asked.push(path);
      if (!(path in files)) throw new Error('404');
      return files[path];
    },
  };
}

const hours = (run: Run) => (run.times.at(-1)! - run.at) / HOUR;

describe('finding the forecasts of a model', () => {
  test('a run of six days is continued by the last long one', async () => {
    const { get, asked } = server({
      'ecmwf_ifs025/latest.json': list(at('24T06:00'), 6),
      'ecmwf_ifs025/2026/12/24/0000Z/meta.json': list(at('24T00:00'), 15),
    });
    const runs = await runsOf('ecmwf_ifs025', get, NOW);
    expect(runs.map((r) => r.at)).toEqual([at('24T06:00'), at('24T00:00')]);
    expect(hours(runs[1])).toBe(360);
    expect(asked).toHaveLength(2);
  });

  test('looks one run further back when the long one was never finished', async () => {
    const { get } = server({
      'jma_gsm/latest.json': list(at('24T06:00'), 5),
      'jma_gsm/2026/12/24/0000Z/meta.json': list(at('24T00:00'), 11, { completed: false }),
      'jma_gsm/2026/12/23/1800Z/meta.json': list(at('23T18:00'), 5),
      'jma_gsm/2026/12/23/1200Z/meta.json': list(at('23T12:00'), 11),
    });
    expect((await runsOf('jma_gsm', get, NOW)).map((r) => r.at)).toEqual([at('24T06:00'), at('23T12:00')]);
  });

  test('one that reaches ten days, or as far as its model ever does, stands alone', async () => {
    const { get, asked } = server({
      'ncep_gfswave025/latest.json': list(at('24T12:00'), 16),
      'meteofrance_currents/latest.json': list(at('24T00:00'), 9),
    });
    expect(await runsOf('ncep_gfswave025', get, NOW)).toHaveLength(1);
    expect(await runsOf('meteofrance_currents', get, NOW)).toHaveLength(1);
    expect(asked).toHaveLength(2);
  });

  test('works with the short run alone while the long one cannot be found', async () => {
    const { get } = server({ 'ecmwf_ifs025/latest.json': list(at('24T06:00'), 6) });
    expect(await runsOf('ecmwf_ifs025', get, NOW)).toHaveLength(1);
  });

  test('refuses anything that is not a finished forecast list, such as the login page of a WiFi', async () => {
    for (const page of ['<html>Please log in</html>', {}, null, list(at('24T06:00'), 6, { completed: false }), list(at('24T06:00'), 6, { valid_times: [] }), list(at('24T06:00'), 6, { valid_times: ['soon', 'later'] })]) {
      const { get } = server({ 'ecmwf_wam025/latest.json': page });
      await expect(runsOf('ecmwf_wam025', get, NOW)).rejects.toThrow('no forecast list');
    }
  });
});

describe('the steps of a layer', () => {
  const run = (from: string, days: number): Run => ({ at: at(from), times: list(at(from), days).valid_times.map((t) => Date.parse(t)) });
  const runs: Partial<Record<ModelId, Run[]>> = {
    ecmwf_ifs025: [run('24T06:00', 6), run('24T00:00', 15)],
    ecmwf_wam025: [run('24T06:00', 6), run('24T00:00', 15)],
    ncep_gfs013: [run('24T12:00', 16)],
    meteofrance_currents: [{ at: at('24T00:00'), times: Array.from({ length: 264 }, (_, i) => at('23T00:00') + i * HOUR) }],
    meteofrance_sea_surface_temperature: [{ at: at('24T00:00'), times: Array.from({ length: 44 }, (_, i) => at('23T06:00') + i * 6 * HOUR) }],
  };
  const catalogue = new Catalogue(runs, NOW);
  const gaps = (steps: number[]) => steps.slice(1).map((t, i) => (t - steps[i]) / HOUR);

  test('are 3 hours apart for three days and then 6, for ten days', () => {
    const steps = catalogue.steps('wind');
    expect(steps[0]).toBe(at('24T18:00'));
    expect(steps.at(-1)! - NOW).toBeLessThanOrEqual(10 * DAY + 6 * HOUR);
    expect(steps.at(-1)! - NOW).toBeGreaterThanOrEqual(10 * DAY);
    const days = gaps(steps);
    expect(days.slice(0, 24).every((g) => g === 3)).toBe(true);
    expect(days.slice(26).every((g) => g === 6)).toBe(true);
    // Whole hours of the day, so the steps of a later visit are the same ones.
    expect(steps.every((t) => t % (3 * HOUR) === 0)).toBe(true);
    expect(steps.slice(-20).every((t) => t % (6 * HOUR) === 0)).toBe(true);
  });

  test('are 6 hours apart for waves and for the whole planet, and a day for the sea', () => {
    expect(new Set(gaps(catalogue.steps('waves')))).toEqual(new Set([6]));
    expect(new Set(gaps(catalogue.steps('wind', 'first', true)))).toEqual(new Set([6]));
    // Currents are the largest files. For the whole planet, once a day is enough.
    expect(new Set(gaps(catalogue.steps('currents', 'first', true)))).toEqual(new Set([24]));
    const sea = catalogue.steps('sea');
    expect(new Set(gaps(sea))).toEqual(new Set([24]));
    expect(sea[0]).toBe(at('24T00:00'));
  });

  test('end where the forecast ends', () => {
    expect(catalogue.steps('currents').at(-1)).toBe(Date.parse('2027-01-02T18:00:00Z'));
  });

  test('are empty while the list of the model is not here', () => {
    expect(catalogue.steps('swell')).toEqual([]);
    expect(catalogue.file('swell', 'first', at('24T18:00'))).toBeNull();
  });

  test('come from the newest run as far as it reaches, then from the long one', () => {
    expect(catalogue.file('wind', 'first', at('24T21:00'))).toEqual({
      model: 'ecmwf_ifs025', path: 'ecmwf_ifs025/2026/12/24/0600Z/2026-12-24T2100.om', run: at('24T06:00'), hours: 3,
    });
    expect(catalogue.file('wind', 'first', at('30T06:00'))).toMatchObject({ run: at('24T06:00'), hours: 3 });
    expect(catalogue.file('rain', 'first', at('30T12:00'))).toMatchObject({
      path: 'ecmwf_ifs025/2026/12/24/0000Z/2026-12-30T1200.om', run: at('24T00:00'), hours: 6,
    });
  });

  test('the second opinion comes from the other model, and from the first where there is only one', () => {
    expect(catalogue.file('wind', 'second', at('24T21:00'))!.model).toBe('ncep_gfs013');
    expect(catalogue.file('currents', 'second', at('24T21:00'))!.model).toBe('meteofrance_currents');
  });

  test('rain comes from the run before in the first hour of a run, which has none', () => {
    const two = new Catalogue({ ecmwf_ifs025: [run('24T12:00', 6), run('24T06:00', 6)] }, at('24T12:30'));
    expect(two.file('rain', 'first', at('24T12:00'))).toMatchObject({ run: at('24T06:00'), hours: 3 });
    expect(two.file('wind', 'first', at('24T12:00'))).toMatchObject({ run: at('24T12:00') });
    const one = new Catalogue({ ecmwf_ifs025: [run('24T12:00', 6)] }, at('24T12:30'));
    expect(one.file('rain', 'first', at('24T12:00'))).toBeNull();
  });

  test('nothing is made up for a time without a step', () => {
    expect(catalogue.file('wind', 'first', at('24T20:00'))).toBeNull();
  });
});
