import type { CustomLayerInterface, CustomRenderMethodInput } from 'maplibre-gl';
import type { Vec3 } from '../astro/sun';
import type { Pair } from '../weather/store';
import { drawOver, eyeOf, Program, setImage, setTexture, SMOOTH } from './gl';
import { cloudNoise } from './noise';

/**
 * Everything around the photos: stars, the blue halo, night, city lights, clouds,
 * sunlight on the water. Each pixel follows its own ray to the planet, so edges are
 * exact. Zooming in, it darkens the photos into the base of the weather map.
 */

const FULL_SCREEN = /* glsl */ `#version 300 es
out vec2 v_at;
void main() {
  v_at = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  gl_Position = vec4(v_at, 0.0, 1.0);
}`;

const LIGHT = /* glsl */ `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 v_at;
out vec4 color;
uniform vec3 u_eye, u_centre, u_right, u_up, u_sun;
uniform float u_weather, u_globe, u_cloudMix, u_cloudy, u_relief;
uniform vec2 u_cloudSize;
uniform sampler2D u_lights, u_water, u_clouds, u_noise;
const float PI = 3.141592653589793;
const vec3 SPACE = vec3(0.006, 0.011, 0.020);
const vec3 BASE = vec3(0.050, 0.095, 0.125);
${SMOOTH}

vec2 mapOf(vec3 n) {
  return vec2(atan(n.x, n.z + 1e-7) / (2.0 * PI) + 0.5, 0.5 - asin(clamp(n.y, -1.0, 1.0)) / PI);
}

// The same pattern from three sides, blended, so it has no seam and no pinched poles.
float noiseAt(vec3 n, float scale) {
  vec3 w = pow(abs(n), vec3(6.0));
  w /= w.x + w.y + w.z;
  vec3 p = n * scale;
  return dot(w, vec3(texture(u_noise, p.yz).r, texture(u_noise, p.zx + 0.37).r, texture(u_noise, p.xy + 0.71).r));
}

// The forecast says how much cloud; the pattern decides where the gaps are.
// Gives the opacity and how high the cloud is piled up.
vec2 cloudAt(vec3 n) {
  vec2 uv = mapOf(n);
  vec2 pair = smoothTexture(u_clouds, vec2(uv.x, 1.0 - uv.y), u_cloudSize).rg;
  float cover = mix(pair.r, pair.g, u_cloudMix);
  float broken = noiseAt(n, 2.6) * 0.60 + noiseAt(n.yzx, 9.0) * 0.40;
  float pile = cover * 1.26 - broken * 0.88;
  return vec2(smoothstep(0.0, 0.70, pile) * smoothstep(0.02, 0.35, cover), pile);
}

float grain() {
  return fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
}

void over(inout vec4 acc, vec3 c, float a) {
  acc = vec4(acc.rgb * (1.0 - a) + c * a, acc.a + a * (1.0 - acc.a));
}

void main() {
  if (u_globe < 0.5) {
    color = vec4(BASE, 1.0) * 0.80 * u_weather;
    return;
  }
  vec3 ray = normalize(u_centre + v_at.x * u_right + v_at.y * u_up);
  float along = -dot(u_eye, ray);
  vec3 nearest = u_eye + ray * along;
  float miss = length(nearest);
  float inside = along > 0.0 ? clamp((1.0 - miss) / max(fwidth(miss), 1e-6) + 0.5, 0.0, 1.0) : 0.0;

  // Space, the halo of air around the planet, and the sun itself.
  float height = max(miss - 1.0, 0.0);
  float rimLight = smoothstep(-0.30, 0.35, dot(nearest / miss, u_sun));
  float air = exp(-height / 0.011) * 0.80 + exp(-height / 0.045) * 0.30;
  vec3 halo = mix(vec3(0.10, 0.33, 0.95), vec3(0.55, 0.80, 1.0), exp(-height / 0.010)) * air * rimLight;
  float away = length(ray - u_sun);
  vec3 sunshine = vec3(1.0, 0.97, 0.90) * (1.0 - smoothstep(0.0050, 0.0075, away)) * 2.0
    + vec3(1.0, 0.86, 0.62) * 0.0032 / (away * away * 90.0 + away * 1.1 + 0.0032) * 1.25
    + vec3(0.55, 0.62, 0.85) * 0.05 * exp(-away * 6.0);
  vec3 sky = SPACE + halo + sunshine;

  // Look the ground up everywhere, also just outside the edge, so mipmaps stay correct.
  vec3 n = normalize(u_eye + ray * (along - sqrt(max(0.0, 1.0 - miss * miss))));
  vec2 uv = mapOf(n);
  vec2 dx = dFdx(uv), dy = dFdy(uv);
  dx.x -= round(dx.x);
  dy.x -= round(dy.x);
  float water = textureGrad(u_water, uv, dx, dy).r;
  float lamps = textureGrad(u_lights, uv, dx, dy).r;

  float sun = dot(n, u_sun);
  float day = smoothstep(-0.14, 0.12, sun);
  float facing = clamp(-dot(n, ray), 0.0, 1.0);
  vec4 acc = vec4(0.0);

  // Daylight scattered by the air lifts the dark blue of the photos.
  over(acc, vec3(0.20, 0.40, 0.68), 0.13 * day);
  float shine = max(dot(n, normalize(u_sun - ray)), 0.0);
  acc.rgb += vec3(1.0, 0.93, 0.80) * water * day * (pow(shine, 70.0) * 0.26 + pow(shine, 14.0) * 0.12);

  float cloud = 0.0;
  float shade = 1.0;
  if (u_cloudy > 0.0) {
    vec2 here = cloudAt(n);
    cloud = here.x;
    // Thick cloud is a little darker in its hollows.
    shade = 0.86 + 0.14 * smoothstep(0.1, 0.9, here.y);
    if (u_relief > 0.5) {
      // Light comes from one side: compare with the cloud a little nearer to the sun.
      vec3 side = normalize(u_sun - n * sun + 1e-6);
      vec2 nearer = cloudAt(normalize(n + side * 0.007));
      shade *= clamp(1.0 + (here.y - nearer.y) * 1.5, 0.66, 1.10);
      over(acc, vec3(0.0, 0.02, 0.05), nearer.x * (1.0 - cloud) * 0.42 * day * u_cloudy);
    }
  }

  over(acc, vec3(0.018, 0.040, 0.078), 0.78 * (1.0 - day));
  acc.rgb += vec3(1.0, 0.76, 0.44) * lamps * (1.0 - day) * (1.0 - cloud * 0.7) * 1.15;

  float cloudDay = smoothstep(-0.10, 0.26, sun);
  vec3 lit = mix(vec3(0.92, 0.76, 0.64), vec3(1.0, 1.0, 0.99), smoothstep(0.02, 0.26, sun));
  vec3 cloudColor = mix(vec3(0.045, 0.062, 0.095) * shade, lit * min(shade, 1.0), cloudDay);
  over(acc, cloudColor, cloud * mix(0.62, 0.94, day) * u_cloudy);

  // Air: thin in the middle, thick towards the edge.
  float thick = pow(1.0 - facing, 3.2);
  over(acc, mix(vec3(0.22, 0.47, 0.92), vec3(0.62, 0.82, 1.0), thick), (0.05 + 0.80 * thick) * smoothstep(-0.18, 0.30, sun));
  float dusk = (sun + 0.02) / 0.06;
  acc.rgb += vec3(1.0, 0.45, 0.18) * exp(-dusk * dusk) * 0.06;

  // Zooming in, all of this gives way to the dark base of the weather map.
  acc *= 1.0 - u_weather;
  over(acc, BASE, 0.80 * u_weather);
  color = mix(vec4(sky, 1.0), acc, inside);
  // A trace of grain hides the steps in very dark blends.
  color.rgb += grain() / 255.0;
}`;

