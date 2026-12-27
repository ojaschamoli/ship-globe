import { addProtocol } from 'maplibre-gl';
import type { LightPictures } from '../map/light-layer';
import type { VoyageData } from '../ship/voyage';
import { type Chart, type ChartFile, readChart } from '../sky/chart';
import type { Places } from '../ui/find';
import { downloads } from '../ui/loading';
import { keepTrying } from './retry';
import { landFile, readPack } from './tilepack';
import { bytesOf, unpack } from './unpack';

const PLANET = 'data/planet/';

/** Fetches one of our own files, however long the connection takes to come back. */
const get = (path: string, tell: (trouble: boolean) => void, signal?: AbortSignal): Promise<ArrayBuffer> =>
  keepTrying(
    async () => {
      const res = await fetch(path, { signal });
      if (!res.ok) throw new Error(`${res.status} for ${path}`);
      return res.arrayBuffer();
    },
    { tell, signal },
  );

/** What the first picture needs. The loading screen shows how it gets on. */
const load = (name: string, signal?: AbortSignal): Promise<ArrayBuffer> => get(PLANET + name, downloads.one(), signal);

const packs = new Map<string, Promise<Map<string, Uint8Array>>>();

/** Coasts, borders and names. Each file is fetched once, when the map first needs it. */
function land(zoom: number): Promise<Map<string, Uint8Array>> {
  const name = landFile(zoom);
  const pack = packs.get(name) ?? load(name).then(unpack).then(readPack);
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
  const [lights, water, stars] = await Promise.all([picture('lights.webp', 'image/webp'), picture('water.png', 'image/png'), load('stars.json').then(bytesOf)]);
  return { lights, water, stars: stars.buffer };
}

/** The star chart and the Milky Way, for the Sky page. */
export async function loadSky(): Promise<{ chart: Chart; milky: ImageBitmap }> {
  const [chart, milky] = await Promise.all(['chart.json', 'milky.webp'].map((name) => get(`data/sky/${name}`, () => {})));
  return {
    chart: readChart(JSON.parse(new TextDecoder().decode(chart)) as ChartFile),
    milky: await createImageBitmap(new Blob([milky], { type: 'image/webp' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }),
  };
}

/** The ports and cities of the world, for Find. */
export async function loadPlaces(): Promise<Places> {
  return JSON.parse(new TextDecoder().decode(await get('data/places.json', () => {}))) as Places;
}

/** The chart with the sea lanes, for the worker that finds routes. */
export const loadLanes = (): Promise<ArrayBuffer> => get('data/lanes.json', () => {});

export async function loadVoyage(): Promise<VoyageData> {
  return JSON.parse(new TextDecoder().decode(await load('voyage.json'))) as VoyageData;
}
