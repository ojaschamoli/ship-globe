import { readList, type Sat, standard } from './list';
import { Orbits } from './orbit';
import { findPasses, type Found, type Track } from './passes';

const DAY = 86_400_000;
/** The list covers one day. When that is empty, the next chance is looked for so many days ahead. */
const DAYS = 5;

/** What the page wants to know. */
export type FleetAsk = { load: string } | { states: number } | { around: number; ms: number } | { track: Track; from: number };
export type FleetJob = FleetAsk & { id: number };

/** What can be seen, and when there is nothing for a day, the next chance. */
export type Chances = Found & { next: number | null };

/** A satellite as the page knows it, with how bright it is from 1,000 km. */
export type KnownSat = Pick<Sat, 'name' | 'launch' | 'epoch'> & { magnitude: number };
export type FleetAnswer = KnownSat[] | Float32Array | Chances;
export type FleetNews = { id: number } & ({ answer: FleetAnswer } | { error: string });

function chances(orbits: Orbits, track: Track, from: number): Chances {
  const today = findPasses(orbits, track, from, from + DAY);
  let next: number | null = null;
  for (let day = 1; day < DAYS && !today.passes.length && next === null; day++) {
    const [first] = findPasses(orbits, track, from + day * DAY, from + (day + 1) * DAY).passes;
    next = first?.at ?? null;
  }
  return { ...today, next };
}

/** Answers the page, one question after the other. */
export function answer(): (job: FleetJob) => FleetNews {
  let orbits: Orbits | null = null;
  const work = (job: FleetJob): FleetAnswer => {
    if ('load' in job) {
      orbits = new Orbits(readList(job.load));
      return orbits.sats.map((sat) => ({ name: sat.name, launch: sat.launch, epoch: sat.epoch, magnitude: standard(sat, sat.epoch) }));
    }
    if (!orbits) throw new Error('There is no list of satellites yet');
    if ('states' in job) return orbits.states(job.states);
    if ('around' in job) return orbits.around(job.around, job.ms);
    return chances(orbits, job.track, job.from);
  };
  return (job) => {
    try {
      return { id: job.id, answer: work(job) };
    } catch (error) {
      return { id: job.id, error: String(error) };
    }
  };
}
