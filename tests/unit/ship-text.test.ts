import { describe, expect, test } from 'vitest';
import type { ShipNow } from '../../src/ship/estimate';
import type { Status } from '../../src/native/position';
import { shipText } from '../../src/ui/ship-text';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const NOW = Date.parse('2026-12-24T16:15:00Z');
const status = (gps: Status['gps'], source?: 'gps' | 'typed'): Status => ({
  mode: 'aboard', me: null, heading: null, saved: null, recording: false, clockOffset: 0, gps, satellites: { seen: 14, used: 3, firstFixMs: null },
  ship: source ? { time: NOW, lat: 0, lon: 0, accuracy: 5, speedKn: 12, course: 90, source } : null,
});
const ship = (sure: ShipNow['sure'], since: number): ShipNow => ({ lon: 0, lat: 0, course: 90, speedKn: 12, sure, since, radiusNm: 1, miles: 0 });
const text = (s: ShipNow | null, gps: Status['gps'], source: 'gps' | 'typed' = 'gps', at = NOW) => shipText(s, status(gps, s ? source : undefined), NOW, at);

describe('what the card says about the position', () => {
  test('is short while GPS works', () => {
    expect(text(ship('gps', NOW - 2_000), 'ok')).toEqual({ text: 'GPS ok', warn: false });
  });

  test('says how long GPS has been away', () => {
    expect(text(ship('estimated', NOW - 2 * HOUR - 10 * MINUTE), 'searching').text).toBe('Estimated, no GPS for 2 h 10 min');
    expect(text(ship('estimated', NOW - 5 * MINUTE), 'searching').text).toBe('Estimated, no GPS for 5 min');
    expect(text(ship('estimated', NOW - 3 * HOUR), 'searching')).toMatchObject({ text: 'Estimated, no GPS for 3 h', warn: true });
  });

  test('says when the estimate has stopped, and offers to type the position', () => {
    expect(text(ship('last-known', NOW - 26 * HOUR), 'searching')).toEqual({ text: 'Estimate stopped, no GPS for 26 h', warn: true, offer: ['type'] });
  });

  test('names the time of a typed position', () => {
    expect(text(ship('typed', NOW - MINUTE), 'searching', 'typed')).toEqual({ text: 'Typed 16:14', warn: false });
    expect(text(ship('estimated', NOW - 130 * MINUTE), 'searching', 'typed').text).toBe('Estimated, typed 2 h 10 min ago');
  });

  test('offers what helps when GPS cannot work', () => {
    expect(text(ship('estimated', NOW - HOUR), 'denied').offer).toEqual(['allow', 'type']);
    expect(text(ship('estimated', NOW - HOUR), 'off').offer).toEqual(['allow', 'type']);
    expect(text(ship('estimated', NOW - HOUR), 'searching').offer).toBeUndefined();
  });

  test('before the first position it says what it waits for', () => {
    expect(text(null, 'searching')).toEqual({ text: 'Searching for GPS, 3 of 14 satellites', warn: true, offer: ['type'] });
    expect(text(null, 'denied')).toEqual({ text: 'This app may not use GPS yet', warn: true, offer: ['allow', 'type'] });
    expect(text(null, 'off')).toEqual({ text: 'Location is switched off on this device', warn: true, offer: ['allow', 'type'] });
    expect(text(null, 'missing')).toEqual({ text: 'This device has no GPS', warn: true, offer: ['type'] });
  });

  test('in the past it says whether the place was saved', () => {
    const before = NOW - 9 * HOUR;
    expect(text(ship('recorded', before), 'ok', 'gps', before)).toEqual({ text: 'Recorded', warn: false });
    expect(text(ship('estimated', before - HOUR), 'ok', 'gps', before)).toEqual({ text: 'Estimated, nothing was recorded', warn: true });
    expect(text(ship('unsaved', NOW), 'ok', 'gps', before)).toEqual({ text: 'Nothing was recorded at this time', warn: true });
  });

  test('ahead of now it says what the place is based on', () => {
    expect(text(ship('estimated', NOW), 'ok', 'gps', NOW + 5 * HOUR)).toEqual({ text: 'If it keeps this course and speed', warn: false });
    expect(text(ship('last-known', NOW), 'ok', 'gps', NOW + 50 * HOUR)).toEqual({ text: 'The estimate ends after 24 hours', warn: false });
  });
});
