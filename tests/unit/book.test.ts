import { describe, expect, it } from 'vitest';
import { Book, type Shown } from '../../src/log/book';
import type { Point } from '../../src/ship/track';
import { HOUR, portsAt, T0, Trip } from './trip';

const near = portsAt({ Westport: [-30, 20], Eastport: [-24, 20], Midport: [-27, 20] });

function memory(text: string | null = null): Pick<Storage, 'getItem' | 'setItem'> {
  let kept = text;
  return { getItem: () => kept, setItem: (_, value) => void (kept = value) };
}

/** The app reads what the book is missing, and the book works it out. */
function update(book: Book, trip: Trip, ship = 0, route: Parameters<Book['write']>[3] = null): Shown[] {
  book.write(ship, since(trip, book.missing(ship)!), near, route);
  return book.voyages(ship);
}
const since = ({ points }: Trip, time: number): Point[] => points.filter((p) => p.time >= time);
const ways = (list: Shown[]): (string | null)[][] => list.map(({ from, to }) => [from, to]);

const west = (): Trip => new Trip(-30, 20).lie(12);
const there = (trip: Trip): Trip => trip.to(-24, 20, 12).lie(12);
const back = (trip: Trip): Trip => trip.to(-30, 20, 12).lie(12);

describe('the logbook', () => {
  it('has the newest voyage first', () => {
    expect(ways(update(new Book(memory()), back(there(west())).to(-27, 20, 12)))).toEqual([['Westport', null], ['Eastport', 'Westport'], ['Westport', 'Eastport']]);
  });

  it('is still there the next time', () => {
    const store = memory();
    const list = update(new Book(store), back(there(west())));
    expect(list).toHaveLength(2);
    expect(new Book(store).voyages(0)).toEqual(list);
  });

  it('needs only the newest part of the track to go on', () => {
    const book = new Book(memory());
    const trip = there(west());
    expect(book.missing(0)).toBe(0);
    expect(book.missing(T0)).toBe(T0);
    const [first] = update(book, trip);
    // The last voyage is always worked out anew.
    expect(book.missing(0)).toBe(0);
    const [second] = update(book, back(trip));
    expect(book.missing(0)).toBe(first.arrived);
    const all = update(book, there(trip));
    expect(all).toHaveLength(3);
    expect(all[2]).toEqual(first);
    expect(all[1]).toEqual(second);
    expect(all).toEqual(update(new Book(memory()), trip));
  });

  it('forgets a voyage that was only a shift of berth', () => {
    const book = new Book(memory());
    const trip = there(west()).sail(0, 6, 1);
    const list = update(book, trip);
    expect(ways(list)).toEqual([['Eastport', null], ['Westport', 'Eastport']]);
    book.change(0, list[0].id, { departed: list[0].departed - HOUR });
    expect(ways(update(book, trip.lie(5)))).toEqual([['Westport', 'Eastport']]);
  });

  it('knows for which ports the ship was bound', () => {
    const goal = { name: 'Eastport', country: 'Somewhere', lon: -24, lat: 20 };
    const trip = west().to(-27, 20, 12).lie(20);
    const book = new Book(memory());
    expect(ways(update(book, trip, 0, { to: goal, since: T0 }))).toEqual([['Westport', null]]);
    trip.to(-24, 20, 12).lie(5);
    book.wasBound(0, { to: goal, since: T0 }, trip.now);
    expect(ways(update(book, trip))).toEqual([['Westport', 'Eastport']]);
    // A place on the sea has no country, and is no port.
    expect(ways(update(new Book(memory()), trip, 0, { to: { ...goal, country: '' }, since: T0 }))).toHaveLength(2);
  });

  it('is empty when nothing can be read, and lasts until the page closes when nothing can be kept', () => {
    expect(new Book(memory('{')).voyages(0)).toEqual([]);
    const full = { getItem: () => null, setItem: () => { throw new Error('full'); } };
    expect(update(new Book(full), there(west()))).toHaveLength(1);
  });
});

