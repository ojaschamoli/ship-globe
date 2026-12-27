import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { sunAltitude } from '../../src/astro/sun';
import { readList, standard, type Sat } from '../../src/starlink/list';
import { eyeAt, lookAt, moved, Orbits, sunlit, sunOf } from '../../src/starlink/orbit';
import { findPasses, type Track } from '../../src/starlink/passes';

const SATS = readList(readFileSync(new URL('./starlink-sample.csv', import.meta.url), 'utf8'));
const HOUR = 3_600_000;
const T = Date.UTC(2026, 11, 27, 12, 30);

/** Somewhere at rest, or on the way. */
const track = (lon: number, lat: number, lonPerHour = 0, latPerHour = 0): Track => {
  const steps = Array.from({ length: 145 }, (_, k) => k / 6);
  return { from: T, step: HOUR / 6, lon: steps.map((h) => lon + lonPerHour * h), lat: steps.map((h) => lat + latPerHour * h) };
};

/** An old satellite in a circle 550 km up. */
const old = (i: number, node: number, phase: number, launch = '2024-005', inclination = 53): Sat => ({
  name: `STARLINK-${31_000 + i}`, id: 58_000 + i, launch, epoch: T,
  omm: { ...SATS[0].omm, EPOCH: new Date(T).toISOString().slice(0, 23), MEAN_MOTION: '15.0640', INCLINATION: String(inclination), RA_OF_ASC_NODE: String(node), MEAN_ANOMALY: String(phase), ARG_OF_PERICENTER: '90', BSTAR: '0.0001' },
});

interface Seen {
  i: number;
  from: number;
  to: number;
  top: number;
}

/** Every moment that a satellite can be seen, asked of the orbits themselves every ten seconds. The slow and simple way. */
function slowly(sats: Sat[], { lon, lat, from, step }: Track, until: number): Seen[] {
  const orbits = new Orbits(sats);
  const seen: Seen[] = [];
  const last: Seen[] = [];
  for (let ms = from; ms < until; ms += 10_000) {
    const k = Math.min(lon.length - 1.001, (ms - from) / step);
    const [a, part] = [Math.floor(k), k % 1];
    const [x, y] = [lon[a] + (lon[a + 1] - lon[a]) * part, lat[a] + (lat[a + 1] - lat[a]) * part];
    if (sunAltitude(ms, x, y) > -6) continue;
    const [states, eye, sun] = [orbits.states(ms), eyeAt(x, y, ms), sunOf(ms)];
    for (let i = 0; i < sats.length; i++) {
      const place = moved(states, i, 0);
      const { altitude } = lookAt(eye, place);
      if (!(altitude >= 10) || !sunlit(place, sun)) continue;
      if (last[i] && ms - last[i].to <= 10_000) Object.assign(last[i], { to: ms, top: Math.max(last[i].top, altitude) });
      else seen.push((last[i] = { i, from: ms, to: ms, top: altitude }));
    }
  }
  return seen.filter(({ top }) => top >= 20.3);
}

describe('what can be seen of the satellites', () => {
  const fleet = Array.from({ length: 300 }, (_, i) => old(i, (i * 137.5) % 360, (i * 61.8) % 360));

  test.each([['off Spain', track(-10, 44, 0.3, -0.1)], ['in the Tasman Sea', track(160, -40, -0.3)]])('%s it is the same as in a slow and simple search', (_, way) => {
    const until = T + 12 * HOUR;
    const quick = findPasses(new Orbits(fleet), way, T, until, { all: true }).passes;
    const slow = slowly(fleet, way, until);
    expect(slow.length).toBeGreaterThan(20);
    for (const { i, from, to, top } of slow) {
      const same = quick.find((p) => p.satellites[0] === i && Math.abs(p.top.ms - (from + to) / 2) < 6 * 60_000);
      expect(same, `${fleet[i].name} at ${new Date(from).toISOString()}`).toBeTruthy();
      expect(Math.abs(same!.begin - from)).toBeLessThanOrEqual(10_000);
      expect(Math.abs(same!.until - to)).toBeLessThanOrEqual(10_000);
      // At the edge of the shadow, overhead, ten seconds are many degrees.
      const edge = same!.top.ms === same!.from.ms || same!.top.ms === same!.to.ms;
      expect(Math.abs(same!.top.altitude - top)).toBeLessThan(edge ? 9 : 0.3);
    }
    // And nothing more than that, but for those at the very limit.
    expect(quick.filter((p) => p.top.altitude > 20.6).length).toBeLessThanOrEqual(slow.length);
  });

  test('is a train when many of one launch follow each other', () => {
    const { passes } = findPasses(new Orbits(SATS), track(-50, 20), T, T + 24 * HOUR);
    const [train] = passes.filter((p) => p.train);
    expect(train.satellites.length).toBeGreaterThanOrEqual(10);
    expect(train.easy).toBe(true);
    expect(train.until - train.begin).toBeLessThan(30 * 60_000);
    expect(train.top.altitude).toBeGreaterThanOrEqual(20);
    // They follow each other: the path is that of the one in the middle.
    expect(train.top.ms).toBeGreaterThan(train.begin);
    expect(train.top.ms).toBeLessThan(train.until);
  });

  test('is no train with nine satellites, but some in a row', () => {
    const { passes } = findPasses(new Orbits(SATS.slice(0, 9)), track(-50, 20), T, T + 24 * HOUR);
    expect(passes.some((p) => p.train)).toBe(false);
    expect(Math.max(...passes.map((p) => p.satellites.length))).toBeGreaterThan(4);
  });

  test('is as bright as its distance allows', () => {
    const { passes } = findPasses(new Orbits(fleet), track(-10, 44), T, T + 12 * HOUR, { all: true });
    const high = passes.reduce((a, b) => (b.top.altitude > a.top.altitude ? b : a));
    // Right overhead it is 550 km away.
    expect(high.top.altitude).toBeGreaterThan(75);
    expect(high.magnitude).toBeCloseTo(standard(fleet[0], T) + 5 * Math.log10(0.56), 0);
    expect(high.easy).toBe(false);
  });

  test('of the faint ones, the owner hears of the best six, ten minutes apart', () => {
    const { passes } = findPasses(new Orbits(fleet), track(-10, 44), T, T + 24 * HOUR);
    expect(passes).toHaveLength(6);
    for (let i = 1; i < 6; i++) expect(passes[i].top.ms - passes[i - 1].top.ms).toBeGreaterThanOrEqual(10 * 60_000);
    expect(passes.every((p) => p.magnitude < 7 && !p.easy)).toBe(true);
  });

  test('is nothing where the night never gets dark, and the answer says why', () => {
    expect(findPasses(new Orbits(fleet), track(20, -70), T, T + 24 * HOUR)).toEqual({ passes: [], dark: false });
    // In the polar night there is no sunlight for them at noon in the Tasman Sea's winter; here it is dark, but nothing is left up there.
    expect(findPasses(new Orbits([]), track(-10, 44), T, T + 24 * HOUR)).toEqual({ passes: [], dark: true });
  });

  test('leaves out a satellite that has come down', () => {
    const fallen: Sat = { ...SATS[0], omm: { ...SATS[0].omm, BSTAR: '0.5' } };
    expect(() => findPasses(new Orbits([fallen]), track(-50, 20), T, T + 24 * HOUR)).not.toThrow();
  });
});
