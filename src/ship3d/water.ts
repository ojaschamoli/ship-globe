import { BufferAttribute, BufferGeometry, Group, LinearFilter, LinearMipmapLinearFilter, Mesh, RepeatWrapping, ShaderMaterial, UnsignedByteType, Vector2, Vector3, type PerspectiveCamera, type RawShaderMaterial, type WebGLRenderTarget } from 'three';
import { brush, sheet, type Painter, type Uniforms } from './gpu';
import { FIRST_K, SLOPE_STEPS } from './sea-state';
import type { Sky } from './sky';
import { HAZE, LIGHT, SKY } from './sky-light';
import { TONE } from './tone';
import { WAKE } from './wake';
import { SEA, type Waves } from './waves';

/** What foam looks like from near: a net of bubbles in red, streaks in green, soft patches in blue. */
const FOAM = /* glsl */ `
out vec4 o0;
vec2 chance(vec2 p, float n) {
  uvec3 v = uvec3(uvec2(ivec2(mod(p, n))), uint(n)) * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x;
  return vec2(v.xy >> 8u) / 16777216.0;
}
/** How near a place is to the border between two bubbles. */
float net(vec2 p, float n) {
  vec2 i = floor(p * n), f = fract(p * n);
  float first = 9.0, second = 9.0;
  for (int k = 0; k < 25; k++) {
    vec2 g = vec2(k % 5, k / 5) - 2.0, d = g + chance(i + g, n) - f;
    float r = dot(d, d);
    if (r < first) { second = first; first = r; } else second = min(second, r);
  }
  return 1.0 - smoothstep(0.0, 0.55, sqrt(second) - sqrt(first));
}
float soft(vec2 p, float n) {
  vec2 i = floor(p * n), f = fract(p * n), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(chance(i, n).x, chance(i + vec2(1.0, 0.0), n).x, u.x), mix(chance(i + vec2(0.0, 1.0), n).x, chance(i + 1.0, n).x, u.x), u.y);
}
void main() {
  vec2 p = gl_FragCoord.xy / 512.0;
  vec2 bent = p + 0.05 * vec2(soft(p, 8.0) - 0.5, soft(p + 0.37, 8.0) - 0.5) + 0.012 * vec2(soft(p, 32.0) - 0.5, soft(p + 0.61, 32.0) - 0.5);
  float patches = soft(bent, 6.0) * 0.45 + soft(bent, 14.0) * 0.28 + soft(bent, 32.0) * 0.17 + soft(bent, 80.0) * 0.1;
  float lace = (net(bent, 9.0) * 0.45 + net(bent, 22.0) * 0.33 + net(bent, 54.0) * 0.22) * 0.7 + patches * 0.5;
  float streaks = soft(p, 8.0) * 0.45 + soft(p, 24.0) * 0.35 + soft(p, 96.0) * 0.2;
  // Spread evenly from 0 to 1, so that a threshold of 0.8 leaves a fifth of the water white.
  o0 = vec4(0.5 + 0.5 * tanh(0.851 * (vec3(lace, streaks, patches) - vec3(0.591, 0.482, 0.464)) / vec3(0.168, 0.134, 0.131)), 1.0);
}
`;

/** The sea is a disc around the eye, finer the nearer. Rings grow by this part of their distance. */
const GROWS = 0.04;
const NEAR = 10;
const radius = (ring: number): number => NEAR * (Math.exp(GROWS * ring) - 1);
const INNER = 45;
export const SECTORS = 24;

