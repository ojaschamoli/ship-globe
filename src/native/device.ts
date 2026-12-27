import { registerPlugin } from '@capacitor/core';

/** What this device can do. */
export interface Facts {
  model: string;
  android: string;
  memoryGb: number;
  /** Version of the browser part that draws the page. */
  webView: string;
  gps: boolean;
  gyroscope: boolean;
  /** Knows how it is held without using the compass. */
  rotation: boolean;
  camera: boolean;
  /** Degrees over the longer side of the picture of the main camera, or null when Android does not know. */
  lens: number | null;
  /** False while Android may stop the recorder to save the battery. */
  unrestricted: boolean;
}

/** How the device is connected. */
export interface Net {
  /** A cable counts as WiFi. */
  by: 'wifi' | 'sim' | 'other' | 'none';
  /** Android has found the internet behind it. */
  internet: boolean;
}

export interface DeviceSource {
  facts(): Promise<Facts>;
  net(): Promise<Net>;
  /** Opens Android's question about running without battery limits. */
  unrestrict(): Promise<void>;
  /** Keeps the screen on, or lets it go dark again as usual. */
  awake(options: { on: boolean }): Promise<void>;
}

export const openDevice = (): DeviceSource => registerPlugin<DeviceSource>('Device');

/** Stands in for the device when the page runs in a browser. */
export const browserDevice = (): DeviceSource => ({
  facts: async () => ({ model: 'Browser', android: 'none', memoryGb: 0, webView: /Chrome\/([\d.]+)/.exec(navigator.userAgent)?.[1] ?? 'unknown', gps: true, gyroscope: true, rotation: true, camera: true, lens: null, unrestricted: true }),
  net: async () => ({ by: navigator.onLine ? 'other' : 'none', internet: navigator.onLine }),
  unrestrict: async () => {},
  awake: async () => {},
});

/**
 * Listens to how fast the device is being turned.
 * @param tell gets degrees a second
 * @returns stops listening
 */
export function onTurning(tell: (speed: number) => void): () => void {
  const listener = ({ rotationRate }: DeviceMotionEvent): void => {
    if (rotationRate?.alpha != null) tell(Math.hypot(rotationRate.alpha, rotationRate.beta ?? 0, rotationRate.gamma ?? 0));
  };
  addEventListener('devicemotion', listener);
  return () => removeEventListener('devicemotion', listener);
}