const STAR_POINTS = /* glsl */ `#version 300 es
layout(location = 0) in vec3 a_to;
layout(location = 1) in vec2 a_look;
uniform mat4 u_matrix;
uniform vec3 u_eye;
uniform float u_turn, u_ratio;
out vec4 v_color;
void main() {
  float c = cos(u_turn), s = sin(u_turn);
  vec3 to = vec3(a_to.x * c - a_to.z * s, a_to.y, a_to.z * c + a_to.x * s);
  vec4 p = u_matrix * vec4(to, 0.0);
  float along = -dot(u_eye, to);
  float miss = length(u_eye + to * along);
  float clear = along > 0.0 ? smoothstep(1.004, 1.07, miss) : 1.0;
  float magnitude = a_look.x * 10.0 - 2.0;
  float blue = a_look.y * 2.4 - 0.4;
  vec3 tint = blue < 0.6 ? mix(vec3(0.68, 0.79, 1.0), vec3(1.0, 0.98, 0.94), clamp((blue + 0.3) / 0.9, 0.0, 1.0)) : mix(vec3(1.0, 0.98, 0.94), vec3(1.0, 0.72, 0.46), clamp((blue - 0.6) / 1.1, 0.0, 1.0));
  float light = clamp(pow(10.0, -0.13 * (magnitude - 2.5)), 0.0, 1.0);
  v_color = vec4(tint * light * clear, 0.0);
  gl_PointSize = (1.7 + 2.9 * clamp((5.0 - magnitude) / 6.0, 0.0, 1.0)) * u_ratio;
  gl_Position = p.w > 0.0 && clear > 0.0 ? vec4(p.xy, 0.0, p.w) : vec4(2.0, 2.0, 2.0, 1.0);
}`;

