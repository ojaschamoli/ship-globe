import { DataTexture, DataUtils, FloatType, LinearMipmapLinearFilter, NearestFilter, RepeatWrapping, RGFormat, Vector2, Vector3, Vector4, type RawShaderMaterial, type WebGLRenderTarget } from 'three';
import { brush, sheet, type Painter, type Uniforms } from './gpu';
import { FIRST_K, measure, rippling, scaleOf, SLOPE_STEPS, slopeStep, type Surface, type WaveSystem } from './sea-state';

/**
 * Thousands of waves, added up by Fourier transforms on the graphics chip (after Tessendorf,
 * "Simulating Ocean Water"). Three square patches of sea, each with its own lengths of waves,
 * repeat without a seam. Together they do not visibly repeat.
 */
interface Patch {
  /** Metres. */
  side: number;
  /** The wave numbers it takes, in radians a metre. */
  from: number;
  to: number;
  /** Keeps small waves within what half precision can hold. */
  gain: number;
}

export type WaveSize = 256 | 128;

export const PATCHES: Record<WaveSize, readonly Patch[]> = {
  256: [{ side: 1250, from: 0.004, to: 0.45, gain: 1 }, { side: 137, from: 0.45, to: 4.2, gain: 16 }, { side: 15.7, from: 4.2, to: 48, gain: 128 }],
  128: [{ side: 1250, from: 0.004, to: 0.22, gain: 1 }, { side: 227, from: 0.22, to: 1.2, gain: 8 }, { side: 41, from: 1.2, to: 9.2, gain: 64 }],
};

/** After this many seconds every wave is back where it was. */
const ROUND = 600;
const TAU = 2 * Math.PI;

/** Seconds until foam has faded to a third. Big breakers leave more of it. */
const FADES = [5, 3.2, 1];

const EACH = /* glsl */ `
uniform int uN;
uniform vec3 uSides;
vec2 times(vec2 a, vec2 b) { return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }
vec2 turned(vec2 a) { return vec2(-a.y, a.x); }
/** The patch of a pixel, and its wave as a whole number of waves to the east and to the south. */
int waveAt(ivec2 p, out ivec2 n) {
  int c = p.x / uN;
  ivec2 q = ivec2(p.x - c * uN, p.y);
  n = q - uN * ivec2(greaterThanEqual(q, ivec2(uN / 2)));
  return c;
}
`;

/** How strong every wave is, and by chance where it begins. */
const SPECTRUM = /* glsl */ `
uniform vec4 uOf[3], uForm[3];
uniform vec3 uFrom, uTo, uGain;
uniform float uRipples;
out vec4 o0;

float energy(vec2 k, vec4 of, vec4 form) {
  float kk = length(k), x = sqrt(9.81 * kk) / of.x;
  if (x < 0.45) return 0.0;
  float width = x <= 1.0 ? 0.07 : 0.09, off = (x - 1.0) / width, x4 = x * x * x * x;
  float shape = exp(-1.25 / x4) / (x4 * x) * pow(form.x, exp(-0.5 * off * off));
  float s = form.y;
  if (form.z > 0.5) s = x < 1.0 ? s * x4 * x : max(1.1, s * pow(x, -2.5));
  float fan = sqrt(s + 0.25 + 0.03 / (s + 0.3)) / 3.5449077 * pow(max(0.0, 0.5 + 0.5 * dot(k, of.zw) / kk), s);
  return of.y * shape * fan * 0.5 * sqrt(9.81 / kk) / kk;
}

float chance(ivec2 n, int c) {
  uvec3 v = uvec3(ivec3(n, c) + 4096) * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z;
  return float(v.x >> 8u) / 16777216.0 * 6.283185307;
}

void main() {
  ivec2 n;
  int c = waveAt(ivec2(gl_FragCoord.xy), n);
  float cell = 6.283185307 / uSides[c];
  vec2 k = cell * vec2(n);
  float kk = length(k);
  o0 = vec4(0.0);
  if (kk < uFrom[c] || kk >= uTo[c]) return;
  // Long swell lies in a few cells of the first patch, so each cell takes the mean of its area.
  int parts = c == 0 ? 4 : 1;
  vec2 e = vec2(0.0);
  for (int s = 0; s < 3; s++) {
    if (uOf[s].y == 0.0) continue;
    for (int i = 0; i < parts * parts; i++) {
      vec2 at = k + cell * ((vec2(i % parts, i / parts) + 0.5) / float(parts) - 0.5);
      e += vec2(energy(at, uOf[s], uForm[s]), energy(-at, uOf[s], uForm[s]));
    }
  }
  float f = clamp(log(kk / 0.6) / log(8.0), 0.0, 1.0);
  e *= (1.0 + (uRipples - 1.0) * f * f * (3.0 - 2.0 * f)) * cell * cell / float(parts * parts);
  // Reading between the points of a patch flattens its shortest waves by this much.
  vec2 flat_ = (2.0 + cos(k * uSides[c] / float(uN))) / 3.0;
  e /= flat_.x * flat_.y;
  vec2 a = sqrt(0.5 * e) * uGain[c];
  float one = chance(n, c), other = chance(-n, c);
  o0 = vec4(a.x * cos(one), a.x * sin(one), a.y * cos(other), -a.y * sin(other));
}
`;

