import { describe, expect, it } from 'vitest';
import { voyagesIn, type Bound, type Voyage } from '../../src/log/voyages';
import { HOUR, portsAt, T0, Trip } from './trip';

const PORTS = { Westport: [-30, 20], Eastport: [-24, 20], Midport: [-27, 20.05], Suez: [32.55, 29.95], 'Port Said': [32.35, 31.35], Cristobal: [-79.92, 9.35] } as Record<string, [number, number]>;
const near = portsAt(PORTS);
const voyages = (trip: Trip, bound: Bound[] = [], here?: string): Voyage[] => voyagesIn(trip.points, near, bound, here);
/** Minutes between two times. */
const apart = (a: number | null, b: number): number => Math.abs((a ?? NaN) - b) / 60_000;

/** Half a day in Westport. */
const westport = (): Trip => new Trip(-30, 20).lie(12);
const EAST = 90;

describe('a voyage', () => {
  it('goes from one port to the next', () => {
    const trip = westport();
    const left = trip.now;
    trip.to(-24, 20, 12);
    const there = trip.now;
    const [voyage, ...more] = voyages(trip.lie(12));
    expect(more).toEqual([]);
    expect(voyage).toMatchObject({ from: 'Westport', to: 'Eastport', crossings: [] });
    expect(apart(voyage.departed, left)).toBeLessThanOrEqual(5);
    expect(apart(voyage.arrived, there)).toBeLessThanOrEqual(10);
    expect(voyage.miles).toBeCloseTo(6 * 60 * Math.cos((20 * Math.PI) / 180), 0);
    expect(voyage.hours).toBeCloseTo(voyage.miles / 12, 0);
    expect(voyage.averageKn).toBeCloseTo(12, 0);
  });

  it('is there as soon as the ship has sailed for half an hour', () => {
    expect(voyages(westport().sail(EAST, 6, 25 / 60))).toEqual([]);
    const trip = westport();
    const left = trip.now;
    const [voyage] = voyages(trip.sail(EAST, 6, 30 / 60));
    expect(voyage).toMatchObject({ from: 'Westport', to: null, arrived: null });
    expect(apart(voyage.departed, left)).toBeLessThanOrEqual(5);
    expect(voyage.miles).toBeCloseTo(3, 1);
  });

  it('does not begin when the ship only drifts, or moves for a moment', () => {
    expect(voyages(westport().sail(EAST, 2.5, 10))).toEqual([]);
    const trip = westport();
    for (let i = 0; i < 8; i++) trip.sail(EAST, 5, 20 / 60).sail(EAST, 1.5, 10 / 60);
    expect(voyages(trip)).toEqual([]);
  });

  it('ends when the ship has lain still for two hours in a port, and ended when it stopped', () => {
    const trip = westport().to(-24, 20, 12);
    const there = trip.now;
    expect(voyages(trip.lie(1.75))[0].arrived).toBeNull();
    const [voyage] = voyages(trip.lie(0.5));
    expect(voyage.to).toBe('Eastport');
    expect(apart(voyage.arrived, there)).toBeLessThanOrEqual(10);
  });

  it('goes on after a night at anchor far from any port, which is not time under way', () => {
    const [voyage, ...more] = voyages(westport().sail(EAST, 12, 10).lie(60, 0.4).to(-24, 20, 12).lie(5));
    expect(more).toEqual([]);
    expect(voyage).toMatchObject({ from: 'Westport', to: 'Eastport' });
    expect(voyage.averageKn).toBeCloseTo(12, 0);
    expect(voyage.miles).toBeCloseTo(6 * 60 * Math.cos((20 * Math.PI) / 180), -0.5);
    expect((voyage.arrived! - voyage.departed) / HOUR - voyage.hours).toBeCloseTo(60, -0.5);
  });

  it('follows on the last one', () => {
    const list = voyages(westport().to(-24, 20, 12).lie(30).to(-30, 20, 10).lie(30).to(-24, 20, 14).sail(EAST, 14, 5));
    expect(list.map(({ from, to }) => [from, to])).toEqual([['Westport', 'Eastport'], ['Eastport', 'Westport'], ['Westport', null]]);
    expect(list[1].departed).toBeGreaterThan(list[0].arrived! + 29 * HOUR);
  });

  it('has no port to come from when the log begins at sea', () => {
    const trip = new Trip(-29, 25).sail(180, 12, 20);
    expect(voyages(trip)).toMatchObject([{ from: null, to: null, departed: T0 + 5 * 60_000 }]);
    expect(voyages(new Trip(-30, 20).sail(EAST, 12, 20))).toMatchObject([{ from: 'Westport', to: null }]);
  });

  it('may end where it began', () => {
    expect(voyages(westport().sail(EAST, 12, 5).to(-30, 20, 12).lie(5))).toMatchObject([{ from: 'Westport', to: 'Westport' }]);
  });
});

