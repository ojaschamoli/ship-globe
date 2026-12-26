import type { SavedRoute } from '../route/passage';
import type { Place } from '../ship/rhumb';
import type { Point } from '../ship/track';
import { voyagesIn, type Bound, type Voyage } from './voyages';

/** What the owner says about a voyage. An empty name takes the name away. */
export interface Change {
  from?: string;
  to?: string;
  departed?: number;
  arrived?: number;
}

/** A voyage as the owner sees it. */
export interface Shown extends Voyage {
  /** Tells it from the ship's other voyages. */
  id: number;
  /** The last port that the owner has called a stop on the way, if there is one. */
  stop?: string | null;
}

export interface Totals {
  voyages: number;
  miles: number;
  /** Under way. */
  hours: number;
  /** So often the ship has crossed them. */
  equator: number;
  dateLine: number;
}

/** A voyage as the track tells it, and what the owner says about it. */
interface Entry {
  voyage: Voyage;
  change?: Change;
  /** It goes on with the next one: the port between them was only a stop. */
  joined?: true;
  removed?: true;
}

interface Log {
  entries: Entry[];
  /** The ports for which the ship was bound lately. */
  bound: Bound[];
  /** The owner has left this ship. */
  closed?: true;
}

/** Finds the port at a place. */
export type Port = (place: Place) => string | null;
export type Route = Pick<SavedRoute, 'to' | 'since'>;

const HOUR = 3_600_000;
/** Where the page keeps it. */
export const BOOK = 'ship-globe-log';
/** Worked out anew, the same voyage can begin this much earlier or later. */
const SAME = 2 * HOUR;

const goal = ({ to: { name, lon, lat }, since }: Route, until: number | null): Bound => ({ name, lon, lat, since, until });

/** With what the owner says about it. */
function told({ voyage, change = {} }: Entry): Voyage {
  const { from = voyage.from, to = voyage.to, departed = voyage.departed } = change;
  const arrived = voyage.arrived && (change.arrived ?? voyage.arrived);
  const more = voyage.departed - departed + (arrived ?? 0) - (voyage.arrived ?? 0);
  const hours = Math.max(0, voyage.hours + more / HOUR);
  return { ...voyage, from: from || null, to: (arrived && to) || null, departed, arrived, hours, averageKn: hours ? voyage.miles / hours : 0 };
}

function together(a: Shown, b: Voyage): Shown {
  const [miles, hours] = [a.miles + b.miles, a.hours + b.hours];
  return { ...a, to: b.to, arrived: b.arrived, span: [a.span[0], b.span[1]], miles, hours, averageKn: hours ? miles / hours : 0, unseen: a.unseen + b.unseen, crossings: [...a.crossings, ...b.crossings], stop: a.to };
}

/**
 * The voyages of every ship on which the owner has worked. A ship goes by the time at which the owner joined it.
 * Of the newest voyage nobody knows yet how it ends, so it is always worked out anew. The others stay as they are.
 */
export class Book {
  private readonly logs: Record<string, Log>;

  constructor(private readonly store: Pick<Storage, 'getItem' | 'setItem'>) {
    try {
      this.logs = (JSON.parse(store.getItem(BOOK) ?? '{}') ?? {}) as Record<string, Log>;
    } catch {
      this.logs = {};
    }
  }

  /** The book needs the ship's track from then on. Null when there will be nothing new. */
  missing(ship: number): number | null {
    const { entries, closed } = this.log(ship);
    return closed ? null : (entries.at(-2)?.voyage.arrived ?? ship);
  }

  /**
   * Works out what is new.
   * @param track from the time on that was missing
   * @param near the port within 10 km of a place
   * @param route the one that the ship is on now
   */
  write(ship: number, track: Point[], near: Port, route: Route | null): void {
    if (!track.length) return;
    const log = this.log(ship);
    const kept = log.entries.slice(0, -1);
    const newest = log.entries.at(-1);
    const from = this.missing(ship) ?? 0;
    log.bound = log.bound.filter(({ until }) => until! >= from);
    const bound = route?.to.country ? [...log.bound, goal(route, null)] : log.bound;
    const isNewest = ({ departed }: Voyage): boolean => !!newest && Math.abs(newest.voyage.departed - departed) < SAME;
    log.entries = [...kept, ...voyagesIn(track, near, bound, kept.at(-1)?.voyage.to).map((voyage) => ({ ...(isNewest(voyage) ? newest : {}), voyage }))];
    this.save();
  }

