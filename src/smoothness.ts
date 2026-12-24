import type { Clock } from './clock';
import type { Globe } from './globe';
import { zoomFor } from './map/journey';
import { LEVELS, summary, type Quality } from './quality';
import type { Voyage } from './ship/voyage';

/** Flies through every kind of view for about 12 seconds and measures how smoothly it goes. */
export async function testSmoothness(globe: Globe, clock: Clock, voyage: Voyage, quality: Quality): Promise<string> {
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
  const { lon, lat } = voyage.at(clock.time);
  const linear = (t: number): number => t;

  globe.following = true;
  await fly(() => globe.toPlanet(lon - 60, lat * 0.5, 1200));
  last = performance.now();
  requestAnimationFrame(count);
  await fly(() => map.easeTo({ center: [lon, lat], zoom: zoomFor(journey.fit, lat), duration: 3000, easing: linear }));
  await fly(() => globe.toPlace(lon, lat));
  clock.play(true);
  await new Promise((go) => setTimeout(go, 4000));
  clock.goLive();
  await fly(() => globe.toPlace(lon, lat));
  await fly(() => globe.toPlanet(lon, lat));
  running = false;

  const { average, slowest } = summary(times);
  const { width, height, clientWidth, clientHeight } = map.getCanvas();
  return [
    `${average} pictures a second on average, ${slowest} in the slowest moments`,
    `Quality ${LEVELS.length - quality.level} of ${LEVELS.length}`,
    `Screen ${clientWidth} by ${clientHeight}, drawn at ${width} by ${height}`,
    `Graphics: ${graphicsName(map.getCanvas())}`,
  ].join('\n');
}

function graphicsName(canvas: HTMLCanvasElement): string {
  const gl = canvas.getContext('webgl2');
  const names = gl?.getExtension('WEBGL_debug_renderer_info');
  return String((gl && names && gl.getParameter(names.UNMASKED_RENDERER_WEBGL)) || 'unknown');
}
