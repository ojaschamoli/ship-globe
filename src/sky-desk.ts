import type { Vec3 } from './astro/sun';
import { loadSky } from './data/assets';
import { noteError } from './errors';
import { choose, settings } from './settings';
import { ownerAt, type Owner } from './ship/owner';
import type { ShipWatch } from './ship/watch';
import { type Heavens, heavensAt, type Seen, towards } from './ship3d/heavens';
import { type Planet, planetsAt } from './sky/bodies';
import { bestMonths, type Chart, type Constellation, type NamedStar } from './sky/chart';
import { coverFov, USUAL } from './sky/lens';
import { type Aim, aimOf, type Basis, basisOf, drag, focalOf, project } from './sky/look';
import { facing, fits, type Held, Motion, turnedBy, turnFor } from './sky/motion';
import { type Label, Names } from './sky/names';
import { type Shine, SkyPaint } from './sky/paint';
import type { Fleet } from './starlink/fleet';
import { brightnessOf, type Glint, glints } from './starlink/glints';
import type { Lookout } from './starlink/lookout';
import { eyeAt, sunOf } from './starlink/orbit';
import { EASY } from './starlink/passes';
import { SkyPanel, type Story } from './ui/sky-panel';
import { type Aligned, cameraText, misfitText, moonText, NAVIGATION, NO_DRAWING, NO_PLACE, NORTH, PLANETS, stateText, SUN, targetText, TILTED } from './ui/sky-text';
import { whereText } from './ui/starlink-text';
import { compass } from './weather/conditions';

const RAD = Math.PI / 180;
/** Milliseconds between two looks at where everything stands. The sky turns by a pixel in ten seconds. */
const RECKONED = 1000;
const WRITTEN = 250;
const PLANETS_MOVE = 60_000;
/** Between two pictures of a sky that stands still, so that its stars flicker. */
const FLICKER = 66;
/** Degrees over the longer side of the view. */
const FOV = { first: 78, least: 18, most: 112 };
const ZOOM = 6;
/** How far below the middle the horizon is at first, as part of the height of the view. */
const HORIZON = 0.36;
/** Targets for Align: not in the haze, and not so high that a small tremble becomes a large turn. */
const [LOW, HIGH] = [8, 70];
/** The stars come out. */
const TWILIGHT = -4;
const BRIGHT = 1.7;
const CHOICES = 4;
/** The device is held along the ship's side, not at the sky. */
const LEVEL = 25;
/** Why an Align was refused can be read for so long. */
const REFUSED = 9000;
/** Pixels around a finger. */
const NEAR_POINT = 26;
const NEAR_LINE = 24;
/** Pixels between two satellites that get a name each. */
const TOGETHER = 150;
const LAMP: [number, number, number] = [1, 0.72, 0.28];

interface Room {
  screen: HTMLElement;
  watch: ShipWatch;
  fleet: Fleet;
  lookout: Lookout;
  /** The star file, eight bytes a star. */
  stars(): Uint8Array | null;
  /** Degrees over the longer side of the picture of the camera, or null when nobody knows. */
  lens(): Promise<number | null>;
  light: { readonly red: boolean; turnRed(): void };
  /** Keeps the screen on. */
  awake(on: boolean): void;
  /** The owner does not like things that move by themselves. */
  calm: boolean;
}

/** What the owner has tapped. */
type Chosen = { shape: number } | { star: number } | { planet: string } | { satellite: number } | { body: 'Sun' | 'Moon' };

interface Target {
  name: string;
  /** In the middle of a sentence. */
  by: string;
  seen: Seen;
  /** The way of the ship, not something in the sky. */
  side: boolean;
}

const seenAt = ([x, y, z]: ArrayLike<number> & Iterable<number>): Seen => ({ azimuth: ((Math.atan2(x, -z) / RAD) + 360) % 360, altitude: Math.asin(Math.max(-1, Math.min(1, y))) / RAD });

