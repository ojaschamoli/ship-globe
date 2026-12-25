import { LinearSRGBColorSpace, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three';
import type { Camera } from './flight';
import { compile, Painter } from './gpu';
import { hullOf } from './hull';
import type { ShipLook } from './look';
import type { Moment } from './moment';
import { Tanker } from './paint';
import { systemsOf } from './sea-state';
import { Sky } from './sky';
import { Sway } from './sway';
import type { Model } from './tanker';
import { wakeUniforms } from './wake';
import { Water } from './water';
import { Waves, type WaveSize } from './waves';

const KNOT = 0.514444;

/** Waits until there is time for the next piece of work. */
export type Pause = () => Promise<unknown>;
const atOnce: Pause = async () => {};

function build(look: ShipLook): Promise<Model> {
  const worker = new Worker(new URL('./tanker.worker.ts', import.meta.url), { type: 'module' });
  return new Promise<Model>((done, failed) => {
    worker.onmessage = ({ data }) => done(data);
    worker.onerror = ({ message }) => failed(new Error(message));
    worker.postMessage(look);
  }).finally(() => worker.terminate());
}

/** The ship in its sea, under its sky. */
export class ShipScene {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(40, 1, 1, 60_000);
  readonly sky: Sky;
  readonly waves: Waves;
  readonly water: Water;
  private readonly painter: Painter;
  private readonly wake = wakeUniforms();
  private tanker: Tanker | null = null;
  private sway: Sway | null = null;
  private draught = 0;
  private asking = false;
  private screen: [height: number, ratio: number] = [1, 1];
  private moment: Moment | null = null;
  private way: [number, number] = [0, 0];
  private readonly ahead = new Vector3();

  /** @param stars the star file */
  constructor(canvas: HTMLCanvasElement, stars: Uint8Array | null, size: WaveSize = 128) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    // The shaders write what the screen shows, see tone.ts.
    this.renderer.outputColorSpace = LinearSRGBColorSpace;
    this.renderer.setClearColor(0, 0);
    this.painter = new Painter(this.renderer);
    this.sky = new Sky(this.painter, stars);
    this.waves = new Waves(this.painter, size);
    this.water = new Water(this.painter, this.waves, this.sky, this.wake);
    this.scene.add(this.sky.group, this.water.group);
  }

  /** What every picture needs, whatever the weather and the ship. Takes seconds, most of them while the graphics chip compiles. */
  async prepare(pause: Pause = atOnce): Promise<void> {
    const { painter, sky, waves, water, renderer, scene, camera } = this;
    await painter.warm([...sky.materials, ...waves.materials, ...water.materials]);
    await compile(renderer, scene, camera);
    await pause();
    sky.prepare();
    await pause();
    water.prepare();
  }

  resize(width: number, height: number, ratio: number): void {
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.sky.pixel = ratio;
    this.screen = [height * ratio, ratio];
  }

  /** Builds the ship. Until it is there, the last one stays. */
  async setShip(look: ShipLook & { laden: boolean }, pause: Pause = atOnce): Promise<void> {
    const model = await build(look);
    const tanker = new Tanker(this.painter, hullOf(look), model, this.sky, this.wake);
    tanker.name(look.name);
    await tanker.prepare(pause);
    this.removeShip();
    tanker.launch();
    this.tanker = tanker;
    this.scene.add(tanker.group);
    this.load(look.laden);
  }

  /** From where the ship is seen. */
  look({ eye, heading, down }: Camera): void {
    this.camera.position.set(...eye);
    this.camera.rotation.set(-down, -heading, 0, 'YXZ');
  }

  /** How the ship lies now: metres up, and degrees bow up and starboard side up. */
  get stance(): number[] {
    const { heave = 0, pitch = 0, roll = 0 } = this.sway ?? {};
    return [heave, (pitch * 180) / Math.PI, (roll * 180) / Math.PI];
  }

  /** With cargo the ship lies deep, without it high. */
  load(laden: boolean): void {
    if (!this.tanker) return;
    const { hull } = this.tanker;
    this.draught = laden ? hull.draught.laden : hull.draught.ballast;
    this.sway = new Sway(hull, this.draught);
  }

  private removeShip(): void {
    if (!this.tanker) return;
    this.scene.remove(this.tanker.group);
    this.tanker.dispose();
    this.tanker = this.sway = null;
  }

  set(moment: Moment): void {
    const { ms, lon, lat, course, speedKn, sea, clouds, rain } = (this.moment = moment);
    const { windKn, windFrom } = sea;
    const [speed, a] = [speedKn * KNOT, (course * Math.PI) / 180];
    this.way = [Math.sin(a) * speed, -Math.cos(a) * speed];
    this.waves.set(systemsOf(sea), windKn);
    this.sky.set({ ms, lon, lat, clouds, rain, windKn, windFrom, way: this.way });
  }

  /** Gets everything ready for the first picture. */
  async start(size: 'quick' | 'fine' = 'quick', pause?: Pause): Promise<void> {
    for (let i = 0; i < 8; i++) this.waves.update(0.5);
    if (this.sway) {
      this.sway.feel(await this.waves.heights(this.along(this.sway)));
      this.sway.settle();
    }
    await this.sky.finish(size, this.camera.getWorldDirection(this.ahead), pause);
  }

  /**
   * @param running the forecast plays, or is being moved
   * @param share of the usual work on the sky
   */
  draw(seconds: number, running: boolean, share = 1): void {
    if (!this.moment) return;
    const { waves, water, sky, camera, renderer } = this;
    waves.sailed.east += this.way[0] * seconds;
    waves.sailed.south += this.way[1] * seconds;
    waves.update(seconds);
    camera.updateMatrixWorld();
    sky.update(seconds, share, running, camera.getWorldDirection(this.ahead));
    this.sail(seconds);
    const { sea: { windKn, windFrom }, rain } = this.moment;
    const a = (windFrom * Math.PI) / 180;
    water.update(camera, rain, [-Math.sin(a) * windKn, Math.cos(a) * windKn]);
    renderer.render(this.scene, camera);
  }

  /** Moves the ship with the drawn waves, and draws what the water shows of it. */
  private sail(seconds: number): void {
    const { tanker, sway, moment, camera, renderer } = this;
    if (!tanker || !sway || !moment) return;
    const { course, speedKn, rain } = moment;
    if (!this.asking) {
      this.asking = true;
      // Without an answer the graphics chip was taken away, and the view starts anew.
      void this.waves.heights(this.along(sway)).then((heights) => {
        this.asking = false;
        this.sway?.feel(heights);
      }, () => {});
    }
    sway.step(seconds);
    tanker.update(seconds, { heading: course, draught: this.draught, heave: sway.heave, pitch: sway.pitch, roll: sway.roll, speedKn }, rain, camera, this.screen);
    const { width, height } = renderer.domElement;
    tanker.reflect(camera, width, height);
  }

  /** The places along the hull, in metres to the east and to the south. */
  private along({ points }: Sway): [number, number][] {
    const a = ((this.moment?.course ?? 0) * Math.PI) / 180;
    return points.map(([x, ahead]) => [x * Math.cos(a) + ahead * Math.sin(a), x * Math.sin(a) - ahead * Math.cos(a)]);
  }

  dispose(): void {
    this.removeShip();
    for (const part of [this.water, this.waves, this.sky, this.painter, this.renderer]) part.dispose();
  }
}
