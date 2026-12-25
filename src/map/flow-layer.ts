import type { CustomLayerInterface, CustomRenderMethodInput, Map as GlobeMap } from 'maplibre-gl';
import { Particles } from '../flow/particles';
import { VectorField, type Grid } from '../weather/grid';
import { LAYERS, type ColorLayerId, type Lines } from '../weather/layers';
import type { Pair } from '../weather/store';
import { drawOver, MapProgram, setTexture } from './gl';

/** Points are moved this often; drawing blends between two moves, so it looks smooth at any speed. */
const STEP = 0.05;
/** Moments remembered for every line. */
const MOMENTS = 24;
/** The memory is a texture: 1024 points side by side, in blocks of rows per moment. */
const WIDE = 1024;
const MOST = 4096;
const DEEP = MOST / WIDE;
const STREAK_PARTS = 18;
const CREST_PARTS = 10;
/** Square pixels of screen for each line. */
const STREAK_ROOM = 330;
const CREST_ROOM = 1150;
/** Lines also start this far outside the screen, so the windward edge is not empty. */
const MARGIN = 70;

const LINES = /* glsl */ `
precision highp sampler2D;
uniform sampler2D u_moments;
uniform int u_newest;
uniform float u_between, u_middle, u_width, u_opacity, u_crest;
uniform vec2 u_screen;
out float v_side, v_half, v_alpha;

vec4 moment(int back) {
  int row = (u_newest - back + ${MOMENTS * 2}) % ${MOMENTS};
  return texelFetch(u_moments, ivec2(gl_InstanceID % ${WIDE}, row * ${DEEP} + gl_InstanceID / ${WIDE}), 0);
}
// Never look further back than the birth of the line.
vec2 place(int back, int age) {
  return mix(moment(min(back + 1, age)).xy, moment(min(back, age)).xy, u_between);
}
vec2 onScreen(vec4 p) { return p.xy / p.w * u_screen * 0.5; }

void main() {
  vec4 now = moment(0);
  int age = int(now.w + 0.5);
  float alpha = mix(moment(min(1, age)).z, now.z, u_between) * u_opacity;
  int k = gl_VertexID / 2;
  float side = float(gl_VertexID % 2) * 2.0 - 1.0;
  // Draw in the copy of the world nearest to the middle of the screen.
  vec2 copy = vec2(round(u_middle - now.x), 0.0);
  vec4 p;
  vec2 move;
  if (u_crest > 0.0) {
    p = projectTile(place(0, age) + copy);
    vec2 travel = onScreen(p) - onScreen(projectTile(place(8, age) + copy));
    float far = length(travel);
    vec2 ahead = far > 0.01 ? travel / far : vec2(0.0, 1.0);
    float s = float(k) / ${CREST_PARTS}.0 * 2.0 - 1.0;
    v_half = u_width * 0.5 * (1.0 - 0.7 * s * s) + 0.7;
    move = vec2(-ahead.y, ahead.x) * s * u_crest - ahead * s * s * u_crest * 0.42 + ahead * side * v_half;
    v_alpha = alpha * (1.0 - 0.55 * s * s) * smoothstep(0.01, 1.0, far);
  } else {
    p = projectTile(place(k, age) + copy);
    vec2 travel = onScreen(p) - onScreen(projectTile(place(k + 1, age) + copy));
    float far = length(travel);
    vec2 ahead = far > 1e-4 ? travel / far : vec2(1.0, 0.0);
    float along = 1.0 - float(k) / ${STREAK_PARTS}.0;
    v_half = u_width * 0.5 * (0.4 + 0.6 * along) + 0.7;
    move = vec2(-ahead.y, ahead.x) * side * v_half;
    v_alpha = alpha * pow(along, 1.25);
  }
  v_side = side;
  p.xy += move * 2.0 / u_screen * p.w;
  gl_Position = p;
}`;

const LINE_COLOR = /* glsl */ `#version 300 es
precision mediump float;
in float v_side, v_half, v_alpha;
out vec4 color;
void main() {
  float a = v_alpha * smoothstep(0.0, 1.3, v_half * (1.0 - abs(v_side)));
  color = vec4(a);
}`;

/** Thousands of short lines that follow the wind, the waves or the current. */
export class FlowLayer implements CustomLayerInterface {
  readonly id = 'flow';
  readonly type = 'custom' as const;
  /** 0 shows the planet, 1 the weather map. */
  weather = 0;
  /** Lowered on slow devices: the share of lines to draw. */
  density = 1;

  private look: ColorLayerId = 'wind';
  private field?: VectorField;
  private grid?: Grid;
  private zoom = 0;
  private readonly points = new Particles(MOST);
  private newest = 0;
  private waited = 0;
  private last = 0;
  private born = 0;
  private readonly spot: [number, number] = [0, 0];

