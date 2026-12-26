import { describe, expect, test } from 'vitest';
import { shipAt, type ShipNow } from '../../src/ship/estimate';
import type { Status } from '../../src/native/position';
import { doubtText, OFFERS, shipText } from '../../src/ui/ship-text';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const NOW = Date.parse('2026-12-24T16:15:00Z');
const status = (gps: Status['gps'], source?: 'gps' | 'typed'): Status => ({
  mode: 'aboard', since: 0, me: null, open: null, doubt: null, heading: null, saved: null, recording: false, clockOffset: 0, gps, satellites: { seen: 14, used: 3, firstFixMs: null },
  ship: source ? { time: NOW, lat: 0, lon: 0, accuracy: 5, speedKn: 12, course: 90, source } : null,
});
const ship = (sure: ShipNow['sure'], since: number): ShipNow => ({ lon: 0, lat: 0, course: 90, speedKn: 12, sure, since, radiusNm: 1, miles: 0 });
const text = (s: ShipNow | null, gps: Status['gps'], source: 'gps' | 'typed' = 'gps', at = NOW) => shipText(s, status(gps, s ? source : undefined), NOW, at);

describe('what the card says about the position', () => {
  test('is short while GPS works', () => {
    expect(text(ship('gps', NOW - 2_000), 'ok')).toEqual({ text: 'GPS ok', warn: false });
  });

  test('says how long GPS has been away', () => {
    expect(text(ship('estimated', NOW - 2 * HOUR - 10 * MINUTE), 'searching').text).toBe('Estimated, no GPS for 2 h 10 min');
    expect(text(ship('estimated', NOW - 5 * MINUTE), 'searching').text).toBe('Estimated, no GPS for 5 min');
    expect(text(ship('estimated', NOW - 3 * HOUR), 'searching')).toMatchObject({ text: 'Estimated, no GPS for 3 h', warn: true });
  });

  test('says when the estimate has stopped, and offers to type the position', () => {
    expect(text(ship('last-known', NOW - 26 * HOUR), 'searching')).toEqual({ text: 'Estimate stopped, no GPS for 26 h', warn: true, offer: ['type'] });
  });

  test('names the time of a typed position', () => {
    expect(text(ship('typed', NOW - MINUTE), 'searching', 'typed')).toEqual({ text: 'Typed 16:14 UTC', warn: false });
    expect(text(ship('estimated', NOW - 130 * MINUTE), 'searching', 'typed').text).toBe('Estimated, typed 2 h 10 min ago');
  });

  test('never calls GPS ok, or away, while it looks fake', () => {
    const doubt = { why: 'jump', since: NOW, miles: 140, lat: 1, lon: 2 } as const;
    const says = (s: ShipNow | null): ReturnType<typeof shipText> => shipText(s, { ...status('ok', s ? 'gps' : undefined), doubt }, NOW, NOW);
    expect(says(ship('estimated', NOW - 20 * MINUTE))).toEqual({ text: 'Estimated, last good GPS 20 min ago', warn: true });
    expect(says(ship('last-known', NOW - 26 * HOUR))).toEqual({ text: 'Estimate stopped, last good GPS 26 h ago', warn: true, offer: ['type'] });
    expect(says(null)).toEqual({ text: 'GPS looks fake', warn: true, offer: ['type'] });
  });

  test('says why GPS looks fake, and what it gives', () => {
    const doubt = { why: 'jump', since: NOW, miles: 1140, lat: 32.5, lon: 35.25 } as const;
    expect(doubtText(doubt)).toEqual({ strip: 'GPS looks fake: the ship would have jumped 1,140 nm', more: "Since Thu 24 Dec, 16:15 UTC. GPS now gives 32°30.0'N 035°15.0'E." });
    expect(doubtText({ ...doubt, why: 'speed', miles: null }).strip).toBe('GPS looks fake: the ship would make more than 30 knots');
    expect(doubtText({ ...doubt, why: 'time', miles: null }).strip).toBe('GPS looks fake: its clock is more than a minute off');
  });

  test('offers what helps when GPS cannot work', () => {
    expect(text(ship('estimated', NOW - HOUR), 'denied').offer).toEqual(['allow', 'type']);
    expect(text(ship('estimated', NOW - HOUR), 'off').offer).toEqual(['switchOn', 'type']);
    expect(text(ship('estimated', NOW - HOUR), 'searching').offer).toBeUndefined();
  });

  test('before the first position it says what it waits for', () => {
    expect(text(null, 'searching')).toEqual({ text: 'Searching for GPS, 3 of 14 satellites', warn: true, offer: ['type'] });
    expect(text(null, 'denied')).toEqual({ text: 'This app may not use GPS yet', warn: true, offer: ['allow', 'type'] });
    expect(text(null, 'off')).toEqual({ text: 'Location is switched off on this device', warn: true, offer: ['switchOn', 'type'] });
    expect(text(null, 'missing')).toEqual({ text: 'This device has no GPS', warn: true, offer: ['type'] });
  });

  test('in the past it says whether the place was saved', () => {
    const before = NOW - 9 * HOUR;
    expect(text(ship('recorded', before), 'ok', 'gps', before)).toEqual({ text: 'Recorded', warn: false });
    expect(text(ship('estimated', before - HOUR), 'ok', 'gps', before)).toEqual({ text: 'Estimated, nothing was recorded', warn: true });
    expect(text(ship('unsaved', NOW), 'ok', 'gps', before)).toEqual({ text: 'Nothing was recorded at this time', warn: true });
  });

  test('ahead of now it says what the place is based on', () => {
    expect(text(ship('estimated', NOW), 'ok', 'gps', NOW + 5 * HOUR)).toEqual({ text: 'If it keeps this course and speed', warn: false });
    expect(text(ship('last-known', NOW), 'ok', 'gps', NOW + 50 * HOUR)).toEqual({ text: 'The estimate ends after 24 hours', warn: false });
    expect(text({ ...ship('estimated', NOW), speedKn: 0 }, 'ok', 'gps', NOW + 5 * HOUR)).toEqual({ text: 'If it stays here', warn: false });
  });

  test('a ship at rest that goes on its route leaves now', () => {
    const berth = { ...ship('estimated', NOW), toGo: 700 };
    const at = NOW + 5 * HOUR;
    const lying = { ...status('ok', 'gps'), ship: { ...status('ok', 'gps').ship!, speedKn: 0, course: null } };
    expect(shipText(berth, lying, NOW, at)).toEqual({ text: 'If it leaves now', warn: false });
    expect(shipText(berth, { ...lying, mode: 'ashore' }, NOW, at)).toEqual({ text: 'If it leaves now', warn: false });
    expect(shipText({ ...berth, speedKn: 0, toGo: 0 }, lying, NOW, at)).toEqual({ text: 'Arrived by then', warn: false });
  });

  test('ahead of now on a route it speaks of the route', () => {
    const ahead = (change: Partial<ShipNow>, since = NOW) => text({ ...ship('estimated', since), toGo: 700, ...change }, 'ok', 'gps', NOW + 90 * HOUR);
    expect(ahead({})).toEqual({ text: 'If it keeps to the route', warn: false });
    expect(ahead({ speedKn: 0, toGo: 0 })).toEqual({ text: 'Arrived by then', warn: false });
    expect(ahead({ speedKn: 0 })).toEqual({ text: 'If it stays here', warn: false });
    expect(ahead({ sure: 'last-known' }, NOW - 80 * HOUR).text).toBe('Estimate stopped, no GPS for 80 h');
  });
});

