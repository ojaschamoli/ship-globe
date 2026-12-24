export interface VoyageData {
  from: string;
  to: string;
  departed: string;
  speedKn: number;
  /** Longitude and latitude of every turning point. */
  line: [number, number][];
}

export interface ShipState {
  lon: number;
  lat: number;
  /** Degrees from north, clockwise. */
  course: number;
  speedKn: number;
  /** 0 at the first port, 1 at the last. */
  done: number;
}

const RAD = Math.PI / 180;
const HOUR = 3_600_000;
/** Longest stretch between two drawn points, in degrees, so lines follow the planet. */
const STEP = 1;
/** Distance over which a turn is spread, in sea miles. */
const TURN = 25;

export class Voyage {
  readonly from: string;
  readonly to: string;
  readonly departed: number;
  readonly speedKn: number;
  readonly distanceNm: number;
  readonly eta: number;
  private readonly line: [number, number][] = [];
  /** Sea miles from the start to each point. */
  private readonly miles: number[] = [0];

  constructor(data: VoyageData) {
    this.from = data.from;
    this.to = data.to;
    this.departed = Date.parse(data.departed);
    this.speedKn = data.speedKn;
    for (const [lon, lat] of data.line) {
      const last = this.line[this.line.length - 1];
      if (!last) {
        this.line.push([lon, lat]);
        continue;
      }
      // Take the short way round, letting longitudes run past 180.
      const east = ((((lon - last[0] + 180) % 360) + 360) % 360) - 180;
      const north = lat - last[1];
      const parts = Math.max(1, Math.ceil(Math.max(Math.abs(east), Math.abs(north)) / STEP));
      for (let i = 1; i <= parts; i++) {
        const here = this.line[this.line.length - 1];
        const next: [number, number] = [last[0] + (east * i) / parts, last[1] + (north * i) / parts];
        this.miles.push(this.miles[this.miles.length - 1] + distance(here, next));
        this.line.push(next);
      }
    }
    this.distanceNm = this.miles[this.miles.length - 1];
    this.eta = this.departed + (this.distanceNm / this.speedKn) * HOUR;
  }

  at(ms: number): ShipState {
    const sailed = this.sailed(ms);
    const [lon, lat] = this.place(sailed);
    const behind = this.place(sailed - TURN / 2);
    const ahead = this.place(sailed + TURN / 2);
    const moving = sailed > 0 && sailed < this.distanceNm;
    return { lon, lat, course: bearing(behind, ahead), speedKn: moving ? this.speedKn : 0, done: sailed / this.distanceNm };
  }

  /** Every point of the way with its sea miles from the start: longitude, latitude, miles. */
  get path(): [number, number, number][] {
    return this.line.map(([lon, lat], i) => [lon, lat, this.miles[i]]);
  }

  /** The way already done, ending at the ship. */
  track(ms: number): [number, number][] {
    const sailed = this.sailed(ms);
    return [...this.line.filter((_, i) => this.miles[i] < sailed), this.place(sailed)];
  }

  /** The way ahead, starting at the ship. */
  route(ms: number): [number, number][] {
    const sailed = this.sailed(ms);
    return [this.place(sailed), ...this.line.filter((_, i) => this.miles[i] > sailed)];
  }

  /** Sea miles done by a time. */
  sailed(ms: number): number {
    return Math.min(this.distanceNm, Math.max(0, ((ms - this.departed) / HOUR) * this.speedKn));
  }

  private place(miles: number): [number, number] {
    const m = Math.min(this.distanceNm, Math.max(0, miles));
    let i = this.miles.findIndex((x) => x >= m);
    if (i <= 0) i = 1;
    const [a, b] = [this.line[i - 1], this.line[i]];
    const share = (m - this.miles[i - 1]) / (this.miles[i] - this.miles[i - 1]);
    return [a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share];
  }
}

function distance([lonA, latA]: [number, number], [lonB, latB]: [number, number]): number {
  const h = Math.sin(((latB - latA) * RAD) / 2) ** 2 + Math.cos(latA * RAD) * Math.cos(latB * RAD) * Math.sin(((lonB - lonA) * RAD) / 2) ** 2;
  return ((2 * Math.asin(Math.sqrt(h))) / RAD) * 60;
}

function bearing([lonA, latA]: [number, number], [lonB, latB]: [number, number]): number {
  const east = (lonB - lonA) * RAD;
  const y = Math.sin(east) * Math.cos(latB * RAD);
  const x = Math.cos(latA * RAD) * Math.sin(latB * RAD) - Math.sin(latA * RAD) * Math.cos(latB * RAD) * Math.cos(east);
  return (Math.atan2(y, x) / RAD + 360) % 360;
}

/** Degrees and decimal minutes, the way it is written on a chart. */
export function formatPosition(lat: number, lon: number): [string, string] {
  const east = ((((lon + 180) % 360) + 360) % 360) - 180;
  return [write(lat, 2, 'N', 'S'), write(east, 3, 'E', 'W')];
}

function write(value: number, digits: number, plus: string, minus: string): string {
  const tenths = Math.round(Math.abs(value) * 600);
  const degrees = String(Math.floor(tenths / 600)).padStart(digits, '0');
  const minutes = ((tenths % 600) / 10).toFixed(1).padStart(4, '0');
  return `${degrees}°${minutes}'${value < 0 ? minus : plus}`;
}
