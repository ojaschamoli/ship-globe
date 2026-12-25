import type { Saving } from './native/saver';

/** What the owner chose. It stays on this device. */
export interface Settings {
  /**
   * Name of the ship. Shown on this screen only, never sent anywhere.
   * Null until the owner has been asked. Empty when they did not say.
   */
  ship: string | null;
  /** How the forecast is saved. Null until the owner has chosen. */
  saving: Saving | null;
}

const PLACE = 'ship-globe';

function read(): Partial<Settings> {
  try {
    return JSON.parse(localStorage.getItem(PLACE) ?? '{}') as Partial<Settings>;
  } catch {
    return {};
  }
}

export const settings: Settings = { ship: null, saving: null, ...read() };

export function choose(change: Partial<Settings>): void {
  Object.assign(settings, change);
  try {
    localStorage.setItem(PLACE, JSON.stringify(settings));
  } catch {
    // Without storage the choice lasts until the page closes.
  }
}