/** Every wave at its moment: how it moves the water sideways and up, and how it tilts it. */
const MOMENT = /* glsl */ `
uniform sampler2D uSpectrum;
uniform float uTime;
layout(location = 0) out vec4 o0;
layout(location = 1) out vec4 o1;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), n;
  int c = waveAt(p, n);
  vec4 start = texelFetch(uSpectrum, p, 0);
  o0 = o1 = vec4(0.0);
  if (dot(start, start) == 0.0) return;
  vec2 k = 6.283185307 / uSides[c] * vec2(n);
  float kk = length(k);
  // The smallest ripples are held together by the skin of the water, not by their weight.
  float w = sqrt(9.81 * kk * (1.0 + kk * kk / 136900.0));
  const float SLOWEST = 6.283185307 / ${ROUND}.0;
  float turn = mod(floor(w / SLOWEST + 0.5) * SLOWEST * uTime, 6.283185307);
  vec2 e = vec2(cos(turn), -sin(turn));
  vec2 h = times(start.xy, e) + times(start.zw, vec2(e.x, -e.y)), i = turned(h), d = k / kk;
  o0 = vec4(i * d.x + turned(i * d.y), h - turned(h * k.x * d.y));
  o1 = vec4(i * k.x + turned(i * k.y), -h * k.x * d.x - turned(h * k.y * d.y));
}
`;

/** One step of the transform: four or two waves meet. */
const MEET = /* glsl */ `
uniform sampler2D uA, uB;
uniform int uDone, uOnce;
uniform bool uDown;
layout(location = 0) out vec4 o0;
layout(location = 1) out vec4 o1;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  int c = p.x / uN, i = uDown ? p.y : p.x - c * uN, before = uDone / uOnce, from = (i / uDone) * before + i % before;
  float a = 6.283185307 * float(i % uDone) / float(uDone);
  vec2 w = vec2(1.0, 0.0), step_ = vec2(cos(a), sin(a));
  o0 = o1 = vec4(0.0);
  for (int q = 0; q < uOnce; q++) {
    int at = from + q * (uN / uOnce);
    ivec2 f = uDown ? ivec2(p.x, at) : ivec2(at + c * uN, p.y);
    vec4 x = texelFetch(uA, f, 0), y = texelFetch(uB, f, 0);
    o0 += vec4(times(w, x.xy), times(w, x.zw));
    o1 += vec4(times(w, y.xy), times(w, y.zw));
    w = times(w, step_);
  }
}
`;

/** The finished patch. Where the water folds over itself it turns white, and stays so for a while. */
const PATCH = /* glsl */ `
uniform sampler2D uA, uB, uBefore;
uniform int uPatch;
uniform float uStays;
uniform vec3 uGain, uFolds;
layout(location = 0) out vec4 o0;
layout(location = 1) out vec4 o1;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), q = p + ivec2(uPatch * uN, 0);
  vec4 a = texelFetch(uA, q, 0) / uGain[uPatch], b = texelFetch(uB, q, 0) / uGain[uPatch];
  float fold = (1.0 + b.z) * (1.0 + b.w) - a.w * a.w, edge = uFolds[uPatch];
  float now = clamp(0.5 + (edge - fold) / max(1e-6, 0.6 * (1.0 - edge)), 0.0, 1.0);
  o0 = vec4(a.x, a.z, a.y, min(1.0, max(now, texelFetch(uBefore, p, 0).a * uStays)));
  o1 = vec4(b.xy, b.zw);
}
`;

/** Reads the finished patches. The sea lies in metres east and south of the ship. */
export const SEA = /* glsl */ `
uniform sampler2D uMoved0, uMoved1, uMoved2;
uniform vec3 uSides;
uniform vec2 uGone[3];
/** How a point of the still water is moved: x sideways, y up, z sideways, and w the foam on it. */
vec4 movedBy(vec2 at, vec3 blur) {
  return textureLod(uMoved0, at / uSides.x + uGone[0], blur.x) + textureLod(uMoved1, at / uSides.y + uGone[1], blur.y) + textureLod(uMoved2, at / uSides.z + uGone[2], blur.z);
}
`;