describe('what is no voyage', () => {
  it('is a shift of berth', () => {
    expect(voyages(westport().sail(0, 5, 1).lie(20).sail(180, 6, 1).lie(20))).toEqual([]);
  });

  it('is a wait outside the port, neither before the voyage nor after it', () => {
    const trip = westport().sail(EAST, 8, 1).lie(100);
    expect(voyages(trip)).toEqual([]);
    const left = trip.now;
    const [voyage, ...more] = voyages(trip.to(-24.08, 20, 12).lie(48).to(-24, 20, 5).lie(48));
    expect(more).toEqual([]);
    expect(voyage).toMatchObject({ from: 'Westport', to: 'Eastport' });
    expect(apart(voyage.departed, left)).toBeLessThanOrEqual(5);
  });

  it('is nothing at all', () => {
    expect(voyagesIn([], near)).toEqual([]);
    expect(voyages(new Trip(-30, 20).lie(1 / 12))).toEqual([]);
  });
});

describe('a canal', () => {
  /** From the south to the anchorage of Suez, through the canal and on. */
  const south = (): Trip => new Trip(34, 27).lie(3).to(32.55, 29.9, 12).lie(14, 0.2);
  const through = (trip: Trip): Trip => trip.to(32.35, 30.3, 7).lie(5).to(32.35, 31.4, 7);

  it('is no port of call while the ship waits there', () => {
    expect(voyages(south())).toMatchObject([{ to: null, arrived: null }]);
    expect(voyages(through(south()).lie(6))).toMatchObject([{ to: null }]);
  });

  it('is no port of call for a ship that passes it', () => {
    const list = voyages(through(south()).lie(6).to(30, 33, 12).sail(270, 12, 5));
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ to: null, arrived: null });
  });

  it('is none either when the log begins in it', () => {
    const list = voyages(new Trip(32.55, 29.9).lie(14, 0.2).to(32.35, 30.3, 7).to(32.35, 31.4, 7).lie(6).to(30, 33, 12));
    expect(list).toMatchObject([{ from: 'Suez', to: null }]);
  });

  it('is one for a ship that goes back to where it came from', () => {
    const list = voyages(south().to(34, 27, 12).sail(180, 12, 10));
    expect(list.map(({ from, to }) => [from, to])).toEqual([[null, 'Suez'], ['Suez', null]]);
  });
});

describe('a gap in the track', () => {
  it('neither ends nor begins a voyage', () => {
    const list = voyages(westport().sail(EAST, 12, 5).unseen(9, EAST, 12).sail(EAST, 12, 5));
    expect(list).toHaveLength(1);
    expect(list[0].miles).toBeCloseTo(19 * 12, -0.5);
    expect(list[0].averageKn).toBeCloseTo(12, 0);
  });

  it('does not move the departure: the speed tells when the ship must have left', () => {
    const trip = westport().unseen(4);
    const left = trip.now;
    trip.unseen(6, EAST, 12).sail(EAST, 12, 5);
    const [voyage] = voyages(trip);
    expect(voyage.from).toBe('Westport');
    expect(apart(voyage.departed, left)).toBeLessThanOrEqual(10);
    expect(voyage.averageKn).toBeCloseTo(12, 0);
  });

  it('does not move the arrival either', () => {
    const trip = westport().to(-25, 20, 12).unseen(60 * Math.cos((20 * Math.PI) / 180) / 12, EAST, 12);
    const there = trip.now;
    const [voyage] = voyages(trip.unseen(10).lie(5));
    expect(voyage.to).toBe('Eastport');
    expect(apart(voyage.arrived, there)).toBeLessThanOrEqual(10);
    expect(voyage.averageKn).toBeCloseTo(12, 0);
  });

  it('can hide a whole voyage', () => {
    const list = voyages(westport().unseen(24 * 12, EAST, 338.3 / (24 * 12)).lie(12).to(-30, 20, 12));
    expect(list.map(({ from, to }) => [from, to])).toEqual([['Westport', 'Eastport'], ['Eastport', null]]);
  });

  it('is told, because its miles are a guess', () => {
    expect(voyages(westport().to(-24, 20, 12).lie(5))[0].unseen).toBe(0);
    expect(voyages(westport().sail(EAST, 12, 5).unseen(9, EAST, 12).sail(EAST, 12, 5))[0].unseen).toBeCloseTo(9, 0);
  });
});

