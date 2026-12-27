import type { CustomLayerInterface, CustomRenderMethodInput } from 'maplibre-gl';
import type { Vec3 } from '../astro/sun';
import { moved, PULL, STATE, turned } from '../starlink/orbit';
import { drawOver, eyeOf, Program } from './gl';

/** Brings a place among the stars to the planet's axes, and tells whether the planet hides it. */
const ABOVE = /* glsl */ `
uniform mat4 u_matrix;
uniform vec3 u_eye;
uniform float u_turn;
vec3 onEarth(vec3 p) {
  float c = cos(u_turn), s = sin(u_turn);
  return vec3(p.x * c - p.z * s, p.y, p.x * s + p.z * c);
}
bool behind(vec3 at) {
  vec3 way = at - u_eye;
  float t = -dot(u_eye, way) / dot(way, way);
  return t > 0.0 && t < 1.0 && length(u_eye + way * t) < 1.0;
}`;

const POINTS = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec3 a_place;
layout(location = 1) in vec3 a_speed;
${ABOVE}
uniform vec3 u_ship, u_up, u_sun;
uniform float u_after, u_pull, u_ratio, u_known;
out vec4 v_color;
out float v_core;
void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  gl_PointSize = 1.0;
  v_color = vec4(0.0);
  v_core = 1.0;
  float far = length(a_place);
  // One that has come down.
  if (far < 0.5) return;
  float rate = sqrt(u_pull / (far * far * far));
  vec3 at = onEarth(a_place * cos(rate * u_after) + a_speed * (sin(rate * u_after) / rate));
  vec4 p = u_matrix * vec4(at, 1.0);
  if (p.w <= 0.0 || behind(at)) return;
  bool above = u_known > 0.5 && dot(at - u_ship, u_up) > 0.0;
  float along = dot(at, u_sun);
  bool lit = along > 0.0 || dot(at, at) - along * along > 1.006;
  v_color = above ? vec4(1.0, 0.72, 0.26, 1.0) : vec4(0.60, 0.80, 0.94, 1.0) * (lit ? 0.85 : 0.45);
  v_core = above ? 0.42 : 0.7;
  gl_PointSize = (above ? 7.0 : 3.0) * u_ratio;
  gl_Position = vec4(p.xy, 0.0, p.w);
}`;

const DOT = /* glsl */ `#version 300 es
precision highp float;
in vec4 v_color;
in float v_core;
out vec4 color;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float full = 1.0 - smoothstep(v_core - 0.15, v_core + 0.15, r);
  float glow = (1.0 - smoothstep(v_core, 1.0, r)) * 0.35;
  color = v_color * max(full, glow);
}`;

const WAY = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec3 a_before;
layout(location = 1) in vec3 a_at;
layout(location = 2) in vec3 a_after;
layout(location = 3) in float a_side;
${ABOVE}
uniform vec2 u_screen;
uniform float u_half;
out float v_side, v_seen;
vec2 onScreen(vec3 p) {
  vec4 q = u_matrix * vec4(onEarth(p), 1.0);
  return q.xy / q.w * u_screen * 0.5;
}
void main() {
  vec3 at = onEarth(a_at);
  vec4 p = u_matrix * vec4(at, 1.0);
  vec2 along = onScreen(a_after) - onScreen(a_before);
  along = length(along) > 1e-4 ? normalize(along) : vec2(1.0, 0.0);
  p.xy += vec2(-along.y, along.x) * a_side * u_half * 2.0 / u_screen * p.w;
  gl_Position = vec4(p.xy, 0.0, p.w);
  v_side = a_side;
  v_seen = behind(at) ? 0.0 : 1.0;
}`;

const LINE = /* glsl */ `#version 300 es
precision highp float;
uniform float u_half;
in float v_side, v_seen;
out vec4 color;
void main() {
  float edge = 1.0 - smoothstep(u_half - 1.2, u_half, abs(v_side) * u_half);
  color = vec4(1.0, 0.86, 0.60, 1.0) * edge * 0.75 * smoothstep(0.5, 1.0, v_seen);
}`;

