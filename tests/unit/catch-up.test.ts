import { describe, expect, it } from 'vitest';
import { Book } from '../../src/log/book';
import { catchUp, type Ships } from '../../src/log/catch-up';
import type { Point } from '../../src/ship/track';
import { HOUR, portsAt, T0, Trip } from './trip';

const store = (): Pick<Storage, 'getItem' | 'setItem'> => {
  const kept = new Map<string, string>();
  return { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => void kept.set(key, value) };
};
const near = portsAt({ Alpha: [10, 40], Bravo: [10, 45], Charlie: [10, 50] });

/** The device's side: all positions that it has ever saved, and what it was asked for. */
function device(points: Point[], joined = 0) {
  const asked: [number, number | undefined][] = [];
  return {
    asked,
    track: async (since: number, until?: number): Promise<Point[]> => {
      asked.push([since, until]);
      return points.filter(({ time }) => time >= (until ? since : Math.max(since, joined)) && time <= (until ?? Infinity));
    },
  };
}
const ships = (change: Partial<Ships> = {}): Ships => ({ joined: 0, former: [], route: null, ...change });
const names = (book: Book, ship: number): string[] => book.voyages(ship).map(({ from, to }) => `${from} to ${to}`);

describe('bringing the logbook up to date', () => {
  const trip = new Trip(10, 40).lie(5).to(10, 45, 12).lie(30).to(10, 50, 12).lie(5);

  it('reads the whole track once, and then only what is new', async () => {
    const book = new Book(store());
    const { track, asked } = device(trip.points);
    await catchUp(book, track, near, ships());
    expect(names(book, 0)).toEqual(['Bravo to Charlie', 'Alpha to Bravo']);
    await catchUp(book, track, near, ships());
    expect(asked).toEqual([[0, undefined], [book.voyages(0)[1].arrived, undefined]]);
    expect(names(book, 0)).toEqual(['Bravo to Charlie', 'Alpha to Bravo']);
  });

  it('knows for which port the ship is bound', async () => {
    const waiting = new Trip(10, 40).lie(5).to(10, 45, 12).lie(30);
    const to = { name: 'Charlie', country: 'C', lon: 10, lat: 50 };
    const book = new Book(store());
    await catchUp(book, device(waiting.points).track, near, ships({ route: { to, since: T0 } }));
    expect(book.voyages(0)).toMatchObject([{ from: 'Alpha', to: null, arrived: null }]);
  });

  it('finishes the book of a ship that the owner has left, once', async () => {
    const left = trip.now;
    const next = new Trip(10, 50, left + 400 * HOUR).lie(3).to(10, 45, 12);
    const joined = left + 300 * HOUR;
    const book = new Book(store());
    const { track, asked } = device([...trip.points, ...next.points], joined);
    const both = ships({ joined, former: [{ from: 0, until: left }] });
    await catchUp(book, track, near, both);
    expect(names(book, 0)).toEqual(['Bravo to Charlie', 'Alpha to Bravo']);
    expect(book.voyages(joined)).toMatchObject([{ from: 'Charlie', arrived: null }]);
    expect(asked).toEqual([[0, left], [joined, undefined]]);
    await catchUp(book, track, near, both);
    expect(asked.slice(2)).toEqual([[joined, undefined]]);
  });

  it('ends the last voyage where the owner has left the ship', async () => {
    const book = new Book(store());
    const under = new Trip(10, 40).lie(5).to(10, 45, 12).lie(1);
    await catchUp(book, device(under.points).track, near, ships());
    expect(book.voyages(0)).toMatchObject([{ from: 'Alpha', arrived: null }]);
    // Between two ships there is no present one.
    await catchUp(book, device(under.points, under.now + 1).track, near, ships({ former: [{ from: 0, until: under.now }] }));
    expect(book.voyages(0)).toMatchObject([{ from: 'Alpha', to: 'Bravo', arrived: under.now }]);
  });

  it('keeps what the book has when the device has no track', async () => {
    const book = new Book(store());
    await catchUp(book, device(trip.points).track, near, ships());
    await catchUp(book, device([]).track, near, ships());
    expect(names(book, 0)).toEqual(['Bravo to Charlie', 'Alpha to Bravo']);
  });
});
