import { CLEAR_SIZE } from './atmosphere';

/**
 * The shaders that paint the sky with its clouds into one picture.
 */

/** Metres that one can see in clean sea air. */
export const CLEAR_AIR = 50_000;
/** Points along each side of the block of noise that the clouds are cut from. */
export const NOISE = 64;

export const NOISE_SLICE = /* glsl */ `
uniform float uAt;
out vec4 o0;
vec3 chance(vec3 p, float n) {
  uvec3 v = uvec3(ivec3(mod(p, n))) * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return vec3(v >> 8u) / 16777216.0;
}
/** Round cells, brightest in their middle. */
float cells(vec3 p, float n) {
  vec3 i = floor(p * n), f = fract(p * n);
  float near = 1.0;
  for (int k = 0; k < 27; k++) {
    vec3 g = vec3(k % 3, (k / 3) % 3, k / 9) - 1.0, d = g + chance(i + g, n) - f;
    near = min(near, dot(d, d));
  }
  return 1.0 - sqrt(near);
}
float waves(vec3 p, float n) {
  vec3 i = floor(p * n), f = fract(p * n), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float sum = 0.0;
  for (int k = 0; k < 8; k++) {
    vec3 g = vec3(k & 1, (k >> 1) & 1, (k >> 2) & 1), w = mix(1.0 - u, u, g);
    sum += w.x * w.y * w.z * dot(chance(i + g, n) * 2.0 - 1.0, f - g);
  }
  return sum;
}
float puffs(vec3 p, float n) { return cells(p, n) * 0.6 + cells(p, n * 2.0) * 0.28 + cells(p, n * 4.0) * 0.12; }
void main() {
  vec3 p = vec3(gl_FragCoord.xy / ${NOISE}.0, uAt);
  float soft = 0.5 + 0.75 * (waves(p, 4.0) + waves(p, 8.0) * 0.5 + waves(p, 16.0) * 0.25 + waves(p, 32.0) * 0.125);
  float big = puffs(p, 4.0);
  o0 = vec4(clamp((soft - big + 1.0) / (2.0 - big), 0.0, 1.0), puffs(p, 8.0), clamp(soft, 0.0, 1.0), big);
}
`;

/** The clear sky, from the tables of sun and Moon. */
export const CLEAR = /* glsl */ `
uniform sampler2D uSunEven, uSunGlow, uMoonEven, uMoonGlow;
uniform vec3 uSunDir, uMoonDir, uNight;
float around(float c, float g) {
  float g2 = g * g;
  return 0.119366 * (1.0 - g2) * (1.0 + c * c) / ((2.0 + g2) * pow(max(1e-4, 1.0 + g2 - 2.0 * g * c), 1.5));
}
vec3 clearFrom(sampler2D even, sampler2D glow, vec3 light, vec3 d) {
  vec2 a = normalize(d.xz + 1e-6), b = normalize(light.xz + 1e-6);
  vec2 at = vec2(atan(abs(a.x * b.y - a.y * b.x), dot(a, b)) / 3.14159265, sqrt(max(0.0, asin(clamp(d.y, -1.0, 1.0))) / 1.5707963));
  at.x = (at.x * ${(CLEAR_SIZE[0] - 1).toFixed(1)} + 0.5) / ${CLEAR_SIZE[0].toFixed(1)};
  return texture(even, at).rgb + texture(glow, at).rgb * around(dot(d, light), 0.76);
}
vec3 clearAt(vec3 d) {
  return clearFrom(uSunEven, uSunGlow, uSunDir, d) + clearFrom(uMoonEven, uMoonGlow, uMoonDir, d) + uNight * (1.0 + 0.8 * exp(-6.0 * max(d.y, 0.0)));
}
`;

/** Needs CLEAR. What a clear sky gives to level ground. */
export const CLEAR_LIGHT = /* glsl */ `
out vec4 o0;
void main() {
  vec3 sum = vec3(0.0);
  for (int j = 0; j < 12; j++) for (int i = 0; i < 24; i++) {
    float el = (float(j) + 0.5) / 12.0 * 1.5707963, az = (float(i) + 0.5) / 24.0 * 6.2831853;
    sum += clearAt(vec3(sin(az) * cos(el), sin(el), -cos(az) * cos(el))) * sin(el) * cos(el);
  }
  o0 = vec4(sum * 1.5707963 / 12.0 * 6.2831853 / 24.0, 1.0);
}
`;

