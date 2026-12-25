import { describe, expect, test } from 'vitest';
import { statusLine, type Status } from '../../src/ui/status';

const HOUR = 3_600_000;
const RUN = Date.parse('2026-12-24T00:00:00Z');
const fine: Status = { lost: false, loading: false, now: RUN + 8 * HOUR, time: RUN + 8 * HOUR, from: { name: 'ECMWF', run: RUN }, layerEnd: RUN + 240 * HOUR };

describe('the line that says where the weather comes from', () => {
  test('names the source and its time', () => {
    expect(statusLine(fine)).toEqual({ text: 'ECMWF, 24 Dec 00:00 UTC', warn: false, source: true });
  });

  test('says when a layer ends before the others', () => {
    const currents = { ...fine, layerEnd: RUN + 192 * HOUR };
    expect(statusLine({ ...currents, time: RUN + 191 * HOUR }).warn).toBe(false);
    expect(statusLine({ ...currents, time: RUN + 200 * HOUR })).toEqual({ text: 'Forecast ends Fri 1 Jan', warn: true, source: false });
  });

  test('says when it is loading, and when the connection is gone', () => {
    expect(statusLine({ ...fine, loading: true })).toEqual({ text: 'Loading weather', warn: false, source: false });
    expect(statusLine({ ...fine, from: undefined, loading: true })).toEqual({ text: 'Loading weather', warn: false, source: false });
    expect(statusLine({ ...fine, loading: true, lost: true })).toEqual({ text: 'No connection, trying again', warn: true, source: false });
  });

  test('without a connection it says where the saved forecast ends, not that it is on its way', () => {
    const beyond = { ...fine, from: undefined, loading: true, lost: true, time: RUN + 190 * HOUR };
    expect(statusLine({ ...beyond, savedUntil: RUN + 175 * HOUR })).toEqual({ text: 'Nothing saved after Thu 31 Dec', warn: true, source: false });
    expect(statusLine({ ...beyond, savedUntil: RUN + 195 * HOUR }).text).toBe('No connection, trying again');
    expect(statusLine({ ...beyond, lost: false, savedUntil: RUN + 175 * HOUR }).text).toBe('Loading weather');
  });

  test('without a connection it says how old the forecast is', () => {
    expect(statusLine({ ...fine, lost: true })).toEqual({ text: 'Offline, forecast 8 h old', warn: true, source: true });
    expect(statusLine({ ...fine, lost: true, now: RUN + 80 * HOUR })).toEqual({ text: 'Offline, forecast 3 days old', warn: true, source: true });
    expect(statusLine({ ...fine, now: RUN + 80 * HOUR })).toEqual({ text: 'Forecast is 3 days old', warn: true, source: true });
  });

  test('says when the saved forecast is over', () => {
    const late = { ...fine, from: undefined, loading: true, now: RUN + 300 * HOUR, time: RUN + 300 * HOUR };
    expect(statusLine({ ...late, lost: true })).toEqual({ text: 'Saved forecast ended Sun 3 Jan', warn: true, source: false });
    // With a connection the new one will be here in a moment.
    expect(statusLine(late).text).toBe('Loading weather');
    expect(statusLine({ ...late, lost: true, layerEnd: Infinity }).text).toBe('No connection, trying again');
  });
});
