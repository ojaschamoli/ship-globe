import { between, type Place } from '../ship/rhumb';
import type { Point } from '../ship/track';
import type { LonLat } from './arc.ts';
import { hasArrived } from './arrival';
import type { Ask, Route } from './find';
import { Way } from './way';

/** A port, or a place on the map without a name. */
export interface Goal extends Place {
  name: string;
  country: string;
}

/** What is kept of a route. */
export interface SavedRoute {
  to: Goal;
  /** The owner chose that port then. */
  since: number;
  /** The places through which the owner has moved it. */
  via: LonLat[];
  /** The speed that the owner has set. Null counts with what the ship sails. */
  speedKn: number | null;
  line: LonLat[];
}

export interface Kept {
  route: SavedRoute | null;
  /** Passages to stay out of, on every route. */
  avoid: { suez: boolean; panama: boolean };
}

/** Dropped: something newer was asked for in the meantime. Lost: nobody knows where the ship is. */
export type Answer = 'found' | 'none' | 'failed' | 'dropped' | 'lost';

interface Finder {
  find(ask: Ask): Promise<Route | null | undefined>;
}

/** A ship this many miles beside its route sails another one. */
const OFF = 5;

/** The place lies behind the ship, or straight beside it. */
function isAbaft({ course, ...ship }: Place & { course?: number | null }, [lon, lat]: LonLat): boolean {
  return course == null || Math.cos(((between(ship, { lon, lat }).course - course) * Math.PI) / 180) <= 0;
}

/** Where the ship is bound for and the likely way there. When the owner wants something else, it finds another way. */
export class Passage {
  /** The way under the finger. */
  private draft: LonLat[] | null = null;
  /** The moved points before every step. */
  private steps: LonLat[][] = [];
  /** Counts the questions, and everything else that makes an open one worthless. */
  private newest = 0;
  /** How many answers the owner waits for. */
  private waiting = 0;
  /** Where the ship was when it was last seen beside its route. */
  private strayed: Place | null = null;

  /**
   * @param ship its newest position, if there is one
   * @param kept what was kept the last time. It changes when `keep` is called
   * @param ended the ship is no longer bound for this port: it is there, or the owner has chosen another one, or none
   */
  constructor(
    private readonly finder: Finder,
    private readonly ship: () => (Place & { course?: number | null }) | null,
    private readonly kept: Kept,
    private readonly keep: (change: Partial<Kept>) => void,
    private readonly ended: (route: SavedRoute) => void = () => {},
  ) {}

  /** What the map shows. */
  get line(): LonLat[] | null {
    return this.draft ?? this.kept.route?.line ?? null;
  }

  /** The moved points that are still ahead of the ship. */
  get via(): LonLat[] {
    const { route } = this.kept;
    const ship = this.ship();
    if (!route?.via.length || !ship) return route?.via ?? [];
    const way = new Way(route.line);
    const { miles } = way.nearest(ship);
    let after = 0;
    return route.via.filter(([lon, lat]) => (after = way.nearest({ lon, lat }, after).miles) > miles);
  }

  get canUndo(): boolean {
    return this.steps.length > 0;
  }

  /** Looks for the way to another port. */
  sailTo(to: Goal, now: number): Promise<Answer> {
    return this.find(to, [], this.kept.avoid, () => {
      this.steps = [];
      return { since: now, speedKn: null };
    });
  }

  /** Stays out of a passage, or no longer does. */
  avoid(change: Partial<Kept['avoid']>): Promise<Answer> {
    const { route } = this.kept;
    const avoid = { ...this.kept.avoid, ...change };
    if (route) return this.find(route.to, this.via, avoid);
    this.keep({ avoid });
    return Promise.resolve('found');
  }

  /** Shows the way through some points without keeping it. */
  async tryOut(via: LonLat[]): Promise<void> {
    const { route, avoid } = this.kept;
    const from = this.ship();
    if (!route || !from) return;
    const mine = ++this.newest;
    const found = await this.finder.find({ from, to: route.to, via, avoid }).catch(() => null);
    if (found && mine === this.newest) this.draft = found.line;
  }