  /** The owner has left this ship. Its last voyage ends with its last position. */
  close(ship: number, track: Point[], near: Port): void {
    this.write(ship, track, near, null);
    const log = this.log(ship);
    const [voyage, end] = [log.entries.at(-1)?.voyage, track.at(-1)];
    if (voyage && end && voyage.arrived === null) Object.assign(voyage, { arrived: end.time, to: near(end) });
    log.closed = true;
    this.save();
  }

  /** The ship was bound for a port until then: it has reached it, or the owner has chosen another one. */
  wasBound(ship: number, route: Route, until: number): void {
    if (!route.to.country) return;
    this.log(ship).bound.push(goal(route, until));
    this.save();
  }

  /** Newest first. */
  voyages(ship: number): Shown[] {
    const list: (Shown & Pick<Entry, 'removed'>)[] = [];
    let before: Entry | undefined;
    for (const entry of this.log(ship).entries) {
      const voyage = told(entry);
      if (entry.change?.from === undefined && this.meet(before, entry)) voyage.from = told(before!).to;
      const last = list.at(-1);
      if (before?.joined && last) list[list.length - 1] = together(last, voyage);
      else list.push({ ...voyage, id: entry.voyage.departed, removed: entry.removed });
      before = entry;
    }
    // The ship has not sailed on yet, but it will.
    const last = list.at(-1);
    if (before?.joined && last) list[list.length - 1] = { ...last, to: null, arrived: null, stop: last.to };
    return list
      .filter(({ removed }) => !removed)
      .map(({ removed: _, ...voyage }) => voyage)
      .reverse();
  }

  totals(ship: number): Totals {
    const totals: Totals = { voyages: 0, miles: 0, hours: 0, equator: 0, dateLine: 0 };
    for (const { miles, hours, crossings } of this.voyages(ship)) {
      totals.voyages++;
      totals.miles += miles;
      totals.hours += hours;
      for (const { what } of crossings) totals[what === 'equator' ? 'equator' : 'dateLine']++;
    }
    return totals;
  }

  change(ship: number, id: number, { from, to, departed, arrived }: Change): void {
    const { entries } = this.log(ship);
    const [first, last] = this.parts(ship, id);
    const say = (entry: Entry, change: Change): void => {
      entry.change = { ...entry.change, ...(Object.fromEntries(Object.entries(change).filter(([, value]) => value !== undefined)) as Change) };
    };
    const before = entries[first - 1];
    // The port between two voyages has one name.
    if (this.meet(before, entries[first]) && entries[first].change?.from === undefined) say(before!, { to: from });
    else say(entries[first], { from });
    say(entries[first], { departed });
    say(entries[last], { to, arrived });
    this.save();
  }

  /** The port where this voyage ends was only a stop: it goes on with the next one. */
  join(ship: number, id: number): void {
    const [, last] = this.parts(ship, id);
    this.log(ship).entries[last].joined = true;
    this.save();
  }

  /** The last stop on this voyage was a port of call after all. */
  split(ship: number, id: number): void {
    const { entries } = this.log(ship);
    const [first, last] = this.parts(ship, id);
    delete entries[entries[last].joined ? last : Math.max(first, last - 1)].joined;
    this.save();
  }

  /** This was no voyage. */
  remove(ship: number, id: number): void {
    this.log(ship).entries[this.parts(ship, id)[0]].removed = true;
    this.save();
  }

  /** How many the owner has removed. */
  removed(ship: number): number {
    return this.log(ship).entries.filter(({ removed }) => removed).length;
  }

  /** Brings back everything that was removed. */
  restore(ship: number): void {
    for (const entry of this.log(ship).entries) delete entry.removed;
    this.save();
  }

  private log(ship: number): Log {
    return (this.logs[ship] ??= { entries: [], bound: [] });
  }

  /** One voyage ends in the port where the next one begins. */
  private meet(before: Entry | undefined, { voyage }: Entry): boolean {
    return voyage.from !== null && before?.voyage.to === voyage.from;
  }

  /** The first and the last entry of a voyage: several when the owner has joined them. */
  private parts(ship: number, id: number): [first: number, last: number] {
    const { entries } = this.log(ship);
    const first = entries.findIndex(({ voyage }) => voyage.departed === id);
    let last = first;
    while (entries[last]?.joined && last < entries.length - 1) last++;
    return [first, last];
  }

  private save(): void {
    try {
      this.store.setItem(BOOK, JSON.stringify(this.logs));
    } catch {
      // Without storage the book lasts until the page closes.
    }
  }
}
