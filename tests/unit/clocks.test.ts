import { describe, expect, test } from 'vitest';
import { likelyShipTime, localTime, offsetIn, shipTime, zoneName } from '../../src/route/clocks';

const ROTTERDAM = { lon: 4.1, lat: 51.95 };

describe('the local time of a port', () => {
  test('knows summer from winter', () => {
    expect(localTime(Date.parse('2027-01-02T13:00:00Z'), ROTTERDAM)).toEqual({ text: 'Sat 2 Jan, 14:00', zone: 'UTC+1' });
    expect(localTime(Date.parse('2027-07-02T13:00:00Z'), ROTTERDAM)).toEqual({ text: 'Fri 2 Jul, 15:00', zone: 'UTC+2' });
  });

  test('may be on another day, and off by half an hour', () => {
    expect(localTime(Date.parse('2026-12-31T20:00:00Z'), { lon: 69.6, lat: 22.4 })).toEqual({ text: 'Fri 1 Jan, 01:30', zone: 'UTC+5:30' });
    expect(localTime(Date.parse('2027-01-01T03:00:00Z'), { lon: -95.27, lat: 29.73 })).toEqual({ text: 'Thu 31 Dec, 21:00', zone: 'UTC−6' });
  });

  test('on the open sea it goes by the longitude, also where longitudes went on across 180°', () => {
    expect(localTime(Date.parse('2027-01-01T12:00:00Z'), { lon: -40, lat: 12 })!.zone).toBe('UTC−3');
    expect(localTime(Date.parse('2027-01-01T12:00:00Z'), { lon: 183, lat: 40 })!.zone).toBe('UTC−12');
    expect(localTime(Date.parse('2027-01-01T12:00:00Z'), { lon: -220.32, lat: 35.42 })).toEqual({ text: 'Fri 1 Jan, 21:00', zone: 'UTC+9' });
  });

  test('is not made up when the device does not know the zone', () => {
    expect(offsetIn('Mars/Base_1', 0)).toBeNull();
    expect(offsetIn('Asia/Tokyo', 0)).toBe(540);
  });
});

describe('ship time', () => {
  test('is what the clocks on board show', () => {
    expect(shipTime(Date.parse('2027-01-02T13:00:00Z'), -210)).toEqual({ text: 'Sat 2 Jan, 09:30', zone: 'UTC−3:30' });
    expect(shipTime(Date.parse('2027-01-02T23:10:00Z'), 60)).toEqual({ text: 'Sun 3 Jan, 00:10', zone: 'UTC+1' });
    expect(shipTime(Date.parse('2027-01-02T01:00:00Z'), -120)).toEqual({ text: 'Fri 1 Jan, 23:00', zone: 'UTC−2' });
  });

  test('is proposed from the longitude', () => {
    expect([0, 7, 8, -52, 65, 179, -179, 183, -400].map(likelyShipTime)).toEqual([0, 0, 60, -180, 240, 720, -720, -720, -180]);
  });

  test('has a short name', () => {
    expect([0, 60, -60, 330, -210, 720].map(zoneName)).toEqual(['UTC', 'UTC+1', 'UTC−1', 'UTC+5:30', 'UTC−3:30', 'UTC+12']);
  });
});
