import { describe, expect, test } from 'vitest';
import { aimOf, basisOf } from '../../src/sky/look';
import { fits, Motion, sensed, turnedBy, turnFor } from '../../src/sky/motion';

const aim = (alpha: number, beta: number, gamma: number, screen = 0) => aimOf(sensed(alpha, beta, gamma, screen));

describe('how the device is held', () => {
  // The browser: alpha turns against the clock from north, beta tilts the top up, gamma tilts the right side down.
  test('upright, its back looks level to the north', () => {
    const { azimuth, altitude, roll } = aim(0, 90, 0);
    expect(altitude).toBeCloseTo(0, 4);
    expect(Math.min(azimuth, 360 - azimuth)).toBeLessThan(0.001);
    expect(roll).toBeCloseTo(0, 4);
  });

  test('flat on a table, its back looks straight down, and held overhead straight up', () => {
    expect(aim(0, 0, 0).altitude).toBeCloseTo(-90, 3);
    expect(aim(0, 180, 0).altitude).toBeCloseTo(90, 3);
  });

  test('tilted back by 40°, it looks 40° up', () => {
    expect(aim(0, 130, 0).altitude).toBeCloseTo(40, 4);
  });

  test('turned to the right, it looks further east', () => {
    expect(aim(270, 90, 0).azimuth).toBeCloseTo(90, 4);
  });

  test('sideways, up is still up on the screen', () => {
    // The top of the phone points to the left, as when one watches a film: the page then turns by 90°.
    const held = aim(0, 0, -90, 90);
    expect(held.roll).toBeCloseTo(0, 3);
    expect(held.altitude).toBeCloseTo(0, 3);
    const other = aim(0, 0, 90, 270);
    expect(other.roll).toBeCloseTo(0, 3);
    expect(other.altitude).toBeCloseTo(0, 3);
  });
});

describe('Align', () => {
  test('turns what the sensors say until the target is right', () => {
    const seen = basisOf({ azimuth: 250, altitude: 40, roll: 12 });
    const by = turnFor(20, aimOf(seen).azimuth);
    const { azimuth, altitude, roll } = aimOf(turnedBy(seen, by));
    expect(azimuth).toBeCloseTo(20, 4);
    expect(altitude).toBeCloseTo(40, 4);
    expect(roll).toBeCloseTo(12, 4);
    expect(turnFor(20, 250)).toBe(130);
    expect(turnFor(350, 10)).toBe(-20);
  });

  test('takes only a target that stands as high as the device points', () => {
    expect(fits(45, 41)).toBe(true);
    expect(fits(45, 12)).toBe(false);
  });
});

describe('the motion of the device', () => {
  const tell = (motion: Motion, alpha: number, at: number, absolute = false) => motion.tell({ alpha, beta: 90, gamma: 0, absolute }, 0, at);

  test('nobody knows it before the first news, nor without sensors', () => {
    const motion = new Motion();
    expect(motion.at(0)).toBeNull();
    motion.tell({ alpha: null, beta: null, gamma: null, absolute: false }, 0, 0);
    expect(motion.at(10)).toBeNull();
  });

  test('is followed closely, but without the trembling of a hand', () => {
    const motion = new Motion();
    tell(motion, 0, 0);
    motion.at(0);
    // A small tremble hardly moves the picture.
    tell(motion, 0.2, 16);
    const small = aimOf(motion.at(16)!).azimuth;
    expect(Math.min(small, 360 - small)).toBeLessThan(0.06);
    // After a real turn the picture is there at once, and settles softly.
    for (let at = 32; at <= 200; at += 16) {
      tell(motion, 340, at);
      motion.at(at);
    }
    expect(Math.abs(aimOf(motion.at(200)!).azimuth - 20)).toBeLessThan(1);
  });

  test('a compass does not count: then only the tilt is known', () => {
    const motion = new Motion();
    tell(motion, 30, 0, true);
    expect(motion.whole).toBe(false);
    expect(aimOf(motion.at(0)!).altitude).toBeCloseTo(0, 3);
    tell(motion, 30, 10, false);
    expect(motion.whole).toBe(true);
  });

  test('is unknown again when the sensors fall silent', () => {
    const motion = new Motion();
    tell(motion, 30, 0);
    expect(motion.at(900)).not.toBeNull();
    expect(motion.at(4000)).toBeNull();
  });
});