/** The Sky page: the constellations over the camera's picture, or in a sky that is always dark. */
export class SkyDesk {
  on = false;
  private readonly panel: SkyPanel;
  private readonly names: Names;
  private paint: SkyPaint | null = null;
  private broken = false;
  private chart: Chart | null = null;
  /** The best known first. */
  private byRank: Constellation[] = [];
  private milky: ImageBitmap | null = null;
  private loading: Promise<void> | null = null;

  private motion = new Motion();
  /** How the device is held now. */
  private held: Basis | null = null;
  /** The sky goes with the device. */
  private follows = true;
  /** From the north of the sensors to the real one, in degrees. Null before the first look. */
  private turn: number | null = null;
  private aligned: Aligned | null = null;
  private picking = false;
  private refused = { text: '', until: 0 };

  /** The way one looks when the device says nothing, or is not followed. */
  private aim: Aim = { azimuth: 180, altitude: 35, roll: 0 };
  private aimed = false;
  private fov = FOV.first;
  private zoom = 1;
  /** What the camera sees over the longer side of its picture, in degrees. */
  private lens = USUAL;
  private look: 'dark' | 'camera' = 'dark';
  private stream: MediaStream | null = null;
  private pulled = false;

  private heavens: Heavens | null = null;
  private planets: Planet[] = [];
  private planetsOf = -Infinity;
  private glints: Glint[] = [];
  private chosen: Chosen | null = null;
  private targets: Target[] = [];
  private basis: Basis = basisOf(this.aim);
  private focal = 1000;
  private reckoned = -Infinity;
  private written = -Infinity;
  private drawn = -Infinity;
  private last = 0;
  private key = '';

  constructor(private readonly room: Room) {
    this.panel = new SkyPanel(room.screen, {
      look: (look) => void this.setLook(look),
      red: () => room.light.turnRed(),
      follow: () => (this.follows = true),
      align: () => this.pick(!this.picking),
      target: (index) => this.align(this.targets[index]),
      close: () => this.choose(null),
      pull: (dx, dy) => this.pull(dx, dy),
      pinch: (by) => this.pinch(by),
      tap: (x, y) => this.choose(this.hit(x, y)),
    });
    this.names = new Names(this.panel.names);
    void document.fonts?.ready.then(() => this.names.forget());
    const { paint } = this.panel;
    // Android may take the graphics chip away. Then everything is made anew.
    paint.addEventListener('webglcontextlost', (event) => (event.preventDefault(), (this.paint = null), (this.broken = true)));
    paint.addEventListener('webglcontextrestored', () => (this.broken = false));
    document.addEventListener('visibilitychange', () => {
      if (!this.on || this.look !== 'camera') return;
      if (document.hidden) this.stopCamera();
      else void this.startCamera();
    });
  }

  open(): void {
    this.on = true;
    this.follows = true;
    this.key = '';
    this.reckoned = this.written = -Infinity;
    this.panel.setCross(false);
    this.loading ??= loadSky().then(({ chart, milky }) => {
      this.byRank = [...chart.constellations].sort((a, b) => a.rank - b.rank);
      this.chart = chart;
      this.milky = milky;
    });
    this.motion = new Motion();
    addEventListener('deviceorientation', this.hear);
    this.room.awake(true);
    void this.room.lens().then((lens) => (this.lens = lens ?? USUAL), () => {});
    void this.setLook(settings.sky);
  }

  close(): void {
    this.on = false;
    removeEventListener('deviceorientation', this.hear);
    this.forgetDirection();
    this.stopCamera();
    this.choose(null);
    this.room.awake(false);
  }

  /** Closes what is open over the sky. False when there is nothing. */
  release(): boolean {
    const had = this.chosen !== null;
    this.choose(null);
    return had;
  }

