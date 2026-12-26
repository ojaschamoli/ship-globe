import type { Place } from '../ship/rhumb';
import { arcAt, arcMiles, type LonLat } from './arc.ts';
import { Heap } from './heap.ts';
import { FINE, LAND, type Lanes, type Pass } from './lanes.ts';
import { Shore } from './shore.ts';

export interface Ask {
  from: Place;
  to: Place;
  /** Places to pass on the way. */
  via?: LonLat[];
  /** Passages to stay out of. Suez stands for the whole Red Sea. */
  avoid?: { suez?: boolean; panama?: boolean };
}

export interface Route {
  /** Its longitudes go on across 180°. */
  line: LonLat[];
  miles: number;
  /** The passages that it goes through. */
  passes: Pass[];
  /** The places to pass. Those on land have moved to the water next to them. */
  via: LonLat[];
}

/** Ships keep to the lanes. Other water near a port counts as this much longer. */
const OFF_LANE = 1.1;
/** Between two places this close, a ship just goes there. */
const CLOSE = 6;
/** How far a chosen place may lie from the water. */
const ASHORE = 30;
/** The longest leg of a finished route, so that it bends with the planet. */
const LEG = 60;
/** How often a way over the wide sea is looked at. */
const LOOK = 8;

/** Finds ways for a ship from port to port that keep off the land. */
export class RouteFinder {
  private readonly lanes: Lanes;
  /** The length of every lane. */
  private readonly miles: Float64Array;

  constructor(lanes: Lanes) {
    this.lanes = lanes;
    const { lon, lat, first, to } = lanes;
    this.miles = new Float64Array(to.length);
    for (let i = 0; i < lon.length; i++) for (let k = first[i]; k < first[i + 1]; k++) this.miles[k] = arcMiles([lon[i], lat[i]], [lon[to[k]], lat[to[k]]]);
  }

  /** The shortest way that a ship would take, or null when there is none. */
  find({ from, to, via = [], avoid = {} }: Ask): Route | null {
    const closed: Pass[] = [...(avoid.suez ? (['suez', 'babelmandeb'] as const) : []), ...(avoid.panama ? (['panama'] as const) : [])];
    const wet = via.map((place) => this.toWater(place));
    if (wet.includes(null)) return null;
    const stops = [[from.lon, from.lat], ...wet, [to.lon, to.lat]] as LonLat[];
    const shores = stops.map((stop) => new Shore(this.lanes.chart, stop));
    const line: LonLat[] = [stops[0]];
    const passes: Pass[] = [];
    for (let i = 1; i < stops.length; i++) {
      const leg = this.leg(shores[i - 1], shores[i], closed);
      if (!leg) return null;
      for (const spot of this.cut(this.pull(leg.line)).slice(1)) line.push([spot[0] + 360 * Math.round((line.at(-1)![0] - spot[0]) / 360), spot[1]]);
      for (const pass of leg.passes) if (!passes.includes(pass)) passes.push(pass);
    }
    return { line, miles: line.reduce((sum, spot, i) => sum + (i ? arcMiles(line[i - 1], spot) : 0), 0), passes, via: wet as LonLat[] };
  }