  private gl?: WebGL2RenderingContext;
  private lines?: MapProgram;
  private empty?: WebGLVertexArrayObject;
  private moments: WebGLTexture | null = null;

  constructor(private readonly map: GlobeMap) {}

  /** @param pair the layer that the lines follow, which may be another one than the colours show */
  setFrames(id: ColorLayerId, pair: Pair | null): void {
    if (id !== this.look) {
      this.look = id;
      this.field = undefined;
      this.points.restart();
    }
    if (!pair) return;
    const { grid } = pair.a;
    if (grid !== this.grid) this.points.wake();
    this.grid = grid;
    this.field = new VectorField(grid, pair);
  }

  onAdd(_map: unknown, gl: WebGLRenderingContext | WebGL2RenderingContext): void {
    this.gl = gl as WebGL2RenderingContext;
    this.lines = undefined;
    this.moments = null;
  }

  render(_gl: WebGLRenderingContext | WebGL2RenderingContext, args: CustomRenderMethodInput): void {
    const gl = this.gl!;
    const { lines } = LAYERS[this.look];
    const time = performance.now() / 1000;
    const passed = Math.min(0.12, time - this.last);
    this.last = time;
    if (this.weather <= 0 || !this.field || !lines) return;
    const crest = lines.kind === 'crest';
    if (!this.lines) {
      this.lines = new MapProgram(gl, LINES, LINE_COLOR);
      this.empty = gl.createVertexArray();
      this.moments = setTexture(gl, null, { internal: gl.RGBA32F, format: gl.RGBA, type: gl.FLOAT, width: WIDE, height: MOMENTS * DEEP, data: null, filter: gl.NEAREST });
      this.points.restart();
    }
    const { clientWidth: width, clientHeight: height } = gl.canvas as HTMLCanvasElement;
    this.points.setCount((((width + 2 * MARGIN) * (height + 2 * MARGIN)) / (crest ? CREST_ROOM : STREAK_ROOM)) * this.density);
    this.waited += passed;
    while (this.waited >= STEP) {
      this.waited -= STEP;
      this.advance(gl, width, height, lines);
    }

    drawOver(gl);
    const program = this.lines.use(args).texture('u_moments', 0, this.moments).int('u_newest', this.newest);
    program.num('u_between', this.waited / STEP).num('u_middle', this.map.getCenter().lng / 360 + 0.5).vec('u_screen', [width, height]);
    program.num('u_width', crest ? 2.1 : 1.6).num('u_crest', crest ? 11 : 0).num('u_opacity', this.weather * (crest ? 0.85 : 0.8));
    gl.bindVertexArray(this.empty!);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, ((crest ? CREST_PARTS : STREAK_PARTS) + 1) * 2, this.points.count);
    gl.bindVertexArray(null);
  }

  private advance(gl: WebGL2RenderingContext, width: number, height: number, { kind, pace }: Lines): void {
    const { map, points, field, spot } = this;
    const centre = map.getCenter();
    const loose = Math.sqrt(kind === 'crest' ? CREST_ROOM : STREAK_ROOM) * 1.3;
    const degreesPerPixel = (360 / (512 * 2 ** map.getZoom())) * Math.cos((centre.lat * Math.PI) / 180);
    const spawn = (out: [number, number]): boolean => {
      // This sequence spreads points evenly, where chance alone would leave clumps and holes.
      this.born++;
      const x = ((this.born * 0.7548776662466927) % 1) * (width + 2 * MARGIN) - MARGIN + (Math.random() - 0.5) * loose;
      const y = ((this.born * 0.5698402909980532) % 1) * (height + 2 * MARGIN) - MARGIN + (Math.random() - 0.5) * loose;
      const at = map.unproject([x, y]);
      // Off the planet the map answers with the nearest edge: going back gives another point.
      const back = map.project(at);
      if (Math.abs(back.x - x) + Math.abs(back.y - y) > 2 || Math.abs(at.lat) > 85) return false;
      if (!field!.at(at.lng, at.lat, spot)) return false;
      out[0] = at.lng;
      out[1] = at.lat;
      return true;
    };
    // A closer or wider view moves the lines apart or together.
    const zoom = map.getZoom();
    if (Math.abs(zoom - this.zoom) > 0.001) points.thin(4 ** -Math.abs(zoom - this.zoom));
    this.zoom = zoom;
    points.step(STEP, (lon, lat, out) => field!.at(lon, lat, out), spawn, degreesPerPixel * pace);
    this.newest = (this.newest + 1) % MOMENTS;
    const rows = Math.ceil(points.count / WIDE);
    if (!rows) return;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.moments);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, this.newest * DEEP, WIDE, rows, gl.RGBA, gl.FLOAT, points.row);
  }
}