  /** @param at when this picture is made, in milliseconds */
  frame(at: number): void {
    const { room, panel } = this;
    const { size } = panel;
    const now = room.watch.now();
    const owner = ownerAt(room.watch, now);
    const seconds = Math.min(0.1, (at - this.last) / 1000);
    this.last = at;
    panel.setLook(this.look, room.light.red);
    this.makePaint();
    const lost = this.broken && !this.paint ? NO_DRAWING : owner ? null : NO_PLACE;
    panel.setLost(lost);
    if (lost !== null || !owner || !this.chart || !this.paint || !size.width) return;
    if (at - this.reckoned > RECKONED) {
      this.reckoned = at;
      this.reckon(now, owner);
    }
    const { heavens } = this;
    if (!heavens) return;
    if (!this.aimed) {
      this.aimed = true;
      // Low enough to have the horizon in the view, for the points of the compass.
      this.aim = { azimuth: this.start(owner), altitude: Math.atan((HORIZON * size.height) / focalOf(this.fov, size)) / RAD, roll: 0 };
    }
    this.basis = this.view(at, seconds, owner);
    this.focal = this.look === 'camera' ? focalOf(coverFov(this.lens, this.pictureSize(), size, this.zoom), size) : focalOf(this.fov, size);
    if (at - this.written > WRITTEN) {
      this.written = at;
      this.write(now, owner);
    }
    this.glints = this.shining(now, owner, this.glints.map(({ i }) => i));
    // A sky that stands still needs no new picture, but for the flicker of its stars.
    const { right, up, back } = this.basis;
    const key = [...right, ...up, ...back].map((v) => v.toFixed(5)).join() + [this.focal.toFixed(1), size.width, size.height, this.look, this.reckoned, JSON.stringify(this.chosen), panel.covered.length].join();
    if (key === this.key && !this.glints.length && (room.calm || at - this.drawn < FLICKER)) return;
    this.key = key;
    this.drawn = at;
    this.draw(at, owner, heavens);
  }

  private readonly hear = (event: DeviceOrientationEvent): void => this.motion.tell(event as Held, screen.orientation?.angle ?? 0, performance.now());

  /** The page draws as soon as its files are there, and again after the graphics chip was away. */
  private makePaint(): void {
    const stars = this.room.stars();
    if (this.paint || this.broken || !this.chart || !this.milky || !stars) return;
    try {
      this.paint = new SkyPaint(this.panel.paint, stars, this.chart, this.milky);
    } catch (error) {
      console.error(error);
      this.broken = true;
    }
  }

  // ---- where everything stands ----------------------------------------------

  private reckon(now: number, { lon, lat }: Owner): void {
    const { room } = this;
    this.heavens = heavensAt(now, lon, lat);
    if (Math.abs(now - this.planetsOf) > PLANETS_MOVE) {
      this.planetsOf = now;
      this.planets = planetsAt(now, lon, lat);
    }
    void room.lookout.place();
    this.glints = this.shining(now, { lon, lat });
  }

  /** @param among the satellites that can be seen, by their numbers. Without them, all are looked at */
  private shining(now: number, { lon, lat }: Pick<Owner, 'lon' | 'lat'>, among?: number[]): Glint[] {
    const { lookout, fleet } = this.room;
    const { states } = lookout;
    if (!states || !fleet.sats || (among && !among.length)) return [];
    return glints(states.values, brightnessOf(fleet.sats), (now - states.at) / 1000, eyeAt(lon, lat, now), sunOf(now), among);
  }

  /** From the axes of the star file to those of the sky. */
  private turned([x, y, z]: Vec3): Vec3 {
    const { stars: s } = this.heavens!;
    return [s[0] * x + s[1] * y + s[2] * z, s[3] * x + s[4] * y + s[5] * z, s[6] * x + s[7] * y + s[8] * z];
  }

  // ---- which way one looks --------------------------------------------------

  private view(at: number, seconds: number, owner: Owner): Basis {
    const { motion } = this;
    this.held = motion.at(at);
    if (!this.held) this.forgetDirection();
    else if (this.turn === null) this.turn = turnFor(this.start(owner), aimOf(this.held).azimuth);
    if (this.follows && this.held) return motion.whole ? turnedBy(this.held, this.turn!) : facing(this.held, this.aim.azimuth);
    // Let go by the device, the horizon comes level again.
    this.aim = { ...this.aim, roll: Math.abs(this.aim.roll) < 0.05 ? 0 : this.aim.roll * Math.exp(-seconds / 0.12) };
    return basisOf(this.aim);
  }

