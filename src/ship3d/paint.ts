import { AddEquation, AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, CustomBlending, DepthTexture, DoubleSide, Group, LessEqualCompare, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, NearestFilter, OneFactor, OneMinusSrcAlphaFactor, OrthographicCamera, Points, Scene, ShaderMaterial, UnsignedIntType, Vector2, Vector3, Vector4, WebGLRenderTarget, type PerspectiveCamera, type Texture } from 'three';
import { sheet, type Painter, type Uniforms } from './gpu';
import type { Hull } from './hull';
import type { Sky } from './sky';
import { HAZE, LIGHT, SKY } from './sky-light';
import type { Model } from './tanker';
import { TONE } from './tone';
import { shapeOf, WAKE } from './wake';

/** Needs the uniforms of the sky and of WAKE. Turns the ship upside down for its mirror image in the water. */
const STANDS = /* glsl */ `
/** -1 while the mirror image is drawn. */
uniform float uFlip;
vec3 eyePlace() { return vec3(cameraPosition.x, cameraPosition.y * uFlip, cameraPosition.z); }
`;

const VERTEX = /* glsl */ `
${STANDS}
attribute vec4 face, look, kind;
uniform sampler2D uOpen;
uniform vec3 uScanners[2];
uniform float uTurn;
varying vec3 vLocal, vNormal, vWorld, vColor;
varying vec3 vKind;
varying float vOpen;
void main() {
  vec3 p = position, n = face.xyz;
  if (kind.x > 2.5) {
    vec3 c = kind.y > 0.5 ? uScanners[1] : uScanners[0];
    float a = uTurn * (kind.y > 0.5 ? 1.0 : 0.83);
    mat2 turn = mat2(cos(a), sin(a), -sin(a), cos(a));
    p.xz = c.xz + turn * (p.xz - c.xz);
    n.xz = turn * n.xz;
  }
  vec2 open = texelFetch(uOpen, ivec2(gl_VertexID % 512, gl_VertexID / 512), 0).rg;
  vOpen = open.y > 0.01 ? open.x / open.y : 1.0;
  vLocal = p;
  vNormal = mat3(modelMatrix) * n;
  vColor = pow(look.rgb, vec3(2.2));
  vKind = vec3(kind.xy, face.w);
  vec4 world = modelMatrix * vec4(p, 1.0);
  vWorld = world.xyz;
  world.y *= uFlip;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

const FRAGMENT = /* glsl */ `
${STANDS}
${SKY}
${LIGHT}
${HAZE}
${TONE}
${WAKE}
uniform vec3 uLampDir;
uniform float uWet, uIndoors, uLoad;
uniform sampler2D uName;
/** Where the name stands at the bow: z of its front end, its width, its lower edge, its height. */
uniform vec4 uNameAt;
/** The same at the stern: half its width, its lower edge, its height, and 1 when there is a name. */
uniform vec4 uNameAft;
varying vec3 vLocal, vNormal, vWorld, vColor;
varying vec3 vKind;
varying float vOpen;

float chance(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float cloudy(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(chance(i), chance(i + vec2(1.0, 0.0)), f.x), mix(chance(i + vec2(0.0, 1.0)), chance(i + vec2(1.0, 1.0)), f.x), f.y);
}
/** A line across a value, as soft as a pixel. */
float seam(float v, float every, float wide) {
  float w = fwidth(v), d = abs(fract(v / every + 0.5) - 0.5) * every;
  return (1.0 - smoothstep(wide, wide + w, d)) * min(1.0, wide * 2.0 / max(w, 1e-4));
}

