import { describe, expect, test } from 'vitest';

const sources = import.meta.glob<string>('../../src/map/*.ts', { query: '?raw', import: 'default', eager: true });
const shaders = Object.entries(sources).flatMap(([file, text]) => [...text.matchAll(/const (\w+) = \/\* glsl \*\/ `([^`]*)`/g)].map(([, name, code]) => ({ name: `${file.split('/').pop()} ${name}`, code })));

/**
 * Phones round what they read from a texture to half precision unless told otherwise.
 * Computers never do, so this kind of fault cannot be seen while developing.
 */
describe('shaders on a phone', () => {
  test('are all found', () => {
    expect(shaders.length).toBeGreaterThanOrEqual(8);
  });

  test.each(shaders.filter((s) => /uniform sampler2D/.test(s.code)))('$name reads its textures in full precision', ({ code }) => {
    expect(code).toContain('precision highp sampler2D;');
  });

  test.each(shaders)('$name keeps away from acos, which is coarse for small angles', ({ code }) => {
    expect(code).not.toMatch(/\bacos\(/);
  });
});
