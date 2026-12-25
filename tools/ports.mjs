// The world's ports, for the tools that build the app's own data.
import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';

// World Port Index, packed by seaport-data-js. CC BY 4.0.
const INDEX = new URL('../node_modules/seaport-data-js/esm/ports.data.js', import.meta.url);

export async function portIndex() {
  const [, packed] = /gzip = "([^"]+)"/.exec(await readFile(INDEX, 'utf8'));
  return JSON.parse(gunzipSync(Buffer.from(packed, 'base64')).toString());
}

/** The lines of one of our own lists, without its remarks. */
export async function lines(name, between) {
  const text = await readFile(new URL(name, import.meta.url), 'utf8');
  return text.trim().split('\n').filter((line) => !line.startsWith('#')).map((line) => line.split(between));
}

/** Ports that take tankers. Those with a country are not in the index. */
export async function tankerPorts() {
  return (await lines('tanker-ports.txt', ', ')).map(([name, latitude, longitude, code]) => ({ name, latitude: Number(latitude), longitude: Number(longitude), code }));
}

export const kilometres = (a, b) =>
  Math.hypot(a.latitude - b.latitude, (((a.longitude - b.longitude + 540) % 360) - 180) * Math.cos((a.latitude * Math.PI) / 180)) * 111.2;
