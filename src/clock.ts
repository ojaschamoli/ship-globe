const HOUR = 3_600_000;
/** Forecast time for every second of playing. */
const PACE = 6 * HOUR;
/** A longer gap means the screen was locked or hidden: play goes on from where it was. */
const LONGEST_GAP = 2;

/** The moment shown on the map: now, a time the owner picked, or time playing forward. */
export class Clock {
  time: number;
  /** Follows the real time. */
  live = true;
  playing = false;

  constructor(
    private readonly range: [number, number],
    private readonly now: () => number = Date.now,
  ) {
    this.time = this.hold(now());
  }

  /** True when the real time lies after the last hour of this forecast. */
  get ended(): boolean {
    return this.now() > this.range[1];
  }

  seek(ms: number): void {
    this.time = this.hold(ms);
    this.live = false;
    this.playing = false;
  }

  goLive(): void {
    this.live = true;
    this.playing = false;
    this.time = this.hold(this.now());
  }

  play(on: boolean): void {
    if (on && this.time >= this.range[1]) this.time = this.ended ? this.range[0] : this.hold(this.now());
    this.playing = on;
    if (on) this.live = false;
  }

  /** @param ready false while the weather for the next moment is still loading */
  tick(seconds: number, ready: boolean): void {
    if (this.live) this.time = this.hold(this.now());
    if (!this.playing || !ready || seconds > LONGEST_GAP) return;
    this.time = this.hold(this.time + seconds * PACE);
    if (this.time >= this.range[1]) this.playing = false;
  }

  private hold(ms: number): number {
    return Math.min(this.range[1], Math.max(this.range[0], ms));
  }
}
