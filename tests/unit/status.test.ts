import { describe, expect, test } from 'vitest';
import { statusLine, type Status } from '../../src/ui/status';

const HOUR = 3_600_000;
const RUN = Date.parse('2026-12-24T00:00:00Z');
const fine: Status = { failing: false, loading: false, now: RUN + 8 * HOUR, time: RUN + 8 * HOUR, run: RUN, source: 'ECMWF (European model)', layer: 'Wind', layerEnd: RUN + 240 * HOUR, forecastEnd: RUN + 240 * HOUR };

describe('the line that says where the weather comes from', () => {
  test('names the source and its time', () => {
    expect(statusLine(fine)).toEqual({ text: 'ECMWF, 24 Dec 00:00 UTC', warn: false });
  });

  test('warns when the link is opened days later', () => {
    expect(statusLine({ ...fine, now: RUN + 80 * HOUR })).toEqual({ text: 'Forecast is 3 days old', warn: true });
    expect(statusLine({ ...fine, now: RUN + 300 * HOUR })).toEqual({ text: 'This forecast ended Sun 3 Jan', warn: true });
  });

  test('says when a layer ends before the others', () => {
    const currents = { ...fine, layer: 'Currents', layerEnd: RUN + 192 * HOUR };
    expect(statusLine({ ...currents, time: RUN + 191 * HOUR }).warn).toBe(false);
    expect(statusLine({ ...currents, time: RUN + 200 * HOUR })).toEqual({ text: 'Currents end Fri 1 Jan', warn: true });
  });

  test('says when it is loading, and when the connection is gone', () => {
    expect(statusLine({ ...fine, loading: true })).toEqual({ text: 'Loading weather', warn: false });
    expect(statusLine({ ...fine, loading: true, failing: true })).toEqual({ text: 'No connection, trying again', warn: true });
    expect(statusLine({ ...fine, failing: true }).warn).toBe(false);
  });
});
