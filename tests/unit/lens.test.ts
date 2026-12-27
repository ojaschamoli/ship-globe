import { describe, expect, test } from 'vitest';
import { coverFov } from '../../src/sky/lens';

describe('the angle of the live picture on the screen', () => {
  const upright = { width: 1080, height: 1440 };

  test('is that of the lens when nothing is cut off along the longer side', () => {
    expect(coverFov(66, upright, { width: 600, height: 800 })).toBeCloseTo(66, 6);
    expect(coverFov(66, upright, { width: 400, height: 800 })).toBeCloseTo(66, 6);
  });

  test('is smaller when the ends are cut off', () => {
    // A square shows only the middle three quarters of the longer side.
    const square = coverFov(66, upright, { width: 600, height: 600 });
    expect(Math.tan((square * Math.PI) / 360)).toBeCloseTo(Math.tan((66 * Math.PI) / 360) * 0.75, 6);
  });

  test('turns with the device', () => {
    expect(coverFov(66, { width: 1440, height: 1080 }, { width: 800, height: 600 })).toBeCloseTo(66, 6);
    // A picture that lies in a screen that stands is cut to a narrow strip of it.
    expect(coverFov(66, { width: 1440, height: 1080 }, { width: 600, height: 800 })).toBeCloseTo((Math.atan(Math.tan((33 * Math.PI) / 180) * 0.75) * 360) / Math.PI, 6);
  });

  test('gets narrower when the owner zooms in', () => {
    expect(coverFov(66, upright, { width: 600, height: 800 }, 2)).toBeCloseTo((Math.atan(Math.tan((33 * Math.PI) / 180) / 2) * 360) / Math.PI, 6);
  });
});
