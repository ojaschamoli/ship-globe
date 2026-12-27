/** Small helpers shared by our own WebGL layers. */
import type { CustomRenderMethodInput } from 'maplibre-gl';

export class Program {
  readonly handle: WebGLProgram;
  private readonly places = new Map<string, WebGLUniformLocation | null>();

  constructor(
    private readonly gl: WebGL2RenderingContext,
    vertex: string,
    fragment: string,
  ) {
    const program = gl.createProgram();
    const shaders = [compile(gl, gl.VERTEX_SHADER, vertex), compile(gl, gl.FRAGMENT_SHADER, fragment)];
    for (const s of shaders) gl.attachShader(program, s);
    gl.linkProgram(program);
    for (const s of shaders) gl.deleteShader(s);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
      throw new Error(`shader did not link: ${gl.getProgramInfoLog(program)}`);
    }
    this.handle = program;
  }

  use(): this {
    this.gl.useProgram(this.handle);
    return this;
  }

  private at(name: string): WebGLUniformLocation | null {
    let place = this.places.get(name);
    if (place === undefined) this.places.set(name, (place = this.gl.getUniformLocation(this.handle, name)));
    return place;
  }

  num(name: string, value: number): this {
    this.gl.uniform1f(this.at(name), value);
    return this;
  }
  int(name: string, value: number): this {
    this.gl.uniform1i(this.at(name), value);
    return this;
  }
  vec(name: string, value: ArrayLike<number>): this {
    const v = Float32Array.from(value);
    if (v.length === 2) this.gl.uniform2fv(this.at(name), v);
    else if (v.length === 3) this.gl.uniform3fv(this.at(name), v);
    else this.gl.uniform4fv(this.at(name), v);
    return this;
  }
  matrix(name: string, value: ArrayLike<number>): this {
    this.gl.uniformMatrix4fv(this.at(name), false, Float32Array.from(value));
    return this;
  }
  /** A turn of three rows of three numbers. */
  rows(name: string, value: ArrayLike<number>): this {
    this.gl.uniformMatrix3fv(this.at(name), true, Float32Array.from(value));
    return this;
  }
  texture(name: string, unit: number, texture: WebGLTexture | null): this {
    this.gl.activeTexture(this.gl.TEXTURE0 + unit);
    this.gl.bindTexture(this.gl.TEXTURE_2D, texture);
    return this.int(name, unit);
  }
}

function compile(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type)!;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) {
    throw new Error(`shader did not compile: ${gl.getShaderInfoLog(shader)}`);
  }
  return shader;
}

export interface TextureOptions {
  internal: number;
  format: number;
  type: number;
  width: number;
  height: number;
  data: ArrayBufferView | null;
  filter?: number;
  /** Goes round in x, as longitudes do. */
  wrapX?: boolean;
  wrapY?: boolean;
  mipmaps?: boolean;
}

/** Fills a texture, making it first if needed. */
export function setTexture(gl: WebGL2RenderingContext, old: WebGLTexture | null, o: TextureOptions): WebGLTexture {
  const texture = old ?? gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  plainUploads(gl);
  gl.texImage2D(gl.TEXTURE_2D, 0, o.internal, o.width, o.height, 0, o.format, o.type, o.data);
  finishTexture(gl, o);
  return texture;
}

export function setImage(gl: WebGL2RenderingContext, old: WebGLTexture | null, image: ImageBitmap, internal: number, format: number, mipmaps: boolean): WebGLTexture {
  const texture = old ?? gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  plainUploads(gl);
  gl.texImage2D(gl.TEXTURE_2D, 0, internal, format, gl.UNSIGNED_BYTE, image);
  finishTexture(gl, { wrapX: true, mipmaps });
  return texture;
}

function plainUploads(gl: WebGL2RenderingContext): void {
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
}

function finishTexture(gl: WebGL2RenderingContext, o: Pick<TextureOptions, 'filter' | 'wrapX' | 'wrapY' | 'mipmaps'>): void {
  const filter = o.filter ?? gl.LINEAR;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, o.mipmaps ? gl.LINEAR_MIPMAP_LINEAR : filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, o.wrapX ? gl.REPEAT : gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, o.wrapY ? gl.REPEAT : gl.CLAMP_TO_EDGE);
  if (o.mipmaps) gl.generateMipmap(gl.TEXTURE_2D);
}

