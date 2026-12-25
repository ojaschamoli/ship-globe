import { describe, expect, test } from 'vitest';
import { offBow } from '../../src/ui/bow';

describe('where the wind comes from, as seen from the bridge', () => {
  test.each([
    ['ahead and to the left', 254, 284, 30, 'port', '30° off port bow'],
    ['ahead and to the right', 314, 284, 30, 'starboard', '30° off starboard bow'],
    ['nearly from the front', 287, 284, 3, '', 'dead ahead'],
    ['from the side', 12, 284, 88, 'starboard', 'on the starboard beam'],
    ['from the other side', 190, 284, 94, 'port', 'on the port beam'],
    ['from behind and to the left', 134, 284, 150, 'port', '150° from the bow, port side'],
    ['from behind and to the right', 40, 284, 116, 'starboard', '115° from the bow, starboard side'],
    ['nearly from behind', 106, 284, 178, '', 'dead astern'],
  ] as const)('%s', (_, from, course, angle, side, text) => {
    expect(offBow(from, course)).toEqual({ angle, side, text });
  });

  test('works across north', () => {
    expect(offBow(350, 10)).toEqual({ angle: 20, side: 'port', text: '20° off port bow' });
    expect(offBow(10, 350)).toEqual({ angle: 20, side: 'starboard', text: '20° off starboard bow' });
    expect(offBow(359.9, 0.2)).toEqual({ angle: 0, side: '', text: 'dead ahead' });
    expect(offBow(0, 360)).toEqual({ angle: 0, side: '', text: 'dead ahead' });
    expect(offBow(180, 0).text).toBe('dead astern');
    expect(offBow(0, 180).text).toBe('dead astern');
  });

  test('says it in steps of five degrees, because no forecast knows it better', () => {
    expect(offBow(284 + 32, 284)).toEqual({ angle: 32, side: 'starboard', text: '30° off starboard bow' });
    expect(offBow(284 + 33, 284).text).toBe('35° off starboard bow');
    expect(offBow(284 + 8, 284).text).toBe('10° off starboard bow');
  });
});
