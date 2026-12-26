import type { Change, Shown, Totals } from '../log/book';
import { formatMinute } from './timeline';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Hours. A shorter stop on the way is not worth a word. */
const LAY = 2;

const NAMES = { equator: 'Equator', 'date line': 'Date line' };

const moment = (ms: number): string => `${formatMinute(ms)} UTC`;
/** Without the day of the week, like 14 Dec. */
const date = (ms: number): string => formatMinute(ms).split(', ')[0].slice(4);
const round = (n: number): string => Math.round(n).toLocaleString('en');
const plural = (n: string, one: string, more: string): [string, string] => [n, n === '1' ? one : more];
const times = (n: number): string => ['never', 'once', 'twice'][n] ?? `${n} times`;

/** Few days have a decimal. */
const inDays = (days: number): string => (days < 9.95 ? days.toFixed(1).replace('.0', '') : round(days));

/** @param goal the port that the ship is bound for now, if there is one */
export function title({ from, to, arrived }: Shown, goal?: string | null): string {
  const end = arrived === null ? goal : to;
  if (from && end) return `${from} to ${end}`;
  return from ? `From ${from}` : end ? `To ${end}` : 'At sea';
}

export function summary({ departed, arrived, miles, averageKn }: Shown, now: number): { dates: string; miles: string; pace: string } {
  const [first, last] = [date(departed), date(arrived ?? now)];
  const days = ((arrived ?? now) - departed) / DAY;
  const time = days < 1 ? `${Math.floor(days * 24)} h` : plural(inDays(days), 'day', 'days').join(' ');
  return {
    dates: arrived === null ? `Under way since ${first}` : first === last ? first : `${first} to ${last}`,
    miles: `${round(miles)} nm`,
    pace: `${time}, ${averageKn.toFixed(1)} kn`,
  };
}

/** The list under headings, by the year in which each voyage began. */
export function byYear(list: Shown[]): { year: number; voyages: Shown[] }[] {
  const years: { year: number; voyages: Shown[] }[] = [];
  for (const voyage of list) {
    const year = new Date(voyage.departed).getUTCFullYear();
    if (years.at(-1)?.year !== year) years.push({ year, voyages: [] });
    years.at(-1)!.voyages.push(voyage);
  }
  return years;
}

/** Days and hours, like 2 days 4 h. */
export function longTime(ms: number): string {
  const hours = Math.floor(ms / HOUR + 1e-6);
  const days = plural(String(Math.floor(hours / 24)), 'day', 'days').join(' ');
  if (hours < 24) return `${hours} h`;
  return hours % 24 ? `${days} ${hours % 24} h` : days;
}

/** What there is to know about a voyage, line by line. */
export function facts({ departed, arrived, hours, crossings, stop, unseen }: Shown): [name: string, value: string][] {
  const list: [string, string][] = [['Departed', moment(departed)]];
  if (arrived !== null) {
    list.push(['Arrived', moment(arrived)]);
    const lay = arrived - departed - hours * HOUR;
    if (lay >= LAY * HOUR) list.push(['Under way', longTime(hours * HOUR)], ['Lay still', longTime(lay)]);
  }
  for (const { what, ms } of crossings) list.push([NAMES[what], moment(ms)]);
  if (stop) list.push(['Stop', stop]);
  if (unseen > 0) list.push(['No GPS for', `${longTime(unseen * HOUR)}. There the miles are in a straight line.`]);
  return list;
}

export function totalsText({ voyages, miles, hours, equator, dateLine }: Totals): { numbers: [number: string, what: string][]; more: string } {
  const lines = [equator && `the equator ${times(equator)}`, dateLine && `the date line ${times(dateLine)}`].filter(Boolean).join(' and ');
  return {
    numbers: [[round(miles), 'sea miles'], plural(inDays(hours / 24), 'day under way', 'days under way'), plural(round(voyages), 'voyage', 'voyages')],
    more: `On average ${(hours ? miles / hours : 0).toFixed(1)} kn.${lines && ` Crossed ${lines}.`}`,
  };
}

/** What the owner can change, as text. Times are in UTC. */
export interface VoyageFields {
  from: string;
  to: string;
  departed: string;
  arrived: string;
}

const field = (ms: number): string => new Date(ms).toISOString().slice(0, 16);

export const fieldsOf = ({ from, to, departed, arrived }: Shown): VoyageFields => ({ from: from ?? '', to: to ?? '', departed: field(departed), arrived: arrived === null ? '' : field(arrived) });

/** What the owner has changed, or what is wrong with it. */
export function changesIn(typed: VoyageFields, voyage: Shown, now: number): Change | string {
  const old = fieldsOf(voyage);
  const change: Change = {};
  for (const end of ['from', 'to'] as const) if (typed[end].trim() !== old[end]) change[end] = typed[end].trim();
  if (!typed.departed) return 'When did it depart?';
  if (!typed.arrived && voyage.arrived !== null) return 'When did it arrive?';
  for (const end of ['departed', 'arrived'] as const) if (typed[end] !== old[end]) change[end] = Date.parse(`${typed[end]}Z`);
  const [departed, arrived] = [change.departed ?? voyage.departed, change.arrived ?? voyage.arrived];
  if (departed > now || (arrived ?? 0) > now) return 'That is in the future';
  return arrived !== null && arrived <= departed ? 'It arrived before it departed' : change;
}
