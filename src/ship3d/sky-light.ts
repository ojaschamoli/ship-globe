/**
 * How other shaders read the painted sky, and the light that it gives.
 */

/** Reads the pictures of the sky. The last one gives way to the next without a jump. */
export const SKY = /* glsl */ `
uniform sampler2D uSkyA, uSkyB;
/** How much of B there is, and what makes A and B as bright as the eye sees them. */
uniform vec3 uSkyMix;
vec4 skyIn(sampler2D sky, vec2 at, float blur) {
  vec2 size = vec2(textureSize(sky, 0));
  float lod = max(0.0, log2(max(1e-4, blur) * size.x / 6.2831853));
  return textureLod(sky, vec2(at.x, clamp(at.y, 0.5 * exp2(lod) / size.y, 1.0 - 0.5 / size.y)), lod);
}
/** @param blur in radians */
vec4 skyAt(vec3 d, float blur) {
  // Straight up is no direction of the compass.
  vec2 at = vec2(atan(d.x, 1e-7 - d.z) / 6.2831853, sqrt(max(0.0, asin(clamp(d.y, -1.0, 1.0))) / 1.5707963));
  vec4 b = skyIn(uSkyB, at, blur) * vec4(uSkyMix.zzz, 1.0);
  if (uSkyMix.x < 1.0) b = mix(skyIn(uSkyA, at, blur) * vec4(uSkyMix.yyy, 1.0), b, uSkyMix.x);
  return b;
}
`;

/** Needs SKY. What the sky and the sea around give to surfaces that face each way, and the light of the lamp. */
export const AROUND = /* glsl */ `
uniform vec3 uLampDir, uLampColor;
/** How wide the view to the lamp is. While time runs, single clouds must not switch it on and off. */
uniform float uWide;
out vec4 o0;
void main() {
  int face = int(gl_FragCoord.x);
  if (face == 6) {
    o0 = vec4(uLampColor * skyAt(normalize(uLampDir + vec3(0.0, 0.004, 0.0)), uWide).a, 1.0);
    return;
  }
  vec3 n = vec3(face == 0 ? 1 : face == 1 ? -1 : 0, face == 2 ? 1 : face == 3 ? -1 : 0, face == 4 ? 1 : face == 5 ? -1 : 0), sum = vec3(0.0), level = vec3(0.0);
  for (int j = 0; j < 10; j++) for (int i = 0; i < 24; i++) {
    float el = (float(j) + 0.5) / 10.0 * 1.5707963, az = (float(i) + 0.5) / 24.0 * 6.2831853;
    vec3 d = vec3(sin(az) * cos(el), sin(el), -cos(az) * cos(el)), sky = skyAt(d, 0.2).rgb;
    float size = cos(el) * 1.5707963 / 10.0 * 6.2831853 / 24.0;
    // The sea gives back what it mirrors, more of it towards the horizon.
    sum += size * (sky * max(0.0, dot(d, n)) + (0.03 + 0.4 * pow(1.0 - d.y, 5.0)) * sky * max(0.0, dot(vec3(d.x, -d.y, d.z), n)));
    level += size * sky * d.y;
  }
  o0 = vec4(sum + level * vec3(0.012, 0.03, 0.045) * 0.5 * (1.0 - n.y), dot(level, vec3(0.3333)));
}
`;

/** Needs the faces of AROUND. */
export const LIGHT = /* glsl */ `
uniform sampler2D uAroundA, uAroundB;
vec4 faceOf(int i) {
  vec4 b = texelFetch(uAroundB, ivec2(i, 0), 0) * uSkyMix.z;
  if (uSkyMix.x < 1.0) b = mix(texelFetch(uAroundA, ivec2(i, 0), 0) * uSkyMix.y, b, uSkyMix.x);
  return b;
}
/** Light of the sky on something that faces this way. */
vec3 skylight(vec3 n) {
  vec3 q = n * n;
  return q.x * faceOf(n.x > 0.0 ? 0 : 1).rgb + q.y * faceOf(n.y > 0.0 ? 2 : 3).rgb + q.z * faceOf(n.z > 0.0 ? 4 : 5).rgb;
}
/** Light of the sun or the Moon, after the clouds. */
vec3 lamplight() { return faceOf(6).rgb; }
`;

/** Needs SKY and LIGHT. */
export const HAZE = /* glsl */ `
/** How many metres one can see, and how much of the air around the ship lies in sunlight. */
uniform float uSee, uSunlit;
/** What is left of a colour behind so much air. @param V towards the eye */
vec3 hazed(vec3 color, vec3 V, float far) {
  // Far things take the colour of the sky at the horizon. After sunset the air near the ship lies in the dark.
  // Looking down there is no horizon: the haze has the colour of all the light around, and there is less of it higher up.
  vec3 haze = mix(faceOf(2).rgb * 0.318, skyAt(normalize(vec3(-V.x, 0.004, -V.z)), 0.03).rgb, uSunlit * (1.0 - smoothstep(0.15, 0.6, V.y)));
  float high = max(1.0, abs(cameraPosition.y)) / 1500.0;
  return mix(haze, color, exp(-3.912 * far / uSee * (1.0 - exp(-high)) / high));
}
`;
