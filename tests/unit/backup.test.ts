import { describe, expect, test } from 'vitest';
import { backupDue, pack, restored, unpack } from '../../src/backup';
import { fromFile, toFile, type Found, type Held } from '../../src/native/backup';
import { FIRST, type Settings } from '../../src/settings';
import { restoreText } from '../../src/ui/backup-sheet';
import { reminded, type ShipText } from '../../src/ui/ship-text';

const DAY = 86_400_000;
const NOW = Date.parse('2026-12-26T09:00:00Z');

const voyage = (departed: number, arrived: number | null) => ({
  voyage: { from: 'Galveston', to: null, departed, arrived, span: [departed, arrived ?? NOW], miles: 900, hours: 72, averageKn: 12.5, unseen: 0, crossings: [] },
});
const log = JSON.stringify({ [NOW - 40 * DAY]: { entries: [voyage(NOW - 38 * DAY, NOW - 34 * DAY), voyage(NOW - 33 * DAY, NOW - 20 * DAY)], bound: [], closed: true }, [NOW - 15 * DAY]: { entries: [voyage(NOW - 9 * DAY, null)], bound: [] } });
const before = { ship: 'Example Moon', from: NOW - 40 * DAY, until: NOW - 16 * DAY };
const file: Settings = { ...FIRST, ship: 'Example Star', joined: NOW - 15 * DAY, former: [before], shipTime: 180, light: 'red', saving: 'low', record: true, walked: true };
const here: Settings = { ...FIRST, ship: 'Other Star', joined: NOW - DAY, light: 'day', saving: 'normal', redTold: true };

describe('what the page puts into a backup', () => {
  test('comes back as it was', () => {
    expect(unpack(pack(file, log))).toEqual({ settings: file, log });
    expect(unpack(pack(file, null))).toEqual({ settings: file, log: null });
  });

  test('is not taken from something else', () => {
    for (const page of ['', '{', 'null', '7', '{}', '{"settings":[]}', '{"settings":{},"log":"{"}', '{"settings":{},"log":7}', '{"settings":{},"log":"null"}']) expect(unpack(page)).toBeNull();
  });
});

describe('the settings after a restore', () => {
  test('are those of the file, but what was chosen for this device stays', () => {
    expect(restored(file, here, NOW - DAY)).toEqual({ ...file, light: 'day', saving: 'normal', redTold: true, walked: false, record: false, backedUp: NOW - DAY, backupLater: 0 });
  });

  test('do not keep anything about the ship that was here', () => {
    const { shipTime: _, ...older } = file;
    expect(restored(older, { ...here, shipTime: -300 }, null).shipTime).toBeNull();
  });
});

describe('the reminder', () => {
  const held = { first: NOW - 100 * DAY, last: NOW };
  const never = { backedUp: null, backupLater: 0 };

  test('comes 30 days after the first position, and then 30 days after each backup', () => {
    expect(backupDue({ first: NOW - 29 * DAY, last: NOW }, never, NOW)).toBeNull();
    expect(backupDue({ first: NOW - 30 * DAY, last: NOW }, never, NOW)).toBe('There is no backup of your voyages yet');
    expect(backupDue(held, { ...never, backedUp: NOW - 29.9 * DAY }, NOW)).toBeNull();
    expect(backupDue(held, { ...never, backedUp: NOW - 31.5 * DAY }, NOW)).toBe('Your last backup was 31 days ago');
  });

  test('does not come while there is nothing new to save', () => {
    expect(backupDue({ first: null, last: null }, never, NOW)).toBeNull();
    expect(backupDue({ first: NOW - 100 * DAY, last: NOW - 41 * DAY }, { ...never, backedUp: NOW - 40 * DAY }, NOW)).toBeNull();
  });

  test('rests when the owner has put it off', () => {
    expect(backupDue(held, { ...never, backupLater: NOW + 1 }, NOW)).toBeNull();
    expect(backupDue(held, { ...never, backupLater: NOW }, NOW)).not.toBeNull();
  });

  test('stands behind what the card says, and never takes the place of a question', () => {
    const gps: ShipText = { text: 'GPS ok', warn: false };
    const lost: ShipText = { text: 'Estimated, no GPS for 3 h', warn: true };
    const asks: ShipText = { text: 'Are you still on board?', warn: true, offer: ['aboard', 'ashore'] };
    expect(reminded(gps, 'Your last backup was 31 days ago')).toEqual({ text: 'GPS ok. Your last backup was 31 days ago.', warn: false, offer: ['backup', 'later'] });
    expect(reminded(lost, 'Your last backup was 31 days ago')).toEqual({ text: 'Estimated, no GPS for 3 h. Your last backup was 31 days ago.', warn: true, offer: ['backup', 'later'] });
    expect(reminded(asks, 'Your last backup was 31 days ago')).toBe(asks);
    expect(reminded(gps, null)).toBe(gps);
  });
});

