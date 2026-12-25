import { describe, expect, test } from 'vitest';

const onMap = import.meta.glob<string>('../../src/map/*.ts', { query: '?raw', import: 'default', eager: true });
const inShipView = import.meta.glob<string>('../../src/ship3d/*.ts', { query: '?raw', import: 'default', eager: true });
const shadersOf = (sources: Record<string, string>) =>
  Object.entries(sources).flatMap(([file, text]) => [...text.matchAll(/const (\w+) = \/\* glsl \*\/ `([^`]*)`/g)].map(([, name, code]) => ({ name: `${file.split('/').pop()} ${name}`, code })));

/**
 * Phones round what they read from a texture to half precision unless told otherwise.
 * Computers never do, so this kind of fault cannot be seen while developing.
 */
describe('shaders on a phone', () => {
  const map = shadersOf(onMap);
  const ship = shadersOf(inShipView);

  test('are all found', () => {
    expect(map.length).toBeGreaterThanOrEqual(8);
    expect(ship.length).toBeGreaterThanOrEqual(6);
  });

  test.each(map.filter((s) => /uniform sampler2D/.test(s.code)))('$name reads its textures in full precision', ({ code }) => {
    expect(code).toContain('precision highp sampler2D;');
  });

  // Three.js writes the same lines before every shader but the raw ones.
  test('Ship view makes its raw shaders in one place, which asks for full precision', () => {
    const raw = Object.entries(inShipView).filter(([, text]) => text.includes('new RawShaderMaterial')).map(([file]) => file.split('/').pop());
    expect(raw).toEqual(['gpu.ts']);
    const precise = ship.find((s) => s.name === 'gpu.ts PRECISE')!.code;
    expect(precise).toContain('precision highp sampler2D;');
    expect(precise).toContain('precision highp sampler3D;');
    expect(inShipView['../../src/ship3d/gpu.ts']).toContain('fragmentShader: PRECISE + fragment');
  });

  test.each([...map, ...ship])('$name keeps away from acos, which is coarse for small angles', ({ code }) => {
    expect(code).not.toMatch(/\bacos\(/);
  });
});
