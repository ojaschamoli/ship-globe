import type { CustomLayerInterface, CustomRenderMethodInput, Map as GlobeMap } from 'maplibre-gl';
import type { Piece } from '../ship/track';
import { drawOver, MapProgram } from './gl';

/** Floats for every corner: point before, this point, point after, side, miles from the start. */
const SIZE = 8;

const RIBBON = /* glsl */ `
layout(location = 0) in vec2 a_before;
layout(location = 1) in vec2 a_at;
layout(location = 2) in vec2 a_after;
layout(location = 3) in vec2 a_more; // side, miles
uniform vec2 u_screen;
uniform float u_copy, u_half, u_sailed;
out float v_side, v_ahead;
vec2 onScreen(vec2 at) {
  vec4 p = projectTile(vec2(at.x + u_copy, at.y));
  return p.xy / p.w * u_screen * 0.5;
}
void main() {
  gl_Position = projectTile(vec2(a_at.x + u_copy, a_at.y));
  vec2 here = onScreen(a_at);
  vec2 come = here - onScreen(a_before), go = onScreen(a_after) - here;
  bool came = length(come) > 1e-3, goes = length(go) > 1e-3;
  come = came ? normalize(come) : goes ? normalize(go) : vec2(1.0, 0.0);
  go = goes ? normalize(go) : come;
  // A ship that turns right back leaves a line without a bend.
  vec2 along = length(come + go) > 1e-3 ? normalize(come + go) : come;
  // Keep the line as wide in a bend as on a straight stretch.
  float wider = 1.0 / max(0.6, dot(along, go));
  gl_Position.xy += vec2(-along.y, along.x) * a_more.x * u_half * wider * 2.0 / u_screen * gl_Position.w;
  v_side = a_more.x;
  v_ahead = a_more.y - u_sailed;
}`;

const INK = /* glsl */ `#version 300 es
precision highp float;
in float v_side, v_ahead;
out vec4 color;
uniform float u_half, u_core, u_perMile, u_guess, u_sailed, u_past;
void main() {
  if (u_past > 0.0 && v_ahead > 0.0) discard;
  float away = abs(v_side) * u_half;
  float core = 1.0 - smoothstep(u_core - 0.6, u_core + 0.6, away);
  float edge = 1.0 - smoothstep(u_core + 0.6, u_half, away);
  if (v_ahead > 0.0 || u_guess > 0.0) {
    // Dashes start at the ship and move along with it. In a replay the ship is fast, and they stay where they are.
    float s = mod((v_ahead + u_past * u_sailed) * u_perMile, 13.0);
    float dash = smoothstep(0.0, 1.0, s) - smoothstep(7.0, 8.0, s);
    core *= dash;
    edge *= dash;
  }
  float a = max(core * 0.96, edge * 0.5) * (1.0 - 0.45 * u_guess);
  color = vec4(mix(vec3(0.02, 0.07, 0.10), vec3(1.0), core) * a, a);
}`;

/** The ship's way on the water: a full line behind the ship, dashes ahead of it. */
export class RouteLayer implements CustomLayerInterface {
  readonly id = 'route';
  readonly type = 'custom' as const;
  /** Sea miles from where the line begins to count to the ship that is shown. */
  sailed = 0;
  /** The line ends at the ship. */
  past = false;

  private gl?: WebGL2RenderingContext;
  private ribbon?: MapProgram;
  private shape?: WebGLVertexArrayObject;
  private buffer: WebGLBuffer | null = null;
  private corners = new Float32Array(0);
  /** Where each piece begins and how many corners it has. */
  private parts: { first: number; count: number; known: boolean }[] = [];
  private changed = true;

  constructor(private readonly map: GlobeMap) {}

  setPieces(pieces: Piece[]): void {
    this.changed = true;
    this.parts = [];
    const corners: number[] = [];
    for (const { points, known } of pieces) {
      const at = points.map(([lon, lat]) => [lon / 360 + 0.5, 0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI)]);
      this.parts.push({ first: corners.length / SIZE, count: points.length * 2, known });
      points.forEach(([, , miles], i) => {
        const [before, after] = [at[Math.max(0, i - 1)], at[Math.min(at.length - 1, i + 1)]];
        for (const side of [-1, 1]) corners.push(...before, ...at[i], ...after, side, miles);
      });
    }
    this.corners = Float32Array.from(corners);
  }

  onAdd(_map: unknown, gl: WebGLRenderingContext | WebGL2RenderingContext): void {
    this.gl = gl as WebGL2RenderingContext;
    this.ribbon = undefined;
  }

  render(_gl: WebGLRenderingContext | WebGL2RenderingContext, args: CustomRenderMethodInput): void {
    const gl = this.gl!;
    if (!this.corners.length) return;
    if (!this.ribbon) this.prepare(gl);
    if (this.changed) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
      gl.bufferData(gl.ARRAY_BUFFER, this.corners, gl.DYNAMIC_DRAW);
      this.changed = false;
    }
    drawOver(gl);
    const { clientWidth, clientHeight } = gl.canvas as HTMLCanvasElement;
    const perDegree = (512 * 2 ** this.map.getZoom()) / 360 / Math.cos((this.map.getCenter().lat * Math.PI) / 180);
    const program = this.ribbon!.use(args).vec('u_screen', [clientWidth, clientHeight]).num('u_sailed', this.sailed).num('u_past', this.past ? 1 : 0).num('u_perMile', perDegree / 60);
    program.num('u_half', 3.4).num('u_core', 1.25);
    const flat = args.shaderData.variantName === 'mercator' || args.defaultProjectionData.projectionTransition < 0.999;
    gl.bindVertexArray(this.shape!);
    for (const copy of flat ? [-1, 0, 1] : [0]) {
      program.num('u_copy', copy);
      for (const { first, count, known } of this.parts) {
        program.num('u_guess', known ? 0 : 1);
        gl.drawArrays(gl.TRIANGLE_STRIP, first, count);
      }
    }
    gl.bindVertexArray(null);
  }

  private prepare(gl: WebGL2RenderingContext): void {
    this.ribbon = new MapProgram(gl, RIBBON, INK);
    this.shape = gl.createVertexArray();
    gl.bindVertexArray(this.shape);
    this.buffer = gl.createBuffer();
    this.changed = true;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    for (let i = 0; i < 4; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 2, gl.FLOAT, false, SIZE * 4, i * 8);
    }
    gl.bindVertexArray(null);
  }
}