const STAR_COLOR = /* glsl */ `#version 300 es
precision mediump float;
in vec4 v_color;
out vec4 color;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  color = v_color * (1.0 - smoothstep(0.15, 1.0, r));
}`;

export interface LightPictures {
  lights: ImageBitmap;
  water: ImageBitmap;
  stars: ArrayBuffer;
}

export class LightLayer implements CustomLayerInterface {
  readonly id = 'light';
  readonly type = 'custom' as const;
  /** 0 shows the planet, 1 the weather map. */
  weather = 0;
  /** Clouds with shading cost a second look at the forecast for every pixel. */
  relief = true;

  private sun: Vec3 = [0, 0, 1];
  private turn = 0;
  private pictures?: LightPictures;
  private cloudPair?: Pair;
  private cloudsStale = false;
  private cloudy = 0;
  private cloudless = false;
  private last = 0;

  private gl?: WebGL2RenderingContext;
  private light?: Program;
  private stars?: Program;
  private starPoints?: WebGLVertexArrayObject;
  private empty?: WebGLVertexArrayObject;
  private starCount = 0;
  private lightsTexture: WebGLTexture | null = null;
  private waterTexture: WebGLTexture | null = null;
  private cloudTexture: WebGLTexture | null = null;
  private noiseTexture: WebGLTexture | null = null;

  setTime(sun: Vec3, turn: number): void {
    this.sun = sun;
    this.turn = turn;
  }

  setPictures(pictures: LightPictures): void {
    this.pictures = pictures;
  }

  setClouds(pair: Pair | null): void {
    if (!pair) return;
    if (pair.a !== this.cloudPair?.a || pair.b !== this.cloudPair?.b) this.cloudsStale = true;
    this.cloudPair = pair;
  }

  /** Takes the clouds away slowly, for a replay, or brings them back at once. */
  clear(on: boolean): void {
    this.cloudless = on;
    if (!on && this.cloudTexture) this.cloudy = 1;
  }

  get ready(): boolean {
    return !!this.pictures;
  }

  get hasClouds(): boolean {
    return !!this.cloudTexture;
  }

  onAdd(_map: unknown, gl: WebGLRenderingContext | WebGL2RenderingContext): void {
    this.gl = gl as WebGL2RenderingContext;
    this.light = undefined;
    this.starCount = 0;
    this.lightsTexture = this.waterTexture = this.cloudTexture = this.noiseTexture = null;
    this.cloudsStale = !!this.cloudPair;
  }

