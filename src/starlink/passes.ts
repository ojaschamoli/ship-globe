import { skyRotation, type Vec3 } from '../astro/sun';
import { launchDay } from './launches';
import { standard } from './list';
import { type Eye, eyeAt, lookAt, moved, type Orbits, STATE, sunlit, sunOf, TURNING } from './orbit';

const MINUTE = 60_000;
const DAY = 1440 * MINUTE;
const RAD = Math.PI / 180;

/** A moment of a pass: where to look then. */
export interface Spot {
  ms: number;
  /** Degrees round from north, and up from the horizon. */
  azimuth: number;
  altitude: number;
}

/** One satellite that can be seen, or several that follow each other. */
export interface Pass {
  /** Their places in the list, the first one first. */
  satellites: number[];
  /** Ten or more within ten minutes. */
  train: boolean;
  /** The way of the one in the middle: where it appears, where it is highest, and where it is gone. */
  from: Spot;
  top: Spot;
  to: Spot;
  /** When the first one appears, and when the last one is gone. */
  begin: number;
  until: number;
  /** When the first one is highest. The next ones follow so many ms apart. */
  at: number;
  every: number;
  /** How bright they are at their best. The smaller the number, the brighter. */
  magnitude: number;
  /** Can be seen without binoculars. */
  easy: boolean;
}

/** Where the owner will be: a place every so many ms. */
export interface Track {
  from: number;
  step: number;
  lon: number[];
  lat: number[];
}

export interface Found {
  passes: Pass[];
  /** False when the sky stays too bright all the time. */
  dark: boolean;
}

/** The sun must be so far down before anybody sees a satellite. */
export const DUSK = -6;
/** With the sun further down than this, no satellite of this kind gets any light. */
const DEEP = -42;
/** A satellite is followed from so high up, but counts only if it climbs higher. */
const LOW = 10;
export const HIGH = 20;

/** Orbits are worked out once for so long. In between, the satellites go on by themselves. */
const BLOCK = 10 * MINUTE;
const STEP = 10_000;
/** So far do a satellite and the ship move against each other in half a block, in degrees. */
const HALF = 22;

/** The limits for the naked eye and for binoculars. */
export const EASY = 4;
export const FAINT = 7;
/** A line of lights is easier to notice than a single one. */
const EASY_TRAIN = 5.5;
/** Satellites of one launch stay together for so long. */
const RECENT = 60 * DAY;
const TRAIN = 10;
/** In a line, the next one comes within so long, and has nearly the same orbit. */
const GAP = 2 * MINUTE;
const SAME = Math.cos(3 * RAD);

/** Faint ones are countless. The owner hears of the best, so long apart. */
const FAINT_SHOWN = 6;
const FAINT_APART = 10 * MINUTE;
const MOST = 20;

/** One satellite in one go. */
interface Run {
  i: number;
  from: Spot;
  top: Spot;
  to: Spot;
  magnitude: number;
  /** Stands upright on its orbit. */
  axis: Vec3;
}

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Where the owner is at a moment. The track may go over 180°. */
function placeAt({ from, step, lon, lat }: Track, ms: number): { lon: number; lat: number } {
  const k = Math.min(lon.length - 1, Math.max(0, (ms - from) / step));
  const [a, b, part] = [Math.floor(k), Math.ceil(k), k % 1];
  const east = ((((lon[b] - lon[a]) % 360) + 540) % 360) - 180;
  return { lon: lon[a] + east * part, lat: lat[a] + (lat[b] - lat[a]) * part };
}

function axisOf(states: Float32Array, i: number): Vec3 {
  const [x, y, z, u, v, w] = states.subarray(i * STATE, (i + 1) * STATE);
  const axis: Vec3 = [y * w - z * v, z * u - x * w, x * v - y * u];
  const long = Math.hypot(...axis);
  return axis.map((a) => a / long) as Vec3;
}

