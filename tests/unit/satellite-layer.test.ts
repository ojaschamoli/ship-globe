import { describe, expect, test } from 'vitest';
import { hides, satelliteAt } from '../../src/map/satellite-layer';

/** Looks at the Earth from five radii above 0 N 0 E, on a screen of 400 by 400. In the axes of the planet x is east, y north and z towards the eye. */
const EYE = 5;
const LONG = 4;
const matrix = [LONG, 0, 0, 0, 0, LONG, 0, 0, 0, 0, -1, -1, 0, 0, EYE, EYE];
/** At rest among the stars, so that they stay where they are. */
const states = (...places: number[][]) => Float32Array.from(places.flatMap((p) => [...p, 0, 0, 0]));
const screen = { matrix, width: 400, height: 400, turn: 0, after: 0 };
/** Where a place lands on the screen. */
const on = ([x, y, z]: number[]): [number, number] => [200 + ((x * LONG) / (EYE - z)) * 200, 200 - ((y * LONG) / (EYE - z)) * 200];

describe('a tap on the planet', () => {
  const places = [[0, 0, 1.08], [0.3, 0.2, 1], [0.34, 0.2, 1], [0.2, -0.1, -1.05]];

  test('finds the satellite closest to the finger', () => {
    const [x, y] = on(places[1]);
    expect(satelliteAt(states(...places), screen, x - 4, y + 3)).toBe(1);
    expect(satelliteAt(states(...places), screen, ...on(places[2]))).toBe(2);
    expect(satelliteAt(states(...places), screen, ...on(places[0]))).toBe(0);
  });

  test('finds none where there is none, behind the Earth, or that has come down', () => {
    expect(satelliteAt(states(...places), screen, 60, 60)).toBeNull();
    expect(satelliteAt(states(places[3]), screen, ...on(places[3]))).toBeNull();
    expect(satelliteAt(states([NaN, NaN, NaN]), screen, 200, 200)).toBeNull();
  });

  test('knows that the Earth turns under the stars', () => {
    // A quarter turn brings what is at x to the eye.
    expect(satelliteAt(states([1.08, 0, 0]), { ...screen, turn: Math.PI / 2 }, 200, 200)).toBe(0);
    expect(satelliteAt(states([1.08, 0, 0]), screen, 200, 200)).toBeNull();
  });
});

test('the Earth hides what is behind it, but not what looks over its edge', () => {
  const eye: [number, number, number] = [0, 0, 5];
  expect(hides(eye, [0, 0, 1.1])).toBe(false);
  expect(hides(eye, [0, 0, -1.1])).toBe(true);
  expect(hides(eye, [1.1, 0, 0])).toBe(false);
  expect(hides(eye, [1.02, 0, -0.4])).toBe(true);
});
