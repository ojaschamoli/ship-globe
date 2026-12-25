import type { CustomLayerInterface, CustomRenderMethodInput } from 'maplibre-gl';
import { goesRound, type Grid } from '../weather/grid';
import { placeOn, rampColors, type ColorLayerId } from '../weather/layers';
import type { Frame, Pair } from '../weather/store';
import { drawOver, MapProgram, setTexture, SMOOTH } from './gl';

const COLUMNS = 192;
const ROWS = 96;

const PLACES = /* glsl */ `
layout(location = 0) in vec3 a_at; // x and y on the map, then -1 for the north pole and 1 for the south
uniform float u_copy;
out vec2 v_map;
void main() {
  vec2 pole = a_at.z < -0.5 ? vec2(0.0, -32768.0) : a_at.z > 0.5 ? vec2(0.0, 32767.0) : vec2(0.0);
  v_map = vec2(a_at.x, a_at.y + a_at.z * 0.6);
  gl_Position = projectTile(vec2(a_at.x + u_copy, a_at.y), pole);
}`;

const GRID_PLACE = /* glsl */ `
const float PI = 3.141592653589793;
uniform vec4 u_grid; // longitude of the first column, step, latitude of the first row, step
uniform vec4 u_edges; // 1 where the window ends: west, south, east, north. 0 where it goes round or reaches a pole
uniform vec2 u_size;
vec2 gridPlace(vec2 map) {
  float east = mod(map.x * 360.0 - 180.0 - u_grid.x, 360.0);
  float lat = atan(sinh(PI * (1.0 - 2.0 * map.y))) * 180.0 / PI;
  return (vec2(east / u_grid.y, (lat - u_grid.z) / u_grid.w) + 0.5) / u_size;
}
// 1 inside the window. Fades out over the last cells, so that no hard edge shows while more is loading.
float inside(vec2 uv) {
  vec4 cells = vec4(uv, 1.0 - uv) * u_size.xyxy + (1.0 - u_edges) * 1000.0;
  return smoothstep(0.5, 6.0, min(min(cells.x, cells.y), min(cells.z, cells.w)));
}`;

const COLORS = /* glsl */ `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 v_map;
out vec4 color;
uniform sampler2D u_a, u_b, u_ramp;
uniform float u_mix, u_opacity;
${GRID_PLACE}
${SMOOTH}
void main() {
  vec2 uv = gridPlace(v_map);
  // Red: place on the colour scale. Green: 1 where there is data.
  vec2 v = mix(smoothTexture(u_a, uv, u_size).rg, smoothTexture(u_b, uv, u_size).rg, u_mix);
  vec4 c = texture(u_ramp, vec2(v.r / max(v.g, 0.004) * 0.99609375 + 0.001953125, 0.5));
  float a = c.a * u_opacity * smoothstep(0.12, 0.5, v.g) * inside(uv);
  color = vec4(c.rgb * a, a);
}`;

const ISOBARS = /* glsl */ `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 v_map;
out vec4 color;
uniform sampler2D u_a, u_b;
uniform float u_mix, u_opacity, u_ratio;
${GRID_PLACE}
${SMOOTH}
void main() {
  vec2 uv = gridPlace(v_map);
  float p = mix(smoothTexture(u_a, uv, u_size).r, smoothTexture(u_b, uv, u_size).r, u_mix) / 4.0;
  float slope = max(fwidth(p), 1e-5);
  float line = abs(fract(p - 0.5) - 0.5) / slope;     // distance in device pixels
  float main5 = abs(fract(p / 5.0 - 0.5) - 0.5) < 0.1 ? 1.0 : 0.0; // every 20 hPa
  float half_ = (0.45 + 0.45 * main5) * u_ratio;
  float ink = 1.0 - smoothstep(half_ - 0.5, half_ + 0.5, line);
  float edge = 1.0 - smoothstep(half_ + 0.5, half_ + 1.5 * u_ratio, line);
  // Where lines would run together, they thin out.
  float room = 1.0 - smoothstep(0.10, 0.28, slope * u_ratio);
  float a = max(ink * 0.82, edge * 0.28) * u_opacity * room * inside(uv);
  color = vec4(mix(vec3(0.03, 0.08, 0.11), vec3(1.0), ink) * a, a);
}`;