const VERTEX = /* glsl */ `
${SEA}
uniform vec2 uEye;
uniform float uN, uStep;
varying vec2 vBase;
varying vec3 vPlace;
varying float vUp;
void main() {
  vec2 base = position.xz + uEye;
  float r = length(position.xz), gap = max(${GROWS} * (r + ${NEAR}.0), uStep * r);
  vec3 blur = max(vec3(0.0), log2(gap * uN / uSides));
  vec3 d = textureLod(uMoved0, base / uSides.x + uGone[0], blur.x).xyz + textureLod(uMoved1, base / uSides.y + uGone[1], blur.y).xyz * (1.0 - smoothstep(10.0, 40.0, gap));
  vPlace = vec3(base.x, 0.0, base.y) + d;
  vBase = base;
  vUp = d.y;
  // The Earth is round: from the bridge the horizon is 20 kilometres off.
  vec2 off = vPlace.xz - cameraPosition.xz;
  vPlace.y -= dot(off, off) / 12742000.0;
  gl_Position = projectionMatrix * viewMatrix * vec4(vPlace, 1.0);
}
`;

const FRAGMENT = /* glsl */ `
${SEA}
${SKY}
${LIGHT}
${HAZE}
${TONE}
${WAKE}
uniform sampler2D uTilt0, uTilt1, uTilt2, uFoam;
uniform float uSlopes[${SLOPE_STEPS}];
uniform float uRoughness, uFinest, uHigh, uRain;
uniform vec3 uLampDir;
uniform vec2 uWind;
varying vec2 vBase;
varying vec3 vPlace;
varying float vUp;

/** Mean square slope of all waves that are longer than a wave number stands for. */
float slopesTo(float k) {
  float x = clamp(4.0 * log2(clamp(k, ${FIRST_K}, uFinest) / ${FIRST_K}) - 1.0, 0.0, ${(SLOPE_STEPS - 1.01).toFixed(2)});
  int i = int(x);
  return mix(uSlopes[i], uSlopes[i + 1], fract(x));
}

/** How much small waves hide each other, seen from an angle c, with slopes s. */
float hidden(float c, float s) {
  float a = c / (s * sqrt(max(1e-6, 1.0 - c * c)));
  return a < 1.6 ? (1.0 - 1.259 * a + 0.396 * a * a) / (3.535 * a + 2.181 * a * a) : 0.0;
}

void main() {
  vec3 to = cameraPosition - vPlace;
  float far = length(to);
  vec3 V = to / far;
  vec2 dx = dFdx(vBase), dy = dFdy(vBase);
  float wide = max(length(dx), length(dy)), foot = max(min(length(dx), length(dy)), wide / 8.0);

  // Where this water lies from the ship. There is none inside the hull.
  bool ship = uWay.y > 0.5;
  vec3 own = (uToShip * vec4(vPlace, 1.0)).xyz;
  vec2 deck = vec2(own.x, -own.z), wake = vec2(0.0);
  float beside = ship ? length(max(vec2(abs(deck.x) - hullAt(0.5 + deck.y / uHull.x, own.y), abs(deck.y) - 0.5 * uHull.x), 0.0)) : 1e5, shade = 1.0, covered = 0.0;
  if (ship) {
    if (abs(deck.x) < hullAt(0.5 + deck.y / uHull.x, own.y) - 0.1) discard;
    if (deck.y < 0.6 * uHull.x && abs(deck.x) < uHull.y + 0.1 * max(0.0, -deck.y)) wake = churned(deck);
    shade = shadeOnWater(own, beside);
    // Close to the plates half of the sky is missing.
    covered = 0.5 * exp(-1.5 * beside / max(1.0, uHull.z - uHull.w));
  }

  vec4 tilt = texture2D(uTilt0, vBase / uSides.x + uGone[0]) + texture2D(uTilt1, vBase / uSides.y + uGone[1]) + texture2D(uTilt2, vBase / uSides.z + uGone[2]);
  // Where a crest is about to fall over, the water would be steeper than anything.
  vec2 slope = tilt.xy / max(1.0 + tilt.zw, 0.25) * (1.0 - 0.65 * wake.y);
  if (ship) {
    vec2 drawn = kelvin(deck, foot);
    slope += (transpose(mat3(uToShip)) * vec3(drawn.x, 0.0, -drawn.y)).xz;
  }
  vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));

  // Waves too small for a pixel make it rough. The eye sees more of those that lean towards it.
  float rough2 = max(0.0004, (uRoughness - slopesTo(1.6 / foot)) * (1.0 - 0.7 * wake.y) + 0.012 * uRain), rough = sqrt(rough2), nv = dot(N, V);
  vec3 level = normalize(vec3(V.x + 1e-5, 0.0, V.z));
  float t = max(nv, 0.0) / max(0.05, sqrt(max(0.0, 1.0 - nv * nv))) / rough;
  float phi = 0.39894 * exp(-0.5 * t * t), big = 0.5 * (1.0 + sqrt(1.0 - exp(-0.62665706 * t * t)));
  vec3 M = normalize(N + level * rough * big / (phi + t * big));
  float F = 0.02 + 0.98 * pow(1.0 - clamp(nv, 0.02, 1.0), 5.0 * exp(-2.69 * rough)) / (1.0 + 22.7 * pow(rough, 1.5));

  vec3 R = reflect(-V, M);
  R = normalize(vec3(R.x, abs(R.y) + 0.01, R.z));
  vec3 mirror = skyAt(R, 0.02 + 1.6 * rough).rgb;
  if (ship) {
    // Follows the mirrored ray to where it meets the box around the ship, and looks that place up in the mirror image.
    vec2 ray = (mat3(uToShip) * R).xz, box = 0.5 * uHull.yx + 1.0;
    ray += vec2(step(0.0, ray.x) - 0.5, step(0.0, ray.y) - 0.5) * 1e-4;
    vec2 one = (-box * sign(ray) - own.xz) / ray, two = (box * sign(ray) - own.xz) / ray;
    float enter = max(max(one.x, one.y), 0.0), leave = min(two.x, two.y);
    if (leave > enter) {
      vec4 spot = uMirrorMatrix * vec4(vPlace + R * enter, 1.0);
      vec2 at = spot.xy / spot.w * 0.5 + 0.5, inside = smoothstep(vec2(0.0), vec2(0.03), at) * (1.0 - smoothstep(vec2(0.97), vec2(1.0), at));
      float lod = log2(max(1.0, 1.6 * rough * enter / far * float(textureSize(uMirror, 0).y)));
      vec4 image = textureLod(uMirror, at, lod) * inside.x * inside.y * smoothstep(0.0, 0.3 * uHull.y, leave - enter);
      mirror = mirror * (1.0 - image.a) + image.rgb;
    }
  }

  vec3 lamp = lamplight() * shade, sky = faceOf(2).rgb * (1.0 - covered);
  vec3 H = normalize(V + uLampDir + 1e-5);
  float hn = max(dot(H, N), 1e-3), nl = max(dot(N, uLampDir), 0.0);
  vec3 off = H - N * hn;
  float p = exp(-0.5 * dot(off, off) / (hn * hn) / rough2) / (6.2831853 * rough2);
  float Fh = 0.02 + 0.98 * pow(1.0 - clamp(dot(V, H), 0.0, 1.0), 5.0);
  vec3 glitter = lamp * Fh * p / (4.0 * pow(hn, 4.0) * max(0.08, nv) * (1.0 + hidden(max(nv, 0.01), rough) + hidden(max(nl, 0.01), rough))) * smoothstep(-0.02, 0.02, uLampDir.y);

  // Light that comes out of the water again: deep blue, and green where the sun shines through a crest.
  vec3 down = lamp * max(uLampDir.y, 0.0) + sky;
  float crest = clamp(vUp / max(uHigh, 0.5) + 0.35, 0.0, 1.0), behind = pow(max(dot(-level.xz, normalize(uLampDir.xz + 1e-5)), 0.0), 3.0) * (1.0 - smoothstep(0.7, 1.0, V.y));
  vec3 body = vec3(0.0016, 0.0135, 0.031) * down * 0.318;
  body += vec3(0.004, 0.032, 0.030) * down * (0.25 + 1.3 * behind) * crest * crest * clamp(uHigh / 3.0, 0.0, 1.0) * (0.4 + 2.5 * length(slope));
  vec3 color = mix(body, mirror, F) + glitter;

  // Foam: a net of bubbles with holes and ragged edges. From far away only the mean of it is left.
  float large = texture2D(uMoved0, vBase / uSides.x + uGone[0]).a, small = texture2D(uMoved1, vBase / uSides.y + uGone[1]).a;
  float wide_ = texture2D(uFoam, (vBase + uGone[0] * uSides.x) / 177.0).b;
  float white = clamp(max(large * (0.35 + 0.65 * wide_), small * (0.55 + 0.45 * smoothstep(0.35, 0.8, crest))), 0.0, 1.0);
  vec2 world = vBase + uGone[1] * uSides.y;
  // A gale draws old foam out into streaks along the wind.
  float blow = length(uWind), gale = smoothstep(24.0, 48.0, blow);
  if (gale > 0.0) {
    vec2 along = vec2(dot(world, uWind), dot(world, vec2(-uWind.y, uWind.x))) / blow;
    float streak = texture2D(uFoam, along / vec2(260.0, 31.0)).g * 0.55 + texture2D(uFoam, along / vec2(97.0, 9.0)).g * 0.45;
    white = max(white, 0.6 * gale * smoothstep(0.62 - 0.12 * gale, 0.95, streak));
  }
  white = max(white, wake.x);
  if (white > 0.004) {
    float big = texture2D(uFoam, world / 43.0).b, mid = texture2D(uFoam, world.yx / 11.3).r, fine = texture2D(uFoam, world / 3.1).r;
    float n = clamp(0.5 + 1.5 * (big * 0.38 + mid * 0.36 + fine * 0.26 - 0.5), 0.0, 1.0), soft_ = 0.12 + 0.4 * smoothstep(0.4, 9.0, wide);
    float foam = smoothstep(1.0 - white - soft_, 1.0 - white + soft_, n) * smoothstep(0.0, 0.1, white);
    color = mix(color, vec3(0.8) * (0.5 + 0.25 * mid + 0.25 * fine) * (lamp * max(nl, 0.0) + sky) * 0.318, foam * (0.65 + 0.3 * white));
  }

  gl_FragColor = vec4(toned(hazed(color, V, far)), 1.0);
}
`;

