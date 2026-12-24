/** What each quality level draws. The first is the best. */
export const LEVELS = [
  { ratio: 1, lines: 1, relief: true },
  { ratio: 0.85, lines: 0.8, relief: true },
  { ratio: 0.7, lines: 0.6, relief: false },
  { ratio: 0.55, lines: 0.4, relief: false },
];

/** Pictures a second below which it looks jerky, and above which there is power to spare. */
const SLOW = 32;
const FAST = 55;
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

  constructor(public level = 0) {}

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
    this.slow = rate < SLOW ? this.slow + seconds : 0;
    this.fast = rate > FAST ? this.fast + seconds : 0;
    if (this.slow >= SLOW_FOR && this.level < LEVELS.length - 1) {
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
