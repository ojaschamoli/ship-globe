// Ship view alone, for scene.mjs: shows it in any weather, and measures what the graphics chip has drawn.
import { DataUtils, MathUtils, WebGLRenderer } from 'three';
import { Painter } from '../../src/ship3d/gpu';
import type { ShipLook } from '../../src/ship3d/look';
import type { Moment } from '../../src/ship3d/moment';
import { ShipScene } from '../../src/ship3d/scene';
import { systemsOf, type SeaState } from '../../src/ship3d/sea-state';
import { Waves, type WaveSize } from '../../src/ship3d/waves';

let bench: { renderer: WebGLRenderer; painter: Painter } | undefined;
const tools = () => (bench ??= ((renderer) => ({ renderer, painter: new Painter(renderer) }))(new WebGLRenderer()));

/** Places spread evenly over the largest patch, but never in line, so that they do not follow the smaller ones. */
const places = Array.from({ length: 4096 }, (_, i): [number, number] => [((i * 0.7548776662) % 1) * 1250, ((i * 0.5698402910) % 1) * 1250]);
const heightOf = (h: Float32Array) => 4 * Math.sqrt(h.reduce((s, v) => s + v * v, 0) / h.length);
const alike = (a: Float32Array, b: Float32Array) => {
  let [ab, aa, bb] = [0, 0, 0];
  a.forEach((v, i) => ((ab += v * b[i]), (aa += v * v), (bb += b[i] * b[i])));
  return ab / Math.sqrt(aa * bb);
};

const scene = {
  /** The significant height of the drawn sea, the part of it that is white, and how alike it is a moment later when moved along with its waves, and against them. */
  async sea(state: SeaState, size: WaveSize) {
    const { painter, renderer } = tools();
    const waves = new Waves(painter, size);
    const systems = systemsOf(state);
    waves.set(systems, state.windKn);
    for (let i = 0; i < 12; i++) waves.update(0.5);
    const before = await waves.heights(places);
    const main = systems.reduce((a, b) => (b.height > a.height ? b : a));
    const seconds = main.period / 5;
    const way = ((9.81 * main.period) / (2 * Math.PI)) * seconds;
    const [east, south] = [Math.sin((main.towards * Math.PI) / 180) * way, -Math.cos((main.towards * Math.PI) / 180) * way];
    waves.update(seconds);
    const moved = (sign: number) => waves.heights(places.map(([x, z]) => [x + sign * east, z + sign * south]));
    const [along, against] = [alike(before, await moved(1)), alike(before, await moved(-1))];
    // Sailing a whole patch leads to the same water again.
    waves.sailed.east = 1250 * 3;
    waves.update(0);
    const error = renderer.getContext().getError();
    const result = { height: heightOf(before), asked: waves.surface.height, foam: await white(waves), wanted: waves.surface.foam, along, against, error };
    waves.dispose();
    return result;
  },
};

/** One picture on the screen. */
interface Shot {
  moment: Moment;
  /** Where the eye is: degrees from north around the ship, metres away and up, and what it looks at. */
  eye: { around: number; far: number; up: number; at?: [number, number, number]; fov?: number };
  size?: WaveSize;
  ratio?: number;
  /** Brighter or darker than usual, in steps of the camera. */
  ev?: number;
  /** The sky as it is while time runs. */
  quick?: boolean;
  ship?: ShipLook & { laden: boolean };
}

let view: ShipScene | undefined;

async function look({ moment, eye, size = 128, ratio = 1, ev = 0, quick = false, ship }: Shot): Promise<object> {
  const file = await fetch('/public/data/planet/stars.json').then((r) => r.json());
  const stars = Uint8Array.from(atob(file.data), (c) => c.charCodeAt(0));
  view?.dispose();
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'display:block;width:100vw;height:100vh';
  document.body.replaceChildren(canvas);
  const began = performance.now();
  view = new ShipScene(canvas, stars, size);
  view.resize(innerWidth, innerHeight, ratio);
  await view.prepare();
  view.set(moment);
  view.sky.bias = 2 ** ev;
  const { camera } = view;
  const a = (eye.around * Math.PI) / 180;
  camera.position.set(Math.sin(a) * eye.far, eye.up, -Math.cos(a) * eye.far);
  camera.fov = eye.fov ?? 40;
  camera.updateProjectionMatrix();
  camera.lookAt(...(eye.at ?? [0, 8, 0]));
  const built = performance.now();
  if (ship) await view.setShip(ship);
  view.renderer.getContext().finish();
  const shipMs = Math.round(performance.now() - built);
  await view.start(quick ? 'quick' : 'fine');
  for (let i = 0; i < 3; i++) view.draw(0.05, false, 0);
  const gl = view.renderer.getContext();
  gl.finish();
  return { ms: Math.round(performance.now() - began), shipMs, error: gl.getError(), triangles: view.renderer.info.render.triangles, exposure: view.sky.uniforms.uSkyMix.value.z, eye: view.sky.eye };
}

