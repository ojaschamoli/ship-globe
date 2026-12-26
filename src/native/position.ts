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

/** Where the owner is. Left means that they no longer work on this ship. */
export type Mode = 'aboard' | 'ashore' | 'left';

/** GPS looks fake: the ship would have jumped, or be too fast, or the time from GPS is wrong. */
export interface Doubt {
  why: 'jump' | 'speed' | 'time';
  since: number;
  /** How far the ship would have jumped, in sea miles. Null when that is not why. */
  miles: number | null;
  /** What GPS says now. */
  lat: number;
  lon: number;
}

export interface Status {
  mode: Mode;
  /** The mode began then. */
  since: number;
  /** The last position of the ship. */
  ship: Fix | null;
  /** The owner's own position, when they are not on board. */
  me: Fix | null;
  /** What the device has decided by itself, or cannot decide. The owner can still answer it or take it back. */
  open: 'wentAshore' | 'sailed' | 'notSure' | 'stillAway' | null;
  /** Until GPS makes sense again, the ship stays at its last good position. Null when GPS makes sense. */
  doubt: Doubt | null;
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
  /** The owner says where they are. */
  choose(mode: Mode): Promise<void>;
  /** The device has told that the ship has sailed, but only its owner has gone. */
  notSailed(): Promise<void>;
  /** The owner has read what the device has decided, and it is right. */
  dismiss(): Promise<void>;
  /** The owner says that GPS is right, although it looks fake. */
  trust(): Promise<void>;
  /** Turns the recorder on or off. The first time, Android asks for what it needs. */
  record(on: boolean): Promise<void>;
  /** The ship's saved positions from a time on, oldest first. With an end, those of the ships before it as well. */
  track(since: number, until?: number): Promise<Point[]>;
  cabin(): Promise<Cabin>;
}

interface PositionPlugin {
  status(): Promise<Status>;
  allow(): Promise<void>;
  type(fix: Fix): Promise<void>;
  choose(options: { mode: Mode }): Promise<void>;
  notSailed(): Promise<void>;
  dismiss(): Promise<void>;
  trust(): Promise<void>;
  record(options: { on: boolean }): Promise<void>;
  /** Every row is time, latitude, longitude, speed and course. */
  track(options: { since: number; until?: number }): Promise<{ rows: [number, number, number, number | null, number | null][] }>;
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
    choose: (mode) => plugin.choose({ mode }),
    notSailed: () => plugin.notSailed(),
    dismiss: () => plugin.dismiss(),
    trust: () => plugin.trust(),
    record: (on) => plugin.record({ on }),
    track: async (since, until) => (await plugin.track({ since, until })).rows.map(([time, lat, lon, speedKn, course]) => ({ time, lat, lon, speedKn, course })),
    cabin: () => plugin.cabin(),
  };
}
