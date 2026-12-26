import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { portFinder } from '../../src/log/ports';
import type { Places } from '../../src/ui/find';

const DATA = 'public/data/places.json';

describe('the port at a place', () => {
  const ports: Places['ports'] = [['Big', 0, 10, 50], ['Bigger', 0, 10.1, 50], ['Tiny', 0, 10.02, 50], ['Lonely', 0, 20, 0]];
  const near = portFinder({ ports, main: 2 });

  it('is the nearest one within 10 km, and rather a big one than a very small one', () => {
    expect(near({ lon: 10.02, lat: 50.01 })).toBe('Big');
    expect(near({ lon: 10.07, lat: 50.01 })).toBe('Bigger');
    expect(near({ lon: 20.05, lat: 0.05 })).toBe('Lonely');
    expect(near({ lon: 20.1, lat: 0 })).toBeNull();
  });

  it('is found across 180°', () => {
    expect(portFinder({ ports: [['Taveuni', 0, 179.98, -16.8]], main: 1 })({ lon: -179.98, lat: -16.8 })).toBe('Taveuni');
  });

  it.skipIf(!existsSync(DATA))('is the right one at berths and anchorages for tankers', () => {
    const at = portFinder(JSON.parse(readFileSync(DATA, 'utf8')) as Places);
    const berths = { Rotterdam: [4.39, 51.885], Europoort: [4.1, 51.95], Antwerp: [4.36, 51.27], Santos: [-46.33, -23.93], Mongstad: [5.03, 60.81], 'Galveston': [-94.77, 29.35] } as const;
    for (const [name, [lon, lat]] of Object.entries(berths)) expect(at({ lon, lat }), name).toBe(name);
    expect(at({ lon: -40, lat: 30 })).toBeNull();
  });
});
