import { AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, DataUtils, Group, LinearFilter, LinearMipmapLinearFilter, Matrix3, Mesh, NearestFilter, NoBlending, Points, RepeatWrapping, RGBAFormat, ShaderMaterial, SphereGeometry, UnsignedByteType, Vector2, Vector3, WebGL3DRenderTarget, type RawShaderMaterial, type WebGLRenderTarget } from 'three';
import type { Vec3 } from '../astro/sun';
import { AIR, CLEAR_SIZE, CLEAR_TABLE, daylight, EYE, MANY_TABLE, sunlight, THROUGH, THROUGH_TABLE } from './atmosphere';
import { brush, sheet, type Painter, type Uniforms } from './gpu';
import { heavensAt, towards, type Heavens } from './heavens';
import type { Clouds } from './moment';
import { DOME, DOME_VERTEX, STARS, STARS_VERTEX } from './sky-front';
import { AROUND, SKY } from './sky-light';
import { CLEAR, CLEAR_AIR, CLEAR_LIGHT, COPY, NOISE, NOISE_SLICE, PICTURE } from './sky-paint';

/** The sky that a forecast asks for. */
export interface SkyState {
  ms: number;
  lon: number;
  lat: number;
  clouds: Clouds;
  /** Millimetres an hour. */
  rain: number;
  windKn: number;
  windFrom: number;
  /** How the ship sails under the clouds: metres a second to the east and to the south. */
  way: readonly [number, number];
}

/** What a light meter reads under a painted sky, in the numbers of its picture. */
interface Meter {
  /** On level ground, from the sky and from the sun or the Moon. */
  ground: number;
  /** From the sky and the sea, on something that faces east, west, up, down, south or north. */
  faces: number[];
}

type Size = 'quick' | 'fine';

/** One painted sky. Each keeps its own time and its own exposure, so that day turns into night without a jump. */
interface Picture {
  view: WebGLRenderTarget;
  /** The light from every side, see AROUND. */
  around: WebGLRenderTarget;
  meter: Meter;
  ms: number;
  /** What its numbers were multiplied by, to stay near one at night too. */
  raised: number;
  /** Metres that one can see. */
  see: number;
  /** How much of the air around the ship lies in sunlight. */
  sunlit: number;
}

interface Job {
  size: Size;
  row: number;
  state: SkyState;
  raised: number;
  see: number;
  sunlit: number;
  running: boolean;
}

/** The sun gives this much. Everything else is measured against it. */
const SUN = 20;
const LUX_PER_UNIT = 128_000 / SUN;
/** Clear pictures keep their numbers near this. */
const LEVEL = 20;
/** Below this the sun no longer reaches even the highest clouds, and the Moon takes over. */
const SUN_GONE = -4;
/** Below this it no longer reaches the sea. */
const SUN_SET = -0.5;
/** A full Moon against the sun. */
const MOON = 2.5e-6;
/** In moonlight the eye sees more blue than there is. */
const COOL: Vec3 = [0.8, 0.95, 1.2];
/** Light of the stars and of the air itself. */
const NIGHT: Vec3 = [1.1e-7, 1.3e-7, 1.9e-7];
/** The Milky Way at its brightest, and a star of magnitude 0 when drawn one pixel wide. */
const MILKY = 2e-7;
const STAR = 2e-4;

/** Quick: while time runs. Fine: when it stands still. */
const SIZES: Record<Size, readonly [number, number]> = { quick: [1024, 192], fine: [2048, 384] };
/** Steps through the clouds, and texels painted for one picture on the screen. */
const STEPS: Record<Size, number> = { quick: 26, fine: 40 };
const PER_FRAME: Record<Size, number> = { quick: 50_000, fine: 33_000 };
/** Clouds drift, so the picture is painted anew after this many seconds. */
const DRIFTS = 9;
/** Hours. Between skies further apart the sun does not wander, it fades out and in again. */
const FAR = 2;
/** Milliseconds. By more than this only a hand or a player moves the time, and somebody is waiting to see it. */
const JUMP = 10 * 60_000;
/** Seconds that one sky takes to give way to the next: as time goes by, and after a jump. */
const SLOWLY = 2.5;
const AT_ONCE = 0.45;