/**
 * Plays the forecast as the app does, and measures how bright each picture is.
 * @returns for each picture the mean of the screen, from 0 to 1, and some of the pictures side by side
 */
async function film({ moment, eye }: Shot, hours: number, perSecond: number): Promise<{ bright: number[]; ms: number[]; error: number; strip: string }> {
  await look({ moment, eye, quick: true });
  const show = view!;
  const { canvas } = show.renderer.domElement.getContext('webgl2')!;
  const small = new OffscreenCanvas(48, 30).getContext('2d', { willReadFrequently: true })!;
  const [bright, ms]: number[][] = [[], []];
  const fps = 30;
  const last = (hours / perSecond) * fps;
  const strip = document.createElement('canvas');
  [strip.width, strip.height] = [innerWidth * 6, innerHeight * 5];
  for (let i = 0; i <= last; i++) {
    const began = performance.now();
    show.set({ ...moment, ms: moment.ms + (i / fps) * perSecond * 3_600_000 });
    show.draw(1 / fps, true);
    small.drawImage(canvas, 0, 0, 48, 30);
    const k = (i * 29) / last;
    if (k % 1 < 29 / last) strip.getContext('2d')!.drawImage(canvas, (Math.floor(k) % 6) * innerWidth, Math.floor(k / 6) * innerHeight, innerWidth, innerHeight);
    const { data } = small.getImageData(0, 0, 48, 30);
    let sum = 0;
    for (let k = 0; k < data.length; k += 4) sum += data[k] + data[k + 1] + data[k + 2];
    bright.push(sum / (48 * 30 * 765));
    ms.push(performance.now() - began);
    // The light meter answers between two pictures, as it does in the app.
    await new Promise((done) => setTimeout(done, 0));
  }
  return { bright, ms, error: show.renderer.getContext().getError(), strip: strip.toDataURL('image/png').split(',')[1] };
}

/**
 * Walks slowly around the ship, or lets it lie in the waves, and cuts the same piece out of every picture.
 * @param cut left, top, width and height, in parts of the screen
 */
async function walk(shot: Shot, pictures: number, { degrees, seconds }: { degrees: number; seconds: number }, cut: [number, number, number, number]): Promise<{ error: number; strip: string; stance: number[][] }> {
  const ratio = shot.ratio ?? 1;
  await look(shot);
  const show = view!;
  const { camera } = show;
  const { canvas } = show.renderer.domElement.getContext('webgl2')!;
  const strip = document.createElement('canvas');
  const [x, y, w, h] = cut.map((v, i) => Math.round(v * ratio * (i % 2 ? innerHeight : innerWidth)));
  const across = Math.max(1, Math.floor(1900 / w));
  [strip.width, strip.height] = [w * across, h * Math.ceil(pictures / across)];
  const stance = [];
  for (let i = 0; i < pictures; i++) {
    const a = ((shot.eye.around + i * degrees) * Math.PI) / 180;
    camera.position.set(Math.sin(a) * shot.eye.far, shot.eye.up, -Math.cos(a) * shot.eye.far);
    camera.lookAt(...(shot.eye.at ?? [0, 8, 0]));
    // The heights of the water arrive between two pictures.
    for (let left = seconds; left > 1e-6; left -= 1 / 7) {
      await new Promise((done) => setTimeout(done, 0));
      show.draw(Math.min(left, 1 / 7), false, 0);
    }
    strip.getContext('2d')!.drawImage(canvas, x, y, w, h, (i % across) * w, Math.floor(i / across) * h, w, h);
    stance.push(show.stance);
  }
  return { error: show.renderer.getContext().getError(), strip: strip.toDataURL('image/png').split(',')[1], stance };
}

/** The part of the two larger patches that looks white. The net of bubbles in the water shader leaves little of what is less than a third white. */
async function white(waves: Waves): Promise<number> {
  const { renderer } = tools();
  const { size } = waves;
  let sum = 0;
  for (const c of [0, 1]) {
    const target = waves.uniforms[`uMoved${c}`].value.renderTarget;
    const raw = new Uint16Array(size * size * 4);
    renderer.readRenderTargetPixels(target, 0, 0, size, size, raw, undefined, 0);
    for (let i = 3; i < raw.length; i += 4) sum += MathUtils.smoothstep(DataUtils.fromHalfFloat(raw[i]), 0.3, 0.7);
  }
  return sum / (size * size);
}

declare global {
  interface Window {
    scene: typeof scene & { look: typeof look; film: typeof film; walk: typeof walk };
  }
}
window.scene = { ...scene, look, film, walk };
