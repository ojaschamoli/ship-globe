import type { json2satrec } from 'satellite.js';
import { launchDay } from './launches';

type Omm = Parameters<typeof json2satrec>[0];

/** One satellite of the list. */
export interface Sat {
  name: string;
  /** Its number in the catalogue. */
  id: number;
  /** The launch in the world's count, such as '2026-292'. */
  launch: string;
  /** The moment that its orbit was measured for, in ms. */
  epoch: number;
  /** Its orbit, in the words of the list. */
  omm: Omm;
}

/** What the orbit needs. Everything else in the list may come and go. */
const NEEDED = ['OBJECT_NAME', 'OBJECT_ID', 'EPOCH', 'MEAN_MOTION', 'ECCENTRICITY', 'INCLINATION', 'RA_OF_ASC_NODE', 'ARG_OF_PERICENTER', 'MEAN_ANOMALY', 'NORAD_CAT_ID', 'BSTAR', 'MEAN_MOTION_DOT', 'MEAN_MOTION_DDOT'];
const WORDS = new Set(['OBJECT_NAME', 'OBJECT_ID', 'EPOCH']);

/** Reads the list of CelesTrak. Throws when it is something else. */
export function readList(csv: string): Sat[] {
  const [head, ...rows] = csv.split(/\r?\n/);
  const columns = head.trim().split(',');
  const at = NEEDED.map((name) => columns.indexOf(name));
  if (at.includes(-1)) throw new Error('This is no list of satellites');
  const sats: Sat[] = [];
  for (const row of rows) {
    const cells = row.split(',');
    if (cells.length !== columns.length) continue;
    const omm = Object.fromEntries(NEEDED.map((name, i) => [name, cells[at[i]]]));
    const epoch = Date.parse(`${omm.EPOCH.slice(0, 23)}Z`);
    if (!(epoch > 0) || !/^\d{4}-\d{3}/.test(omm.OBJECT_ID) || NEEDED.some((name) => !WORDS.has(name) && (!omm[name] || !Number.isFinite(Number(omm[name]))))) continue;
    sats.push({ name: omm.OBJECT_NAME, id: Number(omm.NORAD_CAT_ID), launch: omm.OBJECT_ID.slice(0, 8), epoch, omm: omm as unknown as Omm });
  }
  if (!sats.length) throw new Error('There is no satellite in the list');
  return sats;
}

const DAY = 86_400_000;

/**
 * The models, by the first number in their names: how bright they are from 1,000 km, and how many times a day they go around at work.
 * Measured by A. Mallama and others (arXiv 2306.06657 and 2612.15623).
 */
const MODELS: [from: number, magnitude: number, atWork: number][] = [
  [40_000, 6.65, 15.7],
  [30_000, 7.22, 15.25],
  [11_000, 6.74, 15.7],
  [3_000, 6.34, 15.25],
  [1_500, 7.21, 15.25],
  [0, 5.89, 15.25],
];
/** What has no name yet is most likely of this model. */
const USUAL = MODELS[1];

/** A new satellite, on its way up to its place, does not hide its bright sides yet. */
const FRESH = 5.17;
const UNDERWAY = 60 * DAY;

/** Whether a satellite is still on its way up to where it works. */
export function underway(sat: Sat, now: number): boolean {
  return now - launchDay(sat.launch, sat.epoch).ms < UNDERWAY && Number(sat.omm.MEAN_MOTION) > modelOf(sat)[2] + 0.05;
}

const modelOf = ({ name }: Sat): (typeof MODELS)[number] => {
  const number = Number(/^STARLINK-(\d+)/.exec(name)?.[1] ?? NaN);
  return MODELS.find(([from]) => number >= from) ?? USUAL;
};

/** How bright a satellite is from 1,000 km. The smaller the number, the brighter. */
export const standard = (sat: Sat, now: number): number => (underway(sat, now) ? FRESH : modelOf(sat)[1]);