export class Sky {
  /** The sky itself with sun, Moon and stars, to put in a scene. */
  readonly group = new Group();
  /** For every shader that uses SKY and LIGHT. */
  readonly uniforms: Uniforms;
  /** Multiplies what a lamp gives, so that it is as bright as the eye sees it now. */
  eye = 1;
  /** For the test page: brighter or darker than usual. */
  bias = 1;

  private state: SkyState | null = null;
  private painted: { key: string; ms: number; at: number; size: Size } | null = null;
  private job: Job | null = null;
  /** The last picture gives way to the present one, while the next is prepared. */
  private pictures: [last: Picture, present: Picture, next: Picture];
  private next: 'free' | 'read' | 'ready' = 'free';
  private readonly canvas: Record<Size, WebGLRenderTarget>;
  private clock = 0;
  private fade = 1;
  private lasts = 1;
  private changed = 0;
  private gone = false;
  private readonly drift = new Vector2();
  private readonly noise: WebGL3DRenderTarget;
  private readonly tables;
  private readonly first;
  private readonly brushes;
  private readonly front: Uniforms;
  private readonly dome: Mesh;
  private readonly stars: Points | null = null;

  /** @param stars the star file: eight bytes each */
  constructor(private readonly painter: Painter, stars: Uint8Array | null) {
    const [W, H] = CLEAR_SIZE;
    const pair = () => sheet(W, H, { count: 2 });
    this.tables = { through: sheet(32, 128), many: sheet(32, 32), sun: pair(), moon: pair(), light: sheet(1, 1) };
    const { through, many, sun, moon, light } = this.tables;
    this.noise = new WebGL3DRenderTarget(NOISE, NOISE, NOISE, { type: UnsignedByteType, format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false, generateMipmaps: false });
    this.noise.texture.wrapS = this.noise.texture.wrapT = this.noise.texture.wrapR = RepeatWrapping;

    const vector = () => ({ value: new Vector3() });
    this.uniforms = {
      uSunDir: vector(),
      uMoonDir: vector(),
      /** Where the sun is, or the Moon when the sun is gone. */
      uLampDir: vector(),
      uSkyA: { value: null },
      uSkyB: { value: null },
      uAroundA: { value: null },
      uAroundB: { value: null },
      uSkyMix: { value: new Vector3(1, 1, 1) },
      uSee: { value: CLEAR_AIR },
      uSunlit: { value: 1 },
    };
    const clear = { uSunEven: { value: sun.textures[0] }, uSunGlow: { value: sun.textures[1] }, uMoonEven: { value: moon.textures[0] }, uMoonGlow: { value: moon.textures[1] }, uSunDir: vector(), uMoonDir: vector(), uNight: vector() };
    const table = { uThrough: { value: through.texture }, uMany: { value: many.texture } };
    this.brushes = {
      clear: brush(AIR + THROUGH + CLEAR_TABLE, { ...table, uSize: { value: new Vector2(W, H) }, uSun: { value: 0 }, uPower: { value: 1 } }),
      light: brush(CLEAR + CLEAR_LIGHT, clear),
      picture: brush(CLEAR + PICTURE, {
        ...clear, uNoise: { value: this.noise.texture }, uClearLight: { value: light.texture }, uSize: { value: new Vector2() }, uDrift: { value: new Vector2() }, uWind: { value: new Vector2() },
        uLampDir: vector(), uLampLow: vector(), uLampMid: vector(), uLampHigh: vector(), uCover: vector(), uSee: { value: CLEAR_AIR }, uWet: { value: 0 }, uTurn: { value: 0 }, uSteps: { value: 40 },
      }),
      copy: brush(COPY, { uFrom: { value: null } }),
      around: brush(SKY + AROUND, { uSkyA: { value: null }, uSkyB: { value: null }, uSkyMix: { value: new Vector3(1, 1, 1) }, uLampDir: vector(), uLampColor: vector(), uWide: { value: 0.03 } }),
    };
    this.first = {
      through: brush(AIR + THROUGH_TABLE, { uSize: { value: new Vector2(32, 128) } }),
      many: brush(AIR + THROUGH + MANY_TABLE, { ...table, uSize: { value: new Vector2(32, 32) } }),
      slice: brush(NOISE_SLICE, { uAt: { value: 0 } }),
    };

    const canvas = ([w, h]: readonly [number, number]) => sheet(w, h, { minFilter: NearestFilter, magFilter: NearestFilter });
    this.canvas = { quick: canvas(SIZES.quick), fine: canvas(SIZES.fine) };
    const picture = (): Picture => ({
      view: this.view('quick'),
      around: sheet(7, 1, { minFilter: NearestFilter, magFilter: NearestFilter }),
      meter: { ground: LEVEL, faces: [1, 1, 1, 1, 1, 1] },
      ms: 0,
      raised: 1,
      see: CLEAR_AIR,
      sunlit: 1,
    });
    this.pictures = [picture(), picture(), picture()];

    this.front = { ...this.uniforms, uSunDisc: vector(), uMoonDisc: vector(), uStars: { value: new Matrix3() }, uStarlight: { value: 0 }, uMilky: { value: 0 }, uNoise: { value: this.noise.texture }, uPixel: { value: 1 }, uClock: { value: 0 } };
    this.dome = new Mesh(new SphereGeometry(1, 48, 32), new ShaderMaterial({ side: BackSide, depthWrite: false, blending: NoBlending, uniforms: this.front, vertexShader: DOME_VERTEX, fragmentShader: DOME }));
    this.dome.renderOrder = 10;
    this.dome.frustumCulled = false;
    this.group.add(this.dome);
    if (stars) {
      this.stars = new Points(starField(stars), new ShaderMaterial({ transparent: true, blending: AdditiveBlending, depthWrite: false, uniforms: this.front, vertexShader: STARS_VERTEX, fragmentShader: STARS }));
      this.stars.renderOrder = 11;
      this.stars.frustumCulled = false;
      this.group.add(this.stars);
    }
  }

