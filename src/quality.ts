/** What each quality level draws. The first is the best. */
export const LEVELS = [
  { ratio: 1, lines: 1, relief: true },
  { ratio: 0.85, lines: 0.8, relief: true },
  { ratio: 0.7, lines: 0.6, relief: false },
  { ratio: 0.55, lines: 0.4, relief: false },
];

/** The same for Ship view: millions of pixels, a coarser disc of water, and the share of the usual work on the clouds. */
export const SHIP_LEVELS = [
  { pixels: 1.9, rough: false, share: 1 },
  { pixels: 1.3, rough: false, share: 1 },
  { pixels: 0.85, rough: true, share: 0.7 },
  { pixels: 0.55, rough: true, share: 0.5 },
];

/** Pictures a second below which it looks jerky, and above which there is power to spare. */
const MAP_LIMITS = { slow: 32, fast: 55 };
/** Ship view never draws more than 45, and on many screens 30. */
const SHIP_LIMITS = { slow: 27, fast: 29 };
const SLOW_FOR = 1.5;
const FAST_FOR = 10;
/** Most pixels to start with. More only costs battery and heat. */
const PIXELS = 2.2e6;

/** Lowers the quality when the device cannot keep up, and carefully raises it again. */
export class Quality {
  private pace = 1 / 60;
  private slow = 0;
  private fast = 0;
  private tooSlow = -1;

  constructor(public level = 0, private readonly limits = MAP_LIMITS, private readonly last = LEVELS.length - 1) {}

  /**
   * Call for every picture while the map is moving.
   * @param seconds since the last picture
   * @returns true when the level has changed
   */
  tick(seconds: number): boolean {
    // Longer than this was a locked screen or another app, not a slow picture.
    if (seconds > 1) return false;
    const time = Math.min(seconds, 0.1);
    this.pace += (time - this.pace) * Math.min(1, time / 0.3);
    const rate = 1 / this.pace;
    this.slow = rate < this.limits.slow ? this.slow + seconds : 0;
    this.fast = rate > this.limits.fast ? this.fast + seconds : 0;
    if (this.slow >= SLOW_FOR && this.level < this.last) {
      this.tooSlow = Math.max(this.tooSlow, this.level);
      return this.go(this.level + 1);
    }
    if (this.fast >= FAST_FOR && this.level > this.tooSlow + 1) return this.go(this.level - 1);
    return false;
  }

  private go(level: number): boolean {
    this.level = level;
    this.slow = this.fast = 0;
    return true;
  }
}

export const shipQuality = (level: number): Quality => new Quality(level, SHIP_LIMITS, SHIP_LEVELS.length - 1);

/** Pictures a second in Ship view at the most, and while a finger or the flight moves the camera. */
const CALM = 45;
const LIVELY = 60;

/** Says when Ship view draws. A sea needs fewer pictures than the screen can show, and the battery lasts longer. */
export class Pace {
  private waited = 0;

  /**
   * Call for every picture that the screen could show.
   * @returns seconds since the last one that was drawn, or 0 to leave this one out
   */
  next(seconds: number, lively = false): number {
    this.waited += seconds;
    // The screen sets the beat: two milliseconds early is on time.
    if (this.waited < 1 / (lively ? LIVELY : CALM) - 0.002) return 0;
    const time = this.waited;
    this.waited = 0;
    return time;
  }
}

/** Device pixels for every point of Ship view. */
export const shipRatio = (level: number, width: number, height: number, screenRatio: number): number =>
  Math.min(screenRatio, 2, Math.sqrt((SHIP_LEVELS[level].pixels * 1e6) / (width * height)));

/** Device pixels for every point on the screen, to begin with. */
export function startRatio(width: number, height: number, screenRatio: number): number {
  return Math.min(screenRatio, 2, Math.max(1, Math.sqrt(PIXELS / (width * height))));
}

/** How many points on the screen a photo of 1024 pixels covers, so that both are equally sharp. */
export const photoSize = (pixelRatio: number): number => Math.round(1024 / pixelRatio);

/** Pictures a second in a test run, given the seconds between them. */
export function summary(times: number[]): { average: number; slowest: number } {
  const sorted = [...times].sort((a, b) => a - b);
  return {
    average: Math.round(times.length / times.reduce((a, b) => a + b, 0)),
    slowest: Math.round(1 / sorted[Math.floor(sorted.length * 0.98)]),
  };
}
