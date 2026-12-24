import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { Point } from '../ship/track';

/** Where the ship or its owner was at one moment. */
export interface Fix {
  /** True UTC in ms, also when the device's clock is wrong. */
  time: number;
  lat: number;
  lon: number;
  /** Metres. */
  accuracy: number;
  /** 0 when lying still, null when unknown. */
  speedKn: number | null;
  /** Degrees from north. Null when lying still or unknown. */
  course: number | null;
  source: 'gps' | 'typed';
}

export interface Status {
  mode: 'aboard' | 'ashore' | 'left';
  /** The last position of the ship. */
  ship: Fix | null;
  /** The owner's own position, when they are not on board. */
  me: Fix | null;
  /** Where the bow pointed when the ship last moved. */
  heading: number | null;
  /** The time of the newest position in the track. */
  saved: number | null;
  recording: boolean;
  /** Add this to the device's clock to get the right time, in ms. */
  clockOffset: number;
  gps: 'ok' | 'searching' | 'off' | 'denied' | 'missing';
  /** How many are in sight and in use, and how long the first position took in ms. */
  satellites: { seen: number; used: number; firstFixMs: number | null };
}

/** How often GPS worked while recording, in the last seven days. */
export interface Cabin {
  tries: number;
  found: number;
  longestGapMin: number;
}

export interface PositionSource {
  watch(tell: (status: Status) => void): void;
  /** Does what is missing for GPS to work: asks for permission, or opens the right settings of the device. */
  allow(): Promise<void>;
  type(fix: Fix): Promise<void>;
  /** Turns the recorder on or off. The first time, Android asks for what it needs. */
  record(on: boolean): Promise<void>;
  /** The ship's saved positions from a time on, oldest first. */
  track(since: number): Promise<Point[]>;
  cabin(): Promise<Cabin>;
}

interface PositionPlugin {
  status(): Promise<Status>;
  allow(): Promise<void>;
  type(fix: Fix): Promise<void>;
  record(options: { on: boolean }): Promise<void>;
  /** Every row is time, latitude, longitude, speed and course. */
  track(options: { since: number }): Promise<{ rows: [number, number, number, number | null, number | null][] }>;
  cabin(): Promise<Cabin>;
  addListener(event: 'status', tell: (status: Status) => void): Promise<PluginListenerHandle>;
}

/** The position from the device's own GPS chip. Only in the app. */
export function openPosition(): PositionSource {
  const plugin = registerPlugin<PositionPlugin>('Position');
  return {
    watch(tell) {
      void plugin.addListener('status', tell);
      void plugin.status().then(tell);
    },
    allow: () => plugin.allow(),
    type: (fix) => plugin.type(fix),
    record: (on) => plugin.record({ on }),
    track: async (since) => (await plugin.track({ since })).rows.map(([time, lat, lon, speedKn, course]) => ({ time, lat, lon, speedKn, course })),
    cabin: () => plugin.cabin(),
  };
}