describe('what the owner changes', () => {
  it('stays when the track grows', () => {
    const book = new Book(memory());
    const trip = west().to(-27, 20, 12);
    const [open] = update(book, trip);
    book.change(0, open.id, { from: 'Terminal 5', departed: open.departed - 2 * HOUR });
    expect(book.voyages(0)[0]).toMatchObject({ from: 'Terminal 5', to: null, departed: open.departed - 2 * HOUR });
    const [done] = update(book, trip.to(-24, 20, 12).lie(12));
    expect(done).toMatchObject({ from: 'Terminal 5', to: 'Eastport', departed: open.departed - 2 * HOUR });
    book.change(0, done.id, { to: 'East Bay', arrived: done.arrived! + HOUR });
    const [, old] = update(book, back(trip));
    expect(old).toMatchObject({ from: 'Terminal 5', to: 'East Bay', departed: open.departed - 2 * HOUR, arrived: done.arrived! + HOUR });
  });

  it('counts for the time under way and the average', () => {
    const book = new Book(memory());
    const [before] = update(book, there(west()));
    book.change(0, before.id, { departed: before.departed - 3 * HOUR, arrived: before.arrived! + HOUR });
    const [after] = book.voyages(0);
    expect(after.hours).toBeCloseTo(before.hours + 4, 5);
    expect(after.miles).toBe(before.miles);
    expect(after.averageKn).toBeCloseTo(before.miles / (before.hours + 4), 5);
  });

  it('gives one name to a port, for the voyage that ends there and the one that begins there', () => {
    const book = new Book(memory());
    const trip = there(west());
    const [first] = update(book, trip);
    book.change(0, first.id, { to: 'East Bay' });
    expect(ways(update(book, back(trip)))).toEqual([['East Bay', 'Westport'], ['Westport', 'East Bay']]);
    book.change(0, book.voyages(0)[0].id, { from: 'Bay of the East' });
    expect(ways(book.voyages(0))).toEqual([['Bay of the East', 'Westport'], ['Westport', 'Bay of the East']]);
  });

  it('can take a name away', () => {
    const book = new Book(memory());
    const [voyage] = update(book, there(west()));
    book.change(0, voyage.id, { from: '' });
    expect(ways(book.voyages(0))).toEqual([[null, 'Eastport']]);
  });
});

describe('a port that was only a stop', () => {
  const joined = (): { book: Book; trip: Trip; parts: Shown[] } => {
    const book = new Book(memory());
    const trip = west().to(-27, 20, 12).lie(10).to(-24, 20, 12).lie(12);
    const parts = update(book, trip);
    expect(ways(parts)).toEqual([['Midport', 'Eastport'], ['Westport', 'Midport']]);
    book.join(0, parts[1].id);
    return { book, trip, parts };
  };

  it('makes one voyage of two', () => {
    const { book, trip, parts } = joined();
    const [voyage, ...more] = book.voyages(0);
    expect(more).toEqual([]);
    expect(voyage).toMatchObject({ from: 'Westport', to: 'Eastport', departed: parts[1].departed, arrived: parts[0].arrived, id: parts[1].id, stop: 'Midport' });
    expect(voyage.miles).toBeCloseTo(parts[0].miles + parts[1].miles, 5);
    expect(voyage.hours).toBeCloseTo(parts[0].hours + parts[1].hours, 5);
    expect(voyage.averageKn).toBeCloseTo(12, 0);
    expect(voyage.span).toEqual([parts[1].span[0], parts[0].span[1]]);
    expect(ways(update(book, back(trip)))).toEqual([['Eastport', 'Westport'], ['Westport', 'Eastport']]);
  });

  it('can be told before the ship has sailed on', () => {
    const book = new Book(memory());
    const trip = west().to(-27, 20, 12).lie(10);
    const [voyage] = update(book, trip);
    book.join(0, voyage.id);
    expect(book.voyages(0)).toMatchObject([{ from: 'Westport', to: null, arrived: null, stop: 'Midport' }]);
    expect(ways(update(book, trip.to(-24, 20, 12).lie(12)))).toEqual([['Westport', 'Eastport']]);
  });

  it('lets the owner change both ends, and take it back', () => {
    const { book, parts } = joined();
    const { id } = parts[1];
    book.change(0, id, { from: 'A', to: 'B', arrived: parts[0].arrived! - HOUR });
    expect(book.voyages(0)).toMatchObject([{ from: 'A', to: 'B', arrived: parts[0].arrived! - HOUR }]);
    book.split(0, id);
    expect(ways(book.voyages(0))).toEqual([['Midport', 'B'], ['A', 'Midport']]);
    expect(book.voyages(0)[1].stop).toBeUndefined();
  });

  it('can be one of several', () => {
    const { book, trip } = joined();
    update(book, back(trip));
    book.join(0, book.voyages(0)[1].id);
    expect(book.voyages(0)).toMatchObject([{ from: 'Westport', to: 'Westport', stop: 'Eastport' }]);
    book.split(0, book.voyages(0)[0].id);
    expect(ways(book.voyages(0))).toEqual([['Eastport', 'Westport'], ['Westport', 'Eastport']]);
  });
});

