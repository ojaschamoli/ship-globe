import { expect, test } from 'vitest';
import { lastErrors, noteError } from '../../src/errors';

test('keeps the last errors for the problem report, and nothing that could be a position', () => {
  const at = Date.parse('2026-12-25T03:12:00Z');
  for (let i = 1; i <= 7; i++) noteError(`fault ${i}`, at);
  expect(lastErrors()).toEqual([3, 4, 5, 6, 7].map((i) => `Fri 25 Dec, 03:12 fault ${i}`));
  noteError("Invalid LngLat object: (65.173312, -18.70171) near 18°42.1'N at index-x.js:1:23456", at);
  expect(lastErrors().at(-1)).toBe("Fri 25 Dec, 03:12 Invalid LngLat object: (#, #) near #'N at index-x.js:1:23456");
  noteError('x'.repeat(5000), at);
  expect(lastErrors().at(-1)!.length).toBeLessThan(400);
});
