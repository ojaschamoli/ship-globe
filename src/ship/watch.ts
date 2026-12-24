import type { PositionSource, Status } from '../native/position';
import { seaAhead, shipAt, wayAhead, type ShipNow } from './estimate';

const NOTHING: Status = { mode: 'aboard', ship: null, me: null, heading: null, recording: false, clockOffset: 0, gps: 'searching', satellites: { seen: 0, used: 0 } };

/** Knows where the ship is at any moment, as far as the device can tell. */
export class ShipWatch {
  status = NOTHING;
  /** The line ahead of the ship: longitude, latitude and sea miles from its last position. A new one with every position. */
  way: [number, number, number][] = [];
  /** Resolves when the device has answered for the first time. */
  readonly heard: Promise<void>;
  /** Sea miles until the ship would meet land. */
  private room = Infinity;
  private isSea: ((lon: number, lat: number) => boolean) | null = null;

  constructor(source: PositionSource) {
    this.heard = new Promise((heard) =>
      source.watch((status) => {
        this.status = status;
        this.measure();
        heard();
      }),
    );
  }

  /** Tells sea from land. Comes a little later than the first position. */
  set sea(isSea: (lon: number, lat: number) => boolean) {
    this.isSea = isSea;
    this.measure();
  }

  /** The right time, also when the clock of the device is wrong. */
  now(): number {
    return Date.now() + this.status.clockOffset;
  }

  at(ms: number): ShipNow | null {
    return shipAt(this.status, this.now(), ms, this.room);
  }

  private measure(): void {
    const { ship } = this.status;
    this.room = ship && this.isSea ? seaAhead(ship, this.isSea) : Infinity;
    this.way = ship ? wayAhead(ship, this.room) : [];
  }
}
