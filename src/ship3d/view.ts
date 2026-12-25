import { Pace, SHIP_LEVELS, shipQuality, shipRatio, type Quality } from '../quality';
import { above, cameraAt, fly, type Camera } from './flight';
import { heavensAt } from './heavens';
import type { ShipLook } from './look';
import { nearer, type Moment } from './moment';
import { Orbit } from './orbit';
import type { ShipScene } from './scene';

/** How the map draws the ship: where its middle is, and how long it is, in points of the screen. */
export interface Icon {
  x: number;
  y: number;
  pixels: number;
}

/** The owner's ship, with or without cargo. */
export interface Ship extends ShipLook {
  laden: boolean;
}

/** Seconds of the flight down to the ship, of the way back up, and of the fading between map and view. */
const DOWN = 1.2;
const UP = 0.7;
const FADE = 0.3;
/** What is drawn follows the forecast this fast, in seconds. */
const FOLLOWS = 0.25;
/** After this many seconds of waiting, the owner should be told why. */
const PATIENCE = 0.5;
/** Degrees from the top to the bottom of the picture, as in the scene. */
const FOV = 40;

const smooth = (t: number): number => t * t * (3 - 2 * t);
const nextPicture = (): Promise<unknown> => new Promise((go) => requestAnimationFrame(go));

/**
 * The ship in the sea of the forecast, on a canvas of its own over the map.
 * three.js and the shaders are loaded only when the owner comes near.
 */
export class ShipView {
  /** The owner has pinched out as far as it goes. */
  onleave = (): void => {};
  /** This device could not draw it. */
  onfail = (): void => {};
  /** Hears after every picture how many seconds it took. */
  onpicture = (_seconds: number): void => {};
  /** The owner has walked around the ship. */
  onwalk = (): void => {};

  /** On the map, on the way down to the ship, there, or on the way back up. */
  private stage: 'away' | 'down' | 'here' | 'up' = 'away';
  private canvas: HTMLCanvasElement | null = null;
  private scene: ShipScene | null = null;
  /** Compiles everything and builds the ship. */
  private making: Promise<void> | null = null;
  /** It did not work. Only the owner may try again. */
  private failed = false;
  /** The first picture of this visit is ready. */
  private lit = false;
  private orbit!: Orbit;
  private ship!: Ship;
  /** What the scene shows now, see lookOf. */
  private built = '';
  /** Where a ship is being built. */
  private yard: ShipScene | null = null;
  private quality: Quality | null = null;
  private readonly pace = new Pace();
  private wanted!: Moment;
  private shown!: Moment;
  private icon: Icon | null = null;
  /** Seconds since the flight began, and from where the way back up goes. */
  private flown = 0;
  private from!: Camera;
  private waited = 0;
  private readonly fingers = new Map<number, [x: number, y: number]>();

  /**
   * @param host has the size that the picture will have
   * @param stars the star file, once it is there
   * @param calm no flights, because the device asks for less motion
   */
  constructor(private readonly host: HTMLElement, private readonly stars: () => Uint8Array | null, private readonly calm: boolean) {
    new ResizeObserver(() => this.fit()).observe(host);
  }

  /** Something of it can be seen, or soon will be. */
  get active(): boolean {
    return this.stage !== 'away';
  }

  /** The owner is in Ship view, or on the way to it. */
  get open(): boolean {
    return this.stage === 'down' || this.stage === 'here';
  }

  /** Nothing can be seen of the map, so it may rest. On the way back it gets ready. */
  get covers(): boolean {
    return this.open && this.opacity >= 1;
  }

  /** The owner waits for the ship to be built. */
  get late(): boolean {
    return this.stage === 'down' && !this.lit && this.waited > PATIENCE;
  }

  /** The best level is 0. */
  get level(): number {
    return this.quality?.level ?? 1;
  }

  setShip(ship: Ship): void {
    const before = this.ship as Ship | undefined;
    this.ship = ship;
    if (before?.length !== ship.length || before.beam !== ship.beam) {
      this.orbit = new Orbit(ship);
      this.orbit.start('starboard');
      this.fit();
    }
    // While everything is still being made, the ship comes last and will be the right one.
    const { scene } = this;
    if (scene && this.built) void this.build(scene, nextPicture).catch(() => scene === this.scene && this.trouble());
  }

  /** Gets everything ready in quiet moments, so that Ship view opens at once. @param level of the map, which knows how fast this device is */
  prepare(level: number): void {
    if (this.making || this.failed) return;
    this.quality ??= shipQuality(Math.max(1, level));
    const making: Promise<void> = this.make().catch(() => {
      if (making === this.making) this.trouble();
    });
    this.making = making;
  }