  render(_gl: WebGLRenderingContext | WebGL2RenderingContext, args: CustomRenderMethodInput): void {
    const gl = this.gl!;
    this.prepare(gl);
    // Under the full weather map there is nothing to see but its dark base.
    const globe = this.weather < 1 && args.shaderData.variantName !== 'mercator' && args.defaultProjectionData.projectionTransition > 0.999;
    drawOver(gl);
    gl.bindVertexArray(this.empty!);
    const p = this.light!.use().num('u_weather', this.weather).num('u_globe', globe ? 1 : 0);
    if (globe) {
      const eye = eyeOf(args.defaultProjectionData.mainMatrix as ArrayLike<number>);
      const now = performance.now();
      const step = Math.min(100, now - this.last) / 700;
      if (this.cloudless) this.cloudy = Math.max(0, this.cloudy - step);
      else if (this.cloudTexture) this.cloudy = Math.min(1, this.cloudy + step);
      this.last = now;
      p.vec('u_eye', eye.position).vec('u_centre', eye.centre).vec('u_right', eye.right).vec('u_up', eye.up);
      p.vec('u_sun', this.sun).num('u_cloudy', this.cloudy).num('u_cloudMix', this.cloudPair?.mix ?? 0).num('u_relief', this.relief ? 1 : 0);
      p.vec('u_cloudSize', [this.cloudPair?.a.grid.width ?? 1, this.cloudPair?.a.grid.height ?? 1]);
      p.texture('u_lights', 0, this.lightsTexture).texture('u_water', 1, this.waterTexture).texture('u_clouds', 2, this.cloudTexture).texture('u_noise', 3, this.noiseTexture);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (this.starCount && this.weather < 1) {
        this.stars!.use().matrix('u_matrix', args.defaultProjectionData.mainMatrix as ArrayLike<number>).vec('u_eye', eye.position).num('u_turn', this.turn).num('u_ratio', gl.drawingBufferWidth / (gl.canvas as HTMLCanvasElement).clientWidth);
        gl.bindVertexArray(this.starPoints!);
        gl.drawArrays(gl.POINTS, 0, this.starCount);
      }
    } else {
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.bindVertexArray(null);
  }

  private prepare(gl: WebGL2RenderingContext): void {
    if (!this.light) {
      this.light = new Program(gl, FULL_SCREEN, LIGHT);
      this.stars = new Program(gl, STAR_POINTS, STAR_COLOR);
      this.empty = gl.createVertexArray();
      this.noiseTexture = setTexture(gl, null, { internal: gl.R8, format: gl.RED, type: gl.UNSIGNED_BYTE, width: 256, height: 256, data: cloudNoise(256), wrapX: true, wrapY: true, mipmaps: true });
    }
    if (this.pictures && !this.lightsTexture) {
      this.lightsTexture = setImage(gl, null, this.pictures.lights, gl.R8, gl.RED, true);
      this.waterTexture = setImage(gl, null, this.pictures.water, gl.R8, gl.RED, true);
      this.starPoints = gl.createVertexArray();
      gl.bindVertexArray(this.starPoints);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, this.pictures.stars, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.SHORT, true, 8, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 2, gl.UNSIGNED_BYTE, true, 8, 6);
      gl.bindVertexArray(null);
      this.starCount = this.pictures.stars.byteLength / 8;
    }
    if (this.cloudsStale && this.cloudPair) {
      this.cloudsStale = false;
      const { a, b } = this.cloudPair;
      const { width, height } = a.grid;
      const both = new Uint8Array(width * height * 2);
      for (let i = 0; i < width * height; i++) {
        both[i * 2] = a.value[i] * 2.55;
        both[i * 2 + 1] = b.value[i] * 2.55;
      }
      this.cloudTexture = setTexture(gl, this.cloudTexture, { internal: gl.RG8, format: gl.RG, type: gl.UNSIGNED_BYTE, width, height, data: both, wrapX: true });
    }
  }
}
