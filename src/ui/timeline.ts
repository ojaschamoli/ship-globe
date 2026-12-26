/** First and last moment, in milliseconds. */
export type Range = [number, number];

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
/** On a phone, ten days leave the name of one only just enough room. */
const NAMED = 15 * HOUR;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function timeToX(ms: number, [first, last]: Range, width: number): number {
  return ((ms - first) / (last - first)) * width;
}

export function xToTime(x: number, [first, last]: Range, width: number): number {
  return first + Math.min(1, Math.max(0, x / width)) * (last - first);
}

export function dayName(ms: number): string {
  const d = new Date(ms);
  return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()}`;
}

/** Every day in the range, at its midnight or where the range begins. One of which little is left has no room for its name. */
export function dayTicks([first, last]: Range): { ms: number; label: string }[] {
  const ticks = [];
  for (let ms = first; ms < last; ) {
    const next = Math.floor(ms / DAY) * DAY + DAY;
    ticks.push({ ms, label: Math.min(next, last) - ms < NAMED ? '' : dayName(ms) });
    ms = next;
  }
  return ticks;
}

/** The stretches of time in which the sun is up. */
export function daylight([first, last]: Range, up: (ms: number) => boolean, step = 10 * MINUTE): Range[] {
  const found: Range[] = [];
  let since = up(first) ? first : null;
  for (let ms = first + step; ms <= last; ms += step) {
    const now = up(ms);
    if (now && since === null) since = ms;
    if (!now && since !== null) {
      found.push([since, ms]);
      since = null;
    }
  }
  if (since !== null) found.push([since, last]);
  return found;
}

/** Day and time in UTC, to the nearest ten minutes, like Thu 24 Dec, 14:00. */
export const formatMoment = (ms: number): string => formatMinute(Math.round(ms / (10 * MINUTE)) * 10 * MINUTE);

/** Like 24 Dec 2026. */
export function formatDay(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** Day and time in UTC of something that has happened, like Thu 24 Dec, 14:07. */
export function formatMinute(ms: number): string {
  const d = new Date(ms);
  const two = (n: number): string => String(n).padStart(2, '0');
  return `${dayName(d.getTime())} ${MONTHS[d.getUTCMonth()]}, ${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`;
}
