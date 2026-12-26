import { describe, expect, test } from 'vitest';
import type { Saving } from '../../src/native/saver';
import { savedText } from '../../src/ui/saved-sheet';
import type { Saved } from '../../src/weather/source';

const HOUR = 3_600_000;
const NOW = Date.parse('2026-12-24T19:06:00Z');
const RUN = Date.parse('2026-12-24T18:00:00Z');
const saved: Saved = { at: NOW, bytes: 24e6, complete: true, until: RUN + 168 * HOUR, restUntil: RUN + 162 * HOUR, box: { west: 36, south: -2, east: 84, north: 46 } };
const text = (change = {}, saving: Saving = 'normal') => savedText({ saved, used: 412_300_000, share: null, trouble: null, ...change }, saving);

describe('the sheet of the saved forecast', () => {
  test('says what is on the device and for how long', () => {
    expect(text().saved).toBe('Saved Thu 24 Dec, 19:06 UTC. It lasts until Thu 31 Dec, 18:00 UTC.');
    expect(text({ saved: undefined }).saved).toBe('Nothing is saved yet.');
  });

  test('says when some layers end much earlier than the others', () => {
    expect(text({ saved: { ...saved, restUntil: RUN + 96 * HOUR } }).saved).toBe('Saved Thu 24 Dec, 19:06 UTC. Wind, gusts, waves, swell, rain and pressure last until Thu 31 Dec, 18:00 UTC, the other layers until Mon 28 Dec, 18:00 UTC.');
    expect(text({ saved: { ...saved, restUntil: 0 } }).saved).toBe('Saved Thu 24 Dec, 19:06 UTC. Wind, gusts, waves, swell, rain and pressure last until Thu 31 Dec, 18:00 UTC. The other layers are not saved.');
  });

  test('says what one save costs', () => {
    expect(text({}, 'normal').size).toBe('About 25 MB. Over WiFi only, never over a SIM card.');
    expect(text({}, 'low').size).toBe('About 10 MB. Over WiFi only, never over a SIM card.');
    expect(text({}, 'asked').size).toBe('About 25 MB. Over WiFi only, never over a SIM card.');
  });

  test('the button says how far a save is', () => {
    expect(text()).toMatchObject({ button: 'Save now', busy: false });
    expect(text({ share: 0.434 })).toMatchObject({ button: 'Saving, 43%', busy: true });
  });

  test('the menu says it in a few words', () => {
    expect(text().short).toBe('until Thu 31 Dec');
    expect(text({ share: 0.434 }).short).toBe('Saving, 43%');
    expect(text({ saved: undefined }).short).toBe('None yet');
  });

  test('says what is in the way, and what to do', () => {
    expect(text().trouble).toBe('');
    expect(text({ trouble: 'no wifi' }).trouble).toBe("Connect to WiFi first. A phone's hotspot does not count, because it uses a SIM card. Nor does a WiFi that is marked as metered.");
    expect(text({ trouble: 'no position' }).trouble).toBe('The app needs the position of your ship first. Type it, or go where GPS works.');
    expect(text({ trouble: 'cut off' }).trouble).toBe('The connection was lost. The next try goes on from there.');
  });

  test('says what the weather has used this month', () => {
    expect(text().month).toBe('Used this month: 412 MB, for saving and for what you looked at.');
    expect(text({ used: 1_234_000_000 }).month).toBe('Used this month: 1.2 GB, for saving and for what you looked at.');
    expect(text({ used: 0 }).month).toBe('Used this month: 0 MB, for saving and for what you looked at.');
  });
});
