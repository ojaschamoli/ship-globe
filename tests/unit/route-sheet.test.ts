import { describe, expect, test } from 'vitest';
import { answerText, boundText, parseSpeed, speedText } from '../../src/ui/route-sheet';

const NOW = Date.parse('2026-12-24T12:00:00Z');
const at = (iso: string): number => Date.parse(iso);

describe('what the card says about the route', () => {
  test('names the port, the miles that are left and the arrival', () => {
    expect(boundText({ name: 'Rotterdam', miles: 2310.4, arrival: at('2027-01-02T14:03:00Z') }, NOW)).toEqual({ where: 'To Rotterdam, 2,310 nm', when: 'Sat 2 Jan, 14:00 UTC' });
  });

  test('is not more exact than it can be', () => {
    const when = (iso: string): string => boundText({ name: 'Rotterdam', miles: 300, arrival: at(iso) }, NOW).when;
    expect(when('2027-01-02T14:40:00Z')).toBe('Sat 2 Jan, 15:00 UTC');
    expect(when('2026-12-25T14:38:00Z')).toBe('Fri 25 Dec, 14:40 UTC');
  });

  test('counts tenths of a mile near the port', () => {
    expect(boundText({ name: 'Santos', miles: 8.42, arrival: at('2026-12-24T12:50:00Z') }, NOW).where).toBe('To Santos, 8.4 nm');
  });

  test('has no arrival while the ship lies still', () => {
    expect(boundText({ name: 'Santos', miles: 900, arrival: null }, NOW).when).toBe('No arrival time while it lies still');
  });
});

describe('the speed on the sheet', () => {
  test('takes what the owner types, and nothing for the average', () => {
    expect([parseSpeed('12.5'), parseSpeed(' 12,5 '), parseSpeed('9'), parseSpeed('  ')]).toEqual([12.5, 12.5, 9, null]);
  });

  test('says what is wrong with it', () => {
    for (const typed of ['0', '0.5', '45', 'fast', '-3']) expect(parseSpeed(typed)).toBe('Speed is between 1 and 40 knots');
  });

  test('says where it comes from', () => {
    expect(speedText({ kn: 12.3, from: 'average' }, 12.3)).toBe('The average of the last 24 hours');
    expect(speedText({ kn: 11, from: 'now' }, null)).toBe('The speed now. After an hour it will be the average.');
    expect(speedText({ kn: 0.2, from: 'now' }, null)).toBe('The ship lies still. Type a speed to see when it would arrive.');
    expect(speedText({ kn: 14, from: 'set' }, 12.34)).toBe('Typed by you. Clear it to use the average, 12.3 kn.');
    expect(speedText({ kn: 14, from: 'set' }, null)).toBe('Typed by you. Clear it to use the speed of the ship.');
  });
});

describe('when there is no route', () => {
  test('says so, and what may be in the way', () => {
    const open = { suez: false, panama: false };
    expect(answerText('none', 'Madrid', open)).toBe('No way by sea was found to Madrid');
    expect(answerText('none', 'Jeddah', { suez: true, panama: false })).toBe('No way by sea was found to Jeddah without the Red Sea');
    expect(answerText('none', 'Balboa', { suez: false, panama: true })).toBe('No way by sea was found to Balboa without the Panama Canal');
    expect(answerText('none', 'Aqaba', { suez: true, panama: true })).toBe('No way by sea was found to Aqaba without the Red Sea and the Panama Canal');
    expect(answerText('failed', 'Santos', open)).toBe('The route could not be worked out. Try again.');
    expect(answerText('lost', 'Santos', open)).toBe('Type the position of your ship first');
    expect([answerText('found', 'Santos', open), answerText('dropped', 'Santos', open)]).toEqual([null, null]);
  });
});
