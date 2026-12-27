import { describe, expect, test } from 'vitest';
import { connections, problemReport, type Reach } from '../../src/ui/sources-sheet';
import type { Runs } from '../../src/weather/catalogue';

const at = (iso: string) => ({ at: Date.parse(iso), times: [] });
const runs = {
  ecmwf_ifs025: [at('2026-12-24T18:00:00Z'), at('2026-12-24T12:00:00Z')],
  ncep_gfs013: [at('2026-12-25T00:00:00Z')],
  ncep_gfs025: [at('2026-12-24T18:00:00Z')],
} as unknown as Runs;
const fine: Reach = { net: { by: 'wifi', internet: true }, weather: true, runs, satellites: { at: Date.parse('2026-12-24T20:02:00Z'), trouble: null } };
const row = (label: string, change: Partial<Reach> = {}) => connections({ ...fine, ...change }).find((r) => r.label === label)!;

describe('data sources', () => {
  test('says what can be reached, and how new each forecast is', () => {
    expect(connections(fine).some((r) => r.bad)).toBe(false);
    expect(row('Internet').text).toBe('Works, over WiFi');
    expect(row('Weather').text).toBe('Open-Meteo answers');
    expect(row('ECMWF weather').text).toBe('24 Dec, 18:00 UTC');
    expect(row('Météo-France currents').text).toBe('Not seen yet');
  });

  test('two files of the same model are one line, with the older time', () => {
    const lines = connections(fine).filter((r) => r.label === 'GFS weather');
    expect(lines.map((r) => r.text)).toEqual(['24 Dec, 18:00 UTC']);
  });

  test('tells a WiFi that blocks the weather from one without internet', () => {
    expect(row('Weather', { weather: false })).toEqual({ label: 'Weather', bad: true, text: "Open-Meteo does not answer. The ship's WiFi may block it." });
    const net = { by: 'wifi', internet: false } as const;
    expect(row('Internet', { net, weather: false })).toMatchObject({ bad: true, text: 'This WiFi has no internet right now, or wants you to log in first' });
    expect(row('Weather', { net, weather: false })).toMatchObject({ bad: true, text: 'Open-Meteo cannot be reached' });
    expect(row('Internet', { net: { by: 'none', internet: false }, weather: false })).toMatchObject({ bad: true, text: 'Not connected' });
  });

  test('what answers works, whatever Android says about the internet', () => {
    const net = { by: 'wifi', internet: false } as const;
    expect(row('Internet', { net })).toEqual({ label: 'Internet', text: 'Works, over WiFi' });
    expect(row('Internet', { net: { by: 'sim', internet: true } }).text).toBe('Works, over the SIM card');
    expect(row('Internet', { net: { by: 'other', internet: true } }).text).toBe('Works');
  });

  test('says where the list of satellites is from, and why there is no newer one', () => {
    expect(row('Satellite list')).toEqual({ label: 'Satellite list', text: '24 Dec, 20:00 UTC' });
    expect(row('Satellites')).toEqual({ label: 'Satellites', text: 'CelesTrak gave the list' });
    const none = (trouble: Reach['satellites']['trouble']) => row('Satellites', { satellites: { at: null, trouble } });
    expect(row('Satellite list', { satellites: { at: null, trouble: null } }).text).toBe('Not seen yet');
    expect(none(null)).toEqual({ label: 'Satellites', text: 'Asking CelesTrak' });
    expect(none('unreachable')).toEqual({ label: 'Satellites', text: "CelesTrak does not answer. The ship's WiFi may block it.", bad: true });
    expect(none('refused')).toEqual({ label: 'Satellites', text: 'CelesTrak gives no list right now. The app asks again in a few hours.', bad: true });
    expect(none('no wifi')).toEqual({ label: 'Satellites', text: 'The list comes over WiFi only' });
    expect(row('Satellites', { net: { by: 'wifi', internet: false }, satellites: { at: null, trouble: 'unreachable' } }).text).toBe('CelesTrak cannot be reached');
  });

  test('the problem report has the device, the connections and the errors', () => {
    const lines = problemReport('Ship Globe 0.1.0 (17)\nGPS: Works', fine, ['Fri 25 Dec, 03:12 no luck']).split('\n');
    expect(lines.slice(0, 5)).toEqual(['Ship Globe 0.1.0 (17)', 'GPS: Works', 'Internet: Works, over WiFi', 'Weather: Open-Meteo answers', 'Satellites: CelesTrak gave the list']);
    expect(lines.slice(-2)).toEqual(['Errors:', 'Fri 25 Dec, 03:12 no luck']);
    expect(problemReport('', fine, []).split('\n').at(-1)).toBe('Errors: none');
  });

  test('says so while it is still asking', () => {
    expect(row('Weather', { weather: null })).toEqual({ label: 'Weather', text: 'Asking Open-Meteo' });
  });
});