describe('the port that the owner has chosen', () => {
  const eastport = (since: number, more: Partial<Bound> = {}): Bound => ({ name: 'Eastport', lon: -24, lat: 20, since, until: null, ...more });
  /** Lies for some hours off Midport, on the way to Eastport. */
  const trip = (hours: number): Trip => westport().to(-27, 20.02, 12).lie(hours);

  it('makes any other stop one on the way', () => {
    expect(voyages(trip(30))).toMatchObject([{ to: 'Midport' }]);
    expect(voyages(trip(30), [eastport(T0)])).toMatchObject([{ from: 'Westport', to: null, arrived: null }]);
    const there = trip(30).to(-24, 20, 12).lie(5);
    expect(voyages(there, [eastport(T0, { until: there.now })])).toMatchObject([{ from: 'Westport', to: 'Eastport' }]);
  });

  it('does so only from then on, and only until it is given up', () => {
    const long = trip(30).to(-24, 20, 12).lie(5);
    const pairs = (bound: Bound[]): unknown => voyages(long, bound).map(({ from, to }) => [from, to]);
    const both = [['Westport', 'Midport'], ['Midport', 'Eastport']];
    const inPort = T0 + 40 * HOUR;
    expect(near(long.points.find(({ time }) => time >= inPort)!)).toBe('Midport');
    // Chosen in Midport, for the next voyage.
    expect(pairs([eastport(inPort)])).toEqual(both);
    // Never reached: the ship had other orders.
    expect(pairs([{ ...eastport(T0, { until: long.now }), name: 'Nowhere', lon: 10, lat: 50 }])).toEqual(both);
  });

  it('gives its name to a berth or an anchorage up to 20 miles away', () => {
    const off = westport().to(-24.3, 20.1, 12).lie(5);
    expect(voyages(off)).toMatchObject([{ to: null }]);
    expect(voyages(off, [eastport(T0)])).toMatchObject([{ to: 'Eastport' }]);
    // The next one was chosen a little early.
    const early = [eastport(T0, { until: T0 + 30 * HOUR }), { ...eastport(T0 + 30 * HOUR), name: 'Westport', lon: -30 }];
    expect(voyages(off, early)).toMatchObject([{ from: 'Westport', to: 'Eastport' }]);
  });

  it('is one port, with its anchorage and all its berths', () => {
    const city = { ...eastport(T0), lon: -23.9, lat: 20 };
    const roads = westport().to(-24.15, 20, 12).lie(60);
    const noticed = [{ ...city, until: roads.now }];
    expect(voyages(roads, [city])).toMatchObject([{ to: 'Eastport' }]);
    // 25 miles further in is a berth with a name of its own.
    const berth = roads.to(-23.7, 20, 9).lie(30);
    const ports = portsAt({ ...PORTS, Eastport: [0, 0], 'Pier 9': [-23.7, 20] });
    const [first, ...more] = voyagesIn(berth.points, ports, noticed);
    expect(more).toEqual([]);
    const later = berth.points.filter(({ time }) => time >= first.arrived!);
    expect(voyagesIn(later, ports, noticed, 'Eastport')).toEqual([]);
    expect(voyagesIn(later, ports, [], 'Eastport')).toHaveLength(1);
  });

  it('can be close by', () => {
    const next = { ...eastport(T0), name: 'Next door', lon: -29.9, lat: 20.05 };
    const list = westport().to(-29.9, 20.05, 6).lie(5);
    expect(voyages(list)).toEqual([]);
    expect(voyages(list, [next])).toMatchObject([{ from: 'Westport', to: 'Next door' }]);
  });
});