/** What our layers expect before drawing. The map puts its own state back afterwards. */
export function drawOver(gl: WebGL2RenderingContext): void {
  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.STENCIL_TEST);
  gl.disable(gl.CULL_FACE);
  gl.enable(gl.BLEND);
  gl.blendEquation(gl.FUNC_ADD);
  // Colours are already multiplied by their opacity. Opacity 0 with a colour adds light.
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
}

/**
 * Smooth sampling of coarse grids. Plain blending leaves diamond shapes in half-degree
 * weather; this cubic version costs four reads and does not.
 */
export const SMOOTH = /* glsl */ `
vec4 smoothTexture(sampler2D tex, vec2 uv, vec2 size) {
  vec2 p = uv * size - 0.5;
  vec2 f = fract(p);
  p -= f;
  vec2 g = 1.0 - f;
  vec2 w0 = g * g * g / 6.0;
  vec2 w1 = (4.0 - 6.0 * f * f + 3.0 * f * f * f) / 6.0;
  vec2 w3 = f * f * f / 6.0;
  vec2 w2 = 1.0 - w0 - w1 - w3;
  vec2 s0 = w0 + w1;
  vec2 s1 = w2 + w3;
  vec2 a = (p - 0.5 + w1 / s0) / size;
  vec2 b = (p + 1.5 + w3 / s1) / size;
  return s0.y * (s0.x * texture(tex, a) + s1.x * texture(tex, vec2(b.x, a.y)))
       + s1.y * (s0.x * texture(tex, vec2(a.x, b.y)) + s1.x * texture(tex, b));
}`;

/** Camera and view rays in Earth radii, worked out from the map's planet matrix. */
export interface Eye {
  position: [number, number, number];
  /** A ray through the screen point (x, y) in -1..1 is centre + x * right + y * up. */
  centre: [number, number, number];
  right: [number, number, number];
  up: [number, number, number];
}

export function eyeOf(m: ArrayLike<number>): Eye {
  // Rows x, y and w of the matrix: a point p lands on screen at (X·p + x3, Y·p + y3) / (W·p + w3).
  const X = [m[0], m[4], m[8]];
  const Y = [m[1], m[5], m[9]];
  const W = [m[3], m[7], m[11]];
  const cross = (a: number[], b: number[]): [number, number, number] => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a: number[], b: number[]): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const scaled = (v: number[], k: number): [number, number, number] => [v[0] * k, v[1] * k, v[2] * k];
  const det = dot(X, cross(Y, W));
  // The columns of the inverse of the three rows.
  const right = scaled(cross(Y, W), 1 / det);
  const up = scaled(cross(W, X), 1 / det);
  const centre = scaled(cross(X, Y), 1 / det);
  const position = [0, 1, 2].map((i) => -(right[i] * m[12] + up[i] * m[13] + centre[i] * m[15])) as [number, number, number];
  return { position, centre, right, up };
}

/** One shader program for each way the map can draw the world, made when first needed. */
export class MapProgram {
  private readonly made = new Map<string, Program>();

  constructor(
    private readonly gl: WebGL2RenderingContext,
    private readonly vertex: string,
    private readonly fragment: string,
  ) {}

  /** Ready to draw with places given as map positions from 0 to 1. */
  use(args: CustomRenderMethodInput): Program {
    const { variantName, vertexShaderPrelude, define } = args.shaderData;
    let program = this.made.get(variantName);
    if (!program) {
      program = new Program(this.gl, `#version 300 es\nprecision highp float;\n${vertexShaderPrelude}\n${define}\n${this.vertex}`, this.fragment);
      this.made.set(variantName, program);
    }
    const d = args.defaultProjectionData;
    return program
      .use()
      .matrix('u_projection_matrix', d.mainMatrix as ArrayLike<number>)
      .matrix('u_projection_fallback_matrix', d.fallbackMatrix as ArrayLike<number>)
      .vec('u_projection_tile_mercator_coords', d.tileMercatorCoords)
      .vec('u_projection_clipping_plane', d.clippingPlane)
      .num('u_projection_transition', d.projectionTransition);
  }
}
