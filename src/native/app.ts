import { App } from '@capacitor/app';
import { Capacitor, SystemBars } from '@capacitor/core';

/** True in the Android app, false in a browser. */
export const inApp = Capacitor.isNativePlatform();

/** Android's Back button. When the handler has nothing left to go back to, the app makes way for the one before it. */
export function onBack(handler: () => boolean): void {
  if (!inApp) return;
  void App.addListener('backButton', () => {
    if (!handler()) void App.minimizeApp();
  });
}

/** Android's own bars at the top and the bottom. Hidden, they come back with a swipe from the edge. */
export function showBars(on: boolean): void {
  if (inApp) SystemBars[on ? 'show' : 'hide']().catch(() => {});
}

export async function appVersion(): Promise<string> {
  if (!inApp) return 'in a browser';
  const { version, build } = await App.getInfo();
  return `${version} (${build})`;
}
