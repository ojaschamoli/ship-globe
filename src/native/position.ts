import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';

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
  recording: boolean;
  /** Add this to the device's clock to get the right time, in ms. */
  clockOffset: number;
  gps: 'ok' | 'searching' | 'off' | 'denied' | 'missing';
  satellites: { seen: number; used: number };
}

export interface PositionSource {
  watch(tell: (status: Status) => void): void;
  /** Does what is missing for GPS to work: asks for permission, or opens the right settings of the device. */
  allow(): Promise<void>;
  type(fix: Fix): Promise<void>;
}

interface PositionPlugin {
  status(): Promise<Status>;
  allow(): Promise<void>;
  type(fix: Fix): Promise<void>;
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
  };
}