/** Whether the Earth lies between two places. */
export function hides(eye: ArrayLike<number>, at: Vec3): boolean {
  const way = [0, 1, 2].map((k) => at[k] - eye[k]);
  const t = -(eye[0] * way[0] + eye[1] * way[1] + eye[2] * way[2]) / (way[0] ** 2 + way[1] ** 2 + way[2] ** 2);
  return t > 0 && t < 1 && Math.hypot(eye[0] + way[0] * t, eye[1] + way[1] * t, eye[2] + way[2] * t) < 1;
}

/** How the planet is on the screen. */
export interface Stage {
  matrix: ArrayLike<number>;
  /** Of the map, in the page's pixels. */
  width: number;
  height: number;
  /** How far the Earth has turned under the stars. */
  turn: number;
  /** Seconds since the states of the satellites. */
  after: number;
}

/** Where a satellite is on the screen. Null when nobody can see it. */
function placeOn(states: Float32Array, i: number, { matrix: m, width, height, turn, after }: Stage, eye: ArrayLike<number>): { x: number; y: number } | null {
  if (!(Math.hypot(states[i * STATE], states[i * STATE + 1], states[i * STATE + 2]) > 0.5)) return null;
  const at = turned(moved(states, i, after), turn);
  const w = m[3] * at[0] + m[7] * at[1] + m[11] * at[2] + m[15];
  if (w <= 0 || hides(eye, at)) return null;
  const x = (m[0] * at[0] + m[4] * at[1] + m[8] * at[2] + m[12]) / w;
  const y = (m[1] * at[0] + m[5] * at[1] + m[9] * at[2] + m[13]) / w;
  return { x: (x * 0.5 + 0.5) * width, y: (0.5 - y * 0.5) * height };
}

/** A finger hits everything within so many pixels. */
const FINGER = 26;

/** The satellite under a finger. */
export function satelliteAt(states: Float32Array, stage: Stage, x: number, y: number): number | null {
  const eye = eyeOf(stage.matrix).position;
  let [found, near]: [number | null, number] = [null, FINGER];
  for (let i = 0; i < states.length / STATE; i++) {
    const place = placeOn(states, i, stage, eye);
    const away = place ? Math.hypot(place.x - x, place.y - y) : Infinity;
    if (away < near) [found, near] = [i, away];
  }
  return found;
}

/** Every satellite around the planet, and the way of the one that the owner has tapped. */
export class SatelliteLayer implements CustomLayerInterface {
  readonly id = 'satellites';
  readonly type = 'custom' as const;
  on = false;
  /** Hears where the tapped one is on the screen, with every picture. */
  onchosen: (place: { x: number; y: number } | null) => void = () => {};

  private states = new Float32Array(0);
  private at = 0;
  private turn = 0;
  private after = 0;
  private sun: Vec3 = [0, 0, 1];
  private ship: { at: Vec3; up: Vec3 } | null = null;
  private chosen: number | null = null;
  private corners = new Float32Array(0);
  private changed = true;
  private stage: Stage | null = null;

  private gl?: WebGL2RenderingContext;
  private points?: Program;
  private line?: Program;
  private cloud: WebGLVertexArrayObject | null = null;
  private ribbon: WebGLVertexArrayObject | null = null;
  private pointBuffer: WebGLBuffer | null = null;
  private lineBuffer: WebGLBuffer | null = null;

  /** @param at the moment that these states are for */
  setStates(states: Float32Array, at: number): void {
    // What a graphics chip makes of something that is no number is anybody's guess.
    this.states = states.map((v) => (Number.isNaN(v) ? 0 : v));
    this.at = at;
    this.changed = true;
  }

  /** @param ship the owner's place and what is up there, in the axes of the planet. Null when nobody knows it */
  setTime(ms: number, turn: number, sun: Vec3, ship: { at: Vec3; up: Vec3 } | null): void {
    this.after = (ms - this.at) / 1000;
    this.turn = turn;
    this.sun = sun;
    this.ship = ship;
  }

