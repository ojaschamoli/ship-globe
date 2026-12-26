import type { ShipNow } from '../ship/estimate';
import { between } from '../ship/rhumb';
import { GAP, TrackLine, type Piece, type Point } from '../ship/track';
import { longTime } from '../ui/log-text';
import { believable, stopsIn, type Voyage } from './voyages';

/** One moment of a replay. */
export interface Scene {
  ms: number;
  ship: ShipNow;
  /** Since the departure, as the logbook counts them. */
  miles: number;
  speedKn: number;
  /** What there is to say about this moment. */
  note: string;
}

/** Words that are shown for a part of the replay. */
interface Note {
  first: number;
  last: number;
  text: string;
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Seconds that a replay takes, and the days under way for the longest one. */
const [SHORTEST, LONGEST] = [15, 40];
const LONG = 20 * DAY;
/** A stop takes no longer than this part of the time under way. */
const STOP = 0.04;
/** Speed and course are those of this long before and after a moment. In a short voyage, of this part of it. */
const AROUND = 2 * HOUR;
const PART = 0.05;
/** Within fewer miles, the bow stays as it was. */
const MOVED = 0.5;
/** Seconds for reading a few words. */
const READING = 2.5;
/** After a longer time between two pictures the replay goes on from where it was. */
const SLOWEST = 0.1;

const LINES = { equator: 'Crossed the equator', 'date line': 'Crossed the date line' };

const hold = (n: number, least: number, most: number): number => Math.min(most, Math.max(least, n));

/** The last place in a rising list whose number is not above this one. */
function indexOf(list: ArrayLike<number>, n: number): number {
  let [low, high] = [0, list.length - 1];
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (list[middle] <= n) low = middle;
    else high = middle;
  }
  return low;
}

/** A voyage of the past, run through in less than a minute. */
export class Replay {
  /** 0 at the departure, 1 at the end. */
  share = 0;
  playing = true;
  /** So long it takes. */
  readonly seconds: number;
  /** The line on the map. Its miles count from the departure on. */
  readonly pieces: Piece[];
  private readonly line: TrackLine;
  /** For every position: its time, and how much of the replay has passed until then, in any unit. */
  private readonly times: Float64Array;
  private readonly passed: Float64Array;
  private readonly notes: Note[] = [];

  /**
   * @param track the positions within the span of the voyage
   * @returns null when they do not show a way
   */
  static of(track: Point[], voyage: Pick<Voyage, 'departed' | 'arrived' | 'miles' | 'crossings'>): Replay | null {
    const seen = believable(track);
    if (seen.length < 2) return null;
    const [first, last] = [seen[0].time, seen[seen.length - 1].time];
    const [departed, arrived] = [Math.max(first, voyage.departed), Math.min(last, voyage.arrived ?? last)];
    if (arrived <= departed) return null;
    // Whoever set out unseen was in port until then, and at sea in the next moment.
    const begin = { ...seen.filter(({ time }) => time <= departed).at(-1)!, time: departed };
    const end = { ...seen.find(({ time }) => time >= arrived)!, time: arrived };
    return new Replay([begin, ...seen.filter(({ time }) => time > departed && time < arrived), end], voyage);
  }

  private constructor(
    points: Point[],
    private readonly voyage: Pick<Voyage, 'miles' | 'crossings'>,
  ) {
    const stops = stopsIn(points);
    for (const { first, last } of stops) for (let i = first; i <= last; i++) points[i] = { ...points[i], lon: points[first].lon, lat: points[first].lat, speedKn: 0, course: i > first ? null : points[i].course };
    this.times = Float64Array.from(points, ({ time }) => time);
    this.passed = new Float64Array(points.length);
    const { times, passed } = this;
    const long = ({ first, last }: { first: number; last: number }): number => times[last] - times[first];
    const whole = times[times.length - 1] - times[0];
    const underWay = whole - stops.reduce((sum, stop) => sum + long(stop), 0);
    /** So much a stop counts at most. */
    const most = Math.max(STOP * underWay, HOUR);
    let next = 0;
    for (let i = 1; i < points.length; i++) {
      while (next < stops.length && stops[next].last < i) next++;
      const stop = next < stops.length && stops[next].first < i ? stops[next] : null;
      passed[i] = passed[i - 1] + (times[i] - times[i - 1]) * (stop ? Math.min(1, most / long(stop)) : 1);
      if (!stop && times[i] - times[i - 1] > GAP) {
        // Nobody knows which way the ship has gone, so it goes straight ahead.
        points[i - 1] = { ...points[i - 1], course: between(points[i - 1], points[i]).course };
        this.say(times[i - 1], times[i], `No GPS for ${longTime(times[i] - times[i - 1])}`);
      }
    }
    this.seconds = hold(SHORTEST + ((LONGEST - SHORTEST) * underWay) / LONG, SHORTEST, LONGEST);
    this.line = new TrackLine(points, true);
    this.pieces = this.line.pieces;
    for (const stop of stops) this.say(times[stop.first], times[stop.last], `Lay still for ${longTime(long(stop))}`);
    for (const { what, ms } of voyage.crossings) this.say(ms, ms, LINES[what]);
    // Everything has its share of the replay now, so the words can stay long enough to be read.
    const total = passed[passed.length - 1];
    const shareAt = (ms: number): number => {
      const i = indexOf(times, ms);
      return (passed[i] + (passed[i + 1] - passed[i]) * hold((ms - times[i]) / Math.max(1, times[i + 1] - times[i]), 0, 1)) / total;
    };
    this.notes = this.notes
      .map(({ first, last, text }) => ({ first: shareAt(first), last: Math.max(shareAt(last), shareAt(first) + READING / this.seconds), text }))
      .sort((a, b) => b.first - a.first);
  }

  at(share: number): Scene {
    const { times, passed, line, voyage } = this;
    const [first, last] = [times[0], times[times.length - 1]];
    const done = hold(share, 0, 1) * passed[passed.length - 1];
    const i = indexOf(passed, done);
    const ms = hold(times[i] + ((times[i + 1] - times[i]) * (done - passed[i])) / Math.max(1e-9, passed[i + 1] - passed[i]), first, last);
    const ship = line.at(ms)!;
    const around = Math.min(AROUND, PART * (last - first));
    const [from, until] = [Math.max(first, ms - around), Math.min(last, ms + around)];
    const [a, b] = [line.at(from)!, line.at(until)!];
    const { miles, course } = between(a, b);
    return {
      ms,
      ship: miles > MOVED ? { ...ship, course } : ship,
      miles: line.miles ? (voyage.miles * ship.miles) / line.miles : 0,
      speedKn: ((b.miles - a.miles) * HOUR) / (until - from),
      note: this.notes.find((note) => share >= note.first && share <= note.last)?.text ?? '',
    };
  }

  /** @param seconds since the last picture */
  tick(seconds: number): void {
    if (!this.playing) return;
    this.share = Math.min(1, this.share + Math.min(seconds, SLOWEST) / this.seconds);
    if (this.share === 1) this.playing = false;
  }

  play(on: boolean): void {
    if (on && this.share === 1) this.share = 0;
    this.playing = on;
  }

  seek(share: number): void {
    this.share = hold(share, 0, 1);
  }

  private say(first: number, last: number, text: string): void {
    this.notes.push({ first, last, text });
  }
}
