import type { Extent } from './native/backup';
import { FIRST, type Settings } from './settings';

/** What only the page knows about the ships. */
export interface Page {
  settings: Partial<Settings>;
  /** The logbook, in its own words. */
  log: string | null;
}

const DAY = 86_400_000;

export const pack = (settings: Partial<Settings>, log: string | null): string => JSON.stringify({ settings, log });

const isRecord = (value: unknown): boolean => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Null when this is something else. */
export function unpack(text: string): Page | null {
  try {
    const { settings, log } = JSON.parse(text) as Page;
    return isRecord(settings) && (log === null || isRecord(JSON.parse(log))) ? { settings, log } : null;
  } catch {
    return null;
  }
}

/** The settings of a file take the place of those here. What was chosen for this device stays. */
export function restored(file: Partial<Settings>, { saving, light, redTold, walked, record }: Settings, backedUp: number | null): Settings {
  return { ...FIRST, ...file, saving, light, redTold, walked, record, backedUp, backupLater: 0 };
}

/** Once a month, and only when there is something new to save. */
export function backupDue({ first, last }: Pick<Extent, 'first' | 'last'>, { backedUp, backupLater }: Pick<Settings, 'backedUp' | 'backupLater'>, now: number): string | null {
  const since = backedUp ?? first;
  if (since === null || last === null || last <= since || now - since < 30 * DAY || now < backupLater) return null;
  return backedUp === null ? 'There is no backup of your voyages yet' : `Your last backup was ${Math.floor((now - since) / DAY)} days ago`;
}
