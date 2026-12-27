import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, test } from 'vitest';
import { launchDay } from '../../src/starlink/launches';
import { readList, standard } from '../../src/starlink/list';
import { listAge, Supply } from '../../src/starlink/supply';
import { MemoryVault } from '../../src/weather/vault';

/** 24 satellites of one launch, as CelesTrak gave them on 27 December 2026. */
const SAMPLE = readFileSync(new URL('./starlink-sample.csv', import.meta.url), 'utf8');
const [HEAD, ...ROWS] = SAMPLE.trim().split('\n');
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOW = Date.UTC(2026, 11, 27, 18);

describe('the satellite list', () => {
  test('is read by the names of its columns', () => {
    const sats = readList(SAMPLE);
    expect(sats).toHaveLength(24);
    expect(sats[0]).toMatchObject({ name: 'STARLINK-40106', id: 101753, launch: '2026-292' });
    expect(sats[0].omm.MEAN_MOTION).toBe('15.93083473');
    expect(new Date(sats[0].epoch).toISOString()).toBe('2026-12-27T12:00:02.000Z');
  });

  test('may have more columns, in another order, and other line ends', () => {
    const turned = [HEAD, ...ROWS].map((line, i) => [i ? 'U' : 'CLASSIFICATION_TYPE', ...line.split(',').reverse()].join(',')).join('\r\n');
    expect(readList(turned).map((s) => s.name)).toEqual(readList(SAMPLE).map((s) => s.name));
  });

  test('is refused when it is something else, or was cut off early', () => {
    expect(() => readList('<!DOCTYPE html><title>Log in to the WiFi</title>')).toThrow();
    expect(() => readList(`${HEAD}\n`)).toThrow();
    // One bad line does not spoil the rest.
    expect(readList([HEAD, ...ROWS.slice(0, 5), ROWS[5].slice(0, 40)].join('\n'))).toHaveLength(5);
  });
});

describe('the day of a launch', () => {
  test('is known until the end of 2026', () => {
    expect(launchDay('2026-292')).toEqual({ ms: Date.UTC(2026, 11, 21), about: false });
    expect(launchDay('2019-074')).toEqual({ ms: Date.UTC(2019, 10, 11), about: false });
  });

  test('is estimated for later ones, and never after the satellite was seen', () => {
    const later = launchDay('2027-010');
    expect(later.about).toBe(true);
    expect(Math.abs(later.ms - Date.UTC(2027, 0, 13))).toBeLessThanOrEqual(DAY);
    expect(launchDay('2026-299').ms).toBe(Date.UTC(2026, 11, 28));
    expect(launchDay('2026-299', Date.UTC(2026, 11, 27, 5)).ms).toBe(Date.UTC(2026, 11, 27));
  });
});

describe('how bright a satellite is from 1,000 km', () => {
  const [fresh] = readList(SAMPLE);
  const other = (name: string, launch: string, motion = '15.05') => ({ ...fresh, name, launch, omm: { ...fresh.omm, MEAN_MOTION: motion } });

  test('is more while it is on its way up, before it hides from the astronomers', () => {
    expect(standard(fresh, NOW)).toBeCloseTo(5.17);
    // At its working height, or after two months.
    expect(standard(other('STARLINK-40106', '2026-292', '15.72'), NOW)).toBeCloseTo(6.65);
    expect(standard(fresh, NOW + 70 * DAY)).toBeCloseTo(6.65);
  });

  test('goes by the model', () => {
    expect(standard(other('STARLINK-1030', '2019-074'), NOW)).toBeCloseTo(5.89);
    expect(standard(other('STARLINK-2104', '2021-009'), NOW)).toBeCloseTo(7.21);
    expect(standard(other('STARLINK-4702', '2022-101'), NOW)).toBeCloseTo(6.34);
    expect(standard(other('STARLINK-11090 [DTC]', '2024-107', '15.7'), NOW)).toBeCloseTo(6.74);
    expect(standard(other('STARLINK-34001', '2025-115'), NOW)).toBeCloseTo(7.22);
    // A name nobody has seen yet.
    expect(standard(other('2026-297A', '2026-250'), NOW)).toBeCloseTo(7.22);
  });
});