/** Where a window ends, for the shader. */
const edgesOf = (g: Grid): number[] => {
  const side = goesRound(g) ? 0 : 1;
  return [side, g.lat0 <= -89 ? 0 : 1, side, g.lat0 + (g.height - 1) * g.latStep >= 89 ? 0 : 1];
};

/** Colours the map by the chosen weather, and draws lines of equal pressure on top. */
export class FieldLayer implements CustomLayerInterface {
  readonly id = 'field';
  readonly type = 'custom' as const;
  /** 0 shows the planet, 1 the weather map. */
  weather = 0;
  /** True while these are not yet the colours of the shown time: they fade, so nobody reads them as such. */
  stale = false;

  private isRed = false;
  private look: ColorLayerId = 'wind';
  private lookChanged = true;
  private appear = 0;
  private sure = 1;
  private last = 0;
  private field?: Pair;
  private pressure: Pair | null = null;

  private gl?: WebGL2RenderingContext;
  private colors?: MapProgram;
  private isobars?: MapProgram;
  private mesh?: WebGLVertexArrayObject;
  private corners = 0;
  private ramp: WebGLTexture | null = null;
  private readonly textures = new Map<Frame, WebGLTexture>();

  /** One red scale for every layer, for the red screen. */
  set red(on: boolean) {
    this.lookChanged ||= on !== this.isRed;
    this.isRed = on;
  }

  setFrames(id: ColorLayerId, pair: Pair | null): void {
    if (id !== this.look) {
      this.look = id;
      this.lookChanged = true;
      this.field = undefined;
      this.appear = 0;
    }
    if (pair) this.field = pair;
  }

  setPressure(pair: Pair | null): void {
    this.pressure = pair;
  }

  onAdd(_map: unknown, gl: WebGLRenderingContext | WebGL2RenderingContext): void {
    this.gl = gl as WebGL2RenderingContext;
    this.colors = this.isobars = this.mesh = undefined;
    this.ramp = null;
    this.lookChanged = true;
    this.textures.clear();
  }

  render(_gl: WebGLRenderingContext | WebGL2RenderingContext, args: CustomRenderMethodInput): void {
    const gl = this.gl!;
    if (this.weather <= 0) return;
    this.prepare(gl);
    drawOver(gl);
    const flat = args.shaderData.variantName === 'mercator' || args.defaultProjectionData.projectionTransition < 0.999;
    const copies = flat ? [-1, 0, 1] : [0];
    const used = new Set<Frame>();

    if (this.field) {
      const now = performance.now();
      this.appear = Math.min(1, this.appear + Math.min(100, now - this.last) / 280);
      // Slowly down, so a short wait does not flicker, and quickly back.
      this.sure = this.stale ? Math.max(0.35, this.sure - Math.min(100, now - this.last) / 1500) : Math.min(1, this.sure + Math.min(100, now - this.last) / 300);
      this.last = now;
      const program = this.colors!.use(args).num('u_opacity', 0.88 * this.weather * this.appear * this.sure).texture('u_ramp', 2, this.ramp);
      this.draw(gl, program, this.field, copies, used, (f) => this.colorTexture(gl, f));
    }
    if (this.pressure) {
      const ratio = gl.drawingBufferWidth / (gl.canvas as HTMLCanvasElement).clientWidth;
      const program = this.isobars!.use(args).num('u_opacity', this.weather).num('u_ratio', ratio);
      this.draw(gl, program, this.pressure, copies, used, (f) => this.pressureTexture(gl, f));
    }
    gl.bindVertexArray(null);
    // Keep the two moments on screen and the last few before them.
    for (const frame of this.textures.keys()) {
      if (this.textures.size <= 6) break;
      if (used.has(frame)) continue;
      gl.deleteTexture(this.textures.get(frame)!);
      this.textures.delete(frame);
    }
  }

