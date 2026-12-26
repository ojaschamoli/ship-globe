import type { Doubt, Status } from '../native/position';
import { STILL } from '../route/arrival';
import { lastFix, type ShipNow } from '../ship/estimate';
import { between } from '../ship/rhumb';
import { formatPosition } from '../ship/voyage';
import { formatMinute } from './timeline';

/** What one tap on the card can do, and what its button says. */
export const OFFERS = {
  allow: 'Allow GPS',
  switchOn: 'Switch it on',
  type: 'Type position',
  fine: 'OK',
  notYet: 'Not yet',
  aboard: "I'm on board",
  ashore: "I'm ashore",
  notSailed: "I'm ashore",
  leave: "I've left it",
  join: "I've joined a ship",
  sail: 'Sail here',
  backup: 'Save a backup',
  later: 'Later',
};
export type Offer = keyof typeof OFFERS;

export interface ShipText {
  text: string;
  warn: boolean;
  offer?: Offer[];
}

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

const WAITING: Record<Status['gps'], ShipText> = {
  ok: { text: 'Searching for GPS', warn: true, offer: ['type'] },
  searching: { text: 'Searching for GPS', warn: true, offer: ['type'] },
  denied: { text: 'This app may not use GPS yet', warn: true, offer: ['allow', 'type'] },
  off: { text: 'Location is switched off on this device', warn: true, offer: ['switchOn', 'type'] },
  missing: { text: 'This device has no GPS', warn: true, offer: ['type'] },
};

const OPEN: Record<NonNullable<Status['open']>, ShipText> = {
  wentAshore: { text: "You've gone ashore. The ship stays where you left it.", warn: false, offer: ['fine', 'aboard'] },
  sailed: { text: "The ship has sailed with you. On another boat? Tap I'm ashore.", warn: false, offer: ['fine', 'notSailed'] },
  notSure: { text: 'Are you still on board? Until you answer, the ship stays where it was.', warn: true, offer: ['aboard', 'ashore'] },
  stillAway: { text: "Have you left this ship? You've been ashore for a day.", warn: true, offer: ['leave', 'notYet'] },
};

export function duration(ms: number): string {
  const minutes = Math.floor(ms / MINUTE);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 && minutes % 60 ? `${hours} h ${minutes % 60} min` : `${hours} h`;
}

const clock = (ms: number): string => `${formatMinute(ms).split(', ')[1]} UTC`;
const day = (ms: number): string => formatMinute(ms).split(', ')[0];

/** Where the owner is, unless they are simply on board. */
function whereabouts({ mode, since, ship, me, open }: Status, now: number): ShipText | null {
  if (open) return OPEN[open];
  if (mode === 'ashore') return { text: `You've been ashore since ${now - since < DAY ? clock(since) : day(since)}`, warn: false, offer: ['aboard'] };
  if (!ship || !me) return null;
  const { miles } = between(ship, me);
  const metres = Math.round((miles * 1852) / 50) * 50;
  return { text: `You're ${metres < 1000 ? `${metres} m` : `${miles.toFixed(1)} nm`} from your ship`, warn: false };
}

/** What the place of the ship at a later time is based on. @param rests it lies still at this moment */
function ahead({ sure, speedKn, since, toGo }: ShipNow, rests: boolean, now: number): string {
  if (sure === 'last-known') return now - since > DAY ? stopped(now - since) : 'The estimate ends after 24 hours';
  if (toGo === 0) return 'Arrived by then';
  if (!speedKn) return 'If it stays here';
  if (toGo === undefined) return 'If it keeps this course and speed';
  return rests ? 'If it leaves now' : 'If it keeps to the route';
}

/** Reminds the owner of a backup, unless there is something to ask. */
export const reminded = (words: ShipText, due: string | null): ShipText => (due && !words.offer ? { ...words, text: `${words.text}. ${due}.`, offer: ['backup', 'later'] } : words);

const stopped = (away: number, doubt?: Doubt | null): string => `Estimate stopped, ${doubt ? `last good GPS ${duration(away)} ago` : `no GPS for ${duration(away)}`}`;

/** What the red strip says while GPS looks fake, and the sheet behind it. */
export function doubtText({ why, since, miles, lat, lon }: Doubt): { strip: string; more: string } {
  const reason = { jump: `the ship would have jumped ${miles?.toLocaleString('en')} nm`, speed: 'the ship would make more than 30 knots', time: 'its clock is more than a minute off' }[why];
  return { strip: `GPS looks fake: ${reason}`, more: `Since ${formatMinute(since)} UTC. GPS now gives ${formatPosition(lat, lon).join(' ')}.` };
}

/** Says how far the ship's place can be trusted, where its owner is, and what one tap can do. */
export function shipText(ship: ShipNow | null, status: Status, now: number, at: number): ShipText {
  const { mode, ship: last, doubt, gps, satellites: { seen, used } } = status;
  if (mode === 'left') return { text: "You're not on a ship now", warn: false, offer: ['join'] };
  const apart = Math.abs(at - now) <= 2 * MINUTE ? whereabouts(status, now) : null;
  if (apart) return apart;
  if (!ship || !last) {
    if (doubt) return { text: 'GPS looks fake', warn: true, offer: ['type'] };
    const waiting = WAITING[gps];
    return gps === 'searching' && seen ? { ...waiting, text: `${waiting.text}, ${used} of ${seen} satellites` } : waiting;
  }
  if (ship.sure === 'recorded') return { text: 'Recorded', warn: false };
  if (ship.sure === 'unsaved') return { text: 'Nothing was recorded at this time', warn: true };
  if (at < last.time && ship.sure === 'estimated') return { text: 'Estimated, nothing was recorded', warn: true };
  if (at - now > 2 * MINUTE) return { text: ahead(ship, (lastFix(status)?.speedKn ?? STILL) < STILL, now), warn: false };
  if (ship.sure === 'gps') return { text: 'GPS ok', warn: false };
  if (ship.sure === 'typed') return { text: `Typed ${clock(ship.since)}`, warn: false };
  const away = duration(now - ship.since);
  const helpless = gps === 'denied' || gps === 'off';
  if (ship.sure === 'last-known') return { text: stopped(now - ship.since, last.source === 'gps' ? doubt : null), warn: true, offer: helpless ? WAITING[gps].offer : ['type'] };
  const text = last.source === 'typed' ? `Estimated, typed ${away} ago` : doubt ? `Estimated, last good GPS ${away} ago` : `Estimated, no GPS for ${away}`;
  return helpless ? { text, warn: true, offer: WAITING[gps].offer } : { text, warn: true };
}
