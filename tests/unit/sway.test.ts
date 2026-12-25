import { describe, expect, it } from 'vitest';
import { hullOf } from '../../src/ship3d/hull';
import { Sway } from '../../src/ship3d/sway';

const hull = hullOf({ length: 183, beam: 32 });
type Sea = (x: number, ahead: number, t: number) => number;

/** Lets the ship lie in a sea for some minutes, and tells how far it moved in the last of them. */
function lie(sway: Sway, sea: Sea, { minutes = 6, step = 1 / 30 } = {}): { heave: number; pitch: number; roll: number } {
  const most = { heave: 0, pitch: 0, roll: 0 };
  for (let t = 0; t < minutes * 60; t += step) {
    sway.feel(Float32Array.from(sway.points.map(([x, ahead]) => sea(x, ahead, t))));
    sway.step(step);
    if (t > (minutes - 2) * 60) for (const k of ['heave', 'pitch', 'roll'] as const) most[k] = Math.max(most[k], Math.abs(sway[k]));
  }
  return most;
}
/** A wave of a height, from ahead or from the side. */
const wave = (height: number, seconds: number, from: 'ahead' | 'side'): Sea => {
  const k = (4 * Math.PI ** 2) / (9.81 * seconds ** 2);
  return (x, ahead, t) => (height / 2) * Math.cos(k * (from === 'ahead' ? ahead : x) + (2 * Math.PI * t) / seconds);
};

describe('how the ship moves in the sea', () => {
  it('lies still on still water', () => {
    expect(lie(new Sway(hull, hull.draught.laden), () => 0)).toEqual({ heave: 0, pitch: 0, roll: 0 });
  });

  it('rises with a long swell and hardly at all with short waves', () => {
    const long = lie(new Sway(hull, hull.draught.laden), wave(3, 20, 'ahead'));
    expect(long.heave).toBeGreaterThan(1.1);
    expect(long.heave).toBeLessThan(2.2);
    const short = lie(new Sway(hull, hull.draught.laden), wave(3, 6, 'ahead'));
    expect(short.heave).toBeLessThan(0.25);
    expect((short.pitch * 180) / Math.PI).toBeLessThan(0.5);
  });

  it('lifts its bow when the water is higher there, and its starboard side likewise', () => {
    const ahead = new Sway(hull, hull.draught.laden), aside = new Sway(hull, hull.draught.laden);
    for (let i = 0; i < 3000; i++) {
      ahead.feel(Float32Array.from(ahead.points.map(([, y]) => y * 0.02)));
      ahead.step(0.03);
      aside.feel(Float32Array.from(aside.points.map(([x]) => x * 0.05)));
      aside.step(0.03);
    }
    expect(ahead.pitch).toBeCloseTo(0.02, 2);
    expect(ahead.roll).toBeCloseTo(0, 5);
    expect(aside.roll).toBeCloseTo(0.05, 2);
    expect(aside.pitch).toBeCloseTo(0, 5);
  });

  it('rolls most in a swell from the side that keeps its own time, but never over', () => {
    const at = (seconds: number, height = 3): number => (lie(new Sway(hull, hull.draught.laden), wave(height, seconds, 'side')).roll * 180) / Math.PI;
    const own = at(16);
    expect(own).toBeGreaterThan(4);
    expect(own).toBeGreaterThan(2 * at(9));
    expect(at(16, 14)).toBeLessThanOrEqual(25);
  });

  it('begins where the water holds it, without a jump', () => {
    const sway = new Sway(hull, hull.draught.laden);
    sway.feel(Float32Array.from(sway.points.map(([x, y]) => 1.5 + 0.01 * y + 0.02 * x)));
    sway.settle();
    const { heave, pitch, roll } = sway;
    expect([heave, pitch, roll].map((v) => Math.round(v * 1000) / 1000)).toEqual([1.5, 0.01, 0.02]);
    sway.step(1);
    expect(sway.heave).toBeCloseTo(heave, 6);
  });

  it('stays calm when the app was away for seconds between two pictures', () => {
    const sway = new Sway(hull, hull.draught.ballast);
    const { heave, pitch, roll } = lie(sway, wave(6, 11, 'side'), { step: 2.5 });
    expect(heave).toBeLessThan(5);
    expect(pitch).toBeLessThan(0.1);
    expect(roll).toBeLessThan(0.45);
  });
});
