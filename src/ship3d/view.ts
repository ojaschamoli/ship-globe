import { LinearSRGBColorSpace, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three';
import { Painter } from './gpu';
import { systemsOf, type SeaState } from './sea-state';
import { Sky, type Clouds } from './sky';
import { Water } from './water';
import { Waves, type WaveSize } from './waves';

/** What there is to see at one time and place. */
export interface Moment {
  ms: number;
  lon: number;
  lat: number;
  course: number;
  speedKn: number;
  /** Null when there is no forecast for this time. */
  sea: SeaState | null;
  clouds: Clouds;
  rain: number;
}

const CALM: SeaState = { windKn: 4, windFrom: 0, waves: { metres: 0.15, seconds: 3 }, swell: null };
const KNOT = 0.514444;

export class ShipView {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(40, 1, 1, 60_000);
  readonly sky: Sky;
  readonly waves: Waves;
  readonly water: Water;
  private readonly painter: Painter;
  private moment: Moment | null = null;
  private sea: SeaState = CALM;
  private way: [number, number] = [0, 0];
  private readonly ahead = new Vector3();

  /** @param stars the star file */
  constructor(canvas: HTMLCanvasElement, stars: Uint8Array | null, size: WaveSize = 128) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    // The shaders write what the screen shows, see tone.ts.
    this.renderer.outputColorSpace = LinearSRGBColorSpace;
    this.painter = new Painter(this.renderer);
    this.sky = new Sky(this.painter, stars);
    this.waves = new Waves(this.painter, size);
    this.water = new Water(this.painter, this.waves, this.sky);
    this.scene.add(this.sky.group, this.water.group);
  }

  resize(width: number, height: number, ratio: number): void {
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.sky.pixel = ratio;
  }

  set(moment: Moment): void {
    const { ms, lon, lat, course, speedKn, clouds, rain } = (this.moment = moment);
    this.sea = moment.sea ?? CALM;
    const { windKn, windFrom } = this.sea;
    const [speed, a] = [speedKn * KNOT, (course * Math.PI) / 180];
    this.way = [Math.sin(a) * speed, -Math.cos(a) * speed];
    this.waves.set(systemsOf(this.sea), windKn);
    this.sky.set({ ms, lon, lat, clouds, rain, windKn, windFrom, way: this.way });
  }

  /** The first picture, complete at once. */
  async start(size: 'quick' | 'fine' = 'quick'): Promise<void> {
    for (let i = 0; i < 8; i++) this.waves.update(0.5);
    await this.sky.finish(size, this.camera.getWorldDirection(this.ahead));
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
    const a = (this.sea.windFrom * Math.PI) / 180;
    water.update(camera, this.moment.rain, [-Math.sin(a) * this.sea.windKn, Math.cos(a) * this.sea.windKn]);
    renderer.render(this.scene, camera);
  }

  dispose(): void {
    for (const part of [this.water, this.waves, this.sky, this.painter, this.renderer]) part.dispose();
  }
}
