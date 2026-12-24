import { addProtocol } from 'maplibre-gl';
import type { LightPictures } from '../map/light-layer';
import type { VoyageData } from '../ship/voyage';
import { gunzip } from './pack';
import { readPack } from './tilepack';

const PLANET = 'data/planet/';

/** Fetches one of our own files, and tries again if the connection drops. */
async function load(name: string): Promise<ArrayBuffer> {
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(PLANET + name);
      if (!res.ok) throw new Error(`${res.status} for ${name}`);
      return await res.arrayBuffer();
    } catch (error) {
      if (attempt === 5) throw error;
      await new Promise((go) => setTimeout(go, 800 * 2 ** attempt));
    }
  }
}

const once = <T>(make: () => Promise<T>): (() => Promise<T>) => {
  let made: Promise<T> | undefined;
  return () => (made ??= make());
};

const packs = {
  photo: once(async () => readPack(await load('photo.pack'))),
  detail: once(async () => readPack(await load('photo-detail.pack'))),
  land: once(async () => readPack((await gunzip(await load('land.pack'))).buffer as ArrayBuffer)),
};

/** Lets the map read tiles out of our packed files: pack://photo/z/x/y and pack://land/z/x/y. */
export function servePacks(): void {
  addProtocol('pack', async ({ url }) => {
    const [, kind, tile] = /^pack:\/\/(\w+)\/(.+)$/.exec(url)!;
    const pack = await (kind === 'land' ? packs.land() : tile.startsWith('4/') ? packs.detail() : packs.photo());
    const bytes = pack.get(tile);
    // The map takes ownership of what it gets, so hand out a copy.
    return { data: bytes ? (bytes.slice().buffer as ArrayBuffer) : new ArrayBuffer(0) };
  });
}

export async function loadPictures(): Promise<LightPictures> {
  const picture = async (name: string, type: string) =>
    createImageBitmap(new Blob([await load(name)], { type }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const [lights, water, stars] = await Promise.all([picture('lights.webp', 'image/webp'), picture('water.png', 'image/png'), load('stars.bin')]);
  return { lights, water, stars };
}

export async function loadVoyage(): Promise<VoyageData> {
  return JSON.parse(new TextDecoder().decode(await load('voyage.json'))) as VoyageData;
}