  /** Flies down to the ship. @param icon where the map shows it */
  enter(icon: Icon, moment: Moment, level: number): void {
    if (this.open) return;
    this.failed = false;
    this.stage = 'down';
    this.icon = icon;
    this.flown = 0;
    this.wanted = moment;
    this.orbit.start(brightSide(moment));
    this.prepare(level);
    void this.light();
  }

  /** Flies back up to the map. @param icon where the map shows the ship now, or null when it does not */
  leave(icon: Icon | null): void {
    if (!this.open) return;
    // Nothing was to be seen yet.
    if (!this.lit) return this.away();
    this.fingers.clear();
    this.icon = icon;
    this.from = this.camera;
    this.flown = 0;
    this.stage = 'up';
  }

  /**
   * Call for every picture that the screen could show.
   * @param moment what should be there now
   * @param running the forecast plays, or is being moved
   */
  update(seconds: number, moment: Moment, running: boolean): void {
    if (this.stage === 'away') return;
    this.wanted = moment;
    if (!this.lit) return void (this.waited += seconds);
    const time = this.pace.next(seconds, this.stage !== 'here' || this.fingers.size > 0);
    if (!time) return;
    const { orbit, quality } = this;
    if (this.stage === 'here') {
      if (quality!.tick(time)) this.fit();
      this.onpicture(time);
    }
    const step = Math.min(time, 0.1);
    this.shown = nearer(this.shown, moment, 1 - Math.exp(-step / FOLLOWS));
    const { waves, swell } = this.shown.sea;
    orbit.sea = Math.hypot(waves.metres, swell?.metres ?? 0);
    orbit.tick(step);
    if (this.stage !== 'here') this.flown += step;
    if (this.stage === 'up' && this.flown >= UP) return this.away();
    if (this.stage === 'down' && this.flown >= DOWN) this.stage = 'here';
    const scene = this.scene!;
    scene.set(this.shown);
    scene.look(this.camera);
    scene.draw(step, running, SHIP_LEVELS[quality!.level].share);
    this.canvas!.style.opacity = String(this.opacity);
  }

  private get opacity(): number {
    if (!this.lit) return 0;
    if (this.stage === 'up') return smooth(Math.min(1, (UP - this.flown) / FADE));
    return this.stage === 'down' ? smooth(Math.min(1, this.flown / FADE)) : 1;
  }

  /** Where the eye is now: beside the ship, or between there and the map. */
  private get camera(): Camera {
    const { host: { clientWidth: width, clientHeight: height }, icon, ship: { length }, stage, flown } = this;
    const beside = stage === 'up' ? this.from : cameraAt(this.orbit.stand, this.shown.course);
    if (stage === 'here' || this.calm || !icon) return beside;
    const map = above({ width, height, fov: FOV, ship: { length, ...icon } });
    return stage === 'up' ? fly(beside, map, smooth(Math.min(1, flown / UP))) : fly(map, beside, smooth(Math.min(1, flown / DOWN)));
  }

  /** Paints the first picture of a visit. */
  private async light(): Promise<void> {
    this.lit = false;
    this.waited = 0;
    // The owner has turned round on the way back up.
    if (this.canvas) this.canvas.style.display = 'none';
    await this.making;
    const { scene, wanted } = this;
    /** The owner has gone back, or the graphics chip was reset. */
    const over = (): boolean => this.stage !== 'down' || scene !== this.scene;
    if (!scene || over()) return;
    try {
      scene.set(wanted);
      scene.look(cameraAt(this.orbit.stand, wanted.course));
      await scene.start('quick', nextPicture);
    } catch {
      if (scene === this.scene) this.trouble();
      return;
    }
    if (over()) return;
    this.shown = wanted;
    this.canvas!.style.display = '';
    this.lit = true;
  }

  private away(): void {
    this.stage = 'away';
    this.lit = false;
    if (this.canvas) this.canvas.style.display = 'none';
  }