describe('the miles', () => {
  it('are right across 180°, where no line runs back around the planet', () => {
    const [voyage] = voyages(new Trip(178, 10).sail(EAST, 12, 40));
    expect(voyage.miles).toBeCloseTo(12 * (40 - 1 / 12), 0);
  });

  it('do not grow at anchor', () => {
    const trip = westport().sail(EAST, 12, 10);
    const before = voyages(trip)[0].miles;
    expect(voyages(trip.lie(24 * 6, 0.4))[0].miles - before).toBeLessThan(1);
  });

  it('do not know a position that cannot be true', () => {
    const trip = westport().sail(EAST, 12, 10);
    const right = voyages(trip)[0].miles;
    trip.points.splice(-20, 0, { ...trip.points.at(-20)!, time: trip.points.at(-20)!.time - 60_000, lon: 30 });
    expect(voyages(trip)[0].miles).toBeCloseTo(right, 0);
  });
});

describe('the lines that sailors celebrate', () => {
  it('are dated between two positions', () => {
    const trip = new Trip(-29, 1).sail(180, 12, 10);
    const [{ crossings }] = voyages(trip);
    // 60 miles to the equator.
    expect(crossings).toHaveLength(1);
    expect(crossings[0].what).toBe('equator');
    expect(apart(crossings[0].ms, T0 + 5 * HOUR)).toBeLessThan(1);
    const [far] = voyages(new Trip(-179, 10).unseen(0).sail(270, 12, 1).unseen(10, 270, 12).sail(270, 12, 1));
    expect(far.crossings).toHaveLength(1);
    expect(far.crossings[0].what).toBe('date line');
    expect(apart(far.crossings[0].ms, T0 + ((60 * Math.cos(Math.PI / 18)) / 12) * HOUR)).toBeLessThan(3);
  });

  it('are crossed once, also by a ship that drifts on them', () => {
    const trip = new Trip(-29, 0.5).sail(180, 12, 3).lie(10);
    for (let i = 0; i < 6; i++) trip.sail(0, 1.5, 6).sail(180, 1.5, 6);
    expect(voyages(trip.sail(180, 12, 10))[0].crossings).toHaveLength(1);
  });

  it('are crossed again by a ship that comes back', () => {
    const [{ crossings }] = voyages(new Trip(-29, 1).sail(180, 12, 15).sail(0, 12, 15));
    expect(crossings.map(({ what }) => what)).toEqual(['equator', 'equator']);
  });

  it('do not include Greenwich', () => {
    expect(voyages(new Trip(-1, 45).sail(EAST, 12, 10))[0].crossings).toEqual([]);
  });
});

describe('worked out from the last arrival on', () => {
  it('gives the same as from the beginning', () => {
    const trip = westport().to(-24, 20, 12).lie(30).sail(0, 5, 1).lie(9).to(-30, 20, 10).lie(30).to(-24, 20, 14).lie(3);
    const all = voyages(trip);
    expect(all).toHaveLength(3);
    const later = trip.points.filter(({ time }) => time >= all[0].arrived!);
    expect(voyagesIn(later, near, [], 'Eastport')).toEqual(all.slice(1));
    // The name that the port had then stays.
    expect(voyagesIn(later, near, [], 'East Bay')[0].from).toBe('East Bay');
  });
});

describe('the positions of a voyage', () => {
  it('are those from the last one in port to the first one in the next', () => {
    const trip = westport().to(-24, 20, 12).lie(12);
    const [{ span, departed, arrived }] = voyages(trip);
    expect(span).toEqual([departed, arrived]);
    const seen = westport().unseen(48).unseen(24, EAST, 12).sail(EAST, 12, 5);
    const [voyage] = voyages(seen);
    // It lay in port without GPS, and left without it.
    expect(voyage.span[0]).toBeLessThan(voyage.departed - 40 * HOUR);
    expect(voyage.span[1]).toBe(seen.now);
  });
});