  /** Every shader that paints a part of the sky. */
  get materials(): RawShaderMaterial[] {
    return [...Object.values(this.first), ...Object.values(this.brushes)];
  }

  /** What is the same for every sky: how the air scatters light, and what clouds are made of. Once, before anything else. */
  prepare(): void {
    const { painter, tables, first: { through, many, slice } } = this;
    painter.paint(through, tables.through);
    painter.paint(many, tables.many);
    for (let i = 0; i < NOISE; i++) {
      slice.uniforms.uAt.value = (i + 0.5) / NOISE;
      painter.paint(slice, this.noise, i);
    }
  }

  /** The sky that should be there now. It is painted bit by bit in update. */
  set(state: SkyState): void {
    this.state = state;
  }

  /** Pixels of the screen for each point. */
  set pixel(ratio: number) {
    this.front.uPixel.value = ratio;
  }

  /** Paints a whole sky, for the first picture. @param pause between two parts of it, so that the map can go on */
  async finish(size: Size, ahead: Vector3, pause?: () => Promise<unknown>): Promise<void> {
    if (!this.state) return;
    this.begin(size, false);
    while (this.job && this.job.row < SIZES[size][1]) {
      this.work(pause ? PER_FRAME[size] : Infinity);
      await pause?.();
      if (this.gone) return;
    }
    await this.develop();
    if (this.gone) return;
    this.take();
    this.fade = 1;
    this.show(ahead, false);
  }

