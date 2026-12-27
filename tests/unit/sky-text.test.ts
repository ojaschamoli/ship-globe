import { describe, expect, test } from 'vitest';
import { misfitText, moonText, stateText, type Follow, targetText } from '../../src/ui/sky-text';

const MINUTE = 60_000;
const now = Date.parse('2026-12-24T20:00:00Z');
const state = (more: Partial<Follow>) => stateText({ follows: true, whole: true, sensed: true, aligned: null, choices: true, ...more }, now);

describe('what the page says about its direction', () => {
  test('before the first Align the direction is not set', () => {
    expect(state({})).toEqual({ title: 'Direction not set', text: 'Put one of these in the cross, then tap it.', warn: true });
    expect(state({ choices: false }).text).toBe('Nothing bright is up now that could show it. Turn the sky with a finger until it fits.');
  });

  test('after it, one reads by what and how long ago', () => {
    expect(state({ aligned: { by: 'the Moon', at: now - 20_000, rough: false } })).toEqual({ title: '', text: 'Aligned by the Moon just now', warn: false });
    expect(state({ aligned: { by: 'Sirius', at: now - 4.5 * MINUTE, rough: false } }).text).toBe('Aligned by Sirius 4 min ago');
  });

  test("the ship's side is only a rough guide", () => {
    expect(state({ aligned: { by: "the ship's side", at: now - 2 * MINUTE, rough: true } }).text).toBe("Aligned by the ship's side 2 min ago. This can be 10° out: the Moon or a star does better.");
  });

  test('a quarter of an hour later it asks for another one', () => {
    expect(state({ aligned: { by: 'the Moon', at: now - 15 * MINUTE, rough: false } })).toEqual({ title: 'Align again', text: 'The last time was 15 min ago, and the sky slowly drifts away from the real one.', warn: true });
  });

  test('without a gyroscope only the tilt follows, and without sensors nothing does', () => {
    expect(state({ whole: false }).text).toBe('This device has no gyroscope, so the sky only follows its tilt. Turn it sideways with a finger.');
    expect(state({ follows: false, sensed: false })).toEqual({ title: '', text: 'Turn the sky with a finger.', warn: false });
    expect(state({ follows: false })).toEqual({ title: '', text: '', warn: false });
  });
});

test('a target says how high it stands, and on which side', () => {
  expect(targetText({ azimuth: 250, altitude: 40.4 }, null)).toBe('40° up, WSW');
  expect(targetText({ azimuth: 250, altitude: 40.4 }, 284)).toBe('40° up, port bow');
});

test('a target at another height is refused, with the reason', () => {
  expect(misfitText('The Moon', 45.2, 12.4)).toBe('The Moon stands 45° up, but the cross is 12° up. Put it in the cross, then tap again.');
  expect(misfitText('Sirius', 40, -3)).toBe('Sirius stands 40° up, but the cross is below the horizon. Put it in the cross, then tap again.');
});

test('the Moon says how much of it is lit', () => {
  expect(moonText(0.02)).toBe('New moon, 2% lit');
  expect(moonText(0.31)).toBe('Crescent, 31% lit');
  expect(moonText(0.52)).toBe('Half moon, 52% lit');
  expect(moonText(0.8)).toBe('80% lit');
  expect(moonText(0.99)).toBe('Full moon, 99% lit');
});
