/** Writes the movement at a place into out (metres a second, east and north), or says there is none. */
export type Sample = (lon: number, lat: number, out: [number, number]) => boolean;
/** Writes a place to start (longitude, latitude) into out, or says there is none now. */
export type Spawn = (out: [number, number]) => boolean;

const RAD = Math.PI / 180;
const FADE_IN = 5;
const FADE_OUT = 10;
/** How many steps a line lives. */
const SHORTEST = 34;
const LONGEST = 92;

/** The moving points behind the wind, wave and current lines. */
export class Particles {
  /** For each point: x and y on the map (0 to 1, x runs on past 180 degrees), opacity, age in steps. */
  readonly row: Float32Array;
  count = 0;

  private readonly lon: Float64Array;
  private readonly lat: Float64Array;
  private readonly age: Int16Array;
  private readonly life: Int16Array;
  private readonly out: [number, number] = [0, 0];

  constructor(
    readonly max: number,
    private readonly random: () => number = Math.random,
  ) {
    this.row = new Float32Array(max * 4);
    this.lon = new Float64Array(max);
    this.lat = new Float64Array(max);
    this.age = new Int16Array(max).fill(-1);
    this.life = new Int16Array(max);
  }

  setCount(count: number): void {
    const next = Math.min(this.max, Math.max(0, Math.round(count)));
    for (let i = next; i < this.count; i++) {
      this.age[i] = -1;
      this.row[i * 4 + 2] = 0;
    }
    this.count = next;
  }

  /** Starts every line afresh, for a new layer or a big jump in zoom. */
  restart(): void {
    this.age.fill(-1);
  }

  /** @param degPerMs degrees along the ground for one metre a second, each second */
  step(dt: number, sample: Sample, spawn: Spawn, degPerMs: number): void {
    const { out, row } = this;
    for (let i = 0; i < this.count; i++) {
      let age = this.age[i];
      if (age < 0 || age >= this.life[i]) {
        if (!spawn(out)) {
          this.age[i] = -1;
          row[i * 4 + 2] = 0;
          row[i * 4 + 3] = 0;
          continue;
        }
        this.lon[i] = out[0];
        this.lat[i] = out[1];
        this.life[i] = SHORTEST + this.random() * (LONGEST - SHORTEST);
        age = 0;
      } else {
        const moves = sample(this.lon[i], this.lat[i], out) && Math.abs(this.lat[i]) < 86;
        if (moves) {
          this.lon[i] += (out[0] * degPerMs * dt) / Math.cos(this.lat[i] * RAD);
          this.lat[i] += out[1] * degPerMs * dt;
          age++;
        } else if (age < this.life[i] - FADE_OUT) {
          // It ran ashore: fade out here instead of vanishing.
          this.life[i] = age === 0 ? 0 : age + FADE_OUT;
          age++;
        } else {
          age++;
        }
      }
      this.age[i] = age;
      row[i * 4] = this.lon[i] / 360 + 0.5;
      row[i * 4 + 1] = 0.5 - Math.log(Math.tan(Math.PI / 4 + (this.lat[i] * RAD) / 2)) / (2 * Math.PI);
      row[i * 4 + 2] = Math.max(0, Math.min(1, age / FADE_IN, (this.life[i] - age) / FADE_OUT));
      row[i * 4 + 3] = age;
    }
  }
}