  private draw(gl: WebGL2RenderingContext, program: ReturnType<MapProgram['use']>, pair: Pair, copies: number[], used: Set<Frame>, texture: (frame: Frame) => WebGLTexture): void {
    const [a, b] = [texture(pair.a), texture(pair.b)];
    const { grid } = pair.a;
    used.add(pair.a).add(pair.b);
    program.texture('u_a', 0, a).texture('u_b', 1, b).num('u_mix', pair.mix);
    program.vec('u_grid', [grid.lon0, grid.lonStep, grid.lat0, grid.latStep]).vec('u_size', [grid.width, grid.height]).vec('u_edges', edgesOf(grid));
    gl.bindVertexArray(this.mesh!);
    for (const copy of copies) {
      program.num('u_copy', copy);
      gl.drawElements(gl.TRIANGLES, this.corners, gl.UNSIGNED_INT, 0);
    }
  }

  private colorTexture(gl: WebGL2RenderingContext, frame: Frame): WebGLTexture {
    return this.keep(frame, () => {
      const place = placeOn(this.look);
      const { value, grid } = frame;
      const bytes = new Uint8Array(value.length * 2);
      for (let i = 0; i < value.length; i++) {
        const v = value[i];
        if (v !== v) continue; // no data
        bytes[i * 2] = place(v) * 255 + 0.5;
        bytes[i * 2 + 1] = 255;
      }
      const { width, height } = grid;
      return setTexture(gl, null, { internal: gl.RG8, format: gl.RG, type: gl.UNSIGNED_BYTE, width, height, data: bytes, wrapX: goesRound(grid) });
    });
  }

  private pressureTexture(gl: WebGL2RenderingContext, frame: Frame): WebGLTexture {
    const { grid, value } = frame;
    const { width, height } = grid;
    return this.keep(frame, () => setTexture(gl, null, { internal: gl.R16F, format: gl.RED, type: gl.FLOAT, width, height, data: value.map((p) => p - 1000), wrapX: goesRound(grid) }));
  }

  private keep(frame: Frame, make: () => WebGLTexture): WebGLTexture {
    const known = this.textures.get(frame) ?? make();
    // Put it last, so the first is always the one not used for longest.
    this.textures.delete(frame);
    this.textures.set(frame, known);
    return known;
  }

  private prepare(gl: WebGL2RenderingContext): void {
    if (!this.colors) {
      this.colors = new MapProgram(gl, PLACES, COLORS);
      this.isobars = new MapProgram(gl, PLACES, ISOBARS);
      this.makeMesh(gl);
    }
    if (this.lookChanged) {
      this.lookChanged = false;
      this.ramp = setTexture(gl, this.ramp, { internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE, width: 256, height: 1, data: rampColors(this.look, this.isRed) });
    }
  }

  /** A net over the whole world, closed at both poles. */
  private makeMesh(gl: WebGL2RenderingContext): void {
    const at: number[] = [];
    const wide = COLUMNS + 1;
    for (let r = 0; r <= ROWS; r++) for (let c = 0; c <= COLUMNS; c++) at.push(c / COLUMNS, r / ROWS, 0);
    for (let c = 0; c <= COLUMNS; c++) at.push(c / COLUMNS, 0, -1);
    for (let c = 0; c <= COLUMNS; c++) at.push(c / COLUMNS, 1, 1);
    const [north, south] = [wide * (ROWS + 1), wide * (ROWS + 2)];
    const order: number[] = [];
    for (let c = 0; c < COLUMNS; c++) {
      for (let r = 0; r < ROWS; r++) {
        const i = r * wide + c;
        order.push(i, i + wide, i + 1, i + 1, i + wide, i + wide + 1);
      }
      order.push(north + c, c, c + 1, ROWS * wide + c, south + c, ROWS * wide + c + 1);
    }
    this.corners = order.length;
    this.mesh = gl.createVertexArray();
    gl.bindVertexArray(this.mesh);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(at), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(order), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
  }
}