  /**
   * Paints a part of the next picture, and lets the last one give way to the present one.
   * @param share of the usual work, less on a slow device
   * @param running time runs, or is being moved
   * @param ahead where the eye looks
   */
  update(seconds: number, share: number, running: boolean, ahead: Vector3): void {
    if (!this.state) return;
    this.clock += seconds;
    this.front.uClock.value = this.clock;
    const { windKn, windFrom, way } = this.state;
    const speed = Math.max(4, windKn * 0.75);
    this.drift.x += (Math.sin((windFrom * Math.PI) / 180) * speed + way[0]) * seconds;
    this.drift.y -= (Math.cos((windFrom * Math.PI) / 180) * speed - way[1]) * seconds;

    // A fine sky of another hour would only be in the way.
    if (this.job?.size === 'fine' && this.far(this.job.state.ms)) this.job = null;
    if (this.far(this.pictures[1].ms)) this.lasts = Math.min(this.lasts, AT_ONCE);
    this.fade = Math.min(1, this.fade + seconds / this.lasts);
    if (this.next === 'ready' && this.fade >= 1) {
      const { ms } = this.pictures[1];
      this.take();
      this.fade = 0;
      this.lasts = running ? Math.min(0.5, Math.max(0.07, this.clock - this.changed)) : this.far(ms) ? AT_ONCE : SLOWLY;
      this.changed = this.clock;
    }
    if (!this.job && share > 0 && this.due(running)) this.begin(running || (this.painted && this.far(this.painted.ms)) ? 'quick' : 'fine', running);
    if (this.job) this.work(PER_FRAME[this.job.size] * share);
    if (this.job && this.job.row >= SIZES[this.job.size][1] && this.next === 'free') void this.develop();
    this.show(ahead, running);
  }

  dispose(): void {
    this.gone = true;
    for (const target of [...Object.values(this.tables), ...Object.values(this.canvas), this.noise, ...this.pictures.flatMap((p) => [p.view, p.around])]) target.dispose();
    for (const material of this.materials) material.dispose();
    for (const thing of [this.dome, this.stars]) {
      thing?.geometry.dispose();
      (thing?.material as ShaderMaterial | undefined)?.dispose();
    }
  }

  private view(size: Size): WebGLRenderTarget {
    const [w, h] = SIZES[size];
    return sheet(w, h, { minFilter: LinearMipmapLinearFilter, generateMipmaps: true, wrapS: RepeatWrapping });
  }

  /** The time that should be shown is a different one. */
  private far(ms: number): boolean {
    return Math.abs(this.state!.ms - ms) > JUMP;
  }

  private due(running: boolean): boolean {
    const { painted } = this;
    return !painted || running || keyOf(this.state!) !== painted.key || painted.size === 'quick' || this.clock - painted.at > DRIFTS;
  }

  /** Takes down what the sky is now, so that all parts of the picture fit together. */
  private begin(size: Size, running: boolean): void {
    const { painter, tables, brushes: { clear, light, picture, around } } = this;
    const state = this.state!;
    const { clouds, rain, windKn, windFrom } = state;
    const heavens = heavensAt(state.ms, state.lon, state.lat);
    const { sun, moon } = heavens;
    const raised = LEVEL / (daylight(sun.altitude, moon) / LUX_PER_UNIT);
    // Atlas, 1953, for rain. Spray thickens the air of a storm as well.
    const see = Math.min(CLEAR_AIR * Math.exp(-Math.max(0, windKn - 22) / 18), rain > 0.05 ? 18_600 * rain ** -0.63 : CLEAR_AIR);
    this.painted = { key: keyOf(state), ms: state.ms, at: this.clock, size };
    this.job = { size, row: 0, state, raised, see, sunlit: Math.min(1, Math.max(0, (sun.altitude + 2) / 5)), running };

    const power = SUN * raised;
    for (const [target, seen, strength] of [[tables.sun, sun, power], [tables.moon, moon, power * MOON * moon.lit ** 3.5]] as const) {
      clear.uniforms.uSun.value = Math.sin((seen.altitude * Math.PI) / 180);
      clear.uniforms.uPower.value = strength;
      painter.paint(clear, target);
    }
    light.uniforms.uSunDir.value.set(...towards(sun));
    light.uniforms.uMoonDir.value.set(...towards(moon));
    light.uniforms.uNight.value.set(...NIGHT).multiplyScalar(raised / Math.PI);
    painter.paint(light, tables.light);

    const u = picture.uniforms;
    u.uSize.value.set(...SIZES[size]);
    u.uSteps.value = STEPS[size];
    u.uDrift.value.copy(this.drift);
    u.uWind.value.set(Math.sin((windFrom * Math.PI) / 180), -Math.cos((windFrom * Math.PI) / 180));
    u.uLampDir.value.set(...towards(lampOf(heavens, SUN_GONE).seen));
    u.uLampLow.value.set(...lampOf(heavens, SUN_GONE, 1.6).light).multiplyScalar(raised);
    u.uLampMid.value.set(...lampOf(heavens, SUN_GONE, 4.2).light).multiplyScalar(raised);
    u.uLampHigh.value.set(...lampOf(heavens, SUN_GONE, 9).light).multiplyScalar(raised);
    u.uCover.value.set(clouds.low, clouds.mid, clouds.high);
    u.uSee.value = see;
    u.uWet.value = Math.min(1, rain / 2);
    u.uTurn.value = (u.uTurn.value + 1) % 64;

    const lamp = lampOf(heavens, SUN_SET);
    around.uniforms.uLampDir.value.set(...towards(lamp.seen));
    around.uniforms.uLampColor.value.set(...lamp.light).multiplyScalar(raised);
    around.uniforms.uWide.value = running ? 0.2 : 0.03;
  }