describe('a voyage that was none', () => {
  it('can be taken out and brought back', () => {
    const book = new Book(memory());
    const trip = back(there(west()));
    const list = update(book, trip);
    book.remove(0, list[0].id);
    expect(book.voyages(0)).toEqual([list[1]]);
    expect(book.removed(0)).toBe(1);
    expect(update(book, trip.lie(3))).toHaveLength(1);
    expect(book.totals(0)).toMatchObject({ voyages: 1, miles: list[1].miles });
    book.restore(0);
    expect(ways(book.voyages(0))).toEqual(ways(list));
    expect(book.removed(0)).toBe(0);
  });
});

describe('the totals of a ship', () => {
  it('add up everything', () => {
    const book = new Book(memory());
    expect(book.totals(0)).toEqual({ voyages: 0, miles: 0, hours: 0, equator: 0, dateLine: 0 });
    const trip = new Trip(-178, 5).sail(270, 12, 24).sail(180, 12, 40);
    const [voyage] = update(book, trip);
    expect(book.totals(0)).toEqual({ voyages: 1, miles: voyage.miles, hours: voyage.hours, equator: 1, dateLine: 1 });
  });
});

describe('a ship that the owner has left', () => {
  it('has a closed logbook that can still be read', () => {
    const book = new Book(memory());
    const trip = there(west()).to(-27, 20, 12);
    const end = trip.now;
    book.close(0, trip.points, near);
    expect(book.missing(0)).toBeNull();
    expect(book.voyages(0)).toMatchObject([{ from: 'Eastport', to: 'Midport', arrived: end }, { from: 'Westport', to: 'Eastport' }]);
    const next = new Trip(-24, 20, end + 60 * 24 * HOUR).lie(12).to(-30, 20, 12).lie(12);
    const joinedAt = end + 50 * 24 * HOUR;
    expect(book.missing(joinedAt)).toBe(joinedAt);
    book.write(joinedAt, next.points, near, null);
    expect(ways(book.voyages(joinedAt))).toEqual([['Eastport', 'Westport']]);
    expect(book.voyages(0)).toHaveLength(2);
    // Names can still be put right.
    book.change(0, book.voyages(0)[0].id, { to: 'Home' });
    expect(book.voyages(0)[0].to).toBe('Home');
  });

  it('can be left at sea, or without a single position', () => {
    const book = new Book(memory());
    book.close(0, west().sail(90, 12, 20).points, near);
    expect(book.voyages(0)).toMatchObject([{ from: 'Westport', to: null }]);
    expect(book.voyages(0)[0].arrived).not.toBeNull();
    book.close(T0, [], near);
    expect(book.voyages(T0)).toEqual([]);
    expect(book.missing(T0)).toBeNull();
  });
});