/** Every satellite that somebody on the way can see, one by one. */
function runsOf(orbits: Orbits, track: Track, from: number, until: number): { runs: Run[]; dark: boolean } {
  const runs: Run[] = [];
  /** The last run of every satellite. */
  const latest = new Map<number, Run>();
  const bright = orbits.sats.map((sat) => standard(sat, from));
  let dark = false;
  for (let start = from; start < until; start += BLOCK) {
    const middle = start + BLOCK / 2;
    const sun = sunOf(middle);
    const turn = skyRotation(middle);
    const eyeOn = (ms: number): Eye => {
      const { lon, lat } = placeAt(track, ms);
      return eyeAt(lon, lat, ms, turn + ((ms - middle) / 1000) * TURNING);
    };
    const steps: { ms: number; eye: Eye }[] = [];
    for (let ms = start; ms < Math.min(until, start + BLOCK); ms += STEP) {
      const eye = eyeOn(ms);
      const height = Math.asin(dot(sun, eye.up)) / RAD;
      if (height > DUSK) continue;
      dark = true;
      if (height > DEEP) steps.push({ ms, eye });
    }
    if (!steps.length) continue;
    const { up } = eyeOn(middle);
    const states = orbits.states(middle);
    for (let i = 0; i < orbits.sats.length; i++) {
      const place: Vec3 = [states[i * STATE], states[i * STATE + 1], states[i * STATE + 2]];
      const away = Math.hypot(...place);
      // One that has come down is no number, and never near.
      if (!(dot(place, up) > away * Math.cos((Math.acos(Math.cos(LOW * RAD) / Math.max(1.01, away)) / RAD - LOW + HALF) * RAD))) continue;
      for (const { ms, eye } of steps) {
        const there = moved(states, i, (ms - middle) / 1000);
        const { azimuth, altitude, range } = lookAt(eye, there);
        if (!(altitude >= LOW) || !sunlit(there, sun)) continue;
        const spot = { ms, azimuth, altitude };
        const magnitude = altitude >= HIGH ? bright[i] + 5 * Math.log10(range / 1000) : Infinity;
        let run = latest.get(i);
        if (!run || ms - run.to.ms > STEP) {
          run = { i, from: spot, top: spot, to: spot, magnitude, axis: axisOf(states, i) };
          latest.set(i, run);
          runs.push(run);
        }
        run.to = spot;
        if (altitude > run.top.altitude) run.top = spot;
        run.magnitude = Math.min(run.magnitude, magnitude);
      }
    }
  }
  return { runs: runs.filter(({ top }) => top.altitude >= HIGH), dark };
}

/** Puts those of one launch together that follow each other. */
function rowsOf(runs: Run[], orbits: Orbits, now: number): Run[][] {
  const rows: Run[][] = [];
  const latest = new Map<string, Run[][]>();
  for (const run of [...runs].sort((a, b) => a.top.ms - b.top.ms)) {
    const { launch, epoch } = orbits.sats[run.i];
    const open = now - launchDay(launch, epoch).ms < RECENT ? (latest.get(launch) ?? []) : null;
    const row = open?.find((r) => run.top.ms - r.at(-1)!.top.ms <= GAP && dot(r.at(-1)!.axis, run.axis) > SAME);
    if (row) row.push(run);
    else {
      rows.push([run]);
      if (open) latest.set(launch, [rows.at(-1)!, ...open]);
    }
  }
  return rows;
}

function passOf(row: Run[]): Pass {
  const middle = row[Math.floor(row.length / 2)];
  const magnitude = row.map((r) => r.magnitude).sort((a, b) => a - b)[Math.floor(row.length / 2)];
  const train = row.some((r, k) => row[k + TRAIN - 1]?.top.ms - r.top.ms <= BLOCK);
  return {
    satellites: row.map((r) => r.i),
    train,
    from: middle.from,
    top: middle.top,
    to: middle.to,
    begin: Math.min(...row.map((r) => r.from.ms)),
    until: Math.max(...row.map((r) => r.to.ms)),
    at: row[0].top.ms,
    every: row.length > 1 ? (row.at(-1)!.top.ms - row[0].top.ms) / (row.length - 1) : 0,
    magnitude,
    easy: magnitude < (train ? EASY_TRAIN : EASY),
  };
}

/** Every easy one, and the best of the faint ones. */
function worthIt(passes: Pass[]): Pass[] {
  const best = passes.filter((p) => p.easy).sort((a, b) => Number(b.train) - Number(a.train) || a.magnitude - b.magnitude).slice(0, MOST);
  const faint: Pass[] = [];
  for (const pass of passes.filter((p) => !p.easy && p.magnitude < FAINT).sort((a, b) => a.magnitude - b.magnitude)) {
    if (faint.length === FAINT_SHOWN || best.length + faint.length >= MOST) break;
    if ([...best, ...faint].every((p) => Math.abs(p.top.ms - pass.top.ms) >= FAINT_APART)) faint.push(pass);
  }
  return [...best, ...faint].sort((a, b) => a.top.ms - b.top.ms);
}

/**
 * The satellites that somebody can see on the way: in a dark sky, in sunlight, and 20° high at least.
 * @param all every single one, for tests
 */
export function findPasses(orbits: Orbits, track: Track, from: number, until: number, { all = false } = {}): Found {
  const { runs, dark } = runsOf(orbits, track, from, until);
  const passes = rowsOf(runs, orbits, from).map(passOf);
  return { passes: all ? passes : worthIt(passes), dark };
}
