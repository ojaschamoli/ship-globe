import { describe, expect, test } from 'vitest';
import { parseShip, type ShipFields } from '../../src/ui/ship-sheet';

const typed = (over: Partial<ShipFields> = {}): ShipFields => ({ ship: 'Test Ship', length: '183', beam: '32', paint: 'navy', cargo: 'laden', ...over });

describe('the look of the ship', () => {
  test('is read as typed', () => {
    expect(parseShip(typed())).toEqual({ ship: 'Test Ship', size: { length: 183, beam: 32 }, paint: 'navy', laden: true });
    expect(parseShip(typed({ ship: '  ', length: '144,1', beam: '23.8', paint: 'red', cargo: 'empty' }))).toEqual({ ship: '', size: { length: 144.1, beam: 23.8 }, paint: 'red', laden: false });
  });

  test('says what is wrong with a size', () => {
    for (const length of ['', 'abc', '40', '500']) expect(parseShip(typed({ length }))).toBe('Length is between 60 and 400 metres');
    for (const beam of ['', '5', '90']) expect(parseShip(typed({ beam }))).toBe('Beam is between 9 and 70 metres');
  });

  test('a beam that no tanker of this length has was probably typed into the wrong field', () => {
    expect(parseShip(typed({ length: '183', beam: '60' }))).toBe('A tanker is 4 to 9 times as long as it is wide');
    expect(parseShip(typed({ length: '333', beam: '30' }))).toBe('A tanker is 4 to 9 times as long as it is wide');
    expect(typeof parseShip(typed({ length: '333', beam: '60' }))).toBe('object');
    expect(typeof parseShip(typed({ length: '90', beam: '14' }))).toBe('object');
  });
});