  private work(texels: number): void {
    const { size, row } = this.job!;
    const [width, height] = SIZES[size];
    if (row >= height) return;
    const rows = Math.min(height - row, Math.max(1, Math.round(texels / width)));
    this.painter.paint(this.brushes.picture, this.canvas[size], 0, [row, rows]);
    this.job!.row += rows;
  }

  /** The painted rows become the next picture, and a light meter reads it. */
  private async develop(): Promise<void> {
    const { painter, brushes: { copy, around } } = this;
    const { size, state, raised, see, sunlit } = this.job!;
    const next = this.pictures[2];
    this.job = null;
    this.next = 'read';
    if (next.view.width !== SIZES[size][0]) {
      next.view.dispose();
      next.view = this.view(size);
    }
    copy.uniforms.uFrom.value = this.canvas[size].texture;
    painter.paint(copy, next.view);
    around.uniforms.uSkyB.value = next.view.texture;
    painter.paint(around, next.around);
    Object.assign(next, { ms: state.ms, raised, see, sunlit });

    const raw = new Uint16Array(7 * 4);
    try {
      await painter.renderer.readRenderTargetPixelsAsync(next.around, 0, 0, 7, 1, raw);
    } catch {
      // The graphics chip was taken away. The view starts anew.
      return;
    }
    if (this.gone) return;
    const at = (i: number) => DataUtils.fromHalfFloat(raw[i]);
    const mean = (i: number) => (at(i * 4) + at(i * 4 + 1) + at(i * 4 + 2)) / 3;
    next.meter = { ground: at(2 * 4 + 3) + mean(6) * Math.max(0, around.uniforms.uLampDir.value.y), faces: [0, 1, 2, 3, 4, 5].map(mean) };
    this.next = 'ready';
  }

  private take(): void {
    const [last, present, next] = this.pictures;
    this.pictures = [present, next, last];
    this.next = 'free';
  }