  /** Before the direction is set, one looks ahead, or at the Moon, or to where the sun is highest. */
  private start({ course, lat }: Owner): number {
    const { moon } = this.heavens!;
    return course ?? (moon.altitude > 5 ? moon.azimuth : lat > 0 ? 180 : 0);
  }

  /** The sensors have stopped, and may begin again with another zero. */
  private forgetDirection(): void {
    this.turn = this.aligned = null;
    this.picking = false;
  }

  private pull(dx: number, dy: number): void {
    const { motion, held, focal } = this;
    this.pulled = true;
    if (this.follows && held && (this.look === 'camera' || !motion.whole)) {
      // The picture shows what is there, so only a direction that is not set can be turned.
      if (!motion.whole) this.aim = { ...this.aim, azimuth: this.aim.azimuth - dx / focal / RAD };
      else if (!this.aligned) this.turn! -= dx / focal / RAD;
      return;
    }
    if (this.follows) {
      this.follows = false;
      this.aim = held ? aimOf(this.basis) : this.aim;
    }
    this.aim = { ...drag(this.aim, dx, dy, focal), roll: this.aim.roll };
  }

  private pinch(by: number): void {
    if (this.look === 'camera') this.zoom = Math.min(ZOOM, Math.max(1, this.zoom * by));
    else this.fov = Math.min(FOV.most, Math.max(FOV.least, 2 * Math.atan(Math.tan((this.fov * RAD) / 2) / by) / RAD));
    this.panel.video.style.transform = `scale(${this.zoom})`;
  }

  // ---- Align ----------------------------------------------------------------

  /** What can show the direction now, the easiest first. */
  private findTargets({ course }: Owner): Target[] {
    const { sun, moon } = this.heavens!;
    const good = ({ altitude }: Seen): boolean => altitude > LOW && altitude < HIGH;
    const list: Target[] = [];
    if (good(moon) && moon.lit > 0.04) list.push({ name: 'Moon', by: 'the Moon', seen: moon, side: false });
    if (sun.altitude < TWILIGHT) {
      const lights = [...this.planets, ...this.chart!.stars.filter(({ magnitude }) => magnitude < BRIGHT).map(({ name, at, magnitude }) => ({ name, magnitude, seen: seenAt(this.turned(at)) }))];
      const best = lights.filter(({ seen, magnitude }) => good(seen) && magnitude < BRIGHT).sort((a, b) => a.magnitude - b.magnitude).slice(0, CHOICES);
      list.push(...best.map(({ name, seen }) => ({ name, by: name, seen, side: false })));
    }
    if (course !== null) list.push({ name: "Ship's side", by: "the ship's side", seen: { azimuth: course, altitude: 0 }, side: true });
    return list;
  }

  /** The owner wants to align again, or not after all. */
  private pick(on: boolean): void {
    this.picking = on;
    this.refused = { text: '', until: 0 };
    this.written = -Infinity;
  }

  private align(target: Target | undefined): void {
    if (!target || !this.held) return;
    const { azimuth, altitude } = aimOf(this.held);
    const { name, by, seen, side } = target;
    const wrong = side ? (Math.abs(altitude) > LEVEL ? TILTED : '') : fits(seen.altitude, altitude) ? '' : misfitText(name === 'Moon' ? 'The Moon' : name, seen.altitude, altitude);
    this.refused = { text: wrong, until: performance.now() + REFUSED };
    this.written = -Infinity;
    if (wrong) return;
    this.turn = turnFor(seen.azimuth, azimuth);
    this.aligned = { by, at: this.room.watch.now(), rough: side };
    this.picking = false;
  }

  // ---- the camera -------------------------------------------------------------

  private async setLook(look: 'dark' | 'camera'): Promise<void> {
    this.look = look;
    this.refused = { text: '', until: 0 };
    choose({ sky: look });
    if (look === 'camera') {
      // What the camera shows is where the device points.
      this.follows = true;
      await this.startCamera();
    } else this.stopCamera();
  }

