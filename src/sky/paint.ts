import type { Vec3 } from '../astro/sun';
import { Program, setImage } from '../map/gl';
import { SEAS } from '../ship3d/sky-front';
import type { Chart } from './chart';
import { type Basis, mixed, type Size } from './look';

/** Something that shines as a point: a planet or a satellite. */
export interface Shine {
  /** In the axes of the sky. */
  at: Vec3;
  magnitude: number;
  colour: [number, number, number];
}

/** What there is to be drawn. Directions have the axes of the sky: x to the east, y up, z to the south. */
export interface Scene {
  basis: Basis;
  /** Pixels of the page, as in look.ts. */
  focal: number;
  size: Size;
  /** Turns the directions of the star file into those of the sky. Row by row. */
  stars: number[];
  sun: Vec3;
  moon: Vec3;
  shines: Shine[];
  /** The number of the constellation that the owner has tapped, or -1. */
  chosen: number;
  /** The camera's picture is behind, so only lines and lights are drawn. */
  live: boolean;
  /** Seconds, for the flicker of the stars. */
  clock: number;
}

/** Every shader sees the sky in the same way. */
const VIEW = /* glsl */ `
uniform mat3 u_stars;
uniform vec3 u_right, u_up, u_back;
/** Half the view, in pixels, and the pixels to a point 45 degrees beside the middle. */
uniform vec2 u_half;
uniform float u_focal, u_ratio;
`;

const CORNERS = /* glsl */ `#version 300 es
in vec2 a_corner;
out vec2 v_at;
void main() {
  v_at = a_corner;
  gl_Position = vec4(a_corner, 0.0, 1.0);
}`;

const NIGHT = /* glsl */ `#version 300 es
precision highp float;
precision highp sampler2D;
${VIEW}
uniform sampler2D u_milky;
uniform vec3 u_sun, u_moon;
in vec2 v_at;
out vec4 color;
${SEAS}
float grain(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec3 d = normalize(v_at.x * u_half.x / u_focal * u_right + v_at.y * u_half.y / u_focal * u_up - u_back);
  float low = exp(-max(d.y, 0.0) * 5.0);
  vec3 sky = mix(vec3(0.016, 0.027, 0.058), vec3(0.052, 0.082, 0.118), low);
  // From the sky back to the stars, where the picture of the Milky Way belongs.
  vec3 s = d * u_stars;
  vec3 milky = textureLod(u_milky, vec2(atan(s.x, s.z) / 6.2831853, 0.5 - asin(clamp(s.y, -1.0, 1.0)) / 3.14159265), 0.0).rgb;
  // Its brightest clouds are still soft.
  sky += milky * 1.4 / (1.0 + 1.5 * max(milky.r, milky.b)) * exp(-0.14 / max(0.03, d.y));

  float off = length(d - u_sun);
  sky = mix(sky, vec3(1.0, 0.96, 0.84), 1.0 - smoothstep(0.0085, 0.0095, off));
  sky += vec3(1.0, 0.72, 0.36) * (0.55 * exp(-off / 0.03) + 0.16 * exp(-off / 0.14)) * step(0.009, off);

  // The Moon is a ball in sunlight, so its phase comes by itself. It is drawn larger than it is, as it feels.
  const float SIZE = 0.0125;
  vec3 pole = normalize(u_stars * vec3(0.0, 1.0, 0.0)), east = normalize(cross(pole, -u_moon)), north = cross(-u_moon, east);
  vec2 at = vec2(dot(d, east), dot(d, north)) / SIZE;
  float r2 = dot(at, at), ahead = step(0.0, dot(d, u_moon));
  vec3 ball = normalize(east * at.x + north * at.y - u_moon * sqrt(max(0.0, 1.0 - r2)));
  float edge = u_ratio / (u_focal * SIZE);
  vec3 face = vec3(0.98, 0.96, 0.90) * seasOfMoon(at) * (0.035 + 0.965 * smoothstep(-0.05, 0.28, dot(ball, u_sun)));
  sky = mix(sky, face, ahead * (1.0 - smoothstep(1.0 - edge, 1.0 + edge, sqrt(r2))));
  float lit = 0.5 - 0.5 * dot(u_moon, u_sun);
  sky += vec3(0.55, 0.62, 0.72) * lit * 0.20 * exp(-max(0.0, sqrt(r2) - 1.0) / 2.6) * step(1.0, r2) * ahead;

  // Below the horizon is the sea.
  vec3 sea = mix(vec3(0.016, 0.036, 0.048), vec3(0.004, 0.010, 0.015), smoothstep(0.0, 0.32, -d.y));
  float line = 1.2 / u_focal * u_ratio;
  sky = mix(sea, sky, smoothstep(-line, line, d.y));
  color = vec4(sky + (grain(gl_FragCoord.xy) - 0.5) / 255.0, 1.0);
}`;