  /** @param line once around the Earth among the stars, as soon as it is known */
  choose(satellite: number | null, line: Float32Array | null = null): void {
    this.chosen = satellite;
    const count = line ? line.length / 3 : 0;
    const corners: number[] = [];
    for (let i = 0; i < count; i++) {
      const [before, after] = [Math.max(0, i - 1), Math.min(count - 1, i + 1)];
      for (const side of [-1, 1]) for (const k of [before, i, after]) corners.push(line![k * 3], line![k * 3 + 1], line![k * 3 + 2], ...(k === after ? [side] : []));
    }
    this.corners = Float32Array.from(corners);
    this.changed = true;
    if (satellite === null) this.onchosen(null);
  }

  /** The satellite under a finger on the map. */
  hit(x: number, y: number): number | null {
    return this.stage && satelliteAt(this.states, { ...this.stage, turn: this.turn, after: this.after }, x, y);
  }

  onAdd(_map: unknown, gl: WebGLRenderingContext | WebGL2RenderingContext): void {
    this.gl = gl as WebGL2RenderingContext;
    this.points = this.line = undefined;
  }

  render(_gl: WebGLRenderingContext | WebGL2RenderingContext, args: CustomRenderMethodInput): void {
    // On the flat map there is no room above the Earth.
    if (!this.on || args.shaderData.variantName === 'mercator') return;
    const gl = this.gl!;
    if (!this.points) this.prepare(gl);
    if (this.changed) this.fill(gl);
    const { clientWidth: width, clientHeight: height } = gl.canvas as HTMLCanvasElement;
    const matrix = Float64Array.from(args.defaultProjectionData.mainMatrix as ArrayLike<number>);
    const stage = (this.stage = { matrix, width, height, turn: this.turn, after: this.after });
    const eye = eyeOf(matrix).position;
    drawOver(gl);
    if (this.corners.length) {
      this.line!.use().matrix('u_matrix', matrix).vec('u_eye', eye).num('u_turn', this.turn).vec('u_screen', [width, height]).num('u_half', 2.2);
      gl.bindVertexArray(this.ribbon);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, this.corners.length / CORNER);
    }
    this.points!.use().matrix('u_matrix', matrix).vec('u_eye', eye).num('u_turn', this.turn).num('u_after', this.after).num('u_pull', PULL);
    this.points!.vec('u_sun', this.sun).vec('u_ship', this.ship?.at ?? [0, 0, 0]).vec('u_up', this.ship?.up ?? [0, 0, 0]).num('u_known', this.ship ? 1 : 0);
    this.points!.num('u_ratio', gl.drawingBufferWidth / width);
    gl.bindVertexArray(this.cloud);
    gl.drawArrays(gl.POINTS, 0, this.states.length / STATE);
    gl.bindVertexArray(null);
    if (this.chosen !== null) this.onchosen(placeOn(this.states, this.chosen, stage, eye));
  }

  private prepare(gl: WebGL2RenderingContext): void {
    this.points = new Program(gl, POINTS, DOT);
    this.line = new Program(gl, WAY, LINE);
    this.cloud = gl.createVertexArray();
    gl.bindVertexArray(this.cloud);
    this.pointBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.pointBuffer);
    for (const i of [0, 1]) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 3, gl.FLOAT, false, STATE * 4, i * 12);
    }
    this.ribbon = gl.createVertexArray();
    gl.bindVertexArray(this.ribbon);
    this.lineBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lineBuffer);
    for (const i of [0, 1, 2, 3]) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, i < 3 ? 3 : 1, gl.FLOAT, false, CORNER * 4, i * 12);
    }
    gl.bindVertexArray(null);
    this.changed = true;
  }

  private fill(gl: WebGL2RenderingContext): void {
    this.changed = false;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.pointBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.states, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lineBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.corners, gl.DYNAMIC_DRAW);
  }
}

/** Numbers of each corner of the line: the point before, this one, the one after, and the side. */
const CORNER = 10;