/** The height of the water at places that do not move with it. */
const HEIGHTS = /* glsl */ `
${SEA}
uniform sampler2D uPoints;
out vec4 o0;
void main() {
  vec2 p = texelFetch(uPoints, ivec2(gl_FragCoord.xy), 0).xy, from = p;
  vec4 d = vec4(0.0);
  for (int i = 0; i < 4; i++) {
    d = movedBy(from, vec3(0.0));
    from = p - d.xz;
  }
  o0 = vec4(d.y, d.w, 0.0, 1.0);
}
`;

/** How many times its spread something must lie from the middle to happen this rarely. */
function rare(part: number): number {
  const t = Math.sqrt(-2 * Math.log(Math.min(0.5, Math.max(1e-9, part))));
  return t - (2.515517 + 0.802853 * t + 0.010328 * t * t) / (1 + 1.432788 * t + 0.189269 * t * t + 0.001308 * t ** 3);
}

export class Waves {
  /** Everything a shader needs to draw this sea. */
  readonly uniforms: Uniforms;
  readonly patches: readonly Patch[];
  surface: Surface = measure([], 0);
  /** Metres that the ship has sailed over the water, to the east and to the south. */
  readonly sailed = { east: 0, south: 0 };

  private time = 0;
  private turn = 0;
  private stale = true;
  private readonly spectrum: WebGLRenderTarget;
  private readonly work: WebGLRenderTarget[];
  private readonly finished: WebGLRenderTarget[][];
  private readonly steps: [done: number, once: number][] = [];
  private readonly brushes;
  /** Stays the same from call to call, so that nothing is built anew while the sea moves. */
  private probe: { count: number; target: WebGLRenderTarget; list: DataTexture } | null = null;
  private readonly look: RawShaderMaterial;

  constructor(private readonly painter: Painter, readonly size: WaveSize) {
    const patches = (this.patches = PATCHES[size]);
    const of = (part: (p: Patch) => number) => ({ value: new Vector3(...patches.map(part)) });
    const exact = { minFilter: NearestFilter, magFilter: NearestFilter } as const;
    const smooth = { minFilter: LinearMipmapLinearFilter, generateMipmaps: true, wrapS: RepeatWrapping, wrapT: RepeatWrapping, count: 2, anisotropy: size === 256 ? 8 : 4 } as const;
    // The spectrum holds waves of a tenth of a millimetre beside others of metres.
    this.spectrum = sheet(3 * size, size, { ...exact, type: FloatType });
    this.work = [0, 1].map(() => sheet(3 * size, size, { ...exact, count: 2 }));
    this.finished = patches.map(() => [0, 1].map(() => sheet(size, size, smooth)));
    const shared = { uN: { value: size }, uSides: of((p) => p.side), uGain: of((p) => p.gain) };
    const fours = () => ({ value: [0, 1, 2].map(() => new Vector4()) });
    this.brushes = {
      spectrum: brush(EACH + SPECTRUM, { ...shared, uFrom: of((p) => p.from), uTo: of((p) => p.to), uOf: fours(), uForm: fours(), uRipples: { value: 0 } }),
      moment: brush(EACH + MOMENT, { ...shared, uSpectrum: { value: this.spectrum.texture }, uTime: { value: 0 } }),
      meet: brush(EACH + MEET, { ...shared, uA: { value: null }, uB: { value: null }, uDone: { value: 1 }, uOnce: { value: 1 }, uDown: { value: false } }),
      patch: brush(EACH + PATCH, { ...shared, uA: { value: null }, uB: { value: null }, uBefore: { value: null }, uPatch: { value: 0 }, uStays: { value: 0 }, uFolds: { value: new Vector3() } }),
    };
    this.uniforms = {
      uSides: shared.uSides,
      uGone: { value: patches.map(() => new Vector2()) },
      ...Object.fromEntries([0, 1, 2].flatMap((c) => [[`uMoved${c}`, { value: null }], [`uTilt${c}`, { value: null }]])),
      uSlopes: { value: this.surface.slopes },
      uRoughness: { value: 0 },
      uFinest: { value: patches[2].to },
    };
    this.look = brush(HEIGHTS, { ...this.uniforms, uPoints: { value: null } });
    for (let done = 1; done < size; ) {
      const once = size / done >= 4 ? 4 : 2;
      this.steps.push([(done *= once), once]);
    }
  }

  /** Every shader that makes a part of the waves. */
  get materials(): RawShaderMaterial[] {
    return [...Object.values(this.brushes), this.look];
  }