/** How the sea looks: mirror, glitter, depth and foam. */
export class Water {
  readonly group = new Group();
  private readonly uniforms: Uniforms;
  private readonly material: ShaderMaterial;
  private readonly net = brush(FOAM, {});
  private readonly foam: WebGLRenderTarget;
  private coarse: boolean | null = null;
  private outer!: Mesh;
  private perSector = 0;

  /** @param ship what the ship does to the water, see wakeUniforms */
  constructor(private readonly painter: Painter, private readonly waves: Waves, sky: Sky, ship: Uniforms) {
    this.foam = sheet(512, 512, { type: UnsignedByteType, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, wrapS: RepeatWrapping, wrapT: RepeatWrapping, generateMipmaps: true, anisotropy: 4 });
    this.uniforms = { ...waves.uniforms, ...sky.uniforms, ...ship, uFoam: { value: this.foam.texture }, uEye: { value: new Vector2() }, uN: { value: waves.size }, uStep: { value: 1 }, uHigh: { value: 1 }, uRain: { value: 0 }, uWind: { value: new Vector2() } };
    this.material = new ShaderMaterial({ uniforms: this.uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT });
    this.rough = false;
  }

  /** The shader that paints the net of foam. */
  get materials(): RawShaderMaterial[] {
    return [this.net];
  }

