import { describe, expect, test } from 'vitest';
import type { Facts } from '../../src/native/device';
import type { Status } from '../../src/native/position';
import { checkDevice, report, type Findings } from '../../src/ui/phone-check';

const facts: Facts = { model: 'samsung SM-X510', android: '16', memoryGb: 5.8, webView: '143.0.7499.34', gps: true, gyroscope: true, rotation: true, camera: true, lens: 67.4, unrestricted: true };
const status: Status = {
  mode: 'aboard', since: 0, me: null, open: null, doubt: null, heading: 284, saved: null, recording: true, clockOffset: 0, gps: 'ok', satellites: { seen: 24, used: 15, firstFixMs: 34_200 },
  ship: { time: Date.now(), lat: 18.7017, lon: 65.1733, accuracy: 5, speedKn: 12.6, course: 284, source: 'gps' },
};
const NOW = Date.parse('2026-12-24T19:06:00Z');
const all: Findings = { savedUntil: NOW + 167 * 3_600_000, closed: { at: NOW, trouble: null, bytes: 24_100_000, seconds: 94 }, facts, status, cabin: { tries: 288, found: 281, longestGapMin: 15 }, turning: 35.4, smoothness: '58 pictures a second on average, 41 in the slowest moments\nQuality 4 of 4', screen: '1536 by 960', started: 3240, version: '0.1.0 (17)' };
const row = (label: string, change: Partial<Findings> = {}) => checkDevice({ ...all, ...change }).find((r) => r.label === label)!;

describe('the device check', () => {
  test('says what works', () => {
    expect(checkDevice(all).some((r) => r.bad)).toBe(false);
    expect(row('GPS').text).toBe('Works, with 15 of 24 satellites');
    expect(row('First position').text).toBe('After 34 s');
    expect(row('GPS while recording').text).toBe('281 of 288 tries, longest gap 15 min');
    expect(row('Gyroscope').text).toBe('Works, turning 35° a second');
    expect(row('Camera').text).toBe('Found, 67° wide');
    expect(row('Camera', { facts: { ...facts, lens: null } }).text).toBe('Found, but not how wide it sees');
    expect(row('Saved forecast').text).toBe('Until Thu 31 Dec, 18:10 UTC');
    expect(row('Saving while closed').text).toBe('Worked Thu 24 Dec, 19:06 UTC. 24 MB in 94 s');
    expect(row('Start').text).toBe('The planet was there after 3.2 s');
    expect(row('Device').text).toBe('samsung SM-X510, Android 16, 5.8 GB of memory');
  });

  test('says what is wrong, and what it means', () => {
    expect(row('GPS', { status: { ...status, gps: 'missing' } })).toMatchObject({ text: 'This device has none', bad: true });
    expect(row('GPS', { status: { ...status, gps: 'denied' } })).toMatchObject({ text: 'This app may not use it yet', bad: true });
    expect(row('GPS', { status: { ...status, gps: 'off' } })).toMatchObject({ text: 'Switched off in Android', bad: true });
    expect(row('GPS', { status: { ...status, gps: 'searching', satellites: { seen: 14, used: 3, firstFixMs: null } } })).toEqual({ label: 'GPS', text: 'Searching, with 3 of 14 satellites' });
    expect(row('Gyroscope', { facts: { ...facts, gyroscope: false } })).toMatchObject({ text: 'This device has none. The Sky page needs it.', bad: true });
    expect(row('Recorder', { facts: { ...facts, unrestricted: false } })).toMatchObject({ text: 'Android may stop it to save the battery', bad: true });
    const failed = (trouble: string) => row('Saving while closed', { closed: { at: NOW, trouble, bytes: 0, seconds: 540 } });
    expect(failed('cut off')).toMatchObject({ text: 'Failed Thu 24 Dec, 19:06 UTC: the connection was lost', bad: true });
    expect(failed('too slow')).toMatchObject({ text: 'Failed Thu 24 Dec, 19:06 UTC: it was not done after 9 minutes', bad: true });
    // An error nobody has thought of is worth more in its own words.
    expect(failed('TypeError: x is not a function')).toMatchObject({ text: 'Failed Thu 24 Dec, 19:06 UTC: TypeError: x is not a function', bad: true });
  });

  test('says what it cannot know yet', () => {
    expect(row('First position', { status: { ...status, satellites: { seen: 0, used: 0, firstFixMs: null } } }).text).toBe('Not yet');
    expect(row('GPS while recording', { cabin: { tries: 0, found: 0, longestGapMin: 0 } }).text).toBe('Nothing recorded yet');
    expect(row('Gyroscope', { turning: 0 }).text).toBe('Found. Turn the device to test it.');
    expect(row('Smoothness', { smoothness: '' }).text).toBe('Not tested yet');
    expect(row('Saved forecast', { savedUntil: 0 }).text).toBe('None yet');
    expect(row('Saving while closed', { closed: null }).text).toBe('Not tried yet');
    expect(row('Saving while closed', { closed: { at: NOW, trouble: null, bytes: 0, seconds: 3 } }).text).toBe('Worked Thu 24 Dec, 19:06 UTC. The last save was still good');
    expect(row('Saving while closed', { closed: { at: NOW, trouble: 'running', bytes: 0, seconds: 0 } })).toEqual({ label: 'Saving while closed', text: 'Saving since Thu 24 Dec, 19:06 UTC' });
  });

  test('the text to copy gives nothing away about the ship', () => {
    const text = report(all);
    expect(text).toMatch(/^Ship Globe 0\.1\.0 \(17\)\nGPS: Works/);
    expect(text).toContain('Quality 4 of 4');
    expect(text).not.toMatch(/18\.7|65\.1|42\.1|284|12\.6/);
  });
});