  private async make(): Promise<void> {
    /** Waits for a quiet moment, unless the owner is waiting already. */
    const pause = (): Promise<unknown> => (this.open ? nextPicture() : new Promise((go) => requestIdleCallback(go, { timeout: 2000 })));
    const { ShipScene } = await import('./scene');
    await pause();
    const canvas = document.createElement('canvas');
    canvas.style.display = 'none';
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'Your ship in the sea of the forecast');
    canvas.addEventListener('webglcontextlost', () => canvas === this.canvas && this.reset());
    this.listen(canvas);
    this.host.append(canvas);
    this.canvas = canvas;
    const scene = (this.scene = new ShipScene(canvas, this.stars()));
    this.fit();
    await scene.prepare(pause);
    await this.build(scene, pause);
  }

  /** Builds the ship, and once more if the owner has changed it meanwhile. */
  private async build(scene: ShipScene, pause: () => Promise<unknown>): Promise<void> {
    if (this.yard === scene) return;
    this.yard = scene;
    try {
      while (scene === this.scene && this.built !== lookOf(this.ship)) {
        const { ship } = this;
        await scene.setShip(ship, pause);
        if (scene === this.scene) this.built = lookOf(ship);
      }
      scene.load(this.ship.laden);
    } finally {
      if (this.yard === scene) this.yard = null;
    }
  }

  /** The graphics chip was taken away, as after a long time in the background. Everything on it is gone, and made anew. */
  private reset(): void {
    this.drop();
    if (!this.open) return this.away();
    // The camera stays where the owner had it, and there is no flight.
    this.stage = 'down';
    this.flown = DOWN;
    this.prepare(this.level);
    void this.light();
  }

  /** The present scene could not be drawn. If the graphics chip was only taken away, reset() starts anew. */
  private trouble(): void {
    const { open, scene } = this;
    if (scene?.renderer.getContext().isContextLost()) return;
    this.failed = true;
    this.drop();
    this.away();
    if (open) this.onfail();
  }

  private drop(): void {
    const { canvas, scene } = this;
    this.canvas = this.scene = this.making = null;
    this.built = '';
    this.lit = false;
    this.fingers.clear();
    scene?.dispose();
    canvas?.remove();
  }

  /** The screen or the quality has changed. */
  private fit(): void {
    const { host: { clientWidth: width, clientHeight: height }, scene, quality } = this;
    if (!width || !height) return;
    this.orbit?.fit(width / height, FOV);
    if (!scene || !quality) return;
    scene.resize(width, height, shipRatio(quality.level, width, height, devicePixelRatio));
    scene.water.rough = SHIP_LEVELS[quality.level].rough;
  }

  /** One finger walks around the ship, two come closer or go away. */
  private listen(canvas: HTMLCanvasElement): void {
    const { fingers } = this;
    /** Metres would depend on the screen, shares of its shorter side do not. */
    const share = (way: number): number => way / Math.min(canvas.clientWidth, canvas.clientHeight) / fingers.size;
    const spread = (): number => {
      const [a, b] = [...fingers.values()];
      return Math.max(20, Math.hypot(a[0] - b[0], a[1] - b[1]));
    };
    const pinch = (scale: number): void => {
      if (!this.orbit.pinch(scale)) return;
      this.orbit.release();
      this.onleave();
    };
    canvas.addEventListener('pointerdown', ({ pointerId, clientX, clientY }) => {
      if (this.stage !== 'here') return;
      canvas.setPointerCapture(pointerId);
      fingers.set(pointerId, [clientX, clientY]);
    });
    canvas.addEventListener('pointermove', ({ pointerId, clientX: x, clientY: y }) => {
      const before = fingers.get(pointerId);
      if (!before) return;
      const wide = fingers.size === 2 && spread();
      fingers.set(pointerId, [x, y]);
      this.orbit.drag(share(x - before[0]), share(y - before[1]));
      this.onwalk();
      if (wide) pinch(spread() / wide);
    });
    const lift = ({ pointerId }: PointerEvent): void => {
      fingers.delete(pointerId);
      if (!fingers.size) this.orbit.release();
    };
    canvas.addEventListener('pointerup', lift);
    canvas.addEventListener('pointercancel', lift);
    canvas.addEventListener('wheel', (event) => {
      event.preventDefault();
      if (this.stage !== 'here') return;
      pinch(Math.exp(-event.deltaY * 0.0015));
      this.orbit.release();
    }, { passive: false });
  }
}

/** Whatever makes it necessary to build the ship anew. */
const lookOf = ({ length, beam, paint, name }: Ship): string => JSON.stringify([length, beam, paint, name]);

/** The side of the ship that the sun shines on, or else the Moon. */
function brightSide({ ms, lon, lat, course }: Moment): 'port' | 'starboard' {
  const { sun, moon } = heavensAt(ms, lon, lat);
  const off = (sun.altitude > -2 ? sun : moon).azimuth - course;
  return ((off % 360) + 360) % 360 < 180 ? 'starboard' : 'port';
}
