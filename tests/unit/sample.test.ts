import { describe, expect, it } from 'vitest';
import { samplePosition } from '../../src/ship/sample';
import { Voyage } from '../../src/ship/voyage';

const HOUR = 3_600_000;
const NOW = Date.now();
const DEPARTED = NOW - 40 * HOUR;
const voyage = new Voyage({ from: 'A', to: 'B', departed: new Date(DEPARTED).toISOString(), speedKn: 12, line: [[-94.8, 29.3], [-60, 30]] });

describe('the track of the sample ship', () => {
  it('begins at its berth, as the logbook needs it', async () => {
    const track = await samplePosition(voyage).track(0);
    expect(track[0].time).toBeLessThanOrEqual(DEPARTED - 5 * HOUR);
    expect(track.filter(({ time }) => time <= DEPARTED).every(({ lon, lat, speedKn, course }) => lon === -94.8 && lat === 29.3 && speedKn === 0 && course === null)).toBe(true);
    expect(track.at(-1)).toMatchObject({ speedKn: 12 });
    expect(track.at(-1)!.time).toBeGreaterThan(NOW - 6 * 60_000);
  });

  it('can be read in part', async () => {
    const [since, until] = [NOW - 3 * HOUR, NOW - 2 * HOUR];
    const track = await samplePosition(voyage).track(since, until);
    expect(track.length).toBeGreaterThan(10);
    expect(track.every(({ time }) => time >= since && time <= until)).toBe(true);
  });
});
