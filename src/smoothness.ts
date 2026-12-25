import type { Clock } from './clock';
import type { Globe } from './globe';
import { zoomFor } from './map/journey';
import { LEVELS, SHIP_LEVELS, summary, type Quality } from './quality';
import type { ShipView } from './ship3d/view';

const wait = (ms: number): Promise<void> => new Promise((go) => setTimeout(go, ms));

/** Flies around a place through every kind of view for about 25 seconds and measures how smoothly it goes. */
export async function testSmoothness(globe: Globe, clock: Clock, { lon, lat }: { lon: number; lat: number }, quality: Quality, deck: Deck): Promise<string> {
  const { map, journey } = globe;
  const times: number[] = [];
  let running = true;
  let last = performance.now();
  const count = (now: number): void => {
    // A gap of a second is a locked screen, not a slow picture.
    if (now > last && now < last + 1000) times.push((now - last) / 1000);
    last = now;
    if (running) requestAnimationFrame(count);
  };
  // Listen first: on devices without animations the map arrives at once.
  const fly = async (go: () => void): Promise<void> => {
    const arrived = map.once('moveend');
    go();
    await arrived;
  };
  const linear = (t: number): number => t;

  globe.following = true;
  await fly(() => globe.toPlanet(lon - 60, lat * 0.5, 1200));
  last = performance.now();
  requestAnimationFrame(count);
  await fly(() => map.easeTo({ center: [lon, lat], zoom: zoomFor(journey.fit, lat), duration: 3000, easing: linear }));
  await fly(() => globe.toPlace(lon, lat));
  clock.play(true);
  await wait(4000);
  clock.goLive();
  await fly(() => globe.toPlace(lon, lat));
  await fly(() => globe.toPlanet(lon, lat));
  running = false;
  const ship = await testShipView(globe, clock, { lon, lat }, deck);

  const { average, slowest } = summary(times);
  const { width, height, clientWidth, clientHeight } = map.getCanvas();
  return [
    `${average} pictures a second on average, ${slowest} in the slowest moments`,
    `Quality ${LEVELS.length - quality.level} of ${LEVELS.length}`,
    `Ship view: ${ship}`,
    `Screen ${clientWidth} by ${clientHeight}, drawn at ${width} by ${height}`,
    `Graphics: ${graphicsName(map.getCanvas())}`,
  ].join('\n');
}

/** Ship view, and how to get there and back. */
interface Deck {
  view: ShipView;
  enter(): void;
  leave(): void;
}

/** Plays the forecast in Ship view for some seconds. */
async function testShipView(globe: Globe, clock: Clock, { lon, lat }: { lon: number; lat: number }, { view, enter, leave }: Deck): Promise<string> {
  globe.putAt(lon, lat);
  await wait(300);
  enter();
  if (!view.open) return 'the ship is nowhere';
  // The first time, the ship has to be built.
  const until = performance.now() + 30_000;
  while (view.open && !view.covers && performance.now() < until) await wait(100);
  if (!view.covers) return 'did not start';
  await wait(1500);
  const times: number[] = [];
  const { onpicture } = view;
  view.onpicture = (seconds) => times.push(seconds);
  clock.play(true);
  await wait(6000);
  clock.goLive();
  view.onpicture = onpicture;
  const { average, slowest } = summary(times);
  const report = `${average} pictures a second on average, ${slowest} in the slowest moments, quality ${SHIP_LEVELS.length - view.level} of ${SHIP_LEVELS.length}`;
  leave();
  await wait(1000);
  return report;
}

function graphicsName(canvas: HTMLCanvasElement): string {
  const gl = canvas.getContext('webgl2');
  const names = gl?.getExtension('WEBGL_debug_renderer_info');
  return String((gl && names && gl.getParameter(names.UNMASKED_RENDERER_WEBGL)) || 'unknown');
}