describe('what the card says when the ship and its owner part', () => {
  const away = (change: Partial<Status>, at = NOW) => {
    const all = { ...status('ok', 'gps'), ...change };
    return shipText(shipAt(all, NOW, at), all, NOW, at);
  };
  const me = (lat: number): Status['me'] => ({ time: NOW, lat, lon: 0, accuracy: 5, speedKn: 0, course: null, source: 'gps' });
  const labels = (change: Partial<Status>) => away(change).offer?.map((offer) => OFFERS[offer]);

  test('what the app has decided stays on the card until the owner has read it', () => {
    expect(away({ open: 'sailed' })).toEqual({ text: "The ship has sailed with you. On another boat? Tap I'm ashore.", warn: false, offer: ['fine', 'notSailed'] });
    expect(labels({ open: 'sailed' })).toEqual(['OK', "I'm ashore"]);
    expect(away({ mode: 'ashore', me: me(0.05), open: 'wentAshore' })).toEqual({ text: "You've gone ashore. The ship stays where you left it.", warn: false, offer: ['fine', 'aboard'] });
    expect(labels({ mode: 'ashore', open: 'wentAshore' })).toEqual(['OK', "I'm on board"]);
  });

  test('what it cannot decide is a question', () => {
    expect(away({ me: me(0.05), open: 'notSure' })).toEqual({ text: 'Are you still on board? Until you answer, the ship stays where it was.', warn: true, offer: ['aboard', 'ashore'] });
    expect(labels({ open: 'notSure' })).toEqual(["I'm on board", "I'm ashore"]);
    expect(away({ mode: 'ashore', open: 'stillAway' })).toEqual({ text: "Have you left this ship? You've been ashore for a day.", warn: true, offer: ['leave', 'notYet'] });
    expect(labels({ mode: 'ashore', open: 'stillAway' })).toEqual(["I've left it", 'Not yet']);
  });

  test('ashore, one tap takes the owner back on board', () => {
    expect(away({ mode: 'ashore', since: NOW - 115 * MINUTE })).toEqual({ text: "You've been ashore since 14:20 UTC", warn: false, offer: ['aboard'] });
    expect(away({ mode: 'ashore', since: NOW - 30 * HOUR }).text).toBe("You've been ashore since Wed 23 Dec");
    expect(away({ mode: 'ashore', ship: null, since: NOW - HOUR })).toEqual({ text: "You've been ashore since 15:15 UTC", warn: false, offer: ['aboard'] });
  });

  test('a short way off, it says how far', () => {
    expect(away({ me: me(0.0055) }).text).toBe("You're 600 m from your ship");
    expect(away({ me: me(0.0333) }).text).toBe("You're 2.0 nm from your ship");
  });

  test('at another time it speaks of the ship', () => {
    expect(away({ mode: 'ashore' }, NOW + 5 * HOUR)).toEqual({ text: 'If it stays here', warn: false });
    expect(away({ mode: 'ashore', open: 'stillAway' }, NOW + 5 * HOUR).offer).toBeUndefined();
    const all = { ...status('ok', 'gps'), mode: 'ashore' as const };
    expect(shipText(ship('recorded', NOW - HOUR), all, NOW, NOW - HOUR).text).toBe('Recorded');
  });

  test('without a ship it waits for the next one', () => {
    const all = { ...status('ok'), mode: 'left' as const };
    for (const at of [NOW, NOW + 5 * HOUR, NOW - 5 * HOUR]) expect(shipText(null, all, NOW, at)).toEqual({ text: "You're not on a ship now", warn: false, offer: ['join'] });
    expect(OFFERS.join).toBe("I've joined a ship");
  });
});
