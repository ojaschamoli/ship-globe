import type { Vec3 } from '../astro/sun';

/**
 * Light in the air, after Hillaire, "A Scalable and Production Ready Sky and Atmosphere
 * Rendering Technique" (2020). Kilometres; red, green and blue.
 */
const GROUND = 6360;
const TOP = 6460;
const RAYLEIGH: Vec3 = [5.802e-3, 13.558e-3, 33.1e-3];
const MIE = 3.996e-3;
const MIE_LOST = 8.396e-3;
const OZONE: Vec3 = [0.65e-3, 1.881e-3, 0.085e-3];
const RAD = Math.PI / 180;
/** Half the width of the sun, in degrees. */
const HALF_SUN = 0.267;
/** The eye of somebody on deck. */
export const EYE = 0.03;

/** The horizon lies this far down, as the sine of its height. */
const horizon = (height: number): number => -Math.sqrt(1 - (GROUND / (GROUND + height)) ** 2);

/** The part of sun or moonlight that reaches a height, for a light that stands at an altitude in degrees. */
export function sunlight(altitude: number, height = EYE): Vec3 {
  const low = horizon(height);
  const dip = Math.asin(low) / RAD;
  const over = Math.min(1, Math.max(0, (altitude - dip + HALF_SUN) / (2 * HALF_SUN)));
  if (over === 0) return [0, 0, 0];
  const mu = Math.max(low, Math.sin(altitude * RAD));
  const r = GROUND + height;
  const far = -r * mu + Math.sqrt(r * r * (mu * mu - 1) + TOP * TOP);
  const STEPS = 48;
  const lost = [0, 0, 0];
  for (let i = 0; i < STEPS; i++) {
    const [from, to] = [far * (i / STEPS) ** 2, far * ((i + 1) / STEPS) ** 2];
    const t = (from + to) / 2;
    const h = Math.max(0, Math.sqrt(r * r + t * t + 2 * r * mu * t) - GROUND);
    const [air, dust, ozone] = [Math.exp(-h / 8), Math.exp(-h / 1.2), Math.max(0, 1 - Math.abs(h - 25) / 15)];
    for (let c = 0; c < 3; c++) lost[c] += (RAYLEIGH[c] * air + MIE_LOST * dust + OZONE[c] * ozone) * (to - from);
  }
  return lost.map((v) => over * Math.exp(-v)) as Vec3;
}

/** The light of a clear day by the altitude of the sun: degrees, and the power of ten of its lux. */
const DAY = [[-18, -4], [-12, -2.12], [-9, -0.8], [-6, 0.53], [-3, 1.8], [0, 2.7], [5, 3.68], [15, 4.3], [30, 4.76], [60, 5.02], [90, 5.1]];
const STARS = 0.0012;

/** Lux on level ground under a clear sky. The Moon counts with the part of it that is lit. */
export function daylight(sun: number, moon: { altitude: number; lit: number }): number {
  const x = Math.min(90, Math.max(-18, sun));
  const i = Math.max(1, DAY.findIndex(([altitude]) => altitude >= x));
  const [[a, from], [b, to]] = [DAY[i - 1], DAY[i]];
  const day = 10 ** (from + ((x - a) / (b - a)) * (to - from));
  // Half a Moon gives a tenth of the light of a full one: its hills throw shadows.
  const full = 0.32 * sunlight(moon.altitude)[1] * Math.max(0.03, Math.sin(moon.altitude * RAD));
  return day + full * moon.lit ** 3.5 + STARS;
}

/** The same air for the graphics chip. Tables for the light that comes through need uThrough and uMany. */
export const AIR = /* glsl */ `
const float PI = 3.14159265;
const float GROUND = ${GROUND.toFixed(1)};
const float TOP = ${TOP.toFixed(1)};
const vec3 RAYLEIGH = vec3(${RAYLEIGH.join(', ')});
const float MIE = ${MIE};
const float MIE_LOST = ${MIE_LOST};
const vec3 OZONE = vec3(${OZONE.join(', ')});

float horizonAt(float h) { float q = GROUND / (GROUND + h); return -sqrt(max(0.0, 1.0 - q * q)); }

vec3 lostAt(float h) {
  return RAYLEIGH * exp(-h / 8.0) + MIE_LOST * exp(-h / 1.2) + OZONE * max(0.0, 1.0 - abs(h - 25.0) / 15.0);
}

/** Kilometres from a height to the end of the air, or to the ground. */
float reachOf(float r, float mu, bool ground) {
  float d = r * r * (mu * mu - 1.0) + (ground ? GROUND * GROUND : TOP * TOP);
  return ground ? -r * mu - sqrt(max(0.0, d)) : -r * mu + sqrt(max(0.0, d));
}
`;

/** Needs AIR. The light of a sun at an altitude, given as its sine, that gets to a height. */
export const THROUGH = /* glsl */ `
uniform sampler2D uThrough;
vec3 throughAt(float h, float mu) {
  float low = horizonAt(h);
  float over = clamp((mu - low + 0.0047) / 0.0094, 0.0, 1.0);
  vec2 size = vec2(textureSize(uThrough, 0));
  vec2 at = vec2(sqrt(clamp(h / 100.0, 0.0, 1.0)), sqrt(max(0.0, mu - low) / (1.0 - low)));
  return over * texture(uThrough, (at * (size - 1.0) + 0.5) / size).rgb;
}
`;

