import { describe, expect, test } from 'vitest';
import { type Label, placed } from '../../src/sky/names';

const SIZE = { width: 400, height: 300 };
/** Every letter is 8 pixels wide. */
const wide = (text: string) => text.length * 8;
const label = (text: string, x: number, y: number, more: Partial<Label> = {}): Label => ({ text, x, y, look: 'star', side: false, ...more });
const names = (labels: Label[]) => placed(labels, wide, SIZE).map(({ text }) => text);

describe('the names in the sky', () => {
  test('all fit where there is room', () => {
    expect(names([label('Sirius', 100, 100), label('Rigel', 200, 100)])).toEqual(['Sirius', 'Rigel']);
  });

  test('the first one stays when two would lie over each other', () => {
    expect(names([label('Orion', 100, 100), label('Rigel', 110, 106), label('Vega', 300, 200)])).toEqual(['Orion', 'Vega']);
  });

  test('those outside of the view are left out, and those at its edge are pushed in', () => {
    const list = placed([label('Sirius', 398, 100), label('Rigel', 500, 100), label('Vega', 100, -40)], wide, SIZE);
    expect(list.map(({ text }) => text)).toEqual(['Sirius']);
    expect(list[0].x + wide('Sirius') / 2).toBeLessThanOrEqual(SIZE.width);
  });

  test('the name of a star stands beside it, not over it', () => {
    expect(placed([label('Sirius', 100, 100, { side: true })], wide, SIZE)[0].x).toBeGreaterThan(100 + wide('Sirius') / 2);
  });

  test('nothing is written under what covers the sky', () => {
    expect(placed([label('Sirius', 100, 250)], wide, SIZE, [{ x: 0, y: 220, width: 400, height: 80 }])).toEqual([]);
  });
});