  /** The net of foam is the same for every sea. Once, before anything else. */
  prepare(): void {
    this.painter.paint(this.net, this.foam);
  }

  /** A coarser disc, for a slow device. */
  set rough(rough: boolean) {
    if (rough === this.coarse) return;
    this.coarse = rough;
    this.forget();
    const [rings, around] = rough ? [170, 240] : [210, 360];
    this.uniforms.uStep.value = (2 * Math.PI) / around;
    const places = new Float32Array(3 + rings * around * 3);
    for (let i = 1; i <= rings; i++) for (let j = 0; j < around; j++) {
      const a = (j / around) * 2 * Math.PI;
      places.set([Math.sin(a) * radius(i), 0, -Math.cos(a) * radius(i)], 3 + ((i - 1) * around + j) * 3);
    }
    const position = new BufferAttribute(places, 3);
    const at = (ring: number, j: number): number => 1 + (ring - 1) * around + (j % around);
    const part = (indices: number[]): Mesh => {
      const mesh = new Mesh(new BufferGeometry().setAttribute('position', position), this.material);
      mesh.geometry.setIndex(indices);
      mesh.frustumCulled = false;
      this.group.add(mesh);
      return mesh;
    };
    const square = (i: number, j: number): number[] => [at(i, j), at(i, j + 1), at(i + 1, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)];
    const inner: number[] = [];
    for (let j = 0; j < around; j++) inner.push(0, at(1, j + 1), at(1, j));
    for (let i = 1; i < INNER; i++) for (let j = 0; j < around; j++) inner.push(...square(i, j));
    part(inner);
    // Twice round, so that any part of the circle is one piece.
    const wide = around / SECTORS;
    const once: number[] = [];
    for (let s = 0; s < SECTORS; s++) for (let i = INNER; i < rings; i++) for (let j = 0; j < wide; j++) once.push(...square(i, s * wide + j));
    this.perSector = once.length / SECTORS;
    this.outer = part(once.concat(once));
  }