  /** Leads the route through these points. */
  moveTo(via: LonLat[]): Promise<Answer> {
    const { route } = this.kept;
    const before = this.via;
    return !route ? Promise.resolve('dropped') : this.find(route.to, via, this.kept.avoid, () => void this.steps.push(before));
  }

  /** Takes back the last move. */
  undo(): Promise<Answer> {
    const { route } = this.kept;
    const before = this.steps.at(-1);
    return !route || !before ? Promise.resolve('dropped') : this.find(route.to, before, this.kept.avoid, () => void this.steps.pop());
  }

  /** From now on the moves so far cannot be taken back. */
  settle(): void {
    this.steps = [];
    this.forget();
  }

  setSpeed(speedKn: number | null): void {
    const { route } = this.kept;
    if (route) this.keep({ route: { ...route, speedKn } });
  }

  remove(): void {
    this.settle();
    this.change({ route: null });
  }

  /** The way under the finger is no longer wanted. */
  forget(): void {
    this.newest++;
    this.draft = null;
  }

  /**
   * Compares the route with where the ship really is: ends it in the port, and leads it on from the ship when that sails another way.
   * @param track known positions, the newest one last
   * @returns where the route has ended, if it has
   */
  keepUp(track: Point[], now: number): Goal | null {
    const { route } = this.kept;
    const ship = track.at(-1);
    if (!route || !ship || this.waiting) return null;
    if (hasArrived(track, route.to, route.since, now)) {
      this.remove();
      return route.to;
    }
    if (new Way(route.line).nearest(ship).off > OFF && !(this.strayed && between(this.strayed, ship).miles < OFF)) {
      this.strayed = ship;
      void this.goOn(route);
    }
    return null;
  }

  /** Looks for a way from where the ship is now, through the moved points that it has not passed. */
  private async goOn(route: SavedRoute): Promise<void> {
    const ship = this.ship();
    if (!ship) return;
    const { avoid } = this.kept;
    const mine = ++this.newest;
    /** Nothing more, once the owner has asked for something else. */
    const ask = async (via: LonLat[], closed: Ask['avoid'] = avoid) => (mine === this.newest ? this.finder.find({ from: ship, to: route.to, via, avoid: closed }).catch(() => null) : null);
    let via = this.via;
    let found = await ask(via);
    while (found && via.length && isAbaft(ship, via[0])) {
      const past = await ask(via.slice(1));
      const way = new Way(found.line);
      // From far beside such a point, it is nearer to what follows than the point is.
      if (!past || past.miles >= way.miles - way.nearest({ lon: via[0][0], lat: via[0][1] }).miles) break;
      [found, via] = [past, via.slice(1)];
    }
    // A ship that is in the Red Sea can no longer stay out of it.
    if (!found && (avoid.suez || avoid.panama)) found = await ask(via, {});
    if (found && mine === this.newest) this.keep({ route: { ...route, via: found.via, line: found.line } });
  }

  /** @param found gets to know that there is a way, and may change what is kept. For a first route it has to say everything else */
  private async find(to: Goal, via: LonLat[], avoid: Kept['avoid'], found: () => Partial<SavedRoute> | void = () => {}): Promise<Answer> {
    const from = this.ship();
    if (!from) return 'lost';
    const mine = ++this.newest;
    this.waiting++;
    const answer = await this.finder.find({ from, to, via, avoid }).catch((error: unknown) => {
      console.info('No route', error);
      return 'failed' as const;
    });
    this.waiting--;
    if (mine !== this.newest || answer === undefined) return 'dropped';
    this.draft = null;
    if (answer === 'failed') return 'failed';
    if (!answer) return 'none';
    this.change({ route: { ...this.kept.route!, to, via: answer.via, line: answer.line, ...found() }, avoid });
    return 'found';
  }

  /** Keeps another route, or none. */
  private change(change: Partial<Kept>): void {
    const { route } = this.kept;
    this.keep(change);
    if (route && route.since !== this.kept.route?.since) this.ended(route);
  }
}
