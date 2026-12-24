import { addProtocol } from 'maplibre-gl';
import type { LightPictures } from '../map/light-layer';
import type { VoyageData } from '../ship/voyage';
import { downloads } from '../ui/loading';
import { keepTrying } from './retry';
import { landFile, readPack } from './tilepack';

const PLANET = 'data/planet/';

/** Fetches one of our own files, however long the connection takes to come back. */
const load = (name: string, signal?: AbortSignal): Promise<ArrayBuffer> =>
  keepTrying(
    async () => {
      const res = await fetch(PLANET + name, { signal });
      if (!res.ok) throw new Error(`${res.status} for ${name}`);
      return res.arrayBuffer();
    },
    { tell: downloads.one(), signal },
  );

/** Newer browsers have this. It is much faster than a loop, so the picture does not stop. */
const { fromBase64 } = Uint8Array as { fromBase64?: (text: string) => Uint8Array<ArrayBuffer> };

/** Page hosts serve common file types only, so other data travels as text inside JSON. */
async function loadData(name: string): Promise<ArrayBuffer> {
  const { data } = JSON.parse(new TextDecoder().decode(await load(name))) as { data: string };
  if (fromBase64) return fromBase64(data).buffer;
  const text = atob(data);
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return bytes.buffer;
}

async function gunzip(data: ArrayBuffer): Promise<ArrayBuffer> {
  return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

const packs = new Map<string, Promise<Map<string, Uint8Array>>>();

/** Coasts, borders and names. Each file is fetched once, when the map first needs it. */
function land(zoom: number): Promise<Map<string, Uint8Array>> {
  const name = landFile(zoom);
  const pack = packs.get(name) ?? loadData(name).then(gunzip).then(readPack);
  packs.set(name, pack);
  return pack;
}

/** Lets the map ask for own://photo/z/x/y and own://land/z/x/y, and wait out a lost connection. */
export function serveTiles(): void {
  addProtocol('own', async ({ url }, { signal }) => {
    const [, kind, tile] = /^own:\/\/(\w+)\/(.+)$/.exec(url)!;
    if (kind === 'photo') return { data: await load(`photo/${tile}.webp`, signal) };
    const bytes = (await land(Number(tile.split('/')[0]))).get(tile);
    // The map takes ownership of what it gets, so hand out a copy.
    return { data: bytes ? (bytes.slice().buffer as ArrayBuffer) : new ArrayBuffer(0) };
  });
}

export async function loadPictures(): Promise<LightPictures> {
  const picture = async (name: string, type: string) =>
    createImageBitmap(new Blob([await load(name)], { type }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const [lights, water, stars] = await Promise.all([picture('lights.webp', 'image/webp'), picture('water.png', 'image/png'), loadData('stars.json')]);
  return { lights, water, stars };
}

export async function loadVoyage(): Promise<VoyageData> {
  return JSON.parse(new TextDecoder().decode(await load('voyage.json'))) as VoyageData;
}
