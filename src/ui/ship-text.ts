import type { Status } from '../native/position';
import type { ShipNow } from '../ship/estimate';

/** What the owner can do about a missing position: let GPS work, or type the position. */
export type Offer = 'allow' | 'type';

export interface ShipText {
  text: string;
  warn: boolean;
  offer?: Offer[];
}

const MINUTE = 60_000;

const WAITING: Record<Status['gps'], ShipText> = {
  ok: { text: 'Searching for GPS', warn: true, offer: ['type'] },
  searching: { text: 'Searching for GPS', warn: true, offer: ['type'] },
  denied: { text: 'This app may not use GPS yet', warn: true, offer: ['allow', 'type'] },
  off: { text: 'Location is switched off on this device', warn: true, offer: ['allow', 'type'] },
  missing: { text: 'This device has no GPS', warn: true, offer: ['type'] },
};

export function duration(ms: number): string {
  const minutes = Math.floor(ms / MINUTE);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 && minutes % 60 ? `${hours} h ${minutes % 60} min` : `${hours} h`;
}

/** Says how far the ship's place can be trusted, and what would help. */
export function shipText(ship: ShipNow | null, { ship: last, gps, satellites: { seen, used } }: Status, now: number, at: number): ShipText {
  if (!ship || !last) {
    const waiting = WAITING[gps];
    return gps === 'searching' && seen ? { ...waiting, text: `${waiting.text}, ${used} of ${seen} satellites` } : waiting;
  }
  if (ship.sure === 'recorded') return { text: 'Recorded', warn: false };
  if (ship.sure === 'unsaved') return { text: 'Nothing was recorded at this time', warn: true };
  if (at < last.time && ship.sure === 'estimated') return { text: 'Estimated, nothing was recorded', warn: true };
  if (at - now > 2 * MINUTE) return { text: ship.sure === 'last-known' ? 'The estimate ends after 24 hours' : 'If it keeps this course and speed', warn: false };
  if (ship.sure === 'gps') return { text: 'GPS ok', warn: false };
  if (ship.sure === 'typed') return { text: `Typed ${new Date(ship.since).toISOString().slice(11, 16)}`, warn: false };
  const away = duration(now - ship.since);
  const helpless = gps === 'denied' || gps === 'off';
  if (ship.sure === 'last-known') return { text: `Estimate stopped, no GPS for ${away}`, warn: true, offer: helpless ? ['allow', 'type'] : ['type'] };
  const text = last.source === 'typed' ? `Estimated, typed ${away} ago` : `Estimated, no GPS for ${away}`;
  return helpless ? { text, warn: true, offer: ['allow', 'type'] } : { text, warn: true };
}
