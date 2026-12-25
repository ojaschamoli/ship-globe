import { LinearSRGBColorSpace, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three';
import { Painter } from './gpu';
import { hullOf } from './hull';
import { Tanker } from './paint';
import { systemsOf, type SeaState } from './sea-state';
import { Sky, type Clouds } from './sky';
import { Sway } from './sway';
import { buildTanker, type HullPaint } from './tanker';
import { wakeUniforms } from './wake';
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

/** The owner's ship. */
export interface ShipLook {
  length: number;
  beam: number;
  paint: HullPaint;
  /** Stands on the bow and the stern. Empty for none. */
  name: string;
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
  private readonly wake = wakeUniforms();
  private tanker: Tanker | null = null;
  private sway: Sway | null = null;
  private draught = 0;
  private asking = false;
  private screen: [height: number, ratio: number] = [1, 1];
  private moment: Moment | null = null;
  private sea: SeaState = CALM;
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

  resize(width: number, height: number, ratio: number): void {
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.sky.pixel = ratio;
    this.screen = [height * ratio, ratio];
  }

  /** Builds the ship. Takes a moment, so only when it has changed. */
  setShip({ length, beam, paint, name }: ShipLook, laden: boolean): void {
    this.removeShip();
    const hull = hullOf({ length, beam });
    this.tanker = new Tanker(this.painter, hull, buildTanker(hull, paint), this.sky, this.wake);
    this.tanker.name(name);
    this.scene.add(this.tanker.group);
    this.load(laden);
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
    if (this.sway) {
      this.sway.feel(await this.waves.heights(this.along(this.sway)));
      this.sway.settle();
    }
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
    this.sail(seconds);
    const a = (this.sea.windFrom * Math.PI) / 180;
    water.update(camera, this.moment.rain, [-Math.sin(a) * this.sea.windKn, Math.cos(a) * this.sea.windKn]);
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
