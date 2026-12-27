import { describe, expect, test } from 'vitest';

const onMap = import.meta.glob<string>('../../src/map/*.ts', { query: '?raw', import: 'default', eager: true });
const inShipView = import.meta.glob<string>('../../src/ship3d/*.ts', { query: '?raw', import: 'default', eager: true });
const inSky = import.meta.glob<string>('../../src/sky/*.ts', { query: '?raw', import: 'default', eager: true });
const shadersOf = (sources: Record<string, string>) =>
  Object.entries(sources).flatMap(([file, text]) => [...text.matchAll(/const (\w+) = \/\* glsl \*\/ `([^`]*)`/g)].map(([, name, code]) => ({ name: `${file.split('/').pop()} ${name}`, code })));

/** What a shader gives to each call of a function. */
function calls(code: string, name: string): string[][] {
  return [...code.matchAll(new RegExp(`\\b${name}\\(`, 'g'))].map(({ index }) => {
    const given = [''];
    for (let i = index + name.length + 1, deep = 0; deep || code[i] !== ')'; i++) {
      deep += code[i] === '(' ? 1 : code[i] === ')' ? -1 : 0;
      if (code[i] === ',' && !deep) given.push('');
      else given[given.length - 1] += code[i];
    }
    return given.map((g) => g.trim());
  });
}
/** Roughly what an expression comes to: every variable counts as 1. */
const roughly = (expression: string): number =>
  Function(`return ${expression.replace(/\b(vec2|fwidth)\(/g, '(').replace(/\bu_half\b/g, '10').replace(/[a-zA-Z_]\w*(\[\w+\])?(\.\w+)*/g, '1')}`)();

/**
 * Phones round what they read from a texture to half precision unless told otherwise.
 * Computers never do, so this kind of fault cannot be seen while developing.
 */
describe('shaders on a phone', () => {
  const map = [...shadersOf(onMap), ...shadersOf(inSky)];
  const ship = shadersOf(inShipView);

  test('are all found', () => {
    expect(shadersOf(onMap).length).toBeGreaterThanOrEqual(8);
    expect(shadersOf(inSky).length).toBeGreaterThanOrEqual(6);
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

  test.each([...map, ...ship].filter((s) => s.code.includes('smoothstep(')))('$name gives smoothstep the lower edge first, because nobody says what a chip makes of the opposite', ({ code }) => {
    expect(calls(code, 'smoothstep').filter(([a, b]) => roughly(a) > roughly(b)).map((c) => c.join(', '))).toEqual([]);
  });

  // The product of two directions can be a little more than one. What a chip makes of a power of less than nothing is a black dot.
  test.each([...map, ...ship].filter((s) => s.code.includes('pow(')))('$name raises nothing to a power that can be below zero', ({ code }) => {
    expect(calls(code, 'pow').filter(([base, by]) => /^1\.0 - (max|dot)\(/.test(base) || by === '2.0').map((c) => c.join(', '))).toEqual([]);
  });

  test('water and ship fade into the same haze', () => {
    const fades = ship.filter((s) => s.code.includes('exp(-3.912')).map((s) => s.name);
    expect(fades).toEqual(['sky-light.ts HAZE', 'sky-paint.ts PICTURE']);
    for (const name of ['water.ts FRAGMENT', 'paint.ts FRAGMENT']) expect(ship.find((s) => s.name === name)!.code).toContain('hazed(');
  });

  test.each([...map, ...ship])('$name keeps away from acos, which is coarse for small angles', ({ code }) => {
    expect(code).not.toMatch(/\bacos\(/);
  });
});