/** Needs CLEAR. The whole sky with its clouds: round from north, and up from the horizon. Alpha is what gets through from behind. */
export const PICTURE = /* glsl */ `
uniform sampler3D uNoise;
uniform sampler2D uClearLight;
uniform vec2 uSize, uDrift, uWind;
uniform vec3 uLampDir, uLampLow, uLampMid, uLampHigh, uCover;
uniform float uSee, uWet, uTurn;
uniform int uSteps;
out vec4 o0;

const float LOW = 700.0;

/** Metres along a ray to a height over the round Earth. */
float reach(float up, float h) {
  const float R = 6371000.0;
  return -R * up + sqrt(R * R * up * up + 2.0 * R * h + h * h);
}

float lift(float v, float from) { return clamp((v - from) / (1.0 - from), 0.0, 1.0); }

float bend(float c, float g) {
  float g2 = g * g;
  return 0.0795775 * (1.0 - g2) / pow(1.0 + g2 - 2.0 * g * c, 1.5);
}

/** How thick the low clouds are at a place, with h from their base to their top. */
float lowCloud(vec3 p, float h, bool fine) {
  float cover = uCover.x, top = mix(0.6, 1.0, cover);
  float shape = smoothstep(0.0, 0.14, h) * (1.0 - smoothstep(top * 0.35, top, h));
  if (shape <= 0.0) return 0.0;
  vec2 q = p.xz + uDrift;
  float group = texture(uNoise, vec3(q / 38000.0, 0.13)).b;
  vec4 n = texture(uNoise, vec3(q.x, p.y * 1.4, q.y) / 6500.0);
  float here = clamp(cover * 1.02 + (group - 0.5) * 1.3 * (1.0 - cover) * smoothstep(0.0, 0.25, cover), 0.0, 1.0);
  float thick = lift(n.r * shape, 0.98 - here * 0.92);
  // A closed deck has no gaps, but thinner and thicker places.
  if (cover > 0.8) thick = max(thick, smoothstep(0.8, 1.0, cover) * shape * (0.35 + 0.65 * n.b));
  if (thick <= 0.0) return 0.0;
  if (fine) {
    float curls = texture(uNoise, vec3(q.x, p.y, q.y) / 1150.0).g;
    thick = lift(thick, 0.38 * mix(1.0 - curls, curls, clamp(h * 6.0, 0.0, 1.0)));
  }
  return thick * mix(0.5, 1.0, h);
}

void main() {
  vec2 at = gl_FragCoord.xy / uSize;
  float az = at.x * 6.2831853, el = at.y * at.y * 1.5707963;
  vec3 d = vec3(sin(az) * cos(el), sin(el), -cos(az) * cos(el));
  vec3 clear = clearAt(d), sky = texelFetch(uClearLight, ivec2(0), 0).rgb;
  // Sunlight that clouds have scattered lights other clouds, and falls on through a closed deck.
  vec3 whole = sky + uLampLow * max(uLampDir.y, 0.0), spread = mix(sky, whole, 0.55);
  float c = dot(d, uLampDir);

  // Low clouds, step by step along the ray, each step lit through the cloud towards the light.
  float high = mix(1700.0, 2500.0, uCover.x), from = reach(d.y, LOW), to = min(reach(d.y, high), from + 30000.0), dt = (to - from) / float(uSteps);
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * uTurn, vec2(0.06711056, 0.00583715))));
  float left = 1.0, depth = 0.0, seen = 0.0, dense = 0.05 * (1.0 + 0.6 * uWet);
  vec3 low = vec3(0.0);
  if (uCover.x > 0.01) for (int i = 0; i < uSteps; i++) {
    float t = from + (float(i) + grain) * dt, height = d.y * t + t * t * (1.0 - d.y * d.y) / 12742000.0, h = (height - LOW) / (high - LOW);
    if (h < 0.0 || h > 1.0) continue;
    vec3 p = d * t;
    float thick = lowCloud(p, h, true);
    if (thick <= 0.002) continue;
    float shade = 0.0, s = 90.0, far = 0.0;
    for (int k = 0; k < 5; k++) {
      far += 0.5 * s;
      float hh = (height + uLampDir.y * far - LOW) / (high - LOW);
      if (hh < 1.0) shade += lowCloud(p + uLampDir * far, max(hh, 0.0), k < 2) * dense * s;
      far += 0.5 * s;
      s *= 1.7;
    }
    // Light that has been scattered once, twice and more often in the cloud.
    float lamp = 0.0, a = 1.0, b = 1.0, g = 1.0;
    for (int k = 0; k < 3; k++) {
      lamp += b * exp(-shade * a) * mix(bend(c, 0.8 * g), bend(c, -0.25 * g), 0.35);
      a *= 0.28; b *= 0.55; g *= 0.5;
    }
    // Under the thick parts of a cloud it is darker.
    float roof = lowCloud(p, min(1.0, h + 0.22), false) + lowCloud(p, min(1.0, h + 0.5), false);
    vec3 light = uLampLow * lamp * (1.0 - 0.6 * exp(-thick * dense * 160.0)) * 1.6 + spread * 0.0795775 * mix(0.75, 1.6, h) * mix(1.0, 0.55, uWet) * mix(1.25, 0.45, smoothstep(0.1, 1.1, roof));
    float through = exp(-thick * dense * dt), part = left * (1.0 - through);
    low += part * light;
    depth += part * t;
    seen += part;
    left *= through;
    if (left < 0.01) { left = 0.0; break; }
  }
  // Far clouds take the colour of the air before them.
  if (seen > 0.0) low = mix(clear * seen, low, exp(-depth / seen / 45000.0));

  // The middle deck: a rippled sheet.
  float t2 = reach(d.y, 4200.0), mid = 0.0;
  vec3 midLight = vec3(0.0);
  if (uCover.y > 0.01) {
    vec2 q = (d * t2).xz + uDrift * 1.3;
    float small = texture(uNoise, vec3(q / 2300.0, 0.7)).r, sheet = texture(uNoise, vec3(q / 9000.0, 0.4)).r * 0.6 + small * 0.4;
    float lit = small - texture(uNoise, vec3((q + uLampDir.xz * 260.0) / 2300.0, 0.7)).r;
    mid = smoothstep(1.0 - uCover.y * 0.95, 1.25 - uCover.y * 0.8, sheet + 0.12) * 0.85 * exp(-t2 / 120000.0);
    midLight = uLampMid * (0.045 + 0.5 * bend(c, 0.6)) * (0.75 + 0.8 * lit) + sky * 0.1;
  }

  // The high deck: ice, drawn out by the wind.
  float t3 = reach(d.y, 9000.0), ice = 0.0;
  if (uCover.z > 0.01) {
    vec2 r = (d * t3).xz + uDrift * 2.0, w = normalize(uWind + 1e-5);
    r = vec2(dot(r, w), dot(r, vec2(-w.y, w.x)));
    r.y += 2600.0 * texture(uNoise, vec3(r / 42000.0, 0.2)).b;
    float veil = texture(uNoise, vec3(r.x / 60000.0, r.y / 11000.0, 0.31)).b * 0.6 + texture(uNoise, vec3(r.x / 21000.0, r.y / 3000.0, 0.77)).b * 0.4;
    ice = smoothstep(0.78 - uCover.z * 0.5, 1.05 - uCover.z * 0.35, veil) * 0.6 * exp(-t3 / 260000.0);
  }
  vec3 iceLight = uLampHigh * (0.05 + 0.6 * bend(c, 0.7)) + sky * 0.05;

  vec3 color = mix(mix(clear, iceLight, ice), midLight, mid) * left + low;
  float open = (1.0 - ice) * (1.0 - mid) * left;
  // Rain and spray hang below the clouds and hide what is far away.
  float hazy = exp(-3.912 * max(0.0, 1.0 / uSee - 1.0 / ${CLEAR_AIR}.0) * 450.0 / max(d.y, 0.004));
  vec3 veiled = whole * vec3(0.95, 1.0, 1.05) * mix(0.3, mix(0.13, 0.09, uWet), max(uCover.x, uCover.y)) * 0.318;
  o0 = vec4(mix(veiled, color, hazy), open * hazy);
}
`;

/** The grain of the picture is so even that the mean of three by three points is free of it. */
export const COPY = /* glsl */ `
uniform sampler2D uFrom;
out vec4 o0;
void main() {
  ivec2 size = textureSize(uFrom, 0), p = ivec2(gl_FragCoord.xy);
  o0 = vec4(0.0);
  for (int k = 0; k < 9; k++) {
    ivec2 d = ivec2(k % 3, k / 3) - 1;
    o0 += texelFetch(uFrom, ivec2((p.x + d.x + size.x) % size.x, clamp(p.y + d.y, 0, size.y - 1)), 0) * float((2 - abs(d.x)) * (2 - abs(d.y))) / 16.0;
  }
}
`;
