import { describe, expect, test } from 'vitest';
import { parsePosition, type PositionFields } from '../../src/ui/position-sheet';

const fields = (more: Partial<PositionFields> = {}): PositionFields => ({ latDeg: '18', latMin: '42.1', ns: 'N', lonDeg: '065', lonMin: '10.4', ew: 'E', speed: '', course: '', ...more });

describe('a position typed from a display on the ship', () => {
  test('is read as degrees and decimal minutes', () => {
    expect(parsePosition(fields())).toEqual({ lat: 18 + 42.1 / 60, lon: 65 + 10.4 / 60 });
    expect(parsePosition(fields({ ns: 'S', ew: 'W' }))).toEqual({ lat: -(18 + 42.1 / 60), lon: -(65 + 10.4 / 60) });
  });

  test('takes a comma, spaces and missing minutes as they are meant', () => {
    expect(parsePosition(fields({ latMin: ' 42,1 ', lonMin: '' }))).toEqual({ lat: 18 + 42.1 / 60, lon: 65 });
  });

  test('takes speed and course when they are given', () => {
    expect(parsePosition(fields({ speed: '12.6', course: '284' }))).toMatchObject({ speedKn: 12.6, course: 284 });
    expect(parsePosition(fields({ speed: '0' }))).toMatchObject({ speedKn: 0 });
    expect(parsePosition(fields({ speed: '12.6' }))).not.toHaveProperty('course');
  });

  test.each<[Partial<PositionFields>, string]>([
    [{ latDeg: '' }, 'Type the degrees of latitude'],
    [{ lonDeg: '' }, 'Type the degrees of longitude'],
    [{ latMin: '60' }, 'Minutes go up to 59.9'],
    [{ lonMin: '75.2' }, 'Minutes go up to 59.9'],
    [{ latDeg: '91' }, 'Latitude goes up to 90 degrees'],
    [{ latDeg: '90', latMin: '0.1' }, 'Latitude goes up to 90 degrees'],
    [{ lonDeg: '181' }, 'Longitude goes up to 180 degrees'],
    [{ latDeg: 'x' }, 'Type the degrees of latitude'],
    [{ latDeg: '18.7' }, 'Type whole degrees, then the minutes'],
    [{ speed: '45' }, 'Speed goes up to 40 knots'],
    [{ speed: '12', course: '361' }, 'Course goes up to 360 degrees'],
  ])('%o gets its own message', (wrong, message) => {
    expect(parsePosition(fields(wrong))).toBe(message);
  });
});
