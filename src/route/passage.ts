import type { Place } from '../ship/rhumb';
import type { LonLat } from './arc.ts';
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

/** Where the ship is bound for and the likely way there. When the owner wants something else, it finds another way. */
export class Passage {
  /** The way under the finger. */
  private draft: LonLat[] | null = null;
  /** The moved points before every step. */
  private steps: LonLat[][] = [];
  /** Counts the questions, and everything else that makes an open one worthless. */
  private newest = 0;

  /**
   * @param ship where it is now, if anybody knows
   * @param kept what was kept the last time. It changes when `keep` is called
   */
  constructor(
    private readonly finder: Finder,
    private readonly ship: () => Place | null,
    private readonly kept: Kept,
    private readonly keep: (change: Partial<Kept>) => void,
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
  sailTo(to: Goal): Promise<Answer> {
    return this.find(to, [], this.kept.avoid, () => {
      this.steps = [];
      return { speedKn: null };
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
    this.keep({ route: null });
  }

  /** The way under the finger is no longer wanted. */
  forget(): void {
    this.newest++;
    this.draft = null;
  }

  /** @param found gets to know that there is a way, and may change what is kept */
  private async find(to: Goal, via: LonLat[], avoid: Kept['avoid'], found: () => Partial<SavedRoute> | void = () => {}): Promise<Answer> {
    const from = this.ship();
    if (!from) return 'lost';
    const mine = ++this.newest;
    const answer = await this.finder.find({ from, to, via, avoid }).catch((error: unknown) => {
      console.info('No route', error);
      return 'failed' as const;
    });
    if (mine !== this.newest || answer === undefined) return 'dropped';
    this.draft = null;
    if (answer === 'failed') return 'failed';
    if (!answer) return 'none';
    const speedKn = this.kept.route?.speedKn ?? null;
    this.keep({ route: { to, via: answer.via, speedKn, line: answer.line, ...found() }, avoid });
    return 'found';
  }
}
