import { registerPlugin } from '@capacitor/core';
import type { Level } from '../weather/plan';

/** How much of the forecast is saved every few hours, or that the owner wants to ask for it. */
export type Saving = Level | 'asked';

/** The last time that Android let the app save while it was closed. */
export interface ClosedRun {
  at: number;
  /** Null when it went well. Otherwise 'running', 'no position', 'cut off', 'too slow', 'stopped', or an error in its own words. */
  trouble: string | null;
  /** What was loaded. 0 when the last save was still good. */
  bytes: number;
  seconds: number;
}

/** The part of Android that saves the forecast while the app is closed. */
export interface SaverSource {
  /** From now on it saves like this. */
  plan(saving: Saving): Promise<void>;
  /** On a WiFi, or a cable, that does not lead to a SIM card. */
  wifi(): Promise<boolean>;
  last(): Promise<ClosedRun | null>;
  /** Tries it in a minute. By then the owner has closed the app. */
  test(): Promise<void>;
}

interface SaverPlugin {
  plan(options: { saving: Saving }): Promise<void>;
  wifi(): Promise<{ wifi: boolean }>;
  last(): Promise<{ last: ClosedRun | null }>;
  test(): Promise<void>;
}

export function openSaver(): SaverSource {
  const plugin = registerPlugin<SaverPlugin>('Saver');
  return {
    plan: (saving) => plugin.plan({ saving }),
    wifi: async () => (await plugin.wifi()).wifi,
    last: async () => (await plugin.last()).last,
    test: () => plugin.test(),
  };
}

/** A browser cannot save while the page is closed. */
export const browserSaver = (): SaverSource => ({
  plan: async () => {},
  wifi: async () => navigator.onLine,
  last: async () => null,
  test: async () => {},
});
