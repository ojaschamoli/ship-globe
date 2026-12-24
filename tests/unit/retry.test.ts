import { describe, expect, test } from 'vitest';
import { Downloads, keepTrying } from '../../src/data/retry';

describe('a download over a shaky connection', () => {
  test('is tried until it works, with growing pauses, and says how it goes', async () => {
    const pauses: number[] = [];
    const said: boolean[] = [];
    let tries = 0;
    const make = async () => {
      if (++tries < 7) throw new Error('offline');
      return 'here';
    };
    const got = await keepTrying(make, { tell: (failing) => said.push(failing), pause: async (ms) => void pauses.push(ms) });
    expect(got).toBe('here');
    expect(pauses).toEqual([800, 1600, 3200, 6400, 8000, 8000]);
    expect(said).toEqual([true, true, true, true, true, true, false]);
  });

  test('does not wait when it works at once', async () => {
    const pauses: number[] = [];
    expect(await keepTrying(async () => 5, { pause: async (ms) => void pauses.push(ms) })).toBe(5);
    expect(pauses).toEqual([]);
  });

  test('is given up when nobody wants it any more', async () => {
    const wanted = new AbortController();
    let tries = 0;
    const make = async () => {
      if (++tries === 2) wanted.abort();
      throw new Error('offline');
    };
    const said: boolean[] = [];
    await expect(keepTrying(make, { tell: (failing) => said.push(failing), signal: wanted.signal, pause: async () => {} })).rejects.toThrow(/abort/i);
    expect(tries).toBe(2);
    // Nobody waits for it, so it does not count as failing any more.
    expect(said.at(-1)).toBe(false);
  });
});

test('"No connection" stays until every download that failed is through', () => {
  const said: boolean[] = [];
  const downloads = new Downloads((failing) => said.push(failing));
  const [photo, names, stars] = [downloads.one(), downloads.one(), downloads.one()];
  photo(true);
  names(true);
  stars(false);
  expect(said.at(-1)).toBe(true);
  photo(false);
  expect(said.at(-1)).toBe(true);
  names(true);
  names(false);
  expect(said.at(-1)).toBe(false);
});
