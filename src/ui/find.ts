import { distance } from '../ship/voyage';
import type { Place } from './panels';

/** Name, number of the country, longitude, latitude, and other names with semicolons between them. */
type Row = [name: string, country: number, lon: number, lat: number, others?: string];

/** The world's ports and cities, as tools/build-places.mjs writes them. In both lists the biggest come first. */
export interface Places {
  countries: string[];
  ports: Row[];
  /** So many of the ports are more than very small. */
  main: number;
  cities: Row[];
}

export interface Hit {
  name: string;
  /** Another name of the place, when that is what was typed. */
  other?: string;
  country: string;
  kind: 'port' | 'city';
  lon: number;
  lat: number;
  /** From the ship, in a straight line. */
  miles?: number;
}

/** Results to show, and ports near the ship before anything is typed. */
const MOST = 30;
const NEAREST = 12;

/** Letters that do not come apart into a plain one and an accent. */
const LETTERS: Record<string, string> = { ø: 'o', ł: 'l', đ: 'd', ð: 'd', þ: 'th', ß: 'ss', æ: 'ae', œ: 'oe', ı: 'i', ə: 'a' };

/** Small letters without accents, and one space between words. */
const plain = (text: string): string =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f'’‘`ʻʼʿ]/g, '')
    .replace(/[øłđðþßæœıə]/g, (letter) => LETTERS[letter])
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** A name to search in, with a space before every word and at the end. */
const searchable = (name: string): string => ` ${plain(name)} `.replace(' st ', ' saint ');

/** How well a place fits, best first. */
const EXACT = 0;
const IN_COUNTRY = 1;
const BEGINS = 2;
const HAS_WORDS = 3;
const WITH_COUNTRY = 4;
const BEGINS_COUNTRY = 5;

interface Entry {
  row: Row;
  port: boolean;
  /** The name, then the other names. */
  names: string[];
  /** Of the biggest place with this name. */
  size: number;
}

interface Fit {
  entry: Entry;
  /** The lower the better. */
  level: number;
  /** Which of its names. */
  name: number;
}

/** The fewest letters to change, add or drop until one text begins with the other, up to a limit. */
function slips(typed: string, name: string, most: number): number {
  let row = Array.from({ length: Math.min(name.length, typed.length + most) + 1 }, (_, i) => i);
  for (let i = 1; i <= typed.length; i++) {
    const next = [i];
    for (let j = 1; j < row.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (typed[i - 1] === name[j - 1] ? 0 : 1));
    row = next;
    if (Math.min(...row) > most) return Infinity;
  }
  return Math.min(...row);
}

/** Finds ports and cities by name, without internet. */
export class Finder {
  private readonly entries: Entry[];
  private readonly countries: string[];

  constructor(private readonly places: Places) {
    const list = (rows: Row[], port: boolean): Entry[] => {
      const first = new Map<string, number>();
      return rows.map((row, i) => {
        const names = [row[0], ...(row[4]?.split(';') ?? [])].map(searchable);
        if (!first.has(names[0])) first.set(names[0], i);
        return { row, port, names, size: first.get(names[0])! };
      });
    };
    this.entries = [...list(places.ports, true), ...list(places.cities, false)];
    this.countries = places.countries.map((name) => name.split(', ').map(searchable).join(','));
  }

  /** @param near the ship. Of places with the same name, the nearest comes first. */
  search(text: string, near?: Place): Hit[] {
    const typed = plain(text).replace(/\bst /g, 'saint ');
    const miles = ({ row }: Entry): number => (near ? distance([near.lon, near.lat], [row[2], row[3]]) : 0);
    if (!typed) {
      if (!near) return [];
      const ports = this.entries.slice(0, this.places.main).map((entry) => ({ entry, far: miles(entry) }));
      return ports.sort((a, b) => a.far - b.far).slice(0, NEAREST).map(({ entry, far }) => this.hit(entry, 0, far));
    }
    const words = typed.split(' ');
    let fits = this.entries.map((entry) => this.fit(entry, typed, words)).filter((fit) => fit !== null);
    if (!fits.length) fits = this.guess(typed.replaceAll(' ', ''));
    return fits
      .map((fit) => ({ ...fit, far: miles(fit.entry) }))
      .sort((a, b) => a.level - b.level || Number(b.entry.port) - Number(a.entry.port) || Number(a.name > 0) - Number(b.name > 0) || a.entry.size - b.entry.size || a.far - b.far)
      .slice(0, MOST)
      .map(({ entry, name, far }) => this.hit(entry, name, near && far));
  }

  private hit({ row: [name, country, lon, lat, others], port }: Entry, which: number, miles?: number): Hit {
    return {
      name,
      ...(which ? { other: others!.split(';')[which - 1] } : {}),
      country: this.places.countries[country],
      kind: port ? 'port' : 'city',
      lon,
      lat,
      ...(miles === undefined ? {} : { miles }),
    };
  }

  private fit(entry: Entry, typed: string, words: string[]): Fit | null {
    const { names } = entry;
    const found = (level: number, which = 0): Fit => ({ entry, level, name: which });
    const exact = names.indexOf(` ${typed} `);
    if (exact >= 0) return found(EXACT, exact);
    const country = this.countries[entry.row[1]];
    // A state and its country have a comma between them.
    if (country.split(',').includes(` ${typed} `)) return found(IN_COUNTRY);
    const begins = names.findIndex((name) => name.startsWith(` ${typed}`));
    if (begins >= 0) return found(BEGINS, begins);
    const inside = (text: string) => (word: string): boolean => text.includes(` ${word}`);
    const has = names.findIndex((name) => words.every(inside(name)));
    if (has >= 0) return found(HAS_WORDS, has);
    const rest = words.filter((word) => !inside(country)(word));
    if (!rest.length) return found(BEGINS_COUNTRY);
    if (rest.length === words.length) return null;
    const which = names.findIndex((name) => rest.every(inside(name)));
    return which < 0 ? null : found(WITH_COUNTRY, which);
  }

  /** For a slip of the finger, or a name that is written in more than one way. */
  private guess(typed: string): Fit[] {
    const most = typed.length < 4 ? -1 : typed.length < 6 ? 1 : 2;
    const fits: Fit[] = [];
    for (const entry of this.entries) {
      let best: Fit | null = null;
      entry.names.forEach((text, name) => {
        for (let at = text.indexOf(` ${typed[0]}`); at >= 0; at = text.indexOf(` ${typed[0]}`, at + 1)) {
          const level = slips(typed, text.slice(at).replaceAll(' ', ''), most);
          if (level <= most && level < (best?.level ?? Infinity)) best = { entry, level, name };
        }
      });
      if (best) fits.push(best);
    }
    return fits;
  }
}