  private async startCamera(): Promise<void> {
    if (this.stream) return;
    const { video } = this.panel;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'environment', width: { ideal: 1440 }, height: { ideal: 1080 } } });
      if (!this.on || this.look !== 'camera' || document.hidden || this.stream) return stream.getTracks().forEach((track) => track.stop());
      this.stream = stream;
      video.srcObject = stream;
      video.hidden = false;
      await video.play();
    } catch (error) {
      if (!this.on || this.look !== 'camera') return;
      if (!(error as Error).name?.startsWith('Not')) noteError(String(error));
      this.stopCamera();
      // The dark sky needs no camera.
      this.look = 'dark';
      this.refused = { text: cameraText(error), until: performance.now() + REFUSED };
      this.written = -Infinity;
    }
  }

  private stopCamera(): void {
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
    const { video } = this.panel;
    video.srcObject = null;
    video.hidden = true;
    this.zoom = 1;
    video.style.transform = '';
  }

  /** Before the first picture, the usual shape, held as the device is. */
  private pictureSize(): { width: number; height: number } {
    const { video, size } = this.panel;
    if (video.videoWidth) return { width: video.videoWidth, height: video.videoHeight };
    return size.height > size.width ? { width: 3, height: 4 } : { width: 4, height: 3 };
  }

  // ---- words ------------------------------------------------------------------

  /** Whether the sky is where the page shows it. */
  private get sure(): boolean {
    return !this.follows || !this.held || !this.motion.whole || this.aligned !== null;
  }

  private write(now: number, owner: Owner): void {
    const { panel, motion, held, aligned } = this;
    const whole = !!held && motion.whole;
    const follows = this.follows && !!held;
    this.targets = follows && whole && (!aligned || this.picking) ? this.findTargets(owner) : [];
    const state = stateText({ follows, whole, sensed: !!held || this.pulled, aligned: this.picking ? null : aligned, choices: this.targets.length > 0 }, now);
    if (this.picking && aligned) Object.assign(state, { title: '', warn: false });
    const height = held ? aimOf(held).altitude : 0;
    const buttons = this.targets.map(({ name, seen, side }) => ({
      name,
      where: side ? `Course ${String(Math.round(seen.azimuth) % 360).padStart(3, '0')}°` : targetText(seen, owner.course),
      near: side ? Math.abs(height) < LEVEL : fits(seen.altitude, height),
    }));
    panel.setGuide(state, performance.now() < this.refused.until ? this.refused.text : '', buttons, { align: follows && whole && aligned ? (this.picking ? 'Cancel' : 'Align again') : null, follow: !this.follows && !!held });
    panel.setCross(follows && whole);
    panel.setStory(this.story(owner));
  }

  private choose(chosen: Chosen | null): void {
    this.chosen = chosen;
    this.written = -Infinity;
    if (!chosen) this.panel.setStory(null);
  }

  private story(owner: Owner): Story | null {
    const { chosen, chart, heavens } = this;
    if (!chosen || !chart || !heavens) return null;
    const where = (seen: Seen): string => (seen.altitude > 0 ? `${whereText(seen, owner.course)}.` : 'Below the horizon now.');
    const tell = (title: string, about: string, story: string, seen: Seen, best = ''): Story => ({ title, about, story, best, where: where(seen) });
    if ('shape' in chosen) {
      const { name, english, story, at } = chart.constellations[chosen.shape];
      const [ra, dec] = [Math.atan2(at[0], at[2]) / RAD, Math.asin(at[1]) / RAD];
      return tell(name, name === english ? '' : english, story, seenAt(this.turned(at)), bestMonths(ra, dec, owner.lat));
    }
    if ('star' in chosen) {
      const { name, at, nav, of } = chart.stars[chosen.star];
      return tell(name, `Star in ${chart.constellations.find(({ id }) => id === of)!.name}`, name === NORTH.name ? NORTH.text : nav ? NAVIGATION : '', seenAt(this.turned(at)));
    }
    if ('planet' in chosen) return tell(chosen.planet, 'Planet', PLANETS[chosen.planet], this.planets.find(({ name }) => name === chosen.planet)!.seen);
    if ('body' in chosen) return chosen.body === 'Sun' ? tell('Sun', '', SUN, heavens.sun) : tell('Moon', moonText(heavens.moon.lit), '', heavens.moon);
    const glint = this.glints.find(({ i }) => i === chosen.satellite);
    // It has gone into the shadow of the Earth, or below the horizon.
    if (!glint) return void (this.chosen = null), null;
    return tell(this.room.fleet.sats![glint.i].name, `Starlink satellite, for ${glint.magnitude < EASY ? 'the naked eye' : 'binoculars'}`, '', glint);
  }

  /** What is under a finger. */
  private hit(x: number, y: number): Chosen | null {
    const { chart, heavens, planets, basis, focal, panel } = this;
    if (!chart || !heavens) return null;
    const show = (at: Vec3) => (at[1] < 0 ? null : project(basis, focal, panel.size, at));
    let best: { chosen: Chosen; away: number } | null = null;
    const offer = (chosen: Chosen, at: { x: number; y: number } | null, reach = NEAR_POINT): void => {
      const away = at ? Math.hypot(at.x - x, at.y - y) : Infinity;
      if (away < reach && away < (best?.away ?? Infinity)) best = { chosen, away };
    };
    offer({ body: 'Sun' }, show(towards(heavens.sun)), NEAR_POINT * 1.4);
    offer({ body: 'Moon' }, show(towards(heavens.moon)), NEAR_POINT * 1.4);
    for (const { name, seen } of planets) offer({ planet: name }, show(towards(seen)));
    for (const glint of this.glints) offer({ satellite: glint.i }, show(towards(glint)));
    if (best) return (best as { chosen: Chosen }).chosen;
    chart.stars.forEach((one, star) => this.named(one) && offer({ star }, show(this.turned(one.at)), NEAR_POINT * 0.75));
    if (best) return (best as { chosen: Chosen }).chosen;
    chart.constellations.forEach(({ at, lines }, shape) => {
      offer({ shape }, show(this.turned(at)), NEAR_LINE * 1.5);
      for (const line of lines) {
        const points = line.map((p) => show(this.turned(p)));
        for (let k = 1; k < points.length; k++) {
          const [a, b] = [points[k - 1], points[k]];
          if (!a || !b) continue;
          const [dx, dy] = [b.x - a.x, b.y - a.y];
          const part = Math.min(1, Math.max(0, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)));
          offer({ shape }, { x: a.x + dx * part, y: a.y + dy * part }, NEAR_LINE);
        }
      }
    });
    return (best as { chosen: Chosen } | null)?.chosen ?? null;
  }

  // ---- the picture --------------------------------------------------------------

  /** Degrees over the longer side of what is shown now. */
  private get wide(): number {
    const { width, height } = this.panel.size;
    return (2 * Math.atan(Math.max(width, height) / 2 / this.focal)) / RAD;
  }

  /** Fainter stars get their names when one looks closer. */
  private named({ name, magnitude }: NamedStar): boolean {
    return name === NORTH.name || magnitude < (this.wide < 50 ? 3 : this.wide < 70 ? 2 : 1.3);
  }

  private draw(at: number, { course }: Owner, heavens: Heavens): void {
    const { panel, chart, basis, focal, planets, chosen } = this;
    const { size } = panel;
    const live = this.look === 'camera' && !panel.video.hidden;
    const ratio = Math.min(2, devicePixelRatio);
    const up = <T extends { seen: Seen }>({ seen }: T): boolean => seen.altitude > 0;
    const shines: Shine[] = [
      ...planets.filter(up).map(({ seen, magnitude, colour }) => ({ at: towards(seen), magnitude, colour })),
      // Brighter than they are, because these are what somebody looks for.
      ...this.glints.map((glint) => ({ at: towards(glint), magnitude: Math.min(2, glint.magnitude - 2.5), colour: LAMP })),
    ];
    const [sun, moon] = [towards(heavens.sun), towards(heavens.moon)];
    const shape = chosen && 'shape' in chosen ? chosen.shape : -1;
    this.paint!.draw({ basis, focal, size, stars: heavens.stars, sun, moon, shines, chosen: shape, live, clock: this.room.calm ? 0 : (at / 1000) % 1000 }, ratio);

    const pen = this.names.clean(size, ratio);
    const labels: Label[] = [];
    const show = (where: Vec3) => project(basis, focal, size, where);
    const label = (text: string, where: Vec3, look: Label['look'], side = false, down = 0): void => {
      const spot = show(where);
      if (spot) labels.push({ text, x: spot.x, y: spot.y + down, look, side });
    };
    const ring = (where: Vec3, radius: number): void => {
      const spot = show(where);
      if (!spot) return;
      pen.beginPath();
      pen.arc(spot.x, spot.y, radius, 0, 7);
      pen.stroke();
    };
    pen.strokeStyle = '#ffb43b';
    pen.lineWidth = 2;
    if (shape >= 0) label(chart!.constellations[shape].name, this.turned(chart!.constellations[shape].at), 'chosen');
    if (this.sure) this.drawHorizon(pen, live, course, label);
    for (const [name, seen, where] of [['Moon', heavens.moon, moon], ['Sun', heavens.sun, sun]] as const) {
      if (seen.altitude < 0) continue;
      if (live) ring(where, 16);
      label(name, where, 'body', false, live ? 28 : 0.0125 * focal + 16);
    }
    for (const planet of planets.filter(up)) label(planet.name, towards(planet.seen), 'body', true);
    // One name is enough for those that fly together.
    const told: { x: number; y: number }[] = [];
    for (const glint of [...this.glints].sort((a, b) => a.magnitude - b.magnitude)) {
      if (chosen && 'satellite' in chosen && chosen.satellite === glint.i) ring(towards(glint), 14);
      const spot = show(towards(glint));
      if (!spot || told.some(({ x, y }) => Math.hypot(x - spot.x, y - spot.y) < TOGETHER)) continue;
      told.push(spot);
      label('Starlink', towards(glint), 'bow', true);
    }
    const far = this.wide > 95 ? 1 : this.wide > 62 ? 2 : 3;
    for (const { name, rank, at: middle } of this.byRank) {
      const where = this.turned(middle);
      if (rank <= far && where[1] > 0.02) label(name, where, 'shape');
    }
    chart!.stars.forEach((star, i) => {
      const where = this.turned(star.at);
      if (chosen && 'star' in chosen && chosen.star === i && where[1] > 0) ring(where, 12);
      if (this.named(star) && where[1] > 0.02) label(star.name, where, 'star', true);
    });
    this.names.write(labels, size, panel.covered);
  }

  /** The points of the compass, and the ship's own. */
  private drawHorizon(pen: CanvasRenderingContext2D, live: boolean, course: number | null, label: (text: string, where: Vec3, look: Label['look'], side?: boolean, down?: number) => void): void {
    const { basis, focal, panel } = this;
    const show = (azimuth: number, altitude: number) => project(basis, focal, panel.size, towards({ azimuth, altitude }));
    pen.lineWidth = 1.5;
    pen.strokeStyle = live ? 'rgb(241 246 247 / 0.7)' : 'rgb(167 191 203 / 0.45)';
    pen.beginPath();
    for (let azimuth = 0; azimuth < 360; azimuth += 5) {
      const [a, b] = [show(azimuth, 0), show(azimuth + 5, 0)];
      if (!a || !b) continue;
      if (live) pen.moveTo(a.x, a.y), pen.lineTo(b.x, b.y);
      const tick = show(azimuth, azimuth % 45 ? (azimuth % 15 ? 0 : 0.6) : 1.2);
      if (tick) pen.moveTo(a.x, a.y), pen.lineTo(tick.x, tick.y);
    }
    pen.stroke();
    if (course !== null) {
      for (const [text, off] of [['Bow', 0], ['Starboard', 90], ['Stern', 180], ['Port', 270]] as const) label(text, towards({ azimuth: course + off, altitude: 0 }), 'bow', false, 42);
    }
    for (let azimuth = 0; azimuth < 360; azimuth += 45) label(compass(azimuth), towards({ azimuth, altitude: 0 }), 'compass', false, 18);
  }
}
