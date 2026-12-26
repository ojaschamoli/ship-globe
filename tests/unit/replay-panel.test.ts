import { describe, expect, it } from 'vitest';
import { sceneText } from '../../src/ui/replay';

const scene = { ms: Date.UTC(2026, 11, 19, 14, 40), miles: 1234.4, speedKn: 12.64 };

describe('the numbers under a replay', () => {
  it('have full hours while it plays, because minutes would only flicker', () => {
    expect(sceneText(scene, true)).toEqual({ day: 'Sat 19 Dec', hour: '15:00 UTC', miles: '1,234', knots: '12.6' });
    expect(sceneText({ ...scene, ms: Date.UTC(2026, 11, 19, 23, 40) }, true)).toMatchObject({ day: 'Sun 20 Dec', hour: '00:00 UTC' });
  });

  it('have the minute when it stands still', () => {
    expect(sceneText(scene, false)).toMatchObject({ day: 'Sat 19 Dec', hour: '14:40 UTC' });
  });
});
