import { passTime, wayText, whereText } from '../ui/starlink-text';
import type { Pass } from './passes';

const MINUTE = 60_000;
/** So long before a satellite comes, the owner is told. */
const BEFORE = 10 * MINUTE;

/** A notice from the device, also while the app is closed. Anyone can read it on a locked screen, so it says nothing about the ship. */
export interface Alert {
  at: number;
  /** After this the notice would come too late, and goes away. */
  until: number;
  title: string;
  text: string;
}

/**
 * When to tell the owner of a satellite that can be seen without binoculars.
 * @param course of the ship at that time, or null when the owner is not on a ship under way
 * @param shipTime minutes that the clocks on board are ahead of UTC, if the owner has set them
 */
export function alertsFor(passes: readonly Pass[], course: (ms: number) => number | null, shipTime: number | null, now: number): Alert[] {
  return passes
    .filter(({ easy, at }) => easy && at - BEFORE > now)
    .map((pass) => {
      const { at, until, train, top } = pass;
      const { time } = passTime(at, now, null);
      const onBoard = shipTime === null ? '' : `${passTime(at + shipTime * MINUTE, now, null).time} ship time. `;
      return { at: at - BEFORE, until, title: `${train ? 'Starlink train' : 'Bright satellite'} at ${time} UTC`, text: `${onBoard}${whereText(top, course(at))}. ${wayText(pass)}.` };
    });
}