const POINTS_VERTEX = /* glsl */ `#version 300 es
precision highp float;
${VIEW}
uniform float u_faintest, u_clock, u_strong;
in vec3 a_dir;
/** Its brightness and warmth, as the star file has them. */
in vec2 a_star;
in vec3 a_colour;
out vec4 v_color;
void main() {
  vec3 d = u_stars * a_dir;
  float ahead = -dot(d, u_back), magnitude = a_star.x * 10.0 - 2.0, warmth = a_star.y * 2.4 - 0.4;
  gl_Position = vec4(dot(d, u_right) * u_focal / u_half.x, dot(d, u_up) * u_focal / u_half.y, 0.0, ahead);
  // Eyes see each step of five magnitudes as about the same.
  float bright = clamp((u_faintest - magnitude) / (u_faintest + 1.5), 0.0, 1.35);
  float haze = smoothstep(0.0, 0.22, d.y + 0.03);
  float flicker = 1.0 + 0.22 * (1.0 - 0.75 * haze) * sin(u_clock * (6.0 + 5.0 * fract(a_star.x * 91.7)) + a_dir.x * 400.0);
  gl_PointSize = (2.9 + 17.0 * bright * bright * bright * bright) * u_ratio * u_strong;
  vec3 star = mix(vec3(0.74, 0.85, 1.0), vec3(1.0, 0.76, 0.52), smoothstep(-0.1, 1.5, warmth));
  v_color = vec4(mix(star, a_colour, step(0.001, a_colour.r)), min(1.25, (0.20 + 1.45 * bright) * (0.35 + 0.65 * haze) * flicker));
  if (d.y < 0.0 || ahead < 0.05 || bright <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;

const POINTS = /* glsl */ `#version 300 es
precision highp float;
in vec4 v_color;
out vec4 color;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(p, p);
  // A white core in a soft halo of its colour.
  float core = exp(-7.0 * r2) * max(0.0, 1.0 - r2), halo = 0.42 * exp(-2.4 * r2) * max(0.0, 1.0 - r2);
  color = vec4((mix(v_color.rgb, vec3(1.0), 0.45) * core + v_color.rgb * halo) * v_color.a, 0.0);
}`;

const LINES_VERTEX = /* glsl */ `#version 300 es
precision highp float;
${VIEW}
uniform float u_wide, u_chosen;
/** Which end, and which side of the line. */
in vec2 a_end;
in vec3 a_from, a_to;
in float a_of;
out float v_side, v_up;
flat out float v_chosen;
vec2 onScreen(vec3 d) { return vec2(dot(d, u_right), dot(d, u_up)) / -dot(d, u_back) * u_focal; }
void main() {
  vec3 a = u_stars * a_from, b = u_stars * a_to;
  v_side = a_end.y;
  v_chosen = step(abs(a_of - u_chosen), 0.5);
  v_up = mix(a.y, b.y, a_end.x);
  if (min(-dot(a, u_back), -dot(b, u_back)) < 0.08) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec2 p = onScreen(a), q = onScreen(b), along = normalize(q - p + vec2(1e-5, 0.0));
  vec2 at = mix(p, q, a_end.x) + vec2(-along.y, along.x) * a_end.y * u_wide * u_ratio * (1.0 + 0.6 * v_chosen);
  gl_Position = vec4(at / u_half, 0.0, 1.0);
}`;

const LINES = /* glsl */ `#version 300 es
precision highp float;
uniform vec4 u_line, u_lamp;
in float v_side, v_up;
flat in float v_chosen;
out vec4 color;
void main() {
  vec4 ink = mix(u_line, u_lamp, v_chosen);
  float alpha = ink.a * (1.0 - smoothstep(0.35, 1.0, abs(v_side))) * smoothstep(-0.002, 0.02, v_up);
  color = vec4(ink.rgb * alpha, alpha);
}`;

const NOTHING_TURNED = [1, 0, 0, 0, 1, 0, 0, 0, 1];
/** Long lines are drawn in pieces, so that one that leaves the view goes on to its edge. */
const PIECE = 0.12;
/** A line ends a little before its star, in radians. */
const GAP = 0.011;

/** The pieces of all shapes: from, to, and the number of the constellation. */
export function pieces({ constellations }: Chart): Float32Array {
  const list: number[] = [];
  constellations.forEach(({ lines }, of) => {
    for (const line of lines) {
      for (let k = 1; k < line.length; k++) {
        const [a, b] = [line[k - 1], line[k]];
        const long = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
        const gap = Math.min(0.25, GAP / long);
        const count = Math.ceil(long / PIECE);
        const at = (i: number): Vec3 => mixed(a, b, 1 - (gap + (i / count) * (1 - 2 * gap)), gap + (i / count) * (1 - 2 * gap));
        for (let i = 0; i < count; i++) list.push(...at(i), ...at(i + 1), of);
      }
    }
  });
  return Float32Array.from(list);
}

/** Draws the sky with stars, shapes, Sun and Moon. */
export class SkyPaint {
  private readonly gl: WebGL2RenderingContext;
  private readonly night: Program;
  private readonly points: Program;
  private readonly lines: Program;
  private readonly views: Record<'night' | 'stars' | 'shines' | 'lines', WebGLVertexArrayObject>;
  private readonly shines: WebGLBuffer;
  private readonly milky: WebGLTexture;
  private readonly counts: { stars: number; pieces: number };

  /**
   * @param stars the star file, eight bytes a star
   * @throws when this device cannot draw in 3D
   */
  constructor(private readonly canvas: HTMLCanvasElement, stars: Uint8Array, chart: Chart, milky: ImageBitmap) {
    const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, stencil: false });
    if (!gl) throw new Error('no WebGL 2');
    this.gl = gl;
    this.night = new Program(gl, CORNERS, NIGHT);
    this.points = new Program(gl, POINTS_VERTEX, POINTS);
    this.lines = new Program(gl, LINES_VERTEX, LINES);
    this.milky = setImage(gl, null, milky, gl.RGBA8, gl.RGBA, false);
    const parts = pieces(chart);
    this.counts = { stars: stars.byteLength / 8, pieces: parts.length / 7 };
    this.shines = gl.createBuffer();
    const corners = this.filled(Float32Array.of(-1, -1, 1, -1, -1, 1, 1, 1));
    const ends = this.filled(Float32Array.of(0, -1, 1, -1, 0, 1, 1, 1));
    const { FLOAT, SHORT, UNSIGNED_BYTE } = gl;
    this.views = {
      night: this.view(this.night, [['a_corner', corners, 2, FLOAT, false, 0, 0]]),
      stars: this.view(this.points, [['a_dir', this.filled(stars), 3, SHORT, true, 8, 0], ['a_star', null, 2, UNSIGNED_BYTE, true, 8, 6]]),
      shines: this.view(this.points, [['a_dir', this.shines, 3, FLOAT, false, 32, 0], ['a_star', null, 2, FLOAT, false, 32, 12], ['a_colour', null, 3, FLOAT, false, 32, 20]]),
      lines: this.view(this.lines, [['a_end', ends, 2, FLOAT, false, 0, 0], ['a_from', this.filled(parts), 3, FLOAT, false, 28, 0, 1], ['a_to', null, 3, FLOAT, false, 28, 12, 1], ['a_of', null, 1, FLOAT, false, 28, 24, 1]]),
    };
  }

  /** @param ratio pixels of the device in one of the page */
  draw(scene: Scene, ratio: number): void {
    const { gl, canvas, views, counts } = this;
    const { size, focal, live, chosen, shines } = scene;
    const [width, height] = [Math.round(size.width * ratio), Math.round(size.height * ratio)];
    if (canvas.width !== width || canvas.height !== height) [canvas.width, canvas.height] = [width, height];
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const set = (program: Program, turned: number[]): Program =>
      program.use().rows('u_stars', turned).vec('u_right', scene.basis.right).vec('u_up', scene.basis.up).vec('u_back', scene.basis.back)
        .vec('u_half', [width / 2, height / 2]).num('u_focal', focal * ratio).num('u_ratio', ratio);

    if (!live) {
      set(this.night, scene.stars).texture('u_milky', 0, this.milky).vec('u_sun', scene.sun).vec('u_moon', scene.moon);
      gl.bindVertexArray(views.night);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    set(this.lines, scene.stars).num('u_wide', live ? 1.9 : 1.5).num('u_chosen', chosen)
      .vec('u_line', live ? [0.66, 0.84, 0.97, 0.85] : [0.45, 0.62, 0.76, 0.62]).vec('u_lamp', [1, 0.706, 0.231, 0.95]);
    gl.bindVertexArray(views.lines);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, counts.pieces);

    // The closer one looks, the fainter the stars that come out. Over the camera's picture only the bright ones count.
    const wide = (2 * Math.atan(Math.max(size.width, size.height) / 2 / focal) * 180) / Math.PI;
    const faintest = live ? 3.6 : Math.min(7.2, 6.4 + Math.max(0, 80 - wide) * 0.02);
    set(this.points, scene.stars).num('u_faintest', faintest).num('u_clock', scene.clock).num('u_strong', 1);
    gl.bindVertexArray(views.stars);
    gl.vertexAttrib3f(gl.getAttribLocation(this.points.handle, 'a_colour'), 0, 0, 0);
    gl.drawArrays(gl.POINTS, 0, counts.stars);

    if (shines.length) {
      const values = Float32Array.from(shines.flatMap(({ at, magnitude, colour }) => [...at, (magnitude + 2) / 10, 0.4, ...colour]));
      gl.bindBuffer(gl.ARRAY_BUFFER, this.shines);
      gl.bufferData(gl.ARRAY_BUFFER, values, gl.DYNAMIC_DRAW);
      set(this.points, NOTHING_TURNED).num('u_faintest', 7.5).num('u_clock', 0).num('u_strong', 1.1);
      gl.bindVertexArray(views.shines);
      gl.drawArrays(gl.POINTS, 0, shines.length);
    }
    gl.bindVertexArray(null);
  }

  private filled(data: Uint8Array | Float32Array): WebGLBuffer {
    const { gl } = this;
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    return buffer;
  }

  /** What a program reads for every point. Without a buffer, it is in that of the one before. */
  private view(program: Program, inputs: [name: string, buffer: WebGLBuffer | null, size: number, type: number, normalised: boolean, stride: number, offset: number, every?: number][]): WebGLVertexArrayObject {
    const { gl } = this;
    const view = gl.createVertexArray();
    gl.bindVertexArray(view);
    for (const [name, buffer, size, type, normalised, stride, offset, every = 0] of inputs) {
      if (buffer) gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      const at = gl.getAttribLocation(program.handle, name);
      gl.enableVertexAttribArray(at);
      gl.vertexAttribPointer(at, size, type, normalised, stride, offset);
      gl.vertexAttribDivisor(at, every);
    }
    gl.bindVertexArray(null);
    return view;
  }
}
