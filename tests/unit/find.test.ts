import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { Finder, type Places } from '../../src/ui/find';
import { hitText } from '../../src/ui/find-sheet';

/** A small world. The biggest come first, as in the real file. */
const WORLD: Places = {
  countries: ['Singapore', 'Brazil', 'Texas, United States', 'Oregon, United States', 'Maine, United States', 'Philippines', 'India', 'South Korea', 'Oman', 'Argentina', 'France', 'Chile', 'United Arab Emirates', 'Norway', 'Ukraine', 'Uganda'],
  ports: [
    ['Singapore', 0, 103.85, 1.27, 'Keppel;East Singapore'],
    ['Santos', 1, -46.3, -23.95],
    ['Houston', 2, -95.27, 29.73],
    ['Mumbai', 6, 72.85, 18.95, 'Bombay'],
    ['Portland', 3, -122.77, 45.6],
    ['Buenos Aires', 9, -58.37, -34.6],
    ['Saint Nazaire', 10, -2.2, 47.27],
    ['Muscat', 8, 58.57, 23.63, 'Mina Qaboos'],
    ['Portland', 4, -70.25, 43.65],
    ['Fujairah', 12, 56.37, 25.18, 'Al Fujayrah'],
    ['Yeosu', 7, 127.73, 34.8],
    ['Port Arthur', 2, -93.95, 29.87],
    ['Sohar', 8, 56.63, 24.5],
    ['Sao Sebastiao', 1, -45.4, -23.8],
    ['General Santos', 5, 125.15, 6.1],
    ['Tromso', 13, 18.97, 69.65],
    ['Odesa', 14, 30.75, 46.5, 'Odessa'],
    ['Santander Quay', 5, 125.1, 6.05],
  ],
  main: 17,
  cities: [
    ['Santiago', 11, -70.67, -33.45],
    ['São Paulo', 1, -46.63, -23.56],
    ['Portales', 2, -103.33, 34.19],
    ['Odessa', 2, -102.37, 31.85],
    ['Chilecito', 9, -67.49, -29.17],
    ['Bombo', 15, 32.53, 0.58],
  ],
};

const finder = new Finder(WORLD);
const names = (text: string, near?: { lon: number; lat: number }): string[] => finder.search(text, near).map((hit) => hit.name);

test('finds a place by the start of any word in its name', () => {
  expect(names('fuj')).toEqual(['Fujairah']);
  expect(names('Aires')).toEqual(['Buenos Aires']);
  expect(names('  buenos  air ')).toEqual(['Buenos Aires']);
  expect(finder.search('houston')[0]).toMatchObject({ name: 'Houston', country: 'Texas, United States', kind: 'port', lon: -95.27, lat: 29.73 });
});

test('accents, capitals, hyphens and St for Saint do not matter', () => {
  expect(names('SÃO SEB')).toEqual(['Sao Sebastiao']);
  expect(names('sao paulo')).toEqual(['São Paulo']);
  expect(names('Tromsø')).toEqual(['Tromso']);
  expect(names('st nazaire')).toEqual(['Saint Nazaire']);
  expect(names('Saint-Naz')).toEqual(['Saint Nazaire']);
});

test('names that begin with the text come first, and ports before cities', () => {
  expect(names('sant')).toEqual(['Santos', 'Santander Quay', 'Santiago', 'General Santos']);
  expect(names('santos')).toEqual(['Santos', 'General Santos']);
  expect(finder.search('santi')[0].kind).toBe('city');
});

test('of the same name the near ones come first', () => {
  const east = finder.search('portland', { lon: -65, lat: 42 });
  expect(east.map((hit) => hit.country)).toEqual(['Maine, United States', 'Oregon, United States']);
  const west = finder.search('port', { lon: -130, lat: 44 });
  expect(west.map((hit) => hit.country)).toEqual(['Oregon, United States', 'Maine, United States', 'Texas, United States', 'Texas, United States']);
});

test('old and other names work as well, and say which one it was', () => {
  expect(finder.search('bombay')).toEqual([expect.objectContaining({ name: 'Mumbai', other: 'Bombay' })]);
  expect(finder.search('mina q')).toEqual([expect.objectContaining({ name: 'Muscat', other: 'Mina Qaboos' })]);
  expect(finder.search('mumbai')[0].other).toBeUndefined();
  expect(names('bomb')).toEqual(['Mumbai', 'Bombo']);
  // Not first the town in Texas that has just this name.
  expect(finder.search('odessa', { lon: -95, lat: 29 }).map((hit) => hit.country)).toEqual(['Ukraine', 'Texas, United States']);
});

test('the country can be typed too', () => {
  expect(finder.search('portland maine').map((hit) => hit.country)).toEqual(['Maine, United States']);
  expect(names('oman')).toEqual(['Muscat', 'Sohar']);
  expect(names('portland oman')).toEqual([]);
  // A whole country comes before names that only begin like it.
  expect(names('chil')).toEqual(['Chilecito', 'Santiago']);
  expect(names('chile')).toEqual(['Santiago', 'Chilecito']);
  expect(names('texas')).toEqual(['Houston', 'Port Arthur', 'Portales', 'Odessa']);
});

