import type { PositionSource, Status } from '../native/position';
import { arrivalAt, averageSpeed, speedAhead, STILL, type Speed } from '../route/arrival';
import type { Way } from '../route/way';
import { lastFix, onRoute, seaAhead, shipAt, steady, wayAhead, type Ahead, type ShipNow } from './estimate';
import { TrackLine, type Piece, type Point } from './track';

const NOTHING: Status = { mode: 'aboard', since: 0, ship: null, me: null, open: null, doubt: null, heading: null, saved: null, recording: false, clockOffset: 0, gps: 'searching', satellites: { seen: 0, used: 0, firstFixMs: null } };
/** The line behind the ship goes back this far. */
const SHOWN = 30 * 24 * 3_600_000;

/** Knows where the ship is, was and will be, as far as the device can tell. */
export class ShipWatch {
  status = NOTHING;
  /** What the map draws: the way behind the ship and the line ahead. Miles count from the newest saved position. A new one with every position. */
  line: Piece[] = [];
  /** Resolves when the device has answered for the first time. */
  readonly heard: Promise<void>;
  /** The ship's speed in the 24 hours before its newest position. Null with too little track. */
  average: number | null = null;
  /** How the ship goes on from its newest position. */
  private ahead: Ahead | undefined;
  /** Its route when it lies still, if it leaves now with the speed that the owner has set. */
  private leaving: Ahead | undefined;
  private isSea: ((lon: number, lat: number) => boolean) | null = null;
  private bound: { way: Way; speedKn: number | null } | null = null;
  private points: Point[] = [];
  private saved = new TrackLine([]);
  /** From the newest saved position to the ship. */
  private last = new TrackLine([]);
  private asking = false;

  constructor(private readonly source: Pick<PositionSource, 'watch' | 'track'>) {
    this.heard = new Promise((heard) =>
      source.watch((status) => {
        this.status = status;
        this.measure();
        void this.readTrack();
        heard();
      }),
    );
  }

  /** Tells sea from land. Comes a little later than the first position. */
  set sea(isSea: (lon: number, lat: number) => boolean) {
    this.isSea = isSea;
    this.measure();
  }

  /** The way to the next port, if the owner has chosen one, and the speed if they have set that. */
  set route(route: { way: Way; speedKn: number | null } | null) {
    this.bound = route;
    this.measure();
  }

  /** What the ship makes on its route, and how that is known. */
  get speed(): Speed {
    return speedAhead(this.bound?.speedKn ?? null, this.average, lastFix(this.status)?.speedKn ?? 0);
  }

  /** When the ship comes to the end of its route. Null without one, and while it lies still for all anybody knows. */
  get arrival(): number | null {
    const now = this.now();
    const miles = this.at(now)?.toGo;
    return miles === undefined ? null : arrivalAt(miles, (this.leaving ?? this.ahead)!.speedKn, now);
  }

  /** The saved positions and the newest one, oldest first. */
  get track(): Point[] {
    const ship = lastFix(this.status);
    const saved = this.points.at(-1);
    return ship && !(saved && saved.time >= ship.time) ? [...this.points, ship] : this.points;
  }

  /** The right time, also when the clock of the device is wrong. */
  now(): number {
    return Date.now() + this.status.clockOffset;
  }

  at(ms: number): ShipNow | null {
    const { ship } = this.status;
    if (!ship) return null;
    if (ms < ship.time) {
      const was = this.last.at(ms) ?? this.saved.at(ms);
      if (was) return was;
    }
    const now = this.now();
    if (this.leaving && ms > now) {
      const rested: Status = { ...this.status, mode: 'aboard', me: null, ship: { ...ship, time: now, speedKn: 0, course: null } };
      const then = shipAt(rested, now, ms, this.leaving)!;
      return { ...then, since: ship.time, miles: then.miles + this.last.miles };
    }
    const known = shipAt(this.status, now, Math.max(ms, ship.time), this.ahead)!;
    return { ...known, sure: ms < ship.time ? 'unsaved' : known.sure, miles: known.miles + this.last.miles };
  }

  /** Asks for the positions that are new, or for all when an old one was taken back. */
  private async readTrack(): Promise<void> {
    const newest = this.points.at(-1)?.time;
    if (this.asking || this.status.saved === (newest ?? null)) return;
    this.asking = true;
    try {
      const more = await this.source.track(newest ?? this.now() - SHOWN);
      this.points = more[0]?.time === newest ? [...this.points, ...more.slice(1)] : newest ? await this.source.track(this.now() - SHOWN) : more;
      this.saved = new TrackLine(this.points);
      this.measure();
    } finally {
      this.asking = false;
    }
  }

  private measure(): void {
    const ship = lastFix(this.status);
    const newest = this.points.at(-1);
    this.last = new TrackLine(ship && newest && newest.time < ship.time ? [newest, ship] : [], true);
    this.average = ship && averageSpeed(this.track, ship.time);
    let points: Piece['points'] = [];
    this.ahead = this.leaving = undefined;
    if (ship && this.bound) {
      const way = this.bound.way.from(ship);
      const still = ship.speedKn !== null && ship.speedKn < STILL;
      this.ahead = onRoute(way, still ? 0 : this.speed.kn);
      if (still && this.bound.speedKn !== null) this.leaving = onRoute(way, this.bound.speedKn);
      points = way.points;
    } else if (ship) {
      const room = this.isSea ? seaAhead(ship, this.isSea) : Infinity;
      this.ahead = steady(ship, room);
      points = wayAhead(ship, room);
    }
    this.line = [...this.saved.pieces, ...this.last.pieces, { points: points.map(([lon, lat, miles]) => [lon, lat, miles + this.last.miles]), known: true }];
  }
}
