import { describe, expect, it } from 'vitest';
import { hullOf } from '../../src/ship3d/hull';

describe.each([[183, 32], [100, 16], [333, 60]])('a hull of %i x %i m', (length, beam) => {
  const hull = hullOf({ length, beam });
  const heights = Array.from({ length: 60 }, (_, i) => (i / 59) * hull.top);
  const shares = Array.from({ length: 2001 }, (_, i) => i / 2000);

  it('is exactly that long and that wide', () => {
    const ends = heights.map(hull.ends);
    expect(Math.min(...ends.map(([stern]) => stern))).toBe(0);
    expect(Math.max(...ends.map(([, bow]) => bow))).toBe(1);
    const widest = Math.max(...heights.flatMap((h) => shares.map((s) => hull.half(s, h))));
    expect(widest * 2).toBeCloseTo(beam, 6);
  });

  it('is closed at the bow at every height, and has no water inside', () => {
    for (const h of heights) {
      const [stern, bow] = hull.ends(h);
      expect(hull.half(bow, h)).toBeLessThan(0.02);
      expect(hull.half(bow + 0.001, h)).toBe(0);
      expect(hull.half(stern - 0.001, h)).toBe(0);
      expect(hull.half((stern + bow) / 2, h)).toBeGreaterThan(0.4 * beam);
    }
  });

  it('changes its width without steps, so that light runs over it smoothly', () => {
    for (const h of heights) {
      const [stern, bow] = hull.ends(h);
      const at = (i: number) => hull.half(stern + ((bow - stern) * i) / 400, h);
      // The round ends may turn quickly, the sides must not.
      for (let i = 40; i < 340; i++) expect(Math.abs(at(i + 1) - at(i))).toBeLessThan(0.03 * beam);
    }
  });

  it('lies deeper with cargo than without, and never up to the deck', () => {
    const { laden, ballast } = hull.draught;
    expect(laden).toBeGreaterThan(1.4 * ballast);
    expect(laden).toBeLessThan(0.78 * hull.depth);
    expect(ballast).toBeGreaterThan(0.3 * hull.depth);
    expect(hull.top).toBeGreaterThan(hull.depth);
  });
});

it('gives ships of every size the depth that such ships have', () => {
  const depth = (length: number, beam: number): number => hullOf({ length, beam }).depth;
  expect(depth(183, 32.2)).toBeCloseTo(19, 0);
  expect(depth(100, 16)).toBeCloseTo(8.8, 0);
  expect(depth(250, 44)).toBeCloseTo(21.2, 0);
  expect(depth(333, 60)).toBeCloseTo(30, 0);
});