void main() {
  if (uFlip < 0.0 && vWorld.y < -0.4) discard;
  vec3 N = normalize(gl_FrontFacing == (uFlip > 0.0) ? vNormal : -vNormal), own = mat3(uToShip) * N, color = vColor, glow = vec3(0.0);
  float rough = vKind.z, spec = 0.04;
  if (vKind.x > 1.5 && vKind.x < 2.5) {
    // Plates with their seams, streaks of rust, red paint under the line of the full ship, marks for the draught.
    vec2 q = vec2(vLocal.z, vLocal.y);
    float line = smoothstep(uLoad - fwidth(q.y), uLoad + fwidth(q.y), q.y);
    float dirt = cloudy(q * vec2(0.22, 0.05)) * 0.5 + cloudy(q * vec2(1.7, 0.12)) * 0.5;
    color = mix(vec3(0.165, 0.028, 0.02), color, line) * (1.0 - 0.12 * seam(q.x, 11.6, 0.03) - 0.1 * seam(q.y, 2.6, 0.03)) * (0.82 + 0.36 * dirt);
    float run = smoothstep(0.74, 0.96, cloudy(vec2(q.x * 0.9, q.y * 0.07))) * smoothstep(uLoad - 1.0, uLoad + 6.0, q.y);
    color = mix(color, vec3(0.11, 0.045, 0.022), run * 0.4);
    float share = 0.5 - q.x / uHull.x;
    float mark = max(max(step(abs(share - 0.925), 0.55 / uHull.x), step(abs(share - 0.5), 0.55 / uHull.x)), step(abs(share - 0.05), 0.55 / uHull.x));
    color = mix(color, vec3(0.62), mark * step(q.y, uLoad + 1.0) * (0.5 * step(0.5, fract(q.y / 0.4)) * step(0.35, chance(floor(q / vec2(0.18, 0.1))))));
    if (uNameAft.w > 0.5) {
      float side = sign(vLocal.x);
      vec2 at = vec2((q.x - uNameAt.x) / uNameAt.y, (q.y - uNameAt.z) / uNameAt.w);
      if (side > 0.0) at.x = 1.0 - at.x;
      if (own.z > 0.7) at = vec2(vLocal.x / uNameAft.x * 0.5 + 0.5, (q.y - uNameAft.y) / uNameAft.z);
      if (all(greaterThan(at, vec2(0.0))) && all(lessThan(at, vec2(1.0)))) color = mix(color, vec3(0.75), texture2D(uName, at).r * 0.95);
    }
    // Wet and dark where the waves reach.
    float reach = (1.0 - smoothstep(uHull.w + 0.2, uHull.w + 2.4, q.y + 1.2 * cloudy(q * 0.35)));
    color *= mix(vec3(1.0), vec3(0.6, 0.66, 0.6), reach * 0.8);
    rough = mix(0.38 + 0.25 * dirt, 0.16, reach);
  } else if (vKind.x < 0.5) {
    float dirt = cloudy(vLocal.xz * 0.45 + vLocal.y) * 0.5 + cloudy(vLocal.xz * 2.3 + vLocal.y * 1.7) * 0.5;
    color *= 0.86 + 0.28 * dirt;
    // Worn paint on the decks.
    if (N.y > 0.8 && color.r > color.b * 2.0) color = mix(color, vec3(0.17, 0.10, 0.075), 0.35 * smoothstep(0.45, 0.8, cloudy(vLocal.xz * 0.16)));
  } else if (vKind.x < 1.5) {
    spec = 0.05;
    color = vec3(0.012, 0.016, 0.02);
    glow = vec3(1.0, 0.66, 0.34) * vKind.y / 255.0 * uIndoors;
  }
  if (uWet > 0.0 && N.y > 0.3 && abs(vKind.x - 1.0) > 0.5) {
    float wet = uWet * smoothstep(0.3, 0.9, N.y) * (0.6 + 0.4 * smoothstep(0.35, 0.6, cloudy(vLocal.xz * 0.6)));
    color *= 1.0 - 0.4 * wet;
    rough = mix(rough, 0.1, wet);
  }

  vec3 to = eyePlace() - vWorld;
  float far = length(to);
  vec3 V = to / far, lamp = lamplight();
  float nl = max(0.0, dot(N, uLampDir));
  if (nl > 0.0) lamp *= shipShade(vLocal + own * (0.10 + 0.28 * (1.0 - nl)), 0.75);
  vec3 R = reflect(-V, N), around = skylight(N) * 0.318;
  float f = spec + (1.0 - spec) * pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 5.0) * (1.0 - rough * 0.8);
  vec3 mirror = R.y > 0.0 ? skyAt(R, 0.02 + rough).rgb : faceOf(3).rgb * 0.318;
  mirror = mix(mirror, around, rough);
  vec3 H = normalize(V + uLampDir + 1e-5);
  float a2 = pow(max(rough, 0.06), 4.0), nh = max(0.0, dot(N, H)), d = nh * nh * (a2 - 1.0) + 1.0;
  vec3 shine = lamp * nl * a2 / (3.14159 * d * d) * 0.25 * (spec + (1.0 - spec) * pow(1.0 - clamp(dot(V, H), 0.0, 1.0), 5.0));
  vec3 light = color * (lamp * nl * 0.318 + around * vOpen) + mirror * f * mix(1.0, vOpen, 0.7) + shine + glow;
  if (uSee < 20000.0) light = hazed(light, V, far);
  gl_FragColor = vec4(uFlip > 0.0 ? toned(light) : min(light, vec3(60.0)), 1.0);
}
`;

/** Rails and ropes: never thinner than a pixel, they fade instead. */
const WIRE_VERTEX = /* glsl */ `
${STANDS}
attribute vec4 way, look;
/** Half a pixel at one metre from the eye. */
uniform float uFine;
varying vec3 vLocal, vColor, vWorld;
varying float vThere;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vec3 to = eyePlace() - world.xyz, along = mat3(modelMatrix) * way.xyz;
  vec3 across = normalize(cross(along, to) + 1e-6);
  float real = abs(way.w), drawn = max(real, 1.1 * uFine * length(to));
  vThere = real / drawn;
  world.xyz += across * sign(way.w) * drawn + normalize(to) * 0.04;
  vColor = pow(look.rgb, vec3(2.2));
  vLocal = position;
  vWorld = world.xyz;
  world.y *= uFlip;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

