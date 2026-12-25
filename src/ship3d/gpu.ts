import { GLSL3, HalfFloatType, LinearFilter, Mesh, OrthographicCamera, PlaneGeometry, RawShaderMaterial, RGBAFormat, Scene, WebGLRenderTarget, type IUniform, type Camera, type Material, type RenderTargetOptions, type WebGLRenderer } from 'three';

/** Every shader starts like this: a phone would otherwise round what it reads from a texture. */
export const PRECISE = /* glsl */ `
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler3D;
`;

export type Uniforms = Record<string, IUniform>;

/** A shader that fills a whole picture. */
export function brush(fragment: string, uniforms: Uniforms): RawShaderMaterial {
  return new RawShaderMaterial({
    glslVersion: GLSL3,
    vertexShader: 'in vec3 position; void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: PRECISE + fragment,
    uniforms,
    depthTest: false,
    depthWrite: false,
  });
}

/** A picture that shaders draw and read. Half precision is enough for light, and half the work for a phone. */
export function sheet(width: number, height: number, options: RenderTargetOptions = {}): WebGLRenderTarget {
  return new WebGLRenderTarget(width, height, { type: HalfFloatType, format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false, generateMipmaps: false, ...options });
}

/** Lets the graphics chip compile all shaders of a scene while the page goes on. Without this, the first use of each would stop everything. */
export async function compile(renderer: WebGLRenderer, scene: Scene, camera: Camera): Promise<void> {
  // Where the chip cannot tell when it is ready, waiting for it would only write a warning.
  if (renderer.extensions.has('KHR_parallel_shader_compile')) await renderer.compileAsync(scene, camera);
  else renderer.compile(scene, camera);
}

/** Draws pictures into memory, not on the screen. */
export class Painter {
  private readonly quad = new Mesh(new PlaneGeometry(2, 2));
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

  constructor(readonly renderer: WebGLRenderer) {
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  /**
   * @param layer of a picture with depth
   * @param rows only these: from, and how many
   */
  paint(material: RawShaderMaterial, target: WebGLRenderTarget, layer = 0, rows?: [number, number]): void {
    const { renderer } = this;
    this.quad.material = material;
    if (rows) {
      target.scissor.set(0, rows[0], target.width, rows[1]);
      target.scissorTest = true;
    }
    renderer.setRenderTarget(target, layer);
    renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(null);
    target.scissorTest = false;
  }

  /** Compiles shaders that are used on their own. */
  warm(materials: Material[]): Promise<void> {
    return compile(this.renderer, new Scene().add(...materials.map((material) => new Mesh(this.quad.geometry, material))), this.camera);
  }

  dispose(): void {
    this.quad.geometry.dispose();
  }
}
