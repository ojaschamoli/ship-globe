import { CapacitorHttp } from '@capacitor/core';
import type { Get } from '../starlink/supply';
import { inApp } from './app';

/** Longer than this, nothing comes any more. In milliseconds. */
const CONNECT = 20_000;
const READ = 60_000;

/** Gets a text from the internet. In the app, Android does it: a page may only read what a server opens to all pages. */
export const download: Get = async (url) => {
  if (!inApp) {
    const answer = await fetch(url, { signal: AbortSignal.timeout(CONNECT + READ) });
    return { status: answer.status, text: await answer.text() };
  }
  const { status, data } = await CapacitorHttp.get({ url, responseType: 'text', connectTimeout: CONNECT, readTimeout: READ });
  return { status, text: String(data) };
};