test('what the list says about a place', () => {
  const text = (words: string, near?: { lon: number; lat: number }) => hitText(finder.search(words, near)[0]);
  expect(text('fuj', { lon: 56.37, lat: 25.25 })).toEqual({ name: 'Fujairah', below: 'United Arab Emirates', far: '4.2 nm' });
  expect(text('bombay', { lon: 56.37, lat: 25.18 })).toEqual({ name: 'Mumbai', below: 'Bombay, India', far: '989 nm' });
  expect(text('santos', { lon: 56.37, lat: 25.18 }).far).toBe('6,644 nm');
  // Without a ship nobody knows how far it is.
  expect(text('santos').far).toBe('');
});

test('a slip of the finger is forgiven, but only when nothing else fits', () => {
  expect(names('yosu')).toEqual(['Yeosu']);
  expect(names('huoston')).toEqual(['Houston']);
  expect(names('fujera')).toEqual(['Fujairah']);
  expect(names('sohar')).toEqual(['Sohar']);
  expect(names('xyzzy')).toEqual([]);
  expect(names('zz')).toEqual([]);
});

test('says how far a place is in a straight line, in sea miles', () => {
  expect(finder.search('singapore', { lon: 12, lat: 90 })[0].miles).toBeCloseTo((90 - 1.27) * 60, 0);
  expect(finder.search('singapore')[0].miles).toBeUndefined();
});

test('gives the nearest ports before anything is typed, without the very small ones', () => {
  expect(names('', { lon: 125.1, lat: 6.05 })[0]).toBe('General Santos');
  expect(names(' ', { lon: 57, lat: 24 }).slice(0, 3)).toEqual(['Sohar', 'Fujairah', 'Muscat']);
  expect(names('')).toEqual([]);
});

const FILE = 'public/data/places.json';
describe.skipIf(!existsSync(FILE) && !process.env.REQUIRE_DATA)('the list in the app', () => {
  const real = new Finder(JSON.parse(readFileSync(FILE, 'utf8')) as Places);

  test('has the ports that the design names', () => {
    const wanted: [string, number, number][] = [
      ['Fujairah', 25.18, 56.37], ['Sikka', 22.45, 69.8], ['Jubail', 27.05, 49.67], ['Ulsan', 35.5, 129.38], ['Singapore', 1.27, 103.83], ['Jurong', 1.27, 103.7],
      ['Houston', 29.75, -95.28], ['Santos', -23.95, -46.3], ['Rotterdam', 51.9, 4.45], ['Botlek', 51.88, 4.29],
    ];
    for (const [name, lat, lon] of wanted) {
      const [hit] = real.search(name);
      expect(hit, name).toMatchObject({ kind: 'port' });
      expect(hit.name.startsWith(name), `${name} gave ${hit.name}`).toBe(true);
      expect(Math.hypot(hit.lat - lat, (hit.lon - lon) * Math.cos((lat * Math.PI) / 180)), name).toBeLessThan(0.15);
    }
  });

  test('has every port of the tanker list under the name that sailors use', () => {
    const lines = readFileSync('tools/tanker-ports.txt', 'utf8').trim().split('\n').filter((line) => !line.startsWith('#')).map((line) => line.split(', '));
    expect(lines.length).toBeGreaterThan(600);
    const missing = lines.filter(([name, lat, lon]) => {
      const [hit] = real.search(name, { lat: Number(lat), lon: Number(lon) });
      return !hit || hit.kind !== 'port' || ![hit.name, hit.other].includes(name) || hit.miles! > 22;
    });
    expect(missing.map(([name]) => name)).toEqual([]);
    // Looks for some thousand names, which takes long on a busy computer.
  }, 30_000);

  test('knows old names, and forgives a slip', () => {
    for (const [typed, name] of [['yosu', 'Yeosu'], ['yeosu', 'Yeosu'], ['pusan', 'Busan'], ['bombay', 'Mumbai'], ['rangoon', 'Yangon'], ['fujera', 'Fujairah'], ['al fujayrah', 'Fujairah'], ['danzig', 'Gdansk'], ['jamnagar', 'Sikka']]) {
      expect(real.search(typed)[0]?.name, typed).toBe(name);
    }
  });

  test('has cities as well, and names every country', () => {
    expect(real.search('kathmandu')[0]).toMatchObject({ name: 'Kathmandu', country: 'Nepal', kind: 'city' });
    expect(real.search('freeport', { lon: -90, lat: 28 })[0].country).toBe('Texas, United States');
    const { countries, ports, cities } = JSON.parse(readFileSync(FILE, 'utf8')) as Places;
    for (const [name, country, lon, lat] of [...ports, ...cities]) {
      expect(countries[country], name).toBeTruthy();
      expect(Math.abs(lat) <= 90 && Math.abs(lon) <= 180, name).toBe(true);
    }
  });
});
