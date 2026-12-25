import { describe, expect, test } from 'vitest';
import type { SeaState } from '../../src/ship3d/sea-state';
import { deckText } from '../../src/ui/deck-text';

const SEA: SeaState = { windKn: 18.2, windFrom: 254, waves: { metres: 2.13, from: 250, seconds: 7 }, swell: null };
const there = (over: Partial<Parameters<typeof deckText>[0]> = {}) => ({ sea: SEA, note: '', waits: false, ...over });

describe('what Ship view says about the sea', () => {
  test('says the wind as seen from the bridge, and the height of the waves', () => {
    expect(deckText(there(), 284)).toEqual({ wind: 'Wind 18 kn, 30° off port bow', waves: 'Waves 2.1 m' });
  });

  test('without a course the wind comes from a compass direction', () => {
    expect(deckText(there(), null).wind).toBe('Wind 18 kn from WSW');
  });

  test('a wind of less than half a knot is none', () => {
    expect(deckText(there({ sea: { ...SEA, windKn: 0.4 } }), 284).wind).toBe('No wind');
  });

  test('says when there is no forecast, instead of numbers for the calm sea that is drawn then', () => {
    expect(deckText(there({ sea: null, note: 'No forecast for this time' }), 284)).toEqual({ wind: 'No forecast for this time', waves: '' });
  });

  test('says when only the waves are missing', () => {
    expect(deckText(there({ note: 'No wave forecast' }), 284)).toEqual({ wind: 'Wind 18 kn, 30° off port bow', waves: 'No wave forecast' });
  });

  test('gives no old numbers for a new time while it is loading', () => {
    expect(deckText(there({ note: 'Loading the forecast', waits: true }), 284)).toEqual({ wind: 'Loading the forecast', waves: '' });
  });
});