const WIRE_FRAGMENT = /* glsl */ `
${STANDS}
${SKY}
${LIGHT}
${TONE}
${WAKE}
varying vec3 vLocal, vColor, vWorld;
varying float vThere;
void main() {
  vec3 light = vColor * 0.318 * (lamplight() * 0.55 * shipShade(vLocal + vec3(0.0, 0.15, 0.0), 0.75) + skylight(vec3(0.0, 1.0, 0.0)) * 0.6);
  float there = min(1.0, vThere * 1.15);
  gl_FragColor = vec4((uFlip > 0.0 ? toned(light) : light) * there, there);
}
`;

const LAMP_VERTEX = /* glsl */ `
${STANDS}
attribute vec3 look;
attribute vec2 arc;
uniform float uPixel, uTall;
varying vec3 vColor;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vec3 to = eyePlace() - world.xyz;
  float far = length(to);
  vec3 seen = transpose(mat3(modelMatrix)) * to;
  float angle = degrees(atan(seen.x, 1e-6 - seen.z)), middle = 0.5 * (arc.x + arc.y), off = abs(mod(angle - middle + 540.0, 360.0) - 180.0);
  vColor = look * (1.0 - smoothstep(0.5 * (arc.y - arc.x) - 1.0, 0.5 * (arc.y - arc.x) + 2.5, off));
  world.xyz += to / far * 1.2;
  world.y *= uFlip;
  gl_Position = projectionMatrix * viewMatrix * world;
  // Near, a lamp of half a metre with its glow. Far away still a clear point.
  gl_PointSize = max(9.0 * uPixel, uTall * 4.5 / far);
}
`;

const LAMP = /* glsl */ `
${STANDS}
uniform float uLamps;
varying vec3 vColor;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float light = (1.0 - smoothstep(0.08, 0.24, r)) + 0.16 * pow(max(0.0, 1.0 - r), 2.5);
  vec3 seen = mix(vColor, vec3(1.0), 0.75 * (1.0 - smoothstep(0.0, 0.2, r)) * step(0.01, vColor.r + vColor.g + vColor.b));
  gl_FragColor = vec4(seen * light * uLamps * (uFlip > 0.0 ? 1.0 : 2.5), 0.0);
}
`;