describe('getting a new list', () => {
  let vault: MemoryVault;
  let now: number;
  let wifi: boolean;
  let answer: { status: number; text: string } | Error;
  let asked: string[];
  const supply = () =>
    new Supply(vault, async (url) => {
      asked.push(url);
      if (answer instanceof Error) throw answer;
      return answer;
    }, async () => wifi, () => now);

  beforeEach(() => {
    [vault, now, wifi, answer, asked] = [new MemoryVault(), NOW, true, { status: 200, text: SAMPLE }, []];
  });

  test('happens once a day, and the list outlives the app', async () => {
    const first = supply();
    expect(await first.look()).toBe(true);
    expect(first.list).toEqual({ at: NOW, text: SAMPLE });
    expect(asked).toEqual(['https://celestrak.org/NORAD/elements/gp.php?GROUP=starlink&FORMAT=csv']);

    now += 19 * HOUR;
    const second = supply();
    await second.read();
    expect(second.list?.at).toBe(NOW);
    expect(await second.look()).toBe(false);
    now += 2 * HOUR;
    expect(await second.look()).toBe(true);
    expect(asked).toHaveLength(2);
  });

  test('waits for the WiFi', async () => {
    wifi = false;
    const s = supply();
    expect(await s.look()).toBe(false);
    expect(asked).toEqual([]);
    expect(s.trouble).toBe('no wifi');
  });

  test('asks the server for nothing for twelve hours after it has refused, also after a new start', async () => {
    answer = { status: 403, text: 'GP data has not updated since your last successful download' };
    const s = supply();
    expect(await s.look()).toBe(false);
    expect(s.trouble).toBe('refused');
    now += 11 * HOUR;
    const again = supply();
    expect(await again.look()).toBe(false);
    expect(again.trouble).toBe('refused');
    expect(asked).toHaveLength(1);
    now += 2 * HOUR;
    answer = { status: 200, text: SAMPLE };
    expect(await again.look()).toBe(true);
    expect(again.trouble).toBeNull();
  });

  test('asks at once when the owner wants it, but never a server that has refused', async () => {
    answer = new Error('no connection');
    const s = supply();
    await s.look();
    expect(await s.look()).toBe(false);
    expect(asked).toHaveLength(1);
    answer = { status: 403, text: '' };
    expect(await s.look(true)).toBe(false);
    expect([asked.length, s.trouble]).toEqual([2, 'refused']);
    answer = { status: 200, text: SAMPLE };
    expect(await s.look(true)).toBe(false);
    expect(asked).toHaveLength(2);
  });

  test('tries again after half an hour when the connection broke, and keeps the old list meanwhile', async () => {
    const s = supply();
    await s.look();
    now += 30 * HOUR;
    answer = new Error('no connection');
    expect(await s.look()).toBe(false);
    expect(s.trouble).toBe('unreachable');
    expect(s.list?.at).toBe(NOW);
    now += 0.4 * HOUR;
    await s.look();
    expect(asked).toHaveLength(2);
    now += 0.2 * HOUR;
    await s.look();
    expect(asked).toHaveLength(3);
  });

  test('does not take a page about the WiFi for a list, nor half a list', async () => {
    const s = supply();
    await s.look();
    now += 30 * HOUR;
    answer = { status: 200, text: '<html>Please log in</html>' };
    expect(await s.look()).toBe(false);
    now += 13 * HOUR;
    answer = { status: 200, text: [HEAD, ...ROWS.slice(0, 8)].join('\n') };
    expect(await s.look()).toBe(false);
    expect(s.list?.at).toBe(NOW);
  });

  test('two that ask at the same time get one answer', async () => {
    const s = supply();
    await Promise.all([s.look(), s.look()]);
    expect(asked).toHaveLength(1);
  });

  test('its age is told, and after five days the times are only about right', () => {
    expect(listAge(NOW, NOW + 3 * HOUR)).toEqual({ text: 'Satellite list from today', approximate: false });
    expect(listAge(NOW, NOW + DAY)).toEqual({ text: 'Satellite list from yesterday', approximate: false });
    expect(listAge(NOW, NOW + 4 * DAY)).toEqual({ text: 'Satellite list from 27 Dec', approximate: false });
    expect(listAge(NOW, NOW + 5.1 * DAY)).toEqual({ text: 'Satellite list from 27 Dec, 5 days old', approximate: true });
  });
});
