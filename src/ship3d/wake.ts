import { DataTexture, DataUtils, HalfFloatType, LinearFilter, Matrix4, RedFormat, Vector2, Vector3, Vector4 } from 'three';
import type { Uniforms } from './gpu';
import type { Hull } from './hull';

/**
 * What the ship does to the sea: foam at the bow, along the side and behind the screw, smooth water
 * astern, and the waves that every ship draws behind it. Also its shadow and its mirror image.
 * In all this p.x is metres to starboard and p.y metres ahead of the middle of the ship.
 */
export const WAKE = /* glsl */ `
uniform mat4 uToShip, uShadeMatrix, uMirrorMatrix;
uniform sampler2D uHullShape, uMirror;
uniform highp sampler2DShadow uShade;
/** How much of the shadow map a metre takes. */
uniform vec2 uShadeScale;
/** Length, beam and depth of the hull, and how deep it lies. */
uniform vec4 uHull;
/** Metres a second through the water, and 1 when there is a ship at all. */
uniform vec2 uWay;

/** Half the width of the hull at a share of its length from the stern, and at a height above the keel. */
float hullAt(float share, float height) {
  vec2 size = vec2(textureSize(uHullShape, 0));
  return share < 0.0 || share > 1.0 ? 0.0 : texture2D(uHullShape, (vec2(share, clamp(height / uHull.z, 0.0, 1.0)) * (size - 1.0) + 0.5) / size).r;
}

/** 0 in the shadow that the ship throws on itself. */
float shipShade(vec3 place, float soft) {
  vec3 c = (uShadeMatrix * vec4(place, 1.0)).xyz * 0.5 + 0.5;
  if (any(greaterThan(abs(c.xy - 0.5), vec2(0.5)))) return 1.0;
  vec2 t = soft / vec2(textureSize(uShade, 0));
  return 0.25 * (texture(uShade, vec3(c.xy + t * vec2(-1.0, -0.4), c.z)) + texture(uShade, vec3(c.xy + t * vec2(0.4, -1.0), c.z)) + texture(uShade, vec3(c.xy + t * vec2(1.0, 0.4), c.z)) + texture(uShade, vec3(c.xy + t * vec2(-0.4, 1.0), c.z)));
}

/** The same on the water. The sun is no point, so the further away from the ship, the softer the edge. */
float shadeOnWater(vec3 place, float beside) {
  vec3 c = (uShadeMatrix * vec4(place, 1.0)).xyz * 0.5 + 0.5;
  vec2 wide = max(1.5 / vec2(textureSize(uShade, 0)), 0.009 * beside * uShadeScale);
  if (any(greaterThan(abs(c.xy - 0.5), 0.5 + wide))) return 1.0;
  c.z = min(c.z, 0.9999);
  float a = 6.2832 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), sum = 0.0;
  for (int i = 0; i < 8; i++) {
    a += 2.4;
    sum += texture(uShade, vec3(c.xy + wide * sqrt((float(i) + 0.5) / 8.0) * vec2(cos(a), sin(a)), c.z));
  }
  return sum / 8.0;
}

/** How white the ship makes the water (x), and how smooth it leaves it (y). */
vec2 churned(vec2 p) {
  float L = uHull.x, B = uHull.y, speed = smoothstep(1.0, 6.5, uWay.x), white = 0.0, smoothed = 0.0;
  // Without cargo the screw works close under the surface.
  float shallow = 1.0 - smoothstep(0.3, 0.7, uHull.w / uHull.z);
  float astern = -0.485 * L - p.y;
  if (astern > -0.1 * L) {
    float s = max(astern, 0.0), w = 0.2 * B + 0.055 * s, off = abs(p.x) / w;
    white = smoothstep(-0.05 * L, 0.03 * L, astern) * (1.0 - smoothstep(0.25, 1.2, off)) * ((0.62 + 0.25 * shallow) * exp(-s / (0.5 * L)) + 0.24 * exp(-s / (3.5 * L)));
    // The two edges of the wash stay white for longer than its middle.
    white = max(white, 0.55 * exp(-s / (1.1 * L)) * (1.0 - smoothstep(0.0, 0.35, abs(off - 0.95))) * smoothstep(0.0, 0.1 * L, astern));
    w = 0.42 * B + 0.045 * s;
    smoothed = smoothstep(-0.05 * L, 0.12 * L, astern) * (1.0 - smoothstep(0.55, 1.0, abs(p.x) / w)) * exp(-s / (8.0 * L));
  }
  float share = 0.5 + p.y / L, behindBow = 0.462 * L - p.y;
  if (behindBow > -8.0 && share > 0.0) {
    float d = abs(p.x) - hullAt(share, uHull.w), b = max(behindBow, 0.0);
    // The wave that the bow throws aside, and the foam that slides along the plates.
    float thrown = (1.0 - smoothstep(0.0, 3.0 + 0.09 * b, abs(d - 0.6 - 0.13 * b))) * exp(-b / (0.17 * L));
    float skin = (1.0 - smoothstep(0.0, 1.0 + 0.02 * b, d)) * (0.4 + 0.5 * exp(-b / (0.12 * L)));
    white = max(white, smoothstep(-8.0, 5.0, behindBow) * max(thrown, skin));
  }
  return clamp(vec2(white, smoothed) * speed, 0.0, 1.0);
}

/** Lord Kelvin's waves behind something that moves: both kinds, from the exact angles. Gives their slope. */
vec2 fan(vec2 p, float speed, float foot, float height) {
  float s = -p.y, y = abs(p.x);
  if (s < 2.0 || s * s <= 8.05 * y * y) return vec2(0.0);
  float k0 = 9.81 / (speed * speed), q = sqrt(s * s - 8.0 * y * y);
  vec2 slope = vec2(0.0);
  for (int i = 0; i < 2; i++) {
    float t = (s + (i == 0 ? -q : q)) / (4.0 * max(y, 0.05)), c2 = 1.0 / (1.0 + t * t), c = sqrt(c2), k = k0 / c2;
    float a = height * inversesqrt(1.0 + k0 * s * 0.6) * exp(-0.55 * t * t) * (1.0 - smoothstep(0.25, 1.0, k * foot * 0.6)) * smoothstep(1.0, 1.06, s * s / (8.0 * y * y + 0.01)) * exp(-s / 1400.0);
    float g = a * k * cos(k * (s * c + y * c * t));
    slope += vec2(sign(p.x) * g * c * t, -g * c);
  }
  return slope;
}
vec2 kelvin(vec2 p, float foot) {
  if (uWay.x < 1.0) return vec2(0.0);
  float height = 0.0024 * uHull.x * smoothstep(1.0, 7.0, uWay.x);
  return fan(p - vec2(0.0, 0.44 * uHull.x), uWay.x, foot, height) + fan(p + vec2(0.0, 0.47 * uHull.x), uWay.x, foot, 0.7 * height);
}
`;

/** What WAKE needs. Without a ship the sea stays as it is. */
export function wakeUniforms(): Uniforms {
  return {
    uToShip: { value: new Matrix4() },
    uShadeMatrix: { value: new Matrix4() },
    uMirrorMatrix: { value: new Matrix4() },
    uHullShape: { value: null },
    uMirror: { value: null },
    uShade: { value: null },
    uShadeScale: { value: new Vector2(1, 1) },
    uHull: { value: new Vector4(1, 1, 1, 1) },
    uWay: { value: new Vector2() },
    /** What the two radars turn around. */
    uScanners: { value: [new Vector3(), new Vector3()] },
  };
}

/** The hull as a picture: half its width, from stern to bow and from the keel to the deck. */
export function shapeOf(hull: Hull): DataTexture {
  const [long, high] = [512, 32];
  const data = new Uint16Array(long * high);
  for (let j = 0; j < high; j++) for (let i = 0; i < long; i++) data[j * long + i] = DataUtils.toHalfFloat(hull.half(i / (long - 1), (j / (high - 1)) * hull.depth));
  const shape = new DataTexture(data, long, high, RedFormat, HalfFloatType);
  shape.minFilter = shape.magFilter = LinearFilter;
  shape.needsUpdate = true;
  return shape;
}