/** Needs AIR. Fills the table of THROUGH. */
export const THROUGH_TABLE = /* glsl */ `
uniform vec2 uSize;
out vec4 o0;
void main() {
  vec2 at = (gl_FragCoord.xy - 0.5) / (uSize - 1.0);
  float h = 100.0 * at.x * at.x + 0.001;
  float low = horizonAt(h), mu = low + (1.0 - low) * at.y * at.y, r = GROUND + h, far = reachOf(r, mu, false);
  vec3 lost = vec3(0.0);
  for (int i = 0; i < 48; i++) {
    float a = float(i) / 48.0, b = float(i + 1) / 48.0, t = far * (a * a + b * b) * 0.5;
    lost += lostAt(max(0.0, sqrt(r * r + t * t + 2.0 * r * mu * t) - GROUND)) * far * (b * b - a * a);
  }
  o0 = vec4(exp(-lost), 1.0);
}
`;

/** Needs AIR and THROUGH. Light that is scattered more than once comes from everywhere alike. */
export const MANY_TABLE = /* glsl */ `
uniform vec2 uSize;
out vec4 o0;
void main() {
  vec2 at = (gl_FragCoord.xy - 0.5) / (uSize - 1.0);
  float h = 100.0 * at.x * at.x + 0.01, sun = -0.3 + 1.3 * at.y, r = GROUND + h, side = sqrt(max(0.0, 1.0 - sun * sun));
  vec3 light = vec3(0.0), again = vec3(0.0);
  for (int i = 0; i < 8; i++) for (int j = 0; j < 4; j++) {
    float mu = -1.0 + 2.0 * (float(i) + 0.5) / 8.0, phi = (float(j) + 0.5) / 4.0 * PI, along = mu * sun + sqrt(1.0 - mu * mu) * side * cos(phi);
    bool ground = mu < horizonAt(h);
    float far = reachOf(r, mu, ground);
    vec3 left = vec3(1.0);
    for (int k = 0; k < 16; k++) {
      float a = float(k) / 16.0, b = float(k + 1) / 16.0, t = far * (a * a + b * b) * 0.5, dt = far * (b * b - a * a);
      float rr = sqrt(r * r + t * t + 2.0 * r * mu * t), hh = max(0.0, rr - GROUND);
      vec3 lost = lostAt(hh), step_ = exp(-lost * dt), part = left * (1.0 - step_) / max(lost, 1e-9);
      vec3 scattered = RAYLEIGH * exp(-hh / 8.0) + MIE * exp(-hh / 1.2);
      light += part * scattered * throughAt(hh, (r * sun + t * along) / rr);
      again += part * scattered;
      left *= step_;
    }
    float there = (r * sun + far * along) / GROUND;
    // The sea sends back six percent.
    if (ground) light += left * throughAt(0.001, there) * max(0.0, there) * 0.06 * 4.0;
  }
  o0 = vec4(light / 32.0 / (4.0 * PI) / (1.0 - again / 32.0), 1.0);
}
`;

/** Columns round from the light to the opposite side, and rows up. Both need AIR and THROUGH. */
export const CLEAR_SIZE = [32, 64] as const;

/** The clear sky for one altitude and power of the light: scattered evenly (o0), and the glow around the light without its shape (o1). */
export const CLEAR_TABLE = /* glsl */ `
uniform sampler2D uMany;
uniform vec2 uSize;
uniform float uSun, uPower;
layout(location = 0) out vec4 o0;
layout(location = 1) out vec4 o1;
vec3 manyAt(float h, float sun) {
  vec2 size = vec2(textureSize(uMany, 0));
  return texture(uMany, (clamp(vec2(sqrt(h / 100.0), (sun + 0.3) / 1.3), 0.0, 1.0) * (size - 1.0) + 0.5) / size).rgb * smoothstep(-0.32, -0.2, sun);
}
void main() {
  vec2 at = (gl_FragCoord.xy - vec2(0.5, 0.0)) / vec2(uSize.x - 1.0, uSize.y);
  // The horizon of somebody on deck lies a little lower than level. The sea hides the rest.
  float el = at.y * at.y * 0.5 * PI, mu = sin(el), r = GROUND + ${EYE}, side = sqrt(max(0.0, 1.0 - uSun * uSun)), phi = at.x * PI;
  float along = mu * uSun + cos(el) * side * cos(phi), far = reachOf(r, mu, false);
  vec3 left = vec3(1.0), even = vec3(0.0), glow = vec3(0.0);
  for (int k = 0; k < 40; k++) {
    float a = float(k) / 40.0, b = float(k + 1) / 40.0, t = far * (a * a + b * b) * 0.5, dt = far * (b * b - a * a);
    float rr = sqrt(r * r + t * t + 2.0 * r * mu * t), h = max(0.0, rr - GROUND), sun = (r * uSun + t * along) / rr;
    vec3 lost = lostAt(h), step_ = exp(-lost * dt), part = left * (1.0 - step_) / max(lost, 1e-9), light = throughAt(h, sun);
    float air = exp(-h / 8.0), dust = exp(-h / 1.2);
    even += part * (RAYLEIGH * air * light * 0.0596831 * (1.0 + along * along) + (RAYLEIGH * air + MIE * dust) * manyAt(h, sun));
    glow += part * MIE * dust * light;
    left *= step_;
  }
  o0 = vec4(even * uPower, 1.0);
  o1 = vec4(glow * uPower, 1.0);
}
`;
