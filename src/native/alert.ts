import { registerPlugin } from '@capacitor/core';
import type { Alert } from '../starlink/alerts';

/** The part of Android that tells the owner of something at a certain time, also while the app is closed. */
export interface AlertSource {
  /** These take the place of all earlier ones. */
  set(alerts: Alert[]): Promise<void>;
  /** Asks the owner whether the app may show notices. False when it may not. */
  allow(): Promise<boolean>;
}

interface AlertPlugin {
  set(options: { alerts: Alert[] }): Promise<void>;
  allow(): Promise<{ allowed: boolean }>;
}

export function openAlerts(): AlertSource {
  const plugin = registerPlugin<AlertPlugin>('Alert');
  return {
    set: (alerts) => plugin.set({ alerts }),
    allow: async () => (await plugin.allow()).allowed,
  };
}
