import { covers } from './grid';
import { planFor, type Level, type Sailing } from './plan';
import type { Saved, WeatherSource } from './source';
import type { Vault } from './vault';

/** Twice a day. The scheduled saver looks every 6 hours, so a save has to count as old a little before 12. */
const GOOD_FOR = 10 * 3_600_000;
/** Degrees that must be left between the ship and the edge of what is saved. */
const ROOM = 2;

export interface Order {
  ship: Sailing;
  level: Level;
  /** Also when the last save is still good. */
  again?: boolean;
}

/** Not complete means that the save before is still the one in use. */
export type Outcome = Pick<Saved, 'complete' | 'bytes'>;

/** True when there is no saved forecast, or it is old or for another part of the sea. */
export function isDue(saved: Saved | undefined, { lon, lat }: Pick<Sailing, 'lon' | 'lat'>, now: number): boolean {
  if (!saved || saved.at > now || now - saved.at >= GOOD_FOR) return true;
  return ![-ROOM, ROOM].every((d) => covers(saved.box, lon + d, lat + d));
}

/**
 * Saves the forecast around the ship. Only one page does it at a time: another one waits,
 * and then finds that there is nothing left to do.
 * @returns null when no save was due
 */
export function runSave(
  { source, vault, now }: { source: WeatherSource; vault: Vault; now: () => number },
  { ship, level, again }: Order,
  way: { tell?: (share: number) => void; signal?: AbortSignal } = {},
): Promise<Outcome | null> {
  return navigator.locks.request('save the forecast', { signal: way.signal }, async () => {
    if (!again && !isDue(await vault.note<Saved>('saved'), ship, now())) return null;
    // Without an answer nobody knows whether what is on the device is the newest.
    if (!(await source.refresh())) return { complete: false, bytes: 0 };
    return source.save(planFor(ship, level, source.catalogue, now()), way);
  });
}
