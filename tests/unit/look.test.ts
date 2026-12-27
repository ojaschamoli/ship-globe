import { describe, expect, test } from 'vitest';
import { towards } from '../../src/ship3d/heavens';
import { type Aim, aimOf, basisOf, drag, focalOf, project } from '../../src/sky/look';

const SIZE = { width: 800, height: 1200 };
const close = (a: ArrayLike<number>, b: number[], digits = 6) => b.forEach((v, i) => expect(a[i]).toBeCloseTo(v, digits));

describe('the way one looks', () => {
  test('north has the east on its right hand, and east has the south', () => {
    const north = basisOf({ azimuth: 0, altitude: 0, roll: 0 });
    close(north.right, [1, 0, 0]);
    close(north.up, [0, 1, 0]);
    close(north.back, [0, 0, 1]);
    close(basisOf({ azimuth: 90, altitude: 0, roll: 0 }).right, [0, 0, 1]);
  });

  test.each<Aim>([
    { azimuth: 0, altitude: 0, roll: 0 },
    { azimuth: 123, altitude: 45, roll: 0 },
    { azimuth: 271, altitude: -20, roll: 90 },
    { azimuth: 359, altitude: 80, roll: -35 },
  ])('comes back as it was: %o', (aim) => {
    const back = aimOf(basisOf(aim));
    expect(back.azimuth).toBeCloseTo(aim.azimuth, 5);
    expect(back.altitude).toBeCloseTo(aim.altitude, 5);
    expect(back.roll).toBeCloseTo(aim.roll, 5);
  });

  test('straight up is no crash', () => {
    const { altitude, azimuth } = aimOf(basisOf({ azimuth: 40, altitude: 90, roll: 0 }));
    expect(altitude).toBeCloseTo(90, 5);
    expect(azimuth).toBeCloseTo(40, 3);
  });
});

describe('a place in the sky on the screen', () => {
  const focal = focalOf(60, SIZE);

  test('is in the middle when one looks at it', () => {
    const at = { azimuth: 200, altitude: 30 };
    close(Object.values(project(basisOf({ ...at, roll: 0 }), focal, SIZE, towards(at))!), [400, 600], 3);
  });

  test('is above and to the right when it stands higher and further round', () => {
    const { x, y } = project(basisOf({ azimuth: 200, altitude: 30, roll: 0 }), focal, SIZE, towards({ azimuth: 205, altitude: 35 }))!;
    expect(x).toBeGreaterThan(440);
    expect(y).toBeLessThan(520);
  });

  test('the angle goes over the longer side', () => {
    const basis = basisOf({ azimuth: 0, altitude: 0, roll: 0 });
    expect(project(basis, focal, SIZE, towards({ azimuth: 0, altitude: 30 }))!.y).toBeCloseTo(0, 3);
    const wide = { width: 1200, height: 800 };
    expect(project(basis, focalOf(60, wide), wide, towards({ azimuth: 30, altitude: 0 }))!.x).toBeCloseTo(1200, 3);
  });

  test('is nowhere when it is behind', () => {
    expect(project(basisOf({ azimuth: 0, altitude: 0, roll: 0 }), focal, SIZE, towards({ azimuth: 180, altitude: 10 }))).toBeNull();
  });
});

describe('a finger', () => {
  const focal = focalOf(60, SIZE);

  test('takes the sky along', () => {
    const aim = { azimuth: 10, altitude: 0, roll: 0 };
    const star = { azimuth: 12, altitude: 3 };
    const before = project(basisOf(aim), focal, SIZE, towards(star))!;
    const after = project(basisOf(drag(aim, 50, 30, focal)), focal, SIZE, towards(star))!;
    expect(after.x - before.x).toBeCloseTo(50, -0.5);
    expect(after.y - before.y).toBeCloseTo(30, -0.5);
  });

  test('goes round over the north, and stops overhead and a little below the horizon', () => {
    expect(drag({ azimuth: 1, altitude: 0, roll: 0 }, 200, 0, focal).azimuth).toBeGreaterThan(340);
    expect(drag({ azimuth: 1, altitude: 80, roll: 0 }, 0, 5000, focal).altitude).toBe(90);
    expect(drag({ azimuth: 1, altitude: 0, roll: 0 }, 0, -9000, focal).altitude).toBe(-30);
  });
});
