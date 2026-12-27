import type { Saving } from './native/saver';
import type { SavedRoute } from './route/passage';
import { USUAL_PAINT, USUAL_SIZE, type HullPaint, type ShipSize } from './ship3d/look';
import type { LightChoice } from './ui/light';

/** A ship the owner has worked on. Its times tell which part of the track is its own. */
export interface FormerShip {
  ship: string;
  from: number;
  until: number;
  /** Missing in what the first versions of the app have saved. */
  size?: ShipSize;
  paint?: HullPaint;
}

/** What the owner chose. It stays on this device. */
export interface Settings {
  /**
   * Name of the ship. Shown on this screen only, never sent anywhere.
   * Null until the owner has been asked. Empty when they did not say.
   */
  ship: string | null;
  /** The owner has worked on this ship since then. 0 when it is the first one. */
  joined: number;
  /** For the 3D ship: its size, the colour of its hull, and whether it lies deep with cargo. */
  size: ShipSize;
  paint: HullPaint;
  laden: boolean;
  /** The ships before, oldest first. */
  former: FormerShip[];
  /** The recorder was on when the owner left the last ship, so it goes on again on the next one. */
  record: boolean;
  /** How the forecast is saved. Null until the owner has chosen. */
  saving: Saving | null;
  /** Day, night or red screen. */
  light: LightChoice;
  /** The owner has read why the screen turns red. */
  redTold: boolean;
  /** They know how to walk around the ship. */
  walked: boolean;
  /** Where the ship is bound for, and the likely way there. */
  route: SavedRoute | null;
  /** Passages to stay out of, on every route. */
  avoid: { suez: boolean; panama: boolean };
  /** Minutes that the clocks on board are ahead of UTC. Null until the owner has set them. */
  shipTime: number | null;
  /** What is behind the lines on the Sky page. */
  sky: 'dark' | 'camera';
  /** The owner wants a notice before a satellite that is easy to see. */
  alert: boolean;
  /** What is on this device was last saved to a file then. */
  backedUp: number | null;
  /** The reminder of a backup rests until then. */
  backupLater: number;
}

const PLACE = 'ship-globe';

function read(): Partial<Settings> {
  try {
    return JSON.parse(localStorage.getItem(PLACE) ?? '{}') as Partial<Settings>;
  } catch {
    return {};
  }
}

const USUAL = { size: USUAL_SIZE, paint: USUAL_PAINT, laden: true };

/** Before the owner has chosen anything. */
export const FIRST: Settings = { ship: null, joined: 0, ...USUAL, former: [], record: false, saving: null, light: 'auto', redTold: false, walked: false, route: null, avoid: { suez: false, panama: false }, shipTime: null, sky: 'dark', alert: false, backedUp: null, backupLater: 0 };

export const settings: Settings = { ...FIRST, ...read() };

export function choose(change: Partial<Settings>): void {
  Object.assign(settings, change);
  try {
    localStorage.setItem(PLACE, JSON.stringify(settings));
  } catch {
    // Without storage the choice lasts until the page closes.
  }
}

export const joinShip = (ship: string, now: number): void => choose({ ...USUAL, ship, joined: now });

/** The owner no longer works on this ship. Its name and its look stay, so that its voyages can still be seen. */
export function leaveShip(now: number, record: boolean): void {
  const { ship, joined, former, size, paint } = settings;
  choose({ ship: null, record, route: null, former: ship === null ? former : [...former, { ship, from: joined, until: now, size, paint }] });
}