  /** Everything as it is at this moment, between two pictures. */
  private show(ahead: Vector3, running: boolean): void {
    const [a, b] = this.pictures;
    const u = this.uniforms;
    const f = this.fade >= 1 ? 1 : running ? this.fade : this.fade * this.fade * (3 - 2 * this.fade);
    const [ga, gb] = [this.exposure(a, ahead), this.exposure(b, ahead)];
    const mix = (from: number, to: number) => from + (to - from) * f;
    u.uSkyA.value = a.view.texture;
    u.uSkyB.value = b.view.texture;
    u.uAroundA.value = a.around.texture;
    u.uAroundB.value = b.around.texture;
    u.uSkyMix.value.set(f, ga, gb);
    u.uSee.value = mix(a.see, b.see);
    u.uSunlit.value = mix(a.sunlit, b.sunlit);
    this.eye = mix(ga * a.raised, gb * b.raised);

    const apart = Math.abs(b.ms - a.ms) > FAR * 3_600_000;
    const { lon, lat, ms } = this.state!;
    const heavens = heavensAt(f === 1 && !running && !this.far(b.ms) ? ms : apart ? (f < 0.5 ? a.ms : b.ms) : mix(a.ms, b.ms), lon, lat);
    const { sun, moon, stars } = heavens;
    const shown = f < 1 && apart ? Math.abs(2 * f - 1) : 1;
    u.uSunDir.value.set(...towards(sun));
    u.uMoonDir.value.set(...towards(moon));
    u.uLampDir.value.set(...towards(lampOf(heavens, SUN_SET).seen));
    // No screen could show how bright the sun is, but it should keep its colour.
    const own = sunlight(sun.altitude);
    const strongest = Math.max(...own, 1e-9);
    const { uSunDisc, uMoonDisc, uStars, uStarlight, uMilky } = this.front;
    uSunDisc.value.set(...own).multiplyScalar((Math.min(40, strongest * SUN * 60 * this.eye) / strongest) * shown);
    uMoonDisc.value.set(1, 0.98, 0.94).multiplyScalar(Math.min(1.1, SUN * MOON * 9_000 * this.eye) * sunlight(moon.altitude)[1] * shown);
    uStars.value.set(...(stars as [number, number, number, number, number, number, number, number, number]));
    uStarlight.value = this.eye * STAR * shown;
    uMilky.value = sun.altitude < -9 ? this.eye * MILKY * shown : 0;
  }

  /** The eye gets used to the dark, but not wholly: a night still looks like a night. */
  private exposure({ meter: { ground, faces }, raised }: Picture, d: Vector3): number {
    const part = (v: number, plus: number, minus: number): number => v * v * faces[v > 0 ? plus : minus];
    const ahead = part(d.x, 0, 1) + part(d.y, 2, 3) + part(d.z, 4, 5);
    return (this.bias * 2.8) / Math.max(0.3, 0.25 * ground + 1.5 * ahead) ** 0.95 / raised ** 0.17;
  }
}

/** The sun while it is above an altitude, else the Moon, and what light comes from it before any cloud. */
function lampOf({ sun, moon }: Heavens, gone: number, kilometres = EYE): { seen: Heavens['sun']; light: Vec3 } {
  if (sun.altitude > gone) return { seen: sun, light: sunlight(sun.altitude, kilometres).map((v) => v * SUN) as Vec3 };
  const power = SUN * MOON * moon.lit ** 3.5;
  return { seen: moon, light: sunlight(moon.altitude, kilometres).map((v, i) => v * power * COOL[i]) as Vec3 };
}

/** Changes that nobody would see do not need a new picture. */
function keyOf({ ms, lon, lat, clouds, rain, windFrom }: SkyState): string {
  const fine = (v: number, step: number): number => Math.round(v / step);
  return [fine(ms, 120_000), fine(lon, 0.2), fine(lat, 0.2), fine(clouds.low, 0.03), fine(clouds.mid, 0.03), fine(clouds.high, 0.03), fine(rain, 0.2), fine(windFrom, 15)].join();
}

function starField(file: Uint8Array): BufferGeometry {
  const count = file.length / 8;
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const [place, look] = [new Float32Array(count * 3), new Float32Array(count * 2)];
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < 3; k++) place[i * 3 + k] = view.getInt16(i * 8 + k * 2, true) / 32767;
    look.set([file[i * 8 + 6] / 255, file[i * 8 + 7] / 255], i * 2);
  }
  return new BufferGeometry().setAttribute('position', new BufferAttribute(place, 3)).setAttribute('star', new BufferAttribute(look, 2));
}
