import { describe, expect, test } from 'vitest';
import { covers, goesRound, gridFor, isWide, nearestCell, sampleGrid, type Box, type Grid, VectorField, wantedBox } from '../../src/weather/grid';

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

describe('a window of the world', () => {
  // From 170 east across the date line to 200, which is 160 west. Ten degrees a cell, from the equator to 20 north.
  const WINDOW: Grid = { width: 4, height: 3, lat0: 0, latStep: 10, lon0: 170, lonStep: 10 };
  const LON = Float32Array.from([170, 180, 190, 200, 170, 180, 190, 200, 170, 180, 190, 200]);

  test('answers for places inside, however their longitude is written', () => {
    expect(sampleGrid(WINDOW, LON, -170, 10)).toBeCloseTo(190);
    expect(sampleGrid(WINDOW, LON, 190, 10)).toBeCloseTo(190);
    expect(sampleGrid(WINDOW, LON, -175, 5)).toBeCloseTo(185);
    expect(sampleGrid(WINDOW, LON, 180, 0)).toBeCloseTo(180);
    expect(sampleGrid(WINDOW, LON, -180, 0)).toBeCloseTo(180);
  });

  test('has no data outside, and does not go round', () => {
    for (const [lon, lat] of [[160, 10], [-150, 10], [0, 10], [190, -10], [190, 30]]) expect(sampleGrid(WINDOW, LON, lon, lat)).toBeNaN();
    expect(goesRound(WINDOW)).toBe(false);
    expect(goesRound(GRID)).toBe(true);
  });

  test('moves things inside and nothing outside', () => {
    const field = new VectorField(WINDOW, { a: { u: LON, v: LON }, b: { u: LON, v: LON }, mix: 0 });
    const out: [number, number] = [0, 0];
    expect(field.at(-175, 10, out)).toBe(true);
    expect(out[0]).toBeCloseTo(185);
    expect(field.at(-150, 10, out)).toBe(false);
    expect(field.at(160, 10, out)).toBe(false);
    expect(field.at(175, 25, out)).toBe(false);
  });
});

describe('the window that is loaded for a view', () => {
  const view = (west: number, south: number, east: number, north: number): Box => ({ west, south, east, north });

  test('is a good bit larger than the view and made of whole blocks of 8 degrees', () => {
    const box = wantedBox(view(50, 10, 70, 24));
    expect(box).toEqual(view(36, -2, 84, 30));
    for (const edge of [box.west + 180, box.east + 180, box.south + 90, box.north + 90]) expect(edge % 8).toBe(0);
  });

  test('stays while the view moves inside it, and is a new one when the view leaves it', () => {
    const had = wantedBox(view(50, 10, 70, 24));
    expect(wantedBox(view(60, 12, 80, 26), had)).toBe(had);
    const next = wantedBox(view(68, 12, 88, 26), had);
    expect(next).not.toBe(had);
    expect(next.east).toBeGreaterThanOrEqual(88);
  });

  test('crosses 180 degrees in one piece', () => {
    const box = wantedBox(view(170, 0, 195, 20));
    expect(box.west).toBeLessThan(170);
    expect(box.east).toBeGreaterThan(195);
    // The same place written the other way round is still inside.
    expect(wantedBox(view(-178, 2, -166, 18), box)).toBe(box);
    expect(wantedBox(view(-190, 0, -165, 20))).toEqual(box);
  });

  test('has at least a few degrees to spare in the closest view', () => {
    const box = wantedBox(view(59.9, 13.9, 60.1, 14.1));
    expect(box.west).toBeLessThanOrEqual(57);
    expect(box.east).toBeGreaterThanOrEqual(63);
  });

  test('is the whole way round for a wide view, with coarser cells', () => {
    const wide = wantedBox(view(-60, -30, 60, 60));
    expect([wide.west, wide.east]).toEqual([-180, 180]);
    expect(isWide(wide)).toBe(true);
    expect(gridFor(wide, 0.25).lonStep).toBe(0.5);
  });

  test('ends at a pole that is near but not in sight, and does not go round the planet for it', () => {
    const north = wantedBox(view(-10, 20, 20, 78));
    expect(isWide(north)).toBe(false);
    expect(north.north).toBe(90);
    expect(wantedBox(view(-10, -80, 20, -20)).south).toBe(-90);
    // With the pole itself in sight a view goes all the way round.
    expect(isWide(wantedBox(view(-170, 60, 190, 90)))).toBe(true);
  });

  test('gets fine again after zooming in from the planet', () => {
    const wide = wantedBox(view(-180, -85, 180, 85));
    const close = wantedBox(view(50, 10, 70, 24), wide);
    expect(isWide(close)).toBe(false);
    expect(gridFor(close, 0.25)).toEqual({ width: 192, height: 128, lat0: -2, latStep: 0.25, lon0: 36, lonStep: 0.25 });
  });

  test('has the row of the pole when it reaches the pole', () => {
    expect(gridFor(view(-180, 38, 180, 90), 0.25)).toMatchObject({ width: 720, height: 105, lat0: 38, latStep: 0.5 });
  });

  test('is never finer than the forecast itself', () => {
    expect(gridFor(view(36, -2, 84, 30), 2)).toMatchObject({ width: 24, height: 16, lonStep: 2 });
  });

  test('cells that do not fit evenly still make whole rows and columns', () => {
    expect(gridFor({ west: 63, south: 16, east: 68, north: 21 }, 2)).toMatchObject({ width: 3, height: 3 });
  });
});

describe('a place in a window', () => {
  const box = { west: 172, south: -10, east: 188, north: 6 };
  const grid = gridFor(box, 0.25);

  test('a layer that looks further around gets a wider margin', () => {
    const view = { west: 10, south: 10, east: 14, north: 13 };
    const [near, far] = [wantedBox(view), wantedBox(view, undefined, 8)];
    expect(near.west).toBeLessThanOrEqual(7);
    expect([far.west, far.south]).toEqual([expect.toSatisfy((v: number) => v <= 2), expect.toSatisfy((v: number) => v <= 2)]);
    expect([far.east, far.north]).toEqual([expect.toSatisfy((v: number) => v >= 22), expect.toSatisfy((v: number) => v >= 21)]);
  });

  test('is found on both sides of 180 degrees, and nowhere else', () => {
    expect(nearestCell(grid, 172, -10)).toBe(0);
    expect(nearestCell(grid, -179.9, -10)).toBe(32);
    expect(nearestCell(grid, 180.1, -9.8)).toBe(grid.width + 32);
    for (const [lon, lat] of [[171, 0], [-171, 0], [180, 7], [180, -11]]) expect(nearestCell(grid, lon, lat)).toBe(-1);
  });

  test('lies well inside, with cells to blend with on every side', () => {
    expect(covers(box, 173, 0)).toBe(true);
    expect(covers(box, -173.5, 0)).toBe(true);
    expect(covers(box, 187.9, 0)).toBe(false);
    expect(covers(box, 180, 5.9)).toBe(false);
    expect(covers({ west: -180, south: -90, east: 180, north: 90 }, 179.99, 89.9)).toBe(true);
  });
});