describe('before restoring', () => {
  const found: Found = { made: NOW - 2 * DAY, rows: 9000, first: NOW - 40 * DAY, last: NOW - 2 * DAY, page: pack(file, log) };
  const held: Held = { rows: 280, first: NOW - DAY, last: NOW, replaced: false };
  const now = { settings: here, log: null };

  test('the sheet says what the file and the device hold', () => {
    expect(restoreText(found, { settings: file, log }, held, now, false)).toEqual({
      title: 'Restore this backup?',
      heads: ['In the file', 'On this device'],
      rows: [
        ['Saved', '24 Dec 2026', ''],
        ['Ship', 'Example Star and 1 before it', 'Other Star'],
        ['Track', '16 Nov 2026 to 24 Dec 2026', '25 Dec 2026 to 26 Dec 2026'],
        ['Voyages', '3', '0'],
      ],
      warning: 'The track on this device is newer than the file. It goes on until Sat 26 Dec, 09:00 UTC.',
      then: 'All of this takes the place of what is on this device. You can undo it for a week.',
      button: 'Restore',
    });
  });

  test('an older track is no reason for a warning', () => {
    expect(restoreText(found, { settings: file, log }, { ...held, first: NOW - 9 * DAY, last: NOW - 2 * DAY }, now, false).warning).toBe('');
  });

  test('a new device has nothing to lose', () => {
    const text = restoreText(found, { settings: file, log }, { rows: 0, first: null, last: null }, { settings: FIRST, log: null }, false);
    expect(text).toMatchObject({ heads: ['In the file'], warning: '', then: 'There is nothing on this device yet.' });
    expect(text.rows[1]).toEqual(['Ship', 'Example Star and 1 before it']);
  });

  test('a ship can have no name, and between two ships there is none', () => {
    const ship = (change: Partial<Settings>) => restoreText(found, { settings: { ...file, ...change }, log }, held, now, false).rows[1][1];
    expect(ship({ ship: '', former: [] })).toBe('Without a name');
    expect(ship({ ship: null })).toBe('None now, 1 before');
    expect(ship({ ship: null, former: [before, before] })).toBe('None now, 2 before');
    expect(ship({ ship: null, former: [] })).toBe('None');
  });

  test('one day is one date, and no track is none', () => {
    const track = (first: number | null, last: number | null) => restoreText({ ...found, first, last }, { settings: file, log }, held, now, false).rows[2][1];
    expect(track(NOW - 3_600_000, NOW)).toBe('26 Dec 2026');
    expect(track(null, null)).toBe('None');
  });

  test('undoing speaks of before and now', () => {
    expect(restoreText(found, { settings: file, log }, held, now, true)).toMatchObject({
      title: 'Undo the last restore?',
      heads: ['Before it', 'Now'],
      rows: [['Ship', 'Example Star and 1 before it', 'Other Star'], ['Track', '16 Nov 2026 to 24 Dec 2026', '25 Dec 2026 to 26 Dec 2026'], ['Voyages', '3', '0']],
      warning: '',
      then: 'What was here before takes the place of what is here now. You can undo this too.',
      button: 'Undo it',
    });
  });
});

describe('in a browser', () => {
  const gzip = async (text: string): Promise<Blob> => new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).blob();

  test('an ordinary file goes out and comes back', async () => {
    const found = await fromFile(await toFile(pack(file, log), NOW));
    expect(found).toEqual({ made: NOW, rows: 0, first: null, last: null, page: pack(file, log) });
  });

  test('a file of the Android app opens too', async () => {
    const page = pack(file, log);
    const text = `ship-globe backup 1\n${JSON.stringify({ made: NOW, rows: 2, log: {}, page })}\n${NOW - DAY},12.5,65.1,5.0,6.4,,0\n${NOW},12.6,65.0,5.0,6.4,284.0,0\n`;
    expect(await fromFile(await gzip(text))).toEqual({ made: NOW, rows: 2, first: NOW - DAY, last: NOW, page });
  });

  test('every fault has its name', async () => {
    const whole = await toFile(pack(file, log), NOW);
    const fault = (blob: Blob): Promise<string> => fromFile(blob).then(() => 'none', ({ code }) => code);
    expect(await fault(new Blob(['a photo']))).toBe('foreign');
    expect(await fault(await gzip('something else'))).toBe('foreign');
    expect(await fault(await gzip('ship-globe backup 2\nnobody knows'))).toBe('newer');
    expect(await fault(whole.slice(0, whole.size - 5))).toBe('broken');
    expect(await fault(await gzip('ship-globe backup 1\n{'))).toBe('broken');
    expect(await fault(await gzip(`ship-globe backup 1\n${JSON.stringify({ made: NOW, rows: 2, page: '' })}\n${NOW},12.6,65.0,5.0,6.4,284.0,0\n`))).toBe('broken');
  });
});
