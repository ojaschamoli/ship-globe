import type { ShipNow } from './estimate';
import { between, eastward } from './rhumb';

/** One saved position. */
export interface Point {
  time: number;
  lon: number;
  lat: number;
  speedKn: number | null;
  course: number | null;
}

/** Part of the line on the map: longitude, latitude and sea miles. */
export interface Piece {
  points: [number, number, number][];
  /** False where nobody knows which way the ship took. */
  known: boolean;
}

const HOUR = 3_600_000;
/** With more time than this between two positions, the way between them is a guess. */
export const GAP = 6 * HOUR;
/** Finest detail of the line in degrees, about a pixel in the closest view. */
const DETAIL = 0.002;
/** Longest stretch between two drawn points in degrees, so that the line follows the planet. */
const STEP = 1;

/** Leaves out the points that lie on a straight line anyway. */
export function thin<P extends { lon: number; lat: number }>(track: P[], degrees: number): P[] {
  if (track.length < 3) return track;
  const keep = new Uint8Array(track.length);
  keep[0] = keep[track.length - 1] = 1;
  const parts: [number, number][] = [[0, track.length - 1]];
  for (let part = parts.pop(); part; part = parts.pop()) {
    const [from, to] = part;
    const [a, b] = [track[from], track[to]];
    const [dx, dy] = [b.lon - a.lon, b.lat - a.lat];
    const long = dx * dx + dy * dy;
    let [most, at] = [degrees, 0];
    for (let i = from + 1; i < to; i++) {
      const { lon, lat } = track[i];
      const along = long ? Math.min(1, Math.max(0, ((lon - a.lon) * dx + (lat - a.lat) * dy) / long)) : 0;
      const off = Math.hypot(lon - a.lon - along * dx, lat - a.lat - along * dy);
      if (off > most) [most, at] = [off, i];
    }
    if (!at) continue;
    keep[at] = 1;
    parts.push([from, at], [at, to]);
  }
  return track.filter((_, i) => keep[i]);
}

/** The way the ship has come. */
export class TrackLine {
  readonly pieces: Piece[] = [];
  /** Its whole length in sea miles. */
  readonly miles: number;
  private readonly points: (Point & { miles: number })[];

  /** @param forward the miles count from the first point on, not back from the last */
  constructor(track: Point[], forward = false) {
    // Lying still, the bow points where it did before.
    let course: number | null = null;
    this.points = track.map((p) => ({ ...p, course: (course = p.course ?? course), miles: 0 }));
    // From the end backwards, so that the newest part keeps its longitude and joins the ship.
    for (let i = this.points.length - 2; i >= 0; i--) {
      const [here, next] = [this.points[i], this.points[i + 1]];
      here.miles = next.miles - between(here, next).miles;
      here.lon = next.lon - eastward(here.lon, next.lon);
    }
    this.miles = -(this.points[0]?.miles ?? 0);
    if (forward) for (const p of this.points) p.miles += this.miles;
    let start = 0;
    for (let i = 1; i <= this.points.length; i++) {
      const gap = i < this.points.length && this.points[i].time - this.points[i - 1].time > GAP;
      if (!gap && i < this.points.length) continue;
      this.add(this.points.slice(start, i), true);
      if (gap) this.add(this.points.slice(i - 1, i + 1), false);
      start = i;
    }
  }

  /** The ship at a time in the past, or null when that lies outside the track. */
  at(ms: number): ShipNow | null {
    const { points } = this;
    if (!points.length || ms < points[0].time || ms > points[points.length - 1].time) return null;
    let [low, high] = [0, points.length - 1];
    while (high - low > 1) {
      const middle = (low + high) >> 1;
      if (points[middle].time <= ms) low = middle;
      else high = middle;
    }
    const [a, b] = [points[low], points[high]];
    const apart = b.time - a.time;
    const share = apart ? (ms - a.time) / apart : 0;
    return {
      lon: a.lon + (b.lon - a.lon) * share,
      lat: a.lat + (b.lat - a.lat) * share,
      course: a.course,
      speedKn: a.speedKn ?? (apart ? ((b.miles - a.miles) / apart) * HOUR : 0),
      sure: apart > GAP ? 'estimated' : 'recorded',
      since: a.time,
      radiusNm: 0,
      miles: a.miles + (b.miles - a.miles) * share,
    };
  }

  private add(points: (Point & { miles: number })[], known: boolean): void {
    if (points.length < 2) return;
    const line: Piece['points'] = [];
    for (const p of thin(points, DETAIL)) {
      const [lon, lat, miles] = line.at(-1) ?? [p.lon, p.lat, p.miles];
      const parts = Math.max(1, Math.ceil(Math.max(Math.abs(p.lon - lon), Math.abs(p.lat - lat)) / STEP));
      for (let i = line.length ? 1 : parts; i < parts; i++) line.push([lon + ((p.lon - lon) * i) / parts, lat + ((p.lat - lat) * i) / parts, miles + ((p.miles - miles) * i) / parts]);
      line.push([p.lon, p.lat, p.miles]);
    }
    this.pieces.push({ points: line, known });
  }
}
