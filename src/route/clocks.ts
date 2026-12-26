import zoneAt from '@photostructure/tz-lookup';
import type { Place } from '../ship/rhumb';
import { formatMoment } from '../ui/timeline';

/** A moment as a clock on the wall shows it. */
export interface WallTime {
  text: string;
  zone: string;
}

const MINUTE = 60_000;

const round = (lon: number): number => ((((lon + 180) % 360) + 360) % 360) - 180;

/** A time zone in short, like UTC−3:30. */
export function zoneName(minutes: number): string {
  const [hours, rest] = [Math.floor(Math.abs(minutes) / 60), Math.abs(minutes) % 60];
  return minutes ? `UTC${minutes < 0 ? '−' : '+'}${hours}${rest ? `:${String(rest).padStart(2, '0')}` : ''}` : 'UTC';
}

/** Minutes that a time zone is ahead of UTC at a moment. Null when this device does not know the zone: some are newer than its software. */
export function offsetIn(zone: string, ms: number): number | null {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone: zone, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(ms);
    const [year, month, day, hour, minute] = ['year', 'month', 'day', 'hour', 'minute'].map((type) => Number(parts.find((part) => part.type === type)!.value));
    return Math.round((Date.UTC(year, month - 1, day, hour, minute) - Math.floor(ms / MINUTE) * MINUTE) / MINUTE);
  } catch {
    return null;
  }
}

/** The clocks on board, some minutes ahead of UTC. */
export const shipTime = (ms: number, minutes: number): WallTime => ({ text: formatMoment(ms + minutes * MINUTE), zone: zoneName(minutes) });

/** The local time at a place, or null when this device cannot know it. */
export function localTime(ms: number, { lon, lat }: Place): WallTime | null {
  const minutes = offsetIn(zoneAt(lat, round(lon)), ms);
  return minutes === null ? null : shipTime(ms, minutes);
}

/** The ship time that is usual at a longitude, until the owner says what the clocks on board show. */
export const likelyShipTime = (lon: number): number => Math.round(round(lon) / 15) * 60 || 0;