/** Draws only how far away things are. */
const DEPTH_VERTEX = /* glsl */ `
uniform mat4 uFrom;
void main() { gl_Position = uFrom * vec4(position, 1.0); }
`;
const DEPTH = /* glsl */ `
void main() { gl_FragColor = vec4(1.0); }
`;

/** Adds up for each point of the ship from how many sides light reaches it. Each point owns a pixel. */
const OPEN_VERTEX = /* glsl */ `
attribute vec4 face;
uniform mat4 uFrom;
uniform vec3 uSide;
uniform vec2 uSize;
uniform highp sampler2DShadow uShade;
varying vec2 vSum;
void main() {
  float weight = max(0.0, dot(face.xyz, uSide));
  vec3 c = (uFrom * vec4(position + face.xyz * 0.12 + uSide * 0.12, 1.0)).xyz * 0.5 + 0.5;
  vSum = vec2(weight * textureLod(uShade, c, 0.0), weight);
  float id = float(gl_VertexID);
  gl_Position = vec4((vec2(mod(id, uSize.x), floor(id / uSize.x)) + 0.5) / uSize * 2.0 - 1.0, 0.0, 1.0);
  gl_PointSize = 1.0;
}
`;
const OPEN = /* glsl */ `
varying vec2 vSum;
void main() { gl_FragColor = vec4(vSum, 0.0, 1.0); }
`;
const SIDES = 40;

/** Luminance of a lit window and of a lamp, in the numbers of the sky. */
const WINDOW = 0.008;
const LANTERN = 0.05;

/** How the ship lies in the sea. */
export interface Stance {
  /** Degrees. */
  heading: number;
  /** Metres. */
  draught: number;
  heave: number;
  /** Radians: bow up, and starboard side up. */
  pitch: number;
  roll: number;
  speedKn: number;
}

function depthMap(size: number): WebGLRenderTarget {
  const map = new WebGLRenderTarget(size, size, { minFilter: NearestFilter, magFilter: NearestFilter });
  const depth = new DepthTexture(size, size, UnsignedIntType);
  depth.compareFunction = LessEqualCompare;
  depth.minFilter = depth.magFilter = LinearFilter;
  map.depthTexture = depth;
  return map;
}

/** The ship as one sees it. */
export class Tanker {
  /** Turns around the middle of the ship at the waterline. */
  readonly group = new Group();
  private readonly body = new Group();
  private readonly uniforms: Uniforms;
  private readonly geometry: BufferGeometry;
  private readonly wires: BufferGeometry;
  private readonly lights: BufferGeometry;
  private readonly paint: ShaderMaterial;
  private readonly wire: ShaderMaterial;
  private readonly lamp: ShaderMaterial;
  private readonly bare: ShaderMaterial;
  /** Adds up the light from one side. */
  private readonly adds: ShaderMaterial;
  private readonly bareScene = new Scene();
  private readonly mirrored = new Scene();
  private readonly twins: [Mesh | Points, Mesh | Points][] = [];
  private readonly shade = depthMap(2048);
  private readonly open: WebGLRenderTarget;
  private readonly mirror: WebGLRenderTarget;
  private readonly shape: Texture;
  private readonly scanners: Model['scanners'];
  private name_: Texture | null = null;
  private readonly tall: number;
  private readonly shadeFrom = new Vector3();
  private readonly none = new OrthographicCamera();

