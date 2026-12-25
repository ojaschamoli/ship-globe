import { describe, expect, test } from 'vitest';
import { VIEWS, viewAfter, viewBefore } from '../../src/map/journey';

describe('going out with the Back button', () => {
  test('goes one view out at a time and ends on the whole planet', () => {
    const seen: number[] = [];
    for (let size: number | null = VIEWS[VIEWS.length - 1]; size !== null; size = viewBefore(size)) seen.push(size);
    expect(seen).toEqual([...VIEWS].reverse());
    expect(seen.at(-1)).toBe(0);
  });

  test('from between two views it goes to the one further out', () => {
    expect(viewBefore(5)).toBe(4.3);
    expect(viewBefore(1.4)).toBe(0);
  });

  test('a view that is almost reached counts as reached', () => {
    expect(viewBefore(4.4)).toBe(2.5);
    expect(viewBefore(0.2)).toBeNull();
  });

  test('never goes out further than the planet', () => {
    expect(viewBefore(0)).toBeNull();
    expect(viewBefore(-0.6)).toBeNull();
  });
});

describe('going closer by tapping the ship', () => {
  test('goes one view closer each time, and after the closest one to Ship view', () => {
    expect(viewAfter(0)).toBe(2.5);
    expect(viewAfter(2.4)).toBe(4.3);
    expect(viewAfter(4.3)).toBe(6.2);
    expect(viewAfter(6.2)).toBeNull();
    expect(viewAfter(7.5)).toBeNull();
  });
});