  /** The waves change without a jump: every one keeps its place, only its strength changes. */
  set(systems: readonly WaveSystem[], windKn: number): void {
    const { uOf, uForm, uRipples } = this.brushes.spectrum.uniforms;
    this.surface = measure(systems, windKn);
    for (let i = 0; i < 3; i++) {
      const s = systems[i];
      const [own, a] = s ? [TAU / s.period, (s.towards * Math.PI) / 180] : [1, 0];
      uOf.value[i].set(own, s ? this.surface.gain * scaleOf(s) * own ** -5 : 0, Math.sin(a), -Math.cos(a));
      if (s) uForm.value[i].set(s.peak, s.spread, s.windy ? 1 : 0, 0);
    }
    uRipples.value = rippling(windKn);
    this.uniforms.uSlopes.value = this.surface.slopes;
    this.uniforms.uRoughness.value = this.surface.roughness;
    // Foam stays a few seconds, so only a part of what is white breaks right now. Measured with scene.mjs.
    const { slopes, foam } = this.surface;
    const breaking = foam / Math.max(3, 9 - 20 * foam);
    const upTo = (k: number): number => slopes[Math.min(SLOPE_STEPS - 1, Math.max(0, Math.floor(slopeStep(Math.max(FIRST_K, k)))))];
    const folds = this.patches.map(({ from, to }) => 1 - rare(breaking) * Math.sqrt(Math.max(1e-7, upTo(to) - upTo(from))));
    this.brushes.patch.uniforms.uFolds.value.set(...(foam > 1e-5 ? folds : [-9, -9, -9]));
    this.stale = true;
  }

  update(seconds: number): void {
    const { painter, work, brushes: { spectrum, moment, meet, patch } } = this;
    if (this.stale) painter.paint(spectrum, this.spectrum);
    this.stale = false;
    this.time = (this.time + seconds) % ROUND;
    moment.uniforms.uTime.value = this.time;
    painter.paint(moment, work[0]);
    let from = 0;
    for (const down of [false, true]) {
      for (const [done, once] of this.steps) {
        const { uniforms } = meet;
        [uniforms.uA.value, uniforms.uB.value] = work[from].textures;
        uniforms.uDone.value = done;
        uniforms.uOnce.value = once;
        uniforms.uDown.value = down;
        painter.paint(meet, work[(from = 1 - from)]);
      }
    }
    this.turn = 1 - this.turn;
    [patch.uniforms.uA.value, patch.uniforms.uB.value] = work[from].textures;
    this.finished.forEach((pair, c) => {
      patch.uniforms.uBefore.value = pair[1 - this.turn].textures[0];
      patch.uniforms.uPatch.value = c;
      patch.uniforms.uStays.value = Math.exp(-seconds / FADES[c]);
      painter.paint(patch, pair[this.turn]);
      const [moved, tilt] = pair[this.turn].textures;
      this.uniforms[`uMoved${c}`].value = moved;
      this.uniforms[`uTilt${c}`].value = tilt;
      const { side } = this.patches[c];
      (this.uniforms.uGone.value as Vector2[])[c].set((this.sailed.east / side) % 1, (this.sailed.south / side) % 1);
    });
  }

  /**
   * The height of the drawn water at places in metres east and south of the ship.
   * The answer comes a few pictures later, because nothing waits for the graphics chip.
   */
  async heights(points: readonly (readonly [number, number])[]): Promise<Float32Array> {
    const width = Math.min(64, points.length);
    const height = Math.ceil(points.length / width);
    if (this.probe?.count !== points.length) {
      this.forget();
      const list = new DataTexture(new Float32Array(width * height * 2), width, height, RGFormat, FloatType);
      const target = sheet(width, height, { minFilter: NearestFilter, magFilter: NearestFilter });
      this.probe = { count: points.length, target, list };
      this.look.uniforms.uPoints.value = list;
    }
    const { target, list } = this.probe;
    const places = list.image.data as Float32Array;
    points.forEach((p, i) => places.set(p, i * 2));
    list.needsUpdate = true;
    this.painter.paint(this.look, target);
    const raw = new Uint16Array(width * height * 4);
    await this.painter.renderer.readRenderTargetPixelsAsync(target, 0, 0, width, height, raw);
    return Float32Array.from(points, (_, i) => DataUtils.fromHalfFloat(raw[i * 4]));
  }

  dispose(): void {
    this.forget();
    for (const target of [this.spectrum, ...this.work, ...this.finished.flat()]) target.dispose();
    for (const material of this.materials) material.dispose();
  }

  private forget(): void {
    this.probe?.target.dispose();
    this.probe?.list.dispose();
    this.probe = null;
  }
}
