import { between, eastward, type Place } from '../ship/rhumb';
import type { Point } from '../ship/track';

/** The ship has crossed one of the lines that sailors celebrate. */
export interface Crossing {
  what: 'equator' | 'date line';
  ms: number;
}

export interface Voyage {
  /** The ports. Null where there is none: the log begins or ends at sea, or the ship is still on its way. */
  from: string | null;
  to: string | null;
  departed: number;
  /** Null while the ship is on its way. */
  arrived: number | null;
  /** The times of its first and its last position in the track. */
  span: [first: number, last: number];
  /** Sea miles. */
  miles: number;
  /** Under way, without the time that the ship lay still. */
  hours: number;
  averageKn: number;
  /** Hours without any position, for which the miles are the straight way. */
  unseen: number;
  crossings: Crossing[];
}

/** A port that the owner has chosen for the ship, until it was reached or given up. */
export interface Bound extends Place {
  name: string;
  since: number;
  /** Null while the ship is bound for it. */
  until: number | null;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** A voyage begins with so much time above this speed. */
const SAILING = 3;
const SAILED = 30 * MINUTE;
/** Without positions the time says little. A ship that is so many miles further on has sailed there. */
const FAR = 20;
/** The ship has stopped when it stays for so long within this many miles. At anchor it swings around. */
const RESTED = 2 * HOUR;
const SWING = 1;
/** Below this speed it is making fast, or drifting. */
const STILL = 1;
/** No ship of its kind is faster. Such a position was wrong. */
const FASTEST = 30;
/** Moving between places this close, or under the name of the same port, without ever being further away than FAR, is no voyage. */
const SAME_PORT = 10;
/** A berth can be this far from where the map has the port. */
const NEAR_PORT = 20;
/** The recorder saves a position every 5 minutes. After this time it has missed some. */
const MISSED = 30 * MINUTE;
/** So long without a position is worth a word. */
const UNSEEN = 3 * HOUR;
/** A line is crossed again only by a ship that has been this many degrees away from it. */
const AWAY = 1;

/** Where ships wait before they go through. A ship that leaves on the other side has not called at a port there. */
const CANALS = [
  { west: 32.1, south: 29.72, east: 32.95, north: 31.75, middle: 30.6 },
  { west: -80.2, south: 8.6, east: -79.3, north: 9.7, middle: 9.15 },
  // The Dardanelles and the Bosporus.
  { west: 25.9, south: 39.85, east: 26.95, north: 40.5, middle: 40.2 },
  { west: 28.75, south: 40.8, east: 29.4, north: 41.45, middle: 41.1 },
];

/** Where the ship lay still. */
export interface Stop {
  /** Its first and its last position there. */
  first: number;
  last: number;
  place: Place;
}

/** Knots made good. */
const knots = (a: Point, b: Point): number => (between(a, b).miles * HOUR) / Math.max(1, b.time - a.time);

/** Without the single positions that no ship can have been at. */
export function believable(track: Point[]): Point[] {
  return track.filter((p, i) => {
    const [before, after] = [track[i - 1], track[i + 1]];
    return !before || !after || !(knots(before, p) > FASTEST && knots(p, after) > FASTEST && knots(before, after) <= FASTEST);
  });
}

export function stopsIn(track: Point[]): Stop[] {
  const stops: Stop[] = [];
  const near = (a: Place, b: Place): boolean => Math.abs(a.lat - b.lat) * 60 <= SWING && between(a, b).miles <= SWING;
  for (let i = 0; i < track.length; i++) {
    let j = i;
    while (j < track.length - 1 && track[j].time - track[i].time < RESTED && near(track[i], track[j + 1])) j++;
    if (track[j].time - track[i].time < RESTED) continue;
    const place = track[j];
    while (j < track.length - 1 && near(place, track[j + 1])) j++;
    // The last mile to the berth, and the first one from there, belong to the way.
    let [first, last] = [i, j];
    while (first < last && knots(track[first], track[first + 1]) >= STILL) first++;
    while (last > first && knots(track[last - 1], track[last]) >= STILL) last--;
    stops.push(first < last ? { first, last, place } : { first: i, last: j, place });
    i = j;
  }
  return stops;
}

/** Between two positions: where the ship really sets out, as the first of half an hour above 3 knots. Null when it does not. */
function setsOut(track: Point[], from: number, to: number): number | null {
  let first = from;
  for (let i = from; i < to; i++) {
    const [a, b] = [track[i], track[i + 1]];
    if (between(a, b).miles > FAR) return i;
    if (knots(a, b) <= SAILING) first = i + 1;
    else if (b.time - track[first].time >= SAILED) return first;
  }
  return null;
}

/** Where the ship was at home before a voyage. */
interface Home {
  name: string | null;
  place: Place;
  /** The middle of the port, when the owner has chosen it. All berths and anchorages around it belong to it. */
  port?: Place;
}

/** The ship has gone through a canal, or may still do that, so the stop was only a wait for it. */
function isPassage(track: Point[], { first, last, place }: Stop): boolean {
  const canal = CANALS.find(({ west, south, east, north }) => place.lon > west && place.lon < east && place.lat > south && place.lat < north);
  if (!canal) return false;
  const outside = ({ lon, lat }: Place): boolean => lon <= canal.west || lon >= canal.east || lat <= canal.south || lat >= canal.north;
  let [before, after] = [first, last];
  while (before >= 0 && !outside(track[before])) before--;
  while (after < track.length && !outside(track[after])) after++;
  return after === track.length || track[Math.max(0, before)].lat < canal.middle !== track[after].lat < canal.middle;
}

/**
 * Finds the voyages in a track, oldest first. The last one may still be going on.
 * @param near the port within 10 km of a place
 * @param bound the ports that the owner has chosen, oldest first
 * @param here the name of the port in which the track begins, if somebody knows it
 */
export function voyagesIn(positions: Point[], near: (place: Place) => string | null, bound: Bound[] = [], here?: string | null): Voyage[] {
  const track = believable(positions);
  const stops = stopsIn(track);
  const voyages: Voyage[] = [];
  const isNear = (goal: Bound, { place }: Stop): boolean => between(goal, place).miles <= NEAR_PORT;

  /** The port in which a voyage ends here, if it does. */
  const portAt = (stop: Stop, departed: number): Home | null => {
    const { place } = stop;
    const [came, left] = [track[stop.first].time, track[stop.last].time];
    const goals = bound.filter(({ since, until }) => since <= left && (until === null || until >= departed));
    const port = goals.filter((goal) => isNear(goal, stop)).at(-1);
    if (port) return { name: port.name, place, port };
    /** On the way to a port that the ship has reached later, or may still reach, every other stop is only a stop. */
    const onTheWay = goals.some((goal) => goal.since <= came && (goal.until === null || (goal.until >= left && stops.some((later) => track[later.last].time > left && isNear(goal, later)))));
    const name = onTheWay || isPassage(track, stop) ? null : near(place);
    return name === null ? null : { name, place };
  };

  /** The ship is still in the same port, only in another place. */
  const isShift = ({ name, place, port }: Home, stop: Stop, there: Home | null, first: number): boolean => {
    // The owner can choose a port next to this one.
    if (there?.port && there.name !== name) return false;
    const middle = port ?? place;
    const same = between(middle, stop.place).miles <= (port ? NEAR_PORT : SAME_PORT) || (there !== null && there.name === name);
    return same && track.slice(first, stop.first).every((p) => between(middle, p).miles <= FAR);
  };

  let home: Home | null = null;
  /** The first position of the voyage that is going on. */
  let first: number | null = null;
  let last = 0;
  for (const stop of [...stops, null]) {
    first ??= setsOut(track, last, stop ? stop.first : track.length - 1);
    if (first !== null) {
      home ??= { name: here ?? near(track[first]), place: track[first] };
      const port = stop && portAt(stop, departure(track, first));
      const shift = stop && isShift(home, stop, port, first);
      if (!shift && (port || !stop)) {
        voyages.push(measure(track, stops, first, stop, home.name, port && port.name));
        home = port;
      }
      if (shift || port) first = null;
    } else if (stop) {
      home ??= { name: here ?? near(stop.place), place: stop.place, port: bound.find((goal) => goal.name === here && isNear(goal, stop)) };
    }
    if (stop) last = stop.last;
  }
  return voyages;
}

/** When the ship left: after a time without positions, its speed tells. */
function departure(track: Point[], first: number): number {
  const [a, b] = [track[first], track[first + 1]];
  if (b.time - a.time < MISSED || !b.speedKn) return a.time;
  return Math.max(a.time, b.time - (between(a, b).miles / b.speedKn) * HOUR);
}

function arrival(track: Point[], first: number): number {
  const [a, b] = [track[first - 1], track[first]];
  if (b.time - a.time < MISSED || !a.speedKn) return b.time;
  return Math.min(b.time, a.time + (between(a, b).miles / a.speedKn) * HOUR);
}

/** What the ship did from one of its positions on, until a stop or until now. */
function measure(track: Point[], stops: Stop[], first: number, stop: Stop | null, from: string | null, to: string | null): Voyage {
  const departed = departure(track, first);
  const arrived = stop && arrival(track, stop.first);
  const end = stop ? stop.first : track.length - 1;
  let [miles, time, unseen] = [0, 0, 0];
  const crossings: Crossing[] = [];
  /** The next crossing of the equator and of the date line counts. */
  const armed = [true, true];
  let next = 0;
  for (let i = first; i < end; i++) {
    const [a, b] = [track[i], track[i + 1]];
    while (next < stops.length && stops[next].last <= i) next++;
    if (next === stops.length || i < stops[next].first) {
      const passed = Math.min(b.time, arrived ?? b.time) - Math.max(a.time, departed);
      miles += between(a, b).miles;
      time += passed;
      if (passed >= UNSEEN) unseen += passed;
    }
    const lines: [Crossing['what'], number, number][] = [
      ['equator', a.lat, b.lat],
      ['date line', eastward(180, a.lon), eastward(180, b.lon)],
    ];
    lines.forEach(([what, before, after], line) => {
      if (Math.abs(before) >= AWAY) armed[line] = true;
      // Far from the date line, the sides change at Greenwich.
      if (before < 0 === after < 0 || Math.abs(before - after) > 180 || !armed[line]) return;
      armed[line] = false;
      crossings.push({ what, ms: a.time + (before / (before - after)) * (b.time - a.time) });
    });
  }
  return { from, to, departed, arrived, span: [track[first].time, track[end].time], miles, hours: time / HOUR, averageKn: time > 0 ? (miles * HOUR) / time : 0, unseen: unseen / HOUR, crossings };
}
