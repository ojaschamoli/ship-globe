import type { Saving } from './native/saver';
import type { LightChoice } from './ui/light';

/** What the owner chose. It stays on this device. */
export interface Settings {
  /**
   * Name of the ship. Shown on this screen only, never sent anywhere.
   * Null until the owner has been asked. Empty when they did not say.
   */
  ship: string | null;
  /** The owner has worked on this ship since then. 0 when it is the first one. */
  joined: number;
  /** The ships before, oldest first. Their times tell which part of the track is theirs. */
  former: { ship: string; from: number; until: number }[];
  /** The recorder was on when the owner left the last ship, so it goes on again on the next one. */
  record: boolean;
  /** How the forecast is saved. Null until the owner has chosen. */
  saving: Saving | null;
  /** Day, night or red screen. */
  light: LightChoice;
  /** The owner has read why the screen turns red. */
  redTold: boolean;
}

const PLACE = 'ship-globe';

function read(): Partial<Settings> {
  try {
    return JSON.parse(localStorage.getItem(PLACE) ?? '{}') as Partial<Settings>;
  } catch {
    return {};
  }
}

export const settings: Settings = { ship: null, joined: 0, former: [], record: false, saving: null, light: 'auto', redTold: false, ...read() };

export function choose(change: Partial<Settings>): void {
  Object.assign(settings, change);
  try {
    localStorage.setItem(PLACE, JSON.stringify(settings));
  } catch {
    // Without storage the choice lasts until the page closes.
  }
}

export const joinShip = (ship: string, now: number): void => choose({ ship, joined: now });

/** The owner no longer works on this ship. Its name stays, so that its track can still be found. */
export function leaveShip(now: number, record: boolean): void {
  const { ship, joined, former } = settings;
  choose({ ship: null, record, former: ship === null ? former : [...former, { ship, from: joined, until: now }] });
}
