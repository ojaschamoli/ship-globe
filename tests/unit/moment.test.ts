import { describe, expect, test } from 'vitest';
import { nearer, type Moment } from '../../src/ship3d/moment';

const A: Moment = { ms: 0, lon: -40, lat: 25, course: 350, speedKn: 12, sea: { windKn: 10, windFrom: 10, waves: { metres: 1, from: 20, seconds: 5 }, swell: null }, clouds: { low: 0, mid: 0, high: 0 }, rain: 0 };
const B: Moment = { ms: 1000, lon: -41, lat: 26, course: 10, speedKn: 14, sea: { windKn: 20, windFrom: 350, waves: { metres: 3, from: 340, seconds: 9 }, swell: { metres: 2, from: 200, seconds: 14 } }, clouds: { low: 1, mid: 0.5, high: 0 }, rain: 2 };

describe('from one moment to another', () => {
  test('time and place change at once, the weather little by little', () => {
    const m = nearer(A, B, 0.25);
    expect([m.ms, m.lon, m.lat]).toEqual([1000, -41, 26]);
    expect(m.sea.windKn).toBeCloseTo(12.5);
    expect(m.sea.waves.metres).toBeCloseTo(1.5);
    expect(m.sea.waves.seconds).toBeCloseTo(6);
    expect(m.clouds.low).toBeCloseTo(0.25);
    expect(m.rain).toBeCloseTo(0.5);
    expect(m.speedKn).toBeCloseTo(12.5);
  });

  test('directions turn the short way, also across north', () => {
    const m = nearer(A, B, 0.5);
    expect(m.course % 360).toBeCloseTo(0);
    expect(m.sea.windFrom % 360).toBeCloseTo(0);
    expect(m.sea.waves.from! % 360).toBeCloseTo(0);
  });

  test('a swell that comes grows out of nothing, and one that goes sinks into it', () => {
    expect(nearer(A, B, 0.25).sea.swell).toEqual({ metres: 0.5, from: 200, seconds: 14 });
    expect(nearer(B, A, 0.25).sea.swell).toEqual({ metres: 1.5, from: 200, seconds: 14 });
    expect(nearer(B, A, 1).sea.swell).toBeNull();
  });

  test('ends where it should', () => {
    expect(nearer(A, B, 1)).toEqual(B);
  });
});