  private leg(a: Shore, b: Shore, closed: Pass[]): { line: LonLat[]; passes: Pass[] } | null {
    if (arcMiles(a.start, b.start) < CLOSE) return { line: [a.start, b.start], passes: [] };
    const { lon, lat, first, to, pass } = this.lanes;
    const goal = lon.length;
    const at = (i: number): LonLat => [lon[i], lat[i]];
    const best = new Float64Array(goal + 1).fill(Infinity);
    /** The lane by which the best way comes, and the crossing before it. */
    const lane = new Int32Array(goal + 1).fill(-1);
    const came = new Int32Array(goal + 1).fill(-1);
    const heap = new Heap();
    const reach = (i: number, cost: number, from: number, by: number): void => {
      if (cost >= best[i]) return;
      [best[i], came[i], lane[i]] = [cost, from, by];
      heap.add(cost, i);
    };
    // Straight there, without any lane, when the port is near.
    const meet = a.meet(b);
    if (meet) reach(goal, meet.cost * OFF_LANE, -1, -1);
    for (let i = 0; i < goal; i++) reach(i, a.cost(at(i)) * OFF_LANE, -1, -1);
    for (let i = heap.take(); i >= 0 && i !== goal; i = heap.take()) {
      const cost = heap.cost;
      if (cost > best[i]) continue;
      reach(goal, cost + b.cost(at(i)) * OFF_LANE, i, -1);
      for (let k = first[i]; k < first[i + 1]; k++) if (!pass[k] || !closed.includes(pass[k]!)) reach(to[k], cost + this.miles[k], i, k);
    }
    if (best[goal] === Infinity) return null;
    const crossings: number[] = [];
    const passes: Pass[] = [];
    for (let i = came[goal]; i >= 0; i = came[i]) {
      crossings.unshift(i);
      const through = lane[i] < 0 ? null : pass[lane[i]];
      if (through) passes.unshift(through);
    }
    const [on, off] = crossings.length ? [at(crossings[0]), at(crossings.at(-1)!)] : [meet!.at, meet!.at];
    return { line: [...a.way(on), ...crossings.slice(1).map(at), ...b.way(off).reverse().slice(1)], passes };
  }

  /** The nearest water to a place that was chosen on the shore. Null when that is far away. */
  private toWater([lon, lat]: LonLat): LonLat | null {
    const { chart } = this.lanes;
    if (chart.at(lon, lat) !== LAND) return [lon, lat];
    let [nearest, best]: [number, LonLat | null] = [ASHORE, null];
    const [x0, y0] = [Math.floor((lon + 180) * FINE), Math.floor((90 - lat) * FINE)];
    const high = Math.ceil((ASHORE * FINE) / 60);
    const wide = Math.ceil(high / Math.max(0.1, Math.cos((lat * Math.PI) / 180)));
    for (let y = y0 - high; y <= y0 + high; y++)
      for (let x = x0 - wide; x <= x0 + wide; x++) {
        if (chart.kind(x, y) === LAND) continue;
        const middle: LonLat = [(x + 0.5) / FINE - 180, 90 - (y + 0.5) / FINE];
        const miles = arcMiles([lon, lat], middle);
        if (miles < nearest) [nearest, best] = [miles, middle];
      }
    return best;
  }

  /** The shortest way through the points of a line, going straight wherever the sea is wide and deep all the way. */
  private pull(line: LonLat[]): LonLat[] {
    const { chart } = this.lanes;
    const wide = line.map(([lon, lat]) => chart.isWide(lon, lat));
    const best = [0];
    const came = [0];
    for (let j = 1; j < line.length; j++) {
      best[j] = best[j - 1] + arcMiles(line[j - 1], line[j]);
      came[j] = j - 1;
      if (!wide[j]) continue;
      for (let i = j - 2; i >= 0 && wide[i]; i--) {
        const miles = best[i] + arcMiles(line[i], line[j]);
        if (miles < best[j] + 1e-6 && this.isWideTo(line[i], line[j])) [best[j], came[j]] = [miles, i];
      }
    }
    const out: LonLat[] = [];
    for (let i = line.length - 1; i > 0; i = came[i]) out.unshift(line[i]);
    return [line[0], ...out];
  }

  private isWideTo(a: LonLat, b: LonLat): boolean {
    const looks = Math.max(2, Math.ceil(arcMiles(a, b) / LOOK));
    for (let i = 1; i < looks; i++) if (!this.lanes.chart.isWide(...arcAt(a, b, i / looks))) return false;
    return true;
  }

  private cut(line: LonLat[]): LonLat[] {
    return line.flatMap((spot, i) => {
      if (!i) return [spot];
      const parts = Math.max(1, Math.ceil(arcMiles(line[i - 1], spot) / LEG));
      return Array.from({ length: parts }, (_, k): LonLat => (k === parts - 1 ? spot : arcAt(line[i - 1], spot, (k + 1) / parts)));
    });
  }
}
