import { describe, expect, test } from 'vitest';
import { sampleGrid, type Grid } from '../../src/weather/grid';

// Four columns 90 degrees apart, three rows 90 degrees apart.
const GRID: Grid = { width: 4, height: 3, lat0: -90, latStep: 90, lon0: -180, lonStep: 90 };
//             -180 -90   0   90
const FIELD = Float32Array.from([
  /* 90 S */ 0, 0, 0, 0,
  /* 0    */ 10, 20, 30, 40,
  /* 90 N */ 100, 100, 100, 100,
]);

describe('reading a value at a place', () => {
  test('is exact on a cell', () => {
    expect(sampleGrid(GRID, FIELD, -90, 0)).toBeCloseTo(20);
    expect(sampleGrid(GRID, FIELD, 90, 0)).toBeCloseTo(40);
  });

  test('is the mean halfway between cells', () => {
    expect(sampleGrid(GRID, FIELD, -45, 0)).toBeCloseTo(25);
    expect(sampleGrid(GRID, FIELD, 0, 45)).toBeCloseTo(65);
  });

  test('gives the same answer for the same place however the longitude is written', () => {
    const here = sampleGrid(GRID, FIELD, -170, 0);
    expect(sampleGrid(GRID, FIELD, 190, 0)).toBeCloseTo(here);
    expect(sampleGrid(GRID, FIELD, 550, 0)).toBeCloseTo(here);
    expect(sampleGrid(GRID, FIELD, -530, 0)).toBeCloseTo(here);
  });

  test('blends across 180 degrees, where the last column meets the first', () => {
    // Halfway from 90 E (40) to 180 (10).
    expect(sampleGrid(GRID, FIELD, 135, 0)).toBeCloseTo(25);
    expect(sampleGrid(GRID, FIELD, -225, 0)).toBeCloseTo(25);
  });

  test('works at both poles and does not read past them', () => {
    expect(sampleGrid(GRID, FIELD, 12, 90)).toBeCloseTo(100);
    expect(sampleGrid(GRID, FIELD, 12, -90)).toBeCloseTo(0);
    expect(sampleGrid(GRID, FIELD, 12, 91)).toBeCloseTo(100);
  });

  test('ignores an empty neighbour but is empty where the nearest cell is', () => {
    const field = FIELD.slice();
    field[1 * 4 + 1] = NaN; // 90 W on the equator
    expect(sampleGrid(GRID, field, -20, 0)).toBeCloseTo(30);
    expect(sampleGrid(GRID, field, -80, 0)).toBeNaN();
  });
});
