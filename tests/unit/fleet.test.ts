import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { Fleet } from '../../src/starlink/fleet';
import { answer, type FleetJob } from '../../src/starlink/fleet-work';
import { STATE } from '../../src/starlink/orbit';

const SAMPLE = readFileSync(new URL('./starlink-sample.csv', import.meta.url), 'utf8');
const T = Date.UTC(2026, 11, 27, 12, 30);
const HOUR = 3_600_000;

/** A worker that does its work at once. */
function atOnce(): Worker {
  const work = answer();
  let hear: (event: { data: unknown }) => void;
  return {
    addEventListener: (kind: string, listener: typeof hear) => void (kind === 'message' && (hear = listener)),
    postMessage: (job: FleetJob) => queueMicrotask(() => hear({ data: work(job) })),
  } as unknown as Worker;
}
const still = (lon: number, lat: number) => ({ from: T, step: 24 * HOUR, lon: [lon, lon], lat: [lat, lat] });

describe('the satellites in the background', () => {
  test('tells who they are, where they are and which way one goes', async () => {
    const fleet = new Fleet(atOnce);
    expect(await fleet.load(SAMPLE)).toBe(24);
    expect(fleet.sats![3]).toMatchObject({ name: 'STARLINK-40116', launch: '2026-292' });
    const states = await fleet.states(T);
    expect(states).toHaveLength(24 * STATE);
    expect(await fleet.around(3, T)).toHaveLength(181 * 3);
  });

  test('finds what can be seen, and the next chance when there is nothing for a day', async () => {
    const fleet = new Fleet(atOnce);
    await fleet.load(SAMPLE);
    const found = await fleet.passes(still(-50, 20), T);
    expect(found.passes.some((p) => p.train)).toBe(true);
    expect(found.next).toBeNull();
    // Six days after the launch they are far apart. In high summer the sky stays bright.
    const bright = await fleet.passes(still(20, -70), T);
    expect(bright).toEqual({ passes: [], dark: false, next: null });
  });

  test('an error reaches whoever asked', async () => {
    const fleet = new Fleet(atOnce);
    await expect(fleet.load('nonsense')).rejects.toThrow();
  });
});
