import { SKY } from './sky-light';
import { TONE } from './tone';

/**
 * The shaders of what stands on the screen: the painted sky, and in front of it sun, Moon and stars.
 */

export const DOME_VERTEX = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = (projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0)).xyww;
}
`;

/** Shared with the Sky page. */
export const SEAS = /* glsl */ `
/** The dark seas of the Moon, as somebody on Earth sees them: east and north on its face, their size and depth. */
float seasOfMoon(vec2 p) {
  const vec4 SEAS[10] = vec4[10](vec4(-0.24, 0.55, 0.30, 0.9), vec4(0.29, 0.47, 0.20, 0.9), vec4(0.45, 0.14, 0.24, 1.0), vec4(0.80, 0.29, 0.12, 0.9), vec4(0.72, -0.10, 0.17, 0.7), vec4(0.53, -0.26, 0.10, 0.7), vec4(-0.24, -0.34, 0.24, 0.7), vec4(-0.56, -0.40, 0.12, 0.8), vec4(-0.70, 0.22, 0.34, 0.8), vec4(-0.02, 0.83, 0.16, 0.4));
  // Their shores are ragged, and they run into each other.
  p += 0.03 * vec2(sin(p.y * 11.0 + p.x * 5.0), sin(p.x * 13.0 - p.y * 4.0)) + 0.014 * vec2(sin(p.y * 31.0 - p.x * 9.0), sin(p.x * 27.0 + p.y * 14.0));
  float bright = 1.0;
  for (int i = 0; i < 10; i++) bright *= 1.0 - SEAS[i].w * (1.0 - smoothstep(SEAS[i].z * 0.3, SEAS[i].z * 1.4, length((p - SEAS[i].xy) * vec2(1.0, 1.15))));
  return 0.55 + 0.45 * bright;
}
`;

export const DOME = /* glsl */ `
${SKY}
${TONE}
uniform mediump sampler3D uNoise;
uniform vec3 uSunDir, uMoonDir, uSunDisc, uMoonDisc;
uniform mat3 uStars;
uniform float uMilky;
varying vec3 vDir;
/** The Milky Way, with the dark lanes of dust along its middle. */
vec3 milky(vec3 d) {
  const vec3 POLE = vec3(-0.19808, 0.45598, -0.86767), MIDDLE = vec3(-0.87344, -0.48383, -0.05487);
  float off = dot(d, POLE), side = 0.5 + 0.5 * dot(d, MIDDLE);
  vec4 big = texture(uNoise, d * 0.55 + 0.3), small = texture(uNoise, d * 1.7);
  float wavy = abs(off + 0.07 * (big.b - 0.5)), band = exp(-wavy / mix(0.13, 0.19, side)) * (0.3 + 0.7 * side * side) + 1.1 * exp(-10.0 * (1.0 - dot(d, MIDDLE)));
  float dust = smoothstep(0.42, 0.72, big.b * 0.55 + small.b * 0.45 + 0.12 * side) * exp(-wavy / 0.075);
  return mix(vec3(0.75, 0.85, 1.0), vec3(1.0, 0.9, 0.78), side * side) * band * (0.65 + 0.7 * small.b) * (1.0 - 0.8 * dust);
}
${SEAS}
void main() {
  vec3 d = normalize(vDir);
  vec4 sky = skyAt(d, 0.0);
  float off = length(d - uSunDir);
  float disc = (1.0 - smoothstep(0.0044, 0.0049, off));
  vec3 color = sky.rgb + sky.a * uSunDisc * (disc + 0.012 * exp(-off / 0.012) + 0.0016 * exp(-off / 0.05));
  if (uMilky > 0.0) color += sky.a * uMilky * exp(-0.2 / max(0.03, d.y)) * milky(d * uStars);
  // The Moon is a ball in sunlight, so its phase comes by itself. Drawn a little larger, as it feels.
  const float SIZE = 0.0066;
  vec3 pole = normalize(uStars * vec3(0.0, 1.0, 0.0)), east = normalize(cross(pole, -uMoonDir)), north = cross(-uMoonDir, east);
  vec2 at = vec2(dot(d, east), dot(d, north)) / SIZE;
  float r2 = dot(at, at);
  if (dot(d, uMoonDir) > 0.0 && r2 < 1.4) {
    vec3 n = normalize(east * at.x + north * at.y - uMoonDir * sqrt(max(0.0, 1.0 - r2)));
    float edge = (1.0 - smoothstep(0.94, 1.06, r2));
    color = mix(color, sky.rgb + sky.a * uMoonDisc * seasOfMoon(at) * smoothstep(-0.05, 0.25, dot(n, uSunDir)), edge * step(0.01, sky.a));
  } else {
    color += sky.a * uMoonDisc * 0.006 * exp(-max(0.0, sqrt(r2) - 1.0) / 2.5) * step(0.0, dot(d, uMoonDir));
  }
  gl_FragColor = vec4(toned(color), 1.0);
}
`;

export const STARS_VERTEX = /* glsl */ `
${SKY}
attribute vec2 star;
uniform mat3 uStars;
uniform float uStarlight, uPixel, uClock;
varying vec4 vColor;
void main() {
  vec3 d = normalize(uStars * position);
  float magnitude = star.x * 10.0 - 2.0, warmth = star.y * 2.4 - 0.4;
  gl_Position = (projectionMatrix * mat4(mat3(viewMatrix)) * vec4(d, 1.0)).xyww;
  // Low stars shine through more air, and flicker.
  float air = 1.0 / max(0.03, d.y + 0.025), seen = skyAt(d, 0.0).a * exp(-0.18 * air) * step(0.0, d.y);
  float flicker = 1.0 + 0.35 * min(1.0, air / 6.0) * sin(uClock * (7.0 + 5.0 * fract(star.x * 91.7)) + position.x * 400.0);
  // Bright ones are drawn wider, so that they stand out without a hard white point.
  float size = clamp(1.8 + 0.5 * (3.0 - magnitude), 1.8, 5.0) * uPixel;
  float power = pow(10.0, -0.4 * magnitude) * seen * flicker * uStarlight;
  vec3 color = mix(vec3(0.72, 0.84, 1.0), vec3(1.0, 0.72, 0.45), smoothstep(-0.1, 1.5, warmth));
  vColor = vec4(color * power / (size * size), 1.0);
  gl_PointSize = size;
  if (power <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
`;

export const STARS = /* glsl */ `
${TONE}
varying vec4 vColor;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  gl_FragColor = vec4(max(vec3(0.0), toned(vColor.rgb * exp(-3.0 * dot(p, p)))), 1.0);
}
`;
