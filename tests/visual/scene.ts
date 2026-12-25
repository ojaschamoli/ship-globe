// Ship view alone, for scene.mjs: measures what the graphics chip has drawn.
import { WebGLRenderer } from 'three';
import { Painter } from '../../src/ship3d/gpu';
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

/** The part of the two larger patches that is more white than not. */
async function white(waves: Waves): Promise<number> {
  const { renderer } = tools();
  const { size } = waves;
  let sum = 0;
  for (const c of [0, 1]) {
    const target = waves.uniforms[`uMoved${c}`].value.renderTarget;
    const raw = new Uint16Array(size * size * 4);
    renderer.readRenderTargetPixels(target, 0, 0, size, size, raw, undefined, 0);
    // Half precision: 0x3800 is one half.
    for (let i = 3; i < raw.length; i += 4) if (raw[i] >= 0x3800) sum++;
  }
  return sum / (size * size);
}

declare global {
  interface Window {
    scene: typeof scene;
  }
}
window.scene = scene;
