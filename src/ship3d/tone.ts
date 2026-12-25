/**
 * Turns light into what the screen shows, as film does: bright things stay coloured and never
 * burn out. This is AgX by Troy Sobotka in Filament's form, with a little more contrast and colour.
 * A grain finer than one step of the screen keeps smooth skies free of bands.
 */
export const TONE = /* glsl */ `
vec3 toned(vec3 light) {
  const mat3 IN = mat3(0.544812080, 0.140419345, 0.088817138, 0.373797444, 0.754107783, 0.178859755, 0.081380964, 0.105396747, 0.732315427);
  const mat3 OUT = mat3(1.964884692, -0.299376185, -0.164401063, -0.855947375, 1.326398095, -0.238199675, -0.108837317, -0.027021911, 1.402500738);
  vec3 c = clamp((log2(max(IN * light, 1e-10)) + 12.47393) / 16.5, 0.0, 1.0), c2 = c * c, c4 = c2 * c2;
  c = 15.5 * c4 * c2 - 40.14 * c4 * c + 31.96 * c4 - 6.868 * c2 * c + 0.4298 * c2 + 0.1191 * c - 0.00232;
  c = pow(max(c, 0.0), vec3(1.22));
  c = mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, 1.22);
  c = clamp(OUT * pow(max(c, 0.0), vec3(2.2)), 0.0, 1.0);
  c = mix(1.055 * pow(c, vec3(0.41666)) - 0.055, c * 12.92, vec3(lessThan(c, vec3(0.0031308))));
  return c + (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
}
`;
