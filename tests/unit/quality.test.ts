import { describe, expect, test } from 'vitest';
import { LEVELS, photoSize, Quality, startRatio, summary } from '../../src/quality';

/** Runs for some seconds at a steady rate and gives the level it ends on. */
function run(q: Quality, seconds: number, fps: number): number {
  for (let t = 0; t < seconds; t += 1 / fps) q.tick(1 / fps);
  return q.level;
}

describe('picture quality', () => {
  test('goes down one level after a second and a half of stutter', () => {
    const q = new Quality();
    expect(run(q, 1.2, 25)).toBe(0);
    expect(run(q, 0.8, 25)).toBe(1);
  });

  test('one slow moment changes nothing', () => {
    const q = new Quality();
    run(q, 1, 60);
    q.tick(0.4);
    expect(run(q, 1, 60)).toBe(0);
  });

  test('stays between 32 and 55 pictures a second', () => {
    const q = new Quality(2);
    expect(run(q, 60, 40)).toBe(2);
  });

  test('comes back up after ten good seconds', () => {
    const q = new Quality(2);
    expect(run(q, 8, 60)).toBe(2);
    expect(run(q, 4, 60)).toBe(1);
  });

  test('does not try a level again that was too slow', () => {
    const q = new Quality();
    run(q, 2.2, 25);
    expect(q.level).toBe(1);
    expect(run(q, 60, 60)).toBe(1);
  });

  test('never leaves the list', () => {
    const q = new Quality();
    expect(run(q, 60, 10)).toBe(LEVELS.length - 1);
    expect(run(new Quality(), 60, 90)).toBe(0);
  });

  test('a locked screen is not a slow picture', () => {
    const q = new Quality();
    for (let i = 0; i < 5; i++) q.tick(30);
    expect(q.level).toBe(0);
  });

  test('starts sharp on a phone and a little softer on a large tablet', () => {
    expect(startRatio(360, 800, 3)).toBe(2);
    expect(startRatio(800, 1280, 1.8)).toBeCloseTo(1.47, 1);
    expect(startRatio(800, 1280, 1)).toBe(1);
  });

  test('sums up a test run in numbers the owner can send', () => {
    const times = [...Array(97).fill(1 / 60), 0.05, 0.05, 0.05];
    const s = summary(times);
    expect(s.average).toBe(Math.round(100 / times.reduce((a, b) => a + b)));
    expect(s.slowest).toBe(20);
  });
});

test('a sharper screen gets photos with more detail', () => {
  expect(photoSize(1)).toBe(1024);
  expect(photoSize(1.6)).toBe(640);
  expect(photoSize(2)).toBe(512);
});