  /** @param around what the water shares with the ship, see wakeUniforms */
  constructor(private readonly painter: Painter, readonly hull: Hull, model: Model, private readonly sky: Sky, private readonly around: Uniforms) {
    this.tall = Math.max(...model.lamps.map((l) => l.at[1])) + 2;
    this.geometry = new BufferGeometry()
      .setAttribute('position', new BufferAttribute(model.points, 3))
      .setAttribute('face', new BufferAttribute(model.normals, 4, true))
      .setAttribute('look', new BufferAttribute(model.colours, 4, true))
      .setAttribute('kind', new BufferAttribute(model.kinds, 4))
      .setIndex(new BufferAttribute(model.index, 1));
    this.wires = new BufferGeometry()
      .setAttribute('position', new BufferAttribute(model.wires.points, 3))
      .setAttribute('way', new BufferAttribute(model.wires.ways, 4))
      .setAttribute('look', new BufferAttribute(model.wires.colours, 4, true))
      .setIndex(new BufferAttribute(model.wires.index, 1));
    this.lights = new BufferGeometry()
      .setAttribute('position', new BufferAttribute(new Float32Array(model.lamps.flatMap((l) => l.at)), 3))
      .setAttribute('look', new BufferAttribute(new Float32Array(model.lamps.flatMap((l) => l.color)), 3))
      .setAttribute('arc', new BufferAttribute(new Float32Array(model.lamps.flatMap((l) => [l.from, l.to])), 2));

    this.bare = new ShaderMaterial({ uniforms: { uFrom: { value: new Matrix4() } }, side: DoubleSide, colorWrite: false, vertexShader: DEPTH_VERTEX, fragmentShader: DEPTH });
    const bare = new Mesh(this.geometry, this.bare);
    bare.frustumCulled = false;
    this.bareScene.add(bare);
    this.open = sheet(512, Math.ceil(model.points.length / 3 / 512), { minFilter: NearestFilter, magFilter: NearestFilter });
    this.adds = new ShaderMaterial({
      uniforms: { uFrom: this.bare.uniforms.uFrom, uSide: { value: new Vector3() }, uSize: { value: new Vector2(this.open.width, this.open.height) }, uShade: { value: null } },
      transparent: true, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneFactor, blendEquation: AddEquation, depthTest: false, depthWrite: false, vertexShader: OPEN_VERTEX, fragmentShader: OPEN,
    });

    this.mirror = sheet(16, 16, { depthBuffer: true, generateMipmaps: true, minFilter: LinearMipmapLinearFilter });
    this.shape = shapeOf(hull);
    this.scanners = model.scanners;

    this.uniforms = {
      ...sky.uniforms, ...around,
      uFlip: { value: 1 }, uOpen: { value: this.open.texture }, uTurn: { value: 0 }, uWet: { value: 0 }, uIndoors: { value: 0 }, uLoad: { value: hull.draught.laden + 0.045 * hull.depth },
      uName: { value: null }, uNameAt: { value: new Vector4() }, uNameAft: { value: new Vector4() }, uFine: { value: 0.001 }, uPixel: { value: 1 }, uTall: { value: 1000 }, uLamps: { value: 0 },
    };
    const { uniforms } = this;
    this.paint = new ShaderMaterial({ uniforms, side: DoubleSide, vertexShader: VERTEX, fragmentShader: FRAGMENT });
    // What the shader gives is already multiplied by how much of it there is.
    const over = { transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor } as const;
    this.wire = new ShaderMaterial({ ...over, uniforms, side: DoubleSide, vertexShader: WIRE_VERTEX, fragmentShader: WIRE_FRAGMENT });
    this.lamp = new ShaderMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, premultipliedAlpha: true, uniforms, vertexShader: LAMP_VERTEX, fragmentShader: LAMP });
    const things: [() => Mesh | Points, number][] = [[() => new Mesh(this.geometry, this.paint), 0], [() => new Mesh(this.wires, this.wire), 20], [() => new Points(this.lights, this.lamp), 21]];
    for (const [make, order] of things) {
      const [real, twin] = [make(), make()];
      for (const thing of [real, twin]) {
        thing.frustumCulled = false;
        thing.renderOrder = order;
      }
      twin.matrixAutoUpdate = twin.matrixWorldAutoUpdate = false;
      this.body.add(real);
      this.mirrored.add(twin);
      this.twins.push([real, twin]);
    }
    this.group.rotation.order = 'YXZ';
    this.group.add(this.body);
  }

  /** From now on this is the ship that the water knows. */
  launch(): void {
    const { around, hull } = this;
    around.uHullShape.value = this.shape;
    around.uMirror.value = this.mirror.texture;
    around.uShade.value = this.shade.depthTexture;
    around.uHull.value.set(hull.length, hull.beam, hull.depth, hull.draught.laden);
    around.uWay.value.y = 1;
    around.uScanners.value.forEach((v: Vector3, i: number) => v.set(...this.scanners[i]));
  }

  /** Compiles its shaders and lets light and shade settle on it. Once, before the first picture. @param pause waits for a quiet moment */
  async prepare(pause: () => Promise<unknown>): Promise<void> {
    await this.painter.warm([this.paint, this.wire, this.lamp, this.bare, this.adds]);
    for (let side = 0; side < SIDES; side += 8) {
      await pause();
      this.lookFrom(side, side + 8);
    }
  }

  /** Paints the ship's name on both sides of the bow and on the stern. */
  name(text: string): void {
    this.name_?.dispose();
    this.name_ = null;
    this.uniforms.uNameAft.value.w = 0;
    if (!text) return;
    const canvas = document.createElement('canvas');
    const pen = canvas.getContext('2d')!;
    const font = '600 96px "Roboto Condensed", Arial, sans-serif';
    pen.font = font;
    pen.letterSpacing = '10px';
    canvas.width = Math.min(2048, Math.ceil(pen.measureText(text).width) + 24);
    canvas.height = 112;
    pen.font = font;
    pen.letterSpacing = '10px';
    pen.fillStyle = '#fff';
    pen.fillText(text, 12, 90, canvas.width - 24);
    this.name_ = new CanvasTexture(canvas);
    this.name_.anisotropy = 4;
    const { hull } = this;
    const tall = 0.075 * hull.depth + 0.4;
    // A long name is written smaller, so that it fits.
    const wide = Math.min((canvas.width / canvas.height) * tall, 0.115 * hull.length);
    const height = (wide * canvas.height) / canvas.width;
    const { uName, uNameAt, uNameAft } = this.uniforms;
    uName.value = this.name_;
    uNameAt.value.set(-0.455 * hull.length, wide, hull.depth - 0.35 * tall - height / 2, height);
    const aft = Math.min(wide, 1.3 * hull.half(0, hull.depth));
    uNameAft.value.set(aft / 2, hull.depth - 2.2 * tall, (aft * canvas.height) / canvas.width, 1);
  }

  /**
   * @param screen height in pixels, and pixels for each point
   * @param rain millimetres an hour
   */
  update(seconds: number, stance: Stance, rain: number, camera: PerspectiveCamera, [height, ratio]: readonly [number, number]): void {
    const { group, body, uniforms: u, around, sky } = this;
    group.position.y = stance.heave;
    group.rotation.set(stance.pitch, (-stance.heading * Math.PI) / 180, stance.roll);
    body.position.y = -stance.draught;
    group.updateMatrixWorld(true);
    around.uToShip.value.copy(body.matrixWorld).invert();
    around.uHull.value.w = stance.draught;
    around.uWay.value.x = stance.speedKn * 0.514444;
    u.uTurn.value = (u.uTurn.value + seconds * 2.5) % (2 * Math.PI * 100);
    u.uWet.value += (Math.min(1, rain / 0.6) - u.uWet.value) * Math.min(1, seconds / 3);
    // Lamps and windows burn as bright as they are for eyes that are used to the light of the moment, but never blind them.
    u.uIndoors.value = Math.min(0.85, WINDOW * sky.eye);
    u.uLamps.value = Math.min(1, LANTERN * sky.eye);
    const across = 2 * Math.tan((camera.fov * Math.PI) / 360);
    u.uFine.value = across / height / 2;
    u.uTall.value = height / across;
    u.uPixel.value = ratio;
    this.castShadow();
  }

  /** Draws the mirror image that the water shows, at half the size of the screen. */
  reflect(camera: PerspectiveCamera, width: number, height: number): void {
    const { mirror, twins, uniforms, painter: { renderer }, around } = this;
    const [w, h] = [Math.max(16, width >> 1), Math.max(16, height >> 1)];
    if (mirror.width !== w || mirror.height !== h) mirror.setSize(w, h);
    for (const [real, twin] of twins) twin.matrixWorld.copy(real.matrixWorld);
    uniforms.uFlip.value = -1;
    renderer.setRenderTarget(mirror);
    renderer.render(this.mirrored, camera);
    renderer.setRenderTarget(null);
    uniforms.uFlip.value = 1;
    around.uMirrorMatrix.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(FLIP);
  }

  /** Takes it out of the water. */
  dispose(): void {
    const { around } = this;
    around.uWay.value.set(0, 0);
    around.uHullShape.value = around.uMirror.value = around.uShade.value = null;
    this.shade.depthTexture?.dispose();
    for (const part of [this.geometry, this.wires, this.lights, this.paint, this.wire, this.lamp, this.bare, this.adds, this.shade, this.open, this.mirror, this.shape, this.name_]) part?.dispose();
  }

  /** Looks at the whole ship from one side, without perspective. */
  private from(side: Vector3): Matrix4 {
    const { hull: { length, beam }, tall } = this;
    const middle = new Vector3(0, tall / 2, 0);
    const reach = Math.hypot(length, beam, tall) / 2 + 2;
    const camera = new OrthographicCamera();
    camera.up.set(0, Math.abs(side.z) > 0.95 ? 1 : 0, Math.abs(side.z) > 0.95 ? 0 : 1);
    camera.position.copy(side).multiplyScalar(reach).add(middle);
    camera.lookAt(middle);
    camera.updateMatrixWorld();
    let [x, y] = [0, 0];
    for (let i = 0; i < 8; i++) {
      const corner = new Vector3((i & 1 ? 0.5 : -0.5) * beam, i & 2 ? tall : 0, (i & 4 ? 0.5 : -0.5) * length).applyMatrix4(camera.matrixWorldInverse);
      [x, y] = [Math.max(x, Math.abs(corner.x)), Math.max(y, Math.abs(corner.y))];
    }
    Object.assign(camera, { left: -x - 0.5, right: x + 0.5, top: y + 0.5, bottom: -y - 0.5, near: 0, far: 2 * reach });
    camera.updateProjectionMatrix();
    return new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  }

  /** The shadow is drawn anew when the lamp has moved by more than half a degree, as the ship sees it. */
  private castShadow(): void {
    const { around, painter: { renderer } } = this;
    const side = new Vector3().copy(this.sky.uniforms.uLampDir.value).transformDirection(around.uToShip.value);
    if (side.dot(this.shadeFrom) > 0.99996) return;
    this.shadeFrom.copy(side);
    // From below the horizon no light comes, and the picture could not be drawn.
    side.y = Math.max(0.02, side.y);
    const from = this.from(side.normalize());
    around.uShadeMatrix.value.copy(from);
    const m = from.elements;
    around.uShadeScale.value.set(Math.hypot(m[0], m[4], m[8]) / 2, Math.hypot(m[1], m[5], m[9]) / 2);
    this.bare.uniforms.uFrom.value.copy(from);
    renderer.setRenderTarget(this.shade);
    renderer.render(this.bareScene, this.none);
    renderer.setRenderTarget(null);
  }

  /** Soft shadows: how much of the sky each point sees. Some of the sides at a time. */
  private lookFrom(first: number, end: number): void {
    const { open, adds, painter: { renderer } } = this;
    const map = depthMap(1024);
    adds.uniforms.uShade.value = map.depthTexture;
    const each = new Points(this.geometry, adds);
    each.frustumCulled = false;
    const scene = new Scene().add(each);
    const auto = renderer.autoClear;
    renderer.setRenderTarget(open);
    if (first === 0) renderer.clear();
    for (let i = first; i < end; i++) {
      // Evenly from everywhere above, and a little from below: the sea gives light too.
      const y = 1 - ((i + 0.5) / SIDES) * 1.12, r = Math.sqrt(1 - Math.min(1, y * y)), a = i * 2.399963;
      const side = new Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
      adds.uniforms.uSide.value.copy(side);
      this.bare.uniforms.uFrom.value.copy(this.from(side));
      renderer.autoClear = true;
      renderer.setRenderTarget(map);
      renderer.render(this.bareScene, this.none);
      renderer.autoClear = false;
      renderer.setRenderTarget(open);
      renderer.render(scene, this.none);
    }
    renderer.autoClear = auto;
    renderer.setRenderTarget(null);
    map.depthTexture?.dispose();
    map.dispose();
  }
}

const FLIP = new Matrix4().makeScale(1, -1, 1);