  /** @param wind towards where, as a vector in knots */
  update(camera: PerspectiveCamera, rain: number, wind: readonly [number, number]): void {
    const { uEye, uHigh, uRain, uWind } = this.uniforms;
    uEye.value.set(Math.round(camera.position.x), Math.round(camera.position.z));
    uHigh.value = this.waves.surface.height;
    uRain.value = Math.min(1, rain / 4);
    uWind.value.set(...wind);
    const [first, count] = sectorsIn(camera);
    this.outer.geometry.setDrawRange(first * this.perSector, count * this.perSector);
  }

  private forget(): void {
    for (const mesh of this.group.children as Mesh[]) mesh.geometry.dispose();
    this.group.clear();
  }

  dispose(): void {
    this.forget();
    for (const thing of [this.foam, this.net, this.material]) thing.dispose();
  }
}

/** The sectors of the disc that a camera can see: the first one, and how many. */
export function sectorsIn(camera: PerspectiveCamera): [number, number] {
  const corner = new Vector3();
  const ahead = camera.getWorldDirection(new Vector3());
  // Looking down, everything around the eye is in the picture.
  if (ahead.y < -0.75) return [0, SECTORS];
  const middle = Math.atan2(ahead.x, -ahead.z);
  let half = 0;
  for (const x of [-1, 1]) for (const y of [-1, 1]) {
    corner.set(x, y, 0.5).unproject(camera).sub(camera.position);
    const off = Math.atan2(corner.x, -corner.z) - middle;
    half = Math.max(half, Math.abs(Math.atan2(Math.sin(off), Math.cos(off))));
  }
  const step = (2 * Math.PI) / SECTORS;
  // Waves move the points sideways, so a little more than what is in sight.
  const from = Math.floor((middle - half) / step - 0.35);
  const count = Math.min(SECTORS, Math.ceil((middle + half) / step + 0.35) - from);
  return [((from % SECTORS) + SECTORS) % SECTORS, count];
}
